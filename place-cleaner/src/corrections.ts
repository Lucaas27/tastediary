import { webAddress } from "./tidy.ts";
import type { Answer, Cleaned } from "./types.ts";

/**
 * What we changed by hand, from `corrections.json`: the place's ID, and what to say of it. `why` is for
 * us, and is needed. The file is public, so it never says who asked.
 */
export type Correction = {
  answer?: Answer;
  name?: string;
  /** null takes the link away. */
  website?: string | null;
  menu?: string | null;
  why: string;
};

const isText = (value: unknown) => typeof value === "string" && value.trim() !== "";
const isLink = (value: unknown) =>
  value === null || (typeof value === "string" && webAddress(value) !== undefined);

/** What each field may hold. */
const fields: Record<string, (value: unknown) => boolean> = {
  answer: (value) => value === "shown" || value === "search" || value === "removed",
  name: isText,
  website: isLink,
  menu: isLink,
  why: isText,
};

/** An ID of Overture's. */
const anId = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Throws at anything that it doesn't know, so that a slip of the pen never passes unnoticed. */
export function readCorrections(text: string): Map<string, Correction> {
  const file: unknown = JSON.parse(text);
  if (!isObject(file)) throw new Error("Corrections: the file must be an object of IDs");
  return new Map(
    Object.entries(file).map(([id, correction]) => [id, toCorrection(id, correction)]),
  );
}

function toCorrection(id: string, value: unknown): Correction {
  const wrong = (what: string) => new Error(`Correction of ${id}: ${what}`);
  if (!anId.test(id)) throw wrong("that isn't an ID of Overture's");
  if (!isObject(value)) throw wrong("it must be an object");
  for (const [field, held] of Object.entries(value)) {
    if (!Object.hasOwn(fields, field)) throw wrong(`unknown field "${field}"`);
    if (!fields[field]!(held)) throw wrong(`"${field}" can't be ${JSON.stringify(held)}`);
  }
  if (!("why" in value)) throw wrong(`"why" is missing`);
  const read = { ...value } as Correction;
  if (read.website) read.website = webAddress(read.website)!;
  if (read.menu) read.menu = webAddress(read.menu)!;
  return read;
}

/** The place as we want it. A correction wins over every rule. */
export function correct(place: Cleaned, correction?: Correction): Cleaned {
  if (!correction) return place;
  const { answer, name, website, menu } = correction;
  const corrected = { ...place };
  if (answer) {
    corrected.answer = answer;
    corrected.reason = "by-hand";
    // The same scores as the rules give.
    corrected.sure = { shown: Math.max(0.5, place.sure), search: 0.4, removed: 0 }[answer];
  }
  if (name) corrected.name = name.trim();
  if (website) corrected.website = website;
  if (menu) corrected.menu = menu;
  if (website === null) delete corrected.website;
  if (menu === null) delete corrected.menu;
  return corrected;
}
