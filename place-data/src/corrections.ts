import { isId, isPlainAddress, isVisible, type CleanPlace } from "./clean-list.ts";
import { isSocial, webAddress } from "./links.ts";

// What we changed by hand, from `place-cleaner/corrections.json`. The cleaner puts it on each new list,
// and this puts it on a list that is already there, so that a place can go without waiting for the next.
// It must mean the same as in `place-cleaner/src/corrections.ts`.

export type Correction = {
  answer?: "shown" | "search" | "removed";
  name?: string;
  /** null takes the link away. */
  website?: string | null;
  menu?: string | null;
  /** For us, and needed. The file is public, so it never says who asked. */
  why: string;
};

const isText = (value: unknown) => typeof value === "string" && value.trim() !== "";
const isLink = (value: unknown) =>
  value === null || (isPlainAddress(value) && webAddress(value) !== undefined);

/** What each field may hold. */
const fields: Record<keyof Correction, (value: unknown) => boolean> = {
  answer: (value) => value === "shown" || value === "search" || value === "removed",
  name: (value) => isText(value) && isVisible(value as string),
  website: (value) => isLink(value) && !(value && isSocial(webAddress(value as string)!)),
  menu: isLink,
  why: isText,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Throws at anything that it doesn't know, so that a slip of the pen never passes unnoticed. */
export function readCorrections(text: string): Map<string, Correction> {
  const file: unknown = JSON.parse(text);
  if (!isObject(file)) throw new Error("Corrections: the file must be an object of IDs");
  const twice = idTwice(text);
  if (twice !== undefined) throw new Error(`Correction of ${twice}: it is there twice`);
  return new Map(Object.entries(file).map(([id, value]) => [id, toCorrection(id, value)]));
}

/**
 * An ID that the file has twice. `JSON.parse` keeps only the last, so this looks in the text, which must
 * already have parsed.
 */
function idTwice(text: string) {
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
  return undefined;
}

function toCorrection(id: string, value: unknown): Correction {
  const wrong = (what: string) => new Error(`Correction of ${id}: ${what}`);
  if (!isId(id)) throw wrong("that isn't an ID of Overture's");
  if (!isObject(value)) throw wrong("it must be an object");
  for (const [field, held] of Object.entries(value)) {
    if (!Object.hasOwn(fields, field)) throw wrong(`unknown field "${field}"`);
    if (!fields[field as keyof Correction](held)) throw wrong(`"${field}" can't be that`);
  }
  if (!Object.hasOwn(value, "why")) throw wrong(`"why" is missing`);
  const read = { ...value } as Correction;
  if (read.website) read.website = webAddress(read.website)!;
  if (read.menu) read.menu = webAddress(read.menu)!;
  return read;
}

/**
 * The places as we want them, without those that must go. `unused` counts corrections of an ID that the
 * list doesn't have, such as "shown" for a place that the cleaner removed: that waits for the next list.
 */
export function applyCorrections(
  places: CleanPlace[],
  corrections: Map<string, Correction>,
): { places: CleanPlace[]; unused: number } {
  const used = new Set<string>();
  const corrected = places.flatMap((place) => {
    for (const { id } of [place, ...place.replaces]) if (corrections.has(id)) used.add(id);
    return correct(place, correctionFor(place, corrections)) ?? [];
  });
  return { places: corrected, unused: corrections.size - used.size };
}

/**
 * The correction of a place. Where it says nothing itself, what we said of the entries that it replaced
 * counts for it. If any of those had to go, so does the place.
 */
function correctionFor(
  { id, replaces }: CleanPlace,
  corrections: Map<string, Correction>,
): Correction | undefined {
  const own = corrections.get(id);
  const others = replaces.flatMap((old) => corrections.get(old.id) ?? []);
  if (others.length === 0) return own;
  const all: Correction = Object.assign({}, ...others, own);
  const mustGo = !own?.answer && others.some(({ answer }) => answer === "removed");
  return mustGo ? { ...all, answer: "removed" } : all;
}

/** Undefined when it has to go. */
function correct(place: CleanPlace, correction?: Correction): CleanPlace | undefined {
  if (!correction) return place;
  const { answer, name, website, menu } = correction;
  if (answer === "removed") return undefined;
  const corrected = { ...place };
  if (answer) {
    corrected.answer = answer;
    corrected.reason = "by-hand";
    // The same scores as the cleaner's rules give.
    corrected.sure = answer === "shown" ? Math.max(0.5, place.sure) : 0.4;
  }
  if (name) corrected.name = name.trim();
  if (website) corrected.website = website;
  if (menu) corrected.menu = menu;
  if (website === null) delete corrected.website;
  if (menu === null) delete corrected.menu;
  return corrected;
}
