import { createWriteStream } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import type { Country } from "./countries.ts";
import type { Remembered } from "./memory.ts";
import type { Answer, Cleaned, Reason } from "./types.ts";

/** One line of the clean list, which the publisher reads. Fields may be added. To change one, raise `format`. */
export type Listed = Pick<
  Cleaned,
  | "id"
  | "name"
  | "kind"
  | "food"
  | "address"
  | "longitude"
  | "latitude"
  | "website"
  | "menu"
  | "instagram"
  | "answer"
  | "reason"
  | "sure"
> & { replaces?: Cleaned["replaces"] };

/** What stands beside the list, in `about.json`. */
export type About = {
  format: 1;
  country: string;
  /** Overture's. */
  release: string;
  made: string;
  commit: string;
  places: number;
  /** These two also count what was removed, which isn't in the list. */
  answers: Record<Answer, number>;
  reasons: Record<Reason, number>;
  /** How many entries became part of another. */
  joined: number;
};

/** None of the fields that only the cleaning needs. */
export const toListed = (place: Cleaned): Listed => ({
  id: place.id,
  name: place.name,
  kind: place.kind,
  ...(place.food && { food: place.food }),
  address: place.address,
  longitude: place.longitude,
  latitude: place.latitude,
  ...(place.website && { website: place.website }),
  ...(place.menu && { menu: place.menu }),
  ...(place.instagram && { instagram: place.instagram }),
  answer: place.answer,
  reason: place.reason,
  sure: place.sure,
  ...(place.replaces.length > 0 && { replaces: place.replaces }),
});

/** How many got each answer and each reason, with 0 for those that nobody got. */
export function count(decisions: { answer: Answer; reason: Reason }[]) {
  const answers: About["answers"] = { shown: 0, search: 0, removed: 0 };
  const reasons: About["reasons"] = {
    fine: 0,
    "good-evidence": 0,
    "overture-closed": 0,
    "website-closed": 0,
    "left-register": 0,
    "replaced-at-door": 0,
    "closed-for-now": 0,
    "maybe-closed": 0,
    "one-weak-source": 0,
    "low-score": 0,
    "gone-from-overture": 0,
    "not-food": 0,
    "maybe-not-food": 0,
    "maybe-home": 0,
    double: 0,
    "maybe-double": 0,
    "by-hand": 0,
  };
  for (const { answer, reason } of decisions) {
    answers[answer]++;
    reasons[reason]++;
  }
  return { answers, reasons };
}

const percent = (part: number, all: number) => `${((part / all) * 100).toFixed(1)}%`;

/**
 * Everything that makes a list unsafe to hand over. `before` is what we knew before this run. The first
 * clean list is meant to change a lot, and `accept` says that a person looked at the change. Neither lets a
 * well-known place go missing. `wellKnown` is each one's ID and name.
 */
export function problems(
  list: Listed[],
  before: Map<string, Remembered>,
  country: Country,
  {
    isFirst,
    accept,
    wellKnown = {},
  }: { isFirst: boolean; accept: boolean; wellKnown?: Record<string, string> },
): string[] {
  const found: string[] = [];
  const answers = new Map(list.map(({ id, answer }) => [id, answer]));
  const replaced = list.flatMap(({ replaces }) => replaces ?? []).map(({ id }) => id);

  if (!isFirst && !accept) {
    const old = [...before.values()].filter(({ answer }) => answer !== "removed");
    const shown = old.filter(({ answer }) => answer === "shown");
    // One that was joined lives on in another, and has a check of its own.
    const joined = new Set(replaced);
    const gone = shown.filter(({ id }) => !answers.has(id) && !joined.has(id)).length;
    if (gone > shown.length * 0.03) {
      found.push(
        `${gone} of ${shown.length} shown places are gone (${percent(gone, shown.length)}).`,
      );
    }
    const changed = old.filter(({ id, answer }) => (answers.get(id) ?? answer) !== answer).length;
    if (changed > old.length * 0.05) {
      found.push(
        `${changed} of ${old.length} places changed between shown and search only (${percent(changed, old.length)}).`,
      );
    }
    // Doubles are found again each month, so only new ones count.
    const known = new Set(
      [...before.values()].flatMap(({ replaces }) => replaces.map((r) => r.id)),
    );
    const added = replaced.filter((id) => !known.has(id)).length;
    if (added > list.length * 0.01) {
      found.push(`${added} of ${list.length} places were joined (${percent(added, list.length)}).`);
    }
  }

  const stillThere = replaced.filter((id) => answers.has(id));
  if (stillThere.length > 0) {
    found.push(`${stillThere.length} replaced places are still places, such as ${stillThere[0]}.`);
  }
  const twice = replaced.length - new Set(replaced).size;
  if (twice > 0) found.push(`${twice} places are replaced twice.`);
  if (answers.size < list.length) found.push(`${list.length - answers.size} places appear twice.`);
  const held = new Set([...answers.keys(), ...replaced]);
  const missing = Object.entries(wellKnown).filter(([id]) => !held.has(id));
  if (missing.length > 0) {
    const named = missing.map(([id, name]) => `${name} (${id})`).join(", ");
    found.push(
      `${missing.length} well-known places are missing: ${named}. Look each one up. If it has closed, ` +
        "which may be why Overture or the rules took it away, swap it for another in well-known.json.",
    );
  }

  if (list.length < country.fewest) {
    found.push(`Only ${list.length} places. Expected at least ${country.fewest}.`);
  }
  const { west, east, south, north } = country.box;
  const outside = list.filter(
    ({ longitude, latitude }) =>
      !(longitude >= west && longitude <= east && latitude >= south && latitude <= north),
  );
  if (outside.length > 0) {
    found.push(`${outside.length} places are outside ${country.name}, such as ${outside[0]!.id}.`);
  }
  return found;
}

function* asLines(rows: unknown[]) {
  for (const row of rows) yield `${JSON.stringify(row)}\n`;
}

/** Writes beside the file and then renames, so that nobody ever reads half a list. */
export async function writeList(path: string, list: Listed[]) {
  await pipeline(Readable.from(asLines(list)), createGzip(), createWriteStream(`${path}.new`));
  await rename(`${path}.new`, path);
}

export async function writeAbout(folder: string, about: About) {
  const path = join(folder, "about.json");
  await writeFile(`${path}.new`, `${JSON.stringify(about, null, 2)}\n`);
  await rename(`${path}.new`, path);
}
