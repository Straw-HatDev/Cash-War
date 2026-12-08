import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";
import { type Brother, SEED_UPDATES } from "./seed-data";

export type { Brother };

export interface SundayUpdateRecord {
  id: number;
  brother: Brother;
  sundayDate: string;
  amount: number;
  amountPence: number;
  note: string;
  isSample: boolean;
  createdAt: string;
}

export interface UpdateInput {
  brother: Brother;
  sundayDate: string;
  amountPence: number;
  note: string;
}

export type StorageMode = "neon" | "sqlite";

interface SqliteStatement {
  all: (...params: unknown[]) => unknown[];
  get: (...params: unknown[]) => unknown;
  run: (...params: unknown[]) => {
    changes: number;
    lastInsertRowid: number | bigint;
  };
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
}

interface SqliteRow {
  id: number;
  brother: string;
  sunday_date: string;
  amount_pence: number;
  note: string;
  is_sample: number;
  created_at: string;
}

const globalForDb = globalThis as unknown as {
  __cashWarSqlite?: SqliteDatabase;
  __cashWarNeonInit?: Promise<void>;
};

function getDatabaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  return url && url.length > 0 ? url : null;
}

function normalizeBrother(value: string): Brother {
  return value === "Dylan" ? "Dylan" : "Luke";
}

function mapPgRow(row: schema.SundayUpdateRow): SundayUpdateRecord {
  return {
    id: row.id,
    brother: normalizeBrother(row.brother),
    sundayDate: row.sundayDate,
    amount: row.amountPence / 100,
    amountPence: row.amountPence,
    note: row.note,
    isSample: row.isSample,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt),
  };
}

function mapSqliteRow(row: SqliteRow): SundayUpdateRecord {
  return {
    id: Number(row.id),
    brother: normalizeBrother(row.brother),
    sundayDate: row.sunday_date,
    amount: Number(row.amount_pence) / 100,
    amountPence: Number(row.amount_pence),
    note: row.note,
    isSample: Boolean(row.is_sample),
    createdAt: row.created_at,
  };
}

