import { isSocial, isVisible, webAddress } from "./tidy.ts";
import type { Answer, Cleaned, Old } from "./types.ts";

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
/** As the publisher reads a name. */
const isName = (value: unknown) =>
  typeof value === "string" && value.length <= 500 && !/\p{Cc}/u.test(value) && isVisible(value);
/** As the publisher asks: the site's name in plain letters, and no character that nobody sees. */
const isPlain = (value: string) => /^https?:\/\/[a-z\d._-]+([/?#][\x21-\x7e]*)?$/i.test(value);
const isLink = (value: unknown) =>
  value === null ||
  (typeof value === "string" && isPlain(value) && webAddress(value) !== undefined);

/** What each field may hold. */
const fields: Record<string, (value: unknown) => boolean> = {
  answer: (value) => value === "shown" || value === "search" || value === "removed",
  name: isName,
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
  const twice = repeated(text);
  if (twice !== undefined) throw new Error(`Correction of ${twice}: it is there twice`);
  return new Map(
    Object.entries(file).map(([id, correction]) => [id, toCorrection(id, correction)]),
  );
}

/**
 * An ID that the file has twice. `JSON.parse` keeps only the last, so this looks in the text, which must
 * already have parsed.
 */
function repeated(text: string) {
  const seen = new Set<string>();
  let depth = 0;
  // A text, with the colon that makes it a name, or a bracket outside every text.
  for (const [part, colon] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}[\]]/g)) {
    if (part === "{" || part === "[") depth++;
    else if (part === "}" || part === "]") depth--;
    else if (colon && depth === 1) {
      const id = JSON.parse(part.slice(0, -colon.length)) as string;
      if (seen.has(id)) return id;
      seen.add(id);
    }
  }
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
  if (read.website && isSocial(read.website)) {
    throw wrong(`"website" can't be a page on Instagram or Facebook`);
  }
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

/**
 * The correction of a place. Where it says nothing itself, what we said of the entries that it replaced
 * counts for it. If any of those had to go, so does the place.
 */
export function correctionFor(
  { id, replaces }: { id: string; replaces: Old[] },
  corrections: Map<string, Correction>,
): Correction | undefined {
  const own = corrections.get(id);
  const others = replaces.flatMap((old) => corrections.get(old.id) ?? []);
  if (others.length === 0) return own;
  const all: Correction = Object.assign({}, ...others, own);
  const mustGo = !own?.answer && others.some(({ answer }) => answer === "removed");
  return mustGo ? { ...all, answer: "removed" } : all;
}
