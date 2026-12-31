export type Country = {
  code: "GB";
  name: string;
  box: { west: number; east: number; south: number; north: number };
  /** Fewer places than this means something went wrong. */
  fewest: number;
  language: "en";
  hasRegister: boolean;
  /** Whether to read the few categories that Overture files outside food and drink. */
  addsTakeaways: boolean;
};

export const countries: Record<string, Country> = {
  GB: {
    code: "GB",
    name: "United Kingdom",
    // From Northern Ireland to Lowestoft and Scilly to Shetland.
    box: { west: -8.7, east: 1.8, south: 49.8, north: 60.9 },
    fewest: 300_000,
    language: "en",
    hasRegister: true,
    addsTakeaways: true,
  },
};