function getSqliteDb(): SqliteDatabase {
  if (globalForDb.__cashWarSqlite) {
    return globalForDb.__cashWarSqlite;
  }

  const getBuiltinModule = (
    process as unknown as {
      getBuiltinModule?: (id: string) => {
        DatabaseSync: new (filePath: string) => SqliteDatabase;
      };
    }
  ).getBuiltinModule;

  if (!getBuiltinModule) {
    throw new Error(
      "Node built-in SQLite (node:sqlite) is unavailable in this runtime. Set DATABASE_URL for Neon PostgreSQL."
    );
  }

  const sqliteModule = getBuiltinModule("node:sqlite");
  const dataDir = path.join(process.cwd(), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, "cashwar.db");
  const db = new sqliteModule.DatabaseSync(dbPath);

  db.exec(`
    CREATE TABLE IF NOT EXISTS sunday_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      brother TEXT NOT NULL,
      sunday_date TEXT NOT NULL,
      amount_pence INTEGER NOT NULL,
      note TEXT NOT NULL,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const seeded = db
    .prepare("SELECT value FROM app_meta WHERE key = ?")
    .get("seeded") as { value?: string } | undefined;

  if (!seeded) {
    const countRow = db
      .prepare("SELECT COUNT(*) as total FROM sunday_updates")
      .get() as { total: number };

    if (Number(countRow.total) === 0) {
      const insertStmt = db.prepare(
        "INSERT INTO sunday_updates (brother, sunday_date, amount_pence, note, is_sample) VALUES (?, ?, ?, ?, 1)"
      );
      for (const item of SEED_UPDATES) {
        insertStmt.run(
          item.brother,
          item.sundayDate,
          item.amountPence,
          item.note
        );
      }
    }

    db.prepare(
      "INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)"
    ).run("seeded", "true");
  }

  globalForDb.__cashWarSqlite = db;
  return db;
}

function getNeonDrizzle(databaseUrl: string) {
  const sql = neon(databaseUrl);
  return { sql, db: drizzle(sql, { schema }) };
}

async function ensureNeonInitialized(databaseUrl: string): Promise<void> {
  if (!globalForDb.__cashWarNeonInit) {
    globalForDb.__cashWarNeonInit = (async () => {
      const { sql, db } = getNeonDrizzle(databaseUrl);

      await sql`
        CREATE TABLE IF NOT EXISTS sunday_updates (
          id SERIAL PRIMARY KEY,
          brother TEXT NOT NULL,
          sunday_date TEXT NOT NULL,
          amount_pence INTEGER NOT NULL,
          note TEXT NOT NULL,
          is_sample BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `;

      const seededRow = await db
        .select()
        .from(schema.appMeta)
        .where(eq(schema.appMeta.key, "seeded"));

      if (seededRow.length === 0) {
        const existing = await db
          .select({ id: schema.sundayUpdates.id })
          .from(schema.sundayUpdates)
          .limit(1);

        if (existing.length === 0) {
          await db.insert(schema.sundayUpdates).values(
            SEED_UPDATES.map((item) => ({
              brother: item.brother,
              sundayDate: item.sundayDate,
              amountPence: item.amountPence,
              note: item.note,
              isSample: true,
            }))
          );
        }

        await db
          .insert(schema.appMeta)
          .values({ key: "seeded", value: "true" })
          .onConflictDoNothing();
      }
    })().catch((err) => {
      globalForDb.__cashWarNeonInit = undefined;
      throw err;
    });
  }

  await globalForDb.__cashWarNeonInit;
}

export async function listUpdates(): Promise<{
  updates: SundayUpdateRecord[];
  storageMode: StorageMode;
}> {
  const databaseUrl = getDatabaseUrl();

  if (databaseUrl) {
    await ensureNeonInitialized(databaseUrl);
    const { db } = getNeonDrizzle(databaseUrl);
    const rows = await db
      .select()
      .from(schema.sundayUpdates)
      .orderBy(asc(schema.sundayUpdates.sundayDate), asc(schema.sundayUpdates.id));

    return {
      updates: rows.map(mapPgRow),
      storageMode: "neon",
    };
  }

  const db = getSqliteDb();
  const rows = db
    .prepare(
      "SELECT id, brother, sunday_date, amount_pence, note, is_sample, created_at FROM sunday_updates ORDER BY sunday_date ASC, id ASC"
    )
    .all() as SqliteRow[];

  return {
    updates: rows.map(mapSqliteRow),
    storageMode: "sqlite",
  };
}

export async function createUpdate(
  input: UpdateInput
): Promise<SundayUpdateRecord> {
  const databaseUrl = getDatabaseUrl();

  if (databaseUrl) {
    await ensureNeonInitialized(databaseUrl);
    const { db } = getNeonDrizzle(databaseUrl);
    const [inserted] = await db
      .insert(schema.sundayUpdates)
      .values({
        brother: input.brother,
        sundayDate: input.sundayDate,
        amountPence: input.amountPence,
        note: input.note,
        isSample: false,
      })
      .returning();

    return mapPgRow(inserted);
  }

  const db = getSqliteDb();
  const info = db
    .prepare(
      "INSERT INTO sunday_updates (brother, sunday_date, amount_pence, note, is_sample) VALUES (?, ?, ?, ?, 0)"
    )
    .run(input.brother, input.sundayDate, input.amountPence, input.note);

  const row = db
    .prepare(
      "SELECT id, brother, sunday_date, amount_pence, note, is_sample, created_at FROM sunday_updates WHERE id = ?"
    )
    .get(Number(info.lastInsertRowid)) as SqliteRow;

  return mapSqliteRow(row);
}

export async function editUpdate(
  id: number,
  input: UpdateInput
): Promise<SundayUpdateRecord | null> {
  const databaseUrl = getDatabaseUrl();

  if (databaseUrl) {
    await ensureNeonInitialized(databaseUrl);
    const { db } = getNeonDrizzle(databaseUrl);
    const [updated] = await db
      .update(schema.sundayUpdates)
      .set({
        brother: input.brother,
        sundayDate: input.sundayDate,
        amountPence: input.amountPence,
        note: input.note,
        isSample: false,
      })
      .where(eq(schema.sundayUpdates.id, id))
      .returning();

    return updated ? mapPgRow(updated) : null;
  }

  const db = getSqliteDb();
  const info = db
    .prepare(
      "UPDATE sunday_updates SET brother = ?, sunday_date = ?, amount_pence = ?, note = ?, is_sample = 0 WHERE id = ?"
    )
    .run(input.brother, input.sundayDate, input.amountPence, input.note, id);

  if (info.changes === 0) {
    return null;
  }

  const row = db
    .prepare(
      "SELECT id, brother, sunday_date, amount_pence, note, is_sample, created_at FROM sunday_updates WHERE id = ?"
    )
    .get(id) as SqliteRow | undefined;

  return row ? mapSqliteRow(row) : null;
}

export async function deleteUpdate(id: number): Promise<boolean> {
  const databaseUrl = getDatabaseUrl();

  if (databaseUrl) {
    await ensureNeonInitialized(databaseUrl);
    const { db } = getNeonDrizzle(databaseUrl);
    const deleted = await db
      .delete(schema.sundayUpdates)
      .where(eq(schema.sundayUpdates.id, id))
      .returning({ id: schema.sundayUpdates.id });

    return deleted.length > 0;
  }

  const db = getSqliteDb();
  const info = db
    .prepare("DELETE FROM sunday_updates WHERE id = ?")
    .run(id);

  return info.changes > 0;
}

export async function clearSampleUpdates(): Promise<number> {
  const databaseUrl = getDatabaseUrl();

  if (databaseUrl) {
    await ensureNeonInitialized(databaseUrl);
    const { db } = getNeonDrizzle(databaseUrl);
    const deleted = await db
      .delete(schema.sundayUpdates)
      .where(eq(schema.sundayUpdates.isSample, true))
      .returning({ id: schema.sundayUpdates.id });

    return deleted.length;
  }

  const db = getSqliteDb();
  const info = db
    .prepare("DELETE FROM sunday_updates WHERE is_sample = 1")
    .run();

  return Number(info.changes);
}
