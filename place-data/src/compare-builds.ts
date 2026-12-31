import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { readLinks } from "../../app/src/link-format.ts";
import type { PlaceRow, SquareFile } from "../../app/src/squares.ts";
import { chainMenu } from "./chain-menus.ts";

// Compares the files of two dry runs, place by place:
// npm run compare-builds -- OLD NEW

export type Difference = {
  /** The IDs that are only in the first, and only in the second. */
  gone: string[];
  added: string[];
  /** The IDs of places that differ, by what differs. */
  changed: Record<string, string[]>;
  /** Places without a menu before, whose menu now comes from `chain-menus.ts` alone. */
  chainMenus: number;
};

/** What a row says, by name. */
function said(row: PlaceRow) {
  const [, name, kind, address, longitude, latitude, score, food, exactKind, links, replaces] = row;
  return {
    name,
    kind: [kind, exactKind],
    food,
    address,
    position: [longitude, latitude],
    score,
    ...{ website: undefined, menu: undefined, instagram: undefined, ...readLinks(links) },
    replaces,
  };
}

const isSame = (one: unknown, other: unknown) =>
  JSON.stringify(one ?? null) === JSON.stringify(other ?? null);

export function compareRows(before: PlaceRow[], after: PlaceRow[]): Difference {
  const old = new Map(before.map((row) => [row[0], row]));
  const ids = new Set(after.map(([id]) => id));
  const found: Difference = {
    gone: before.flatMap(([id]) => (ids.has(id) ? [] : [id])),
    added: [],
    changed: {},
    chainMenus: 0,
  };
  for (const row of after) {
    const [id] = row;
    const last = old.get(id);
    if (!last) {
      found.added.push(id);
      continue;
    }
    const [was, is] = [said(last), said(row)];
    for (const field of Object.keys(is) as (keyof typeof is)[]) {
      if (isSame(was[field], is[field])) continue;
      if (field === "menu" && !was.menu && is.website && is.menu === chainMenu(is.website)) {
        found.chainMenus++;
      } else (found.changed[field] ??= []).push(id);
    }
  }
  return found;
}

async function rowsIn(folder: string) {
  const names = (await readdir(folder)).filter((name) => name.endsWith(".json.gz"));
  // Otherwise two wrong folders would be the same.
  if (names.length === 0) throw new Error(`There are no place files in ${folder}`);
  const rows: PlaceRow[] = [];
  for (const name of names) {
    const file = gunzipSync(await readFile(join(folder, name))).toString();
    for (const row of (JSON.parse(file) as SquareFile).places) rows.push(row);
  }
  return rows;
}

if (import.meta.main) {
  const [before, after] = process.argv.slice(2);
  if (!before || !after) throw new Error("Name two folders: npm run compare-builds -- OLD NEW");
  const [old, now] = [await rowsIn(before), await rowsIn(after)];
  const { gone, added, changed, chainMenus } = compareRows(old, now);
  console.log(`${old.length} places before, ${now.length} after.`);
  const all = Object.entries({ gone, added, ...changed });
  for (const [what, ids] of all) {
    console.log([`${what}: ${ids.length}`, ...ids.slice(0, 5)].join(" "));
  }
  console.log(`Menus from our list of chains: ${chainMenus}`);
  if (all.some(([, ids]) => ids.length > 0)) process.exitCode = 1;
}
