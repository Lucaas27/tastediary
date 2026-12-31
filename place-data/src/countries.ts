import type { Position } from "../../app/src/squares.ts";
import { towns, uk } from "./uk.ts";

/** A country whose clean list may be published, and what its list must look like. */
export type PublishedCountry = {
  code: string;
  /** As it stands in a sentence. */
  name: string;
  box: { west: number; east: number; south: number; north: number };
  /** Busy places all over it, to notice when a whole area goes missing. */
  towns: Record<string, Position>;
  /** Fewer places than this means something went wrong. */
  fewest: number;
  /** How many there should be, in words. */
  expected: string;
  /** Whether its list was checked against a public register, which then needs a credit. */
  hasRegister: boolean;
};

export const countries: Record<string, PublishedCountry> = {
  GB: {
    code: "GB",
    name: "the UK",
    box: uk,
    towns,
    fewest: 300_000,
    expected: "about 390,000",
    hasRegister: true,
  },
};
