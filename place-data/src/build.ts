import { gzipSync } from "node:zlib";
import { squareAt, type PlaceRow, type SquareFile } from "../../app/src/squares.ts";
import { credits } from "./credits.ts";
import { linksFile, type LinksFile } from "./links-file.ts";
import type { Links } from "../../app/src/link-format.ts";
import { exactKind, toRow, type OverturePlace } from "./place.ts";

/** Describes one version. The pointer to the current version is a copy of its description. */
export type Version = {
  /** When it was built, like 2026-12-23-1015. */
  version: string;
  /** The Overture release it came from. */
  release: string;
  places: number;
  squares: number;
  /** The exact ones: a sweet shop counts as "Sweets and desserts", although its row says "Bakery" too. */
  kinds: Record<string, number>;
  /** How many places have each kind of food. Versions from before December 2026 have none. */
  foods?: Record<string, number>;
  /** How many places have each link. Versions from before 2027 have none. */
  links?: Record<keyof Links, number>;
  credits: typeof credits;
};

export type Build = {
  about: Version;
  rows: Map<string, PlaceRow[]>;
  files: Map<string, Buffer>;
  links: LinksFile;
};

export const versionName = (now: Date) =>
  now.toISOString().slice(0, 16).replace("T", "-").replace(":", "");

export function build(
  found: OverturePlace[],
  release: string,
  linksOf: (place: OverturePlace) => Links = () => ({}),
  now = new Date(),
): Build {
  const rows = new Map<string, PlaceRow[]>();
  const kinds: Record<string, number> = {};
  const foods: Record<string, number> = {};
  const counted = { website: 0, menu: 0, phone: 0, social: 0 };
  for (const place of found) {
    const links = linksOf(place);
    const row = toRow(place, links);
    // The rounded position decides the square, because it's the only one the phone sees.
    const square = squareAt({ longitude: row[4], latitude: row[5] });
    const others = rows.get(square);
    if (others) others.push(row);
    else rows.set(square, [row]);
    const kind = exactKind(row);
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    if (row[7]) foods[row[7]] = (foods[row[7]] ?? 0) + 1;
    for (const link of ["website", "menu", "phone", "social"] as const) {
      if (links[link]) counted[link]++;
    }
  }
  const files = new Map<string, Buffer>();
  for (const [square, places] of rows) {
    files.set(square, gzipSync(JSON.stringify({ places } satisfies SquareFile), { level: 9 }));
  }
  const about = {
    version: versionName(now),
    release,
    places: found.length,
    squares: files.size,
    kinds,
    foods,
    links: counted,
    credits,
  };
  return { about, rows, files, links: linksFile(rows) };
}
