export type Brother = "Luke" | "Dylan";

export interface SeedSundayUpdate {
  brother: Brother;
  sundayDate: string;
  amountPence: number;
  note: string;
}

export const SEED_UPDATES: SeedSundayUpdate[] = [
  {
    brother: "Luke",
    sundayDate: "2026-11-15",
    amountPence: 18500, // £185.00
    note: "Researched undervalued vintage Nikon film lenses on local marketplaces, cleaned the optics, and resold 3 lenses for profit.",
  },
  {
    brother: "Dylan",
    sundayDate: "2026-11-15",
    amountPence: 24000, // £240.00
    note: "Built a custom online booking and quote landing page from scratch for a local mobile car detailer.",
  },
  {
    brother: "Luke",
    sundayDate: "2026-11-22",
    amountPence: 31000, // £310.00
    note: "Sourced worn retro Nike trainers at early-morning car boot sales, deep-cleaned and restored soles, and flipped 4 pairs.",
  },
  {
    brother: "Dylan",
    sundayDate: "2026-11-22",
    amountPence: 19500, // £195.00
    note: "Created and launched a Notion job-tracker and invoice template pack tailored for UK freelance tradespeople.",
  },
  {
    brother: "Luke",
    sundayDate: "2026-11-29",
    amountPence: 27550, // £275.50
    note: "Designed minimalist stadium matchday posters, sourced heavy matte prints locally, framed them, and sold 11 sets.",
  },
  {
    brother: "Dylan",
    sundayDate: "2026-11-29",
    amountPence: 36000, // £360.00
    note: "Figured out a Google Apps Script automated stock-alert & supplier reorder dashboard for an independent café.",
  },
  {
    brother: "Luke",
    sundayDate: "2026-12-06",
    amountPence: 42000, // £420.00
    note: "Built a quick price-comparison micro-tool for secondhand guitar pedals and charged setup commissions to local players.",
  },
  {
    brother: "Dylan",
    sundayDate: "2026-12-06",
    amountPence: 29000, // £290.00
    note: "Bought drift-damaged Switch Joy-Cons in bulk, learned soldering & hall-effect stick swaps, and sold 6 refurbished pairs.",
  },
];
