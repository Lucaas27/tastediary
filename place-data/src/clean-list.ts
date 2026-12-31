import { foods, type Food, type Position } from "../../app/src/squares.ts";
import type { PublishedCountry } from "./countries.ts";
import { instagramPage, isSocial, webAddress } from "./links.ts";
import { kinds } from "./place.ts";
import { metresBetween } from "./same-place.ts";

// Reads what `place-cleaner/` made. It comes from another machine, so it is read as if a stranger wrote
// it: one wrong line refuses the whole list. An error says where, and never what was there, because the
// job's log is public.

/** An entry that a place replaced, and where it was. */
export type Old = Position & { id: string };

export type CleanPlace = Position & {
  id: string;
  name: string;
  kind: string;
  food?: Food;
  address: string;
  website?: string;
  menu?: string;
  instagram?: string;
  answer: "shown" | "search";
  reason: string;
  /** From 0 to 1. */
  sure: number;
  replaces: Old[];
};

export type CleanList = {
  country: string;
  /** Overture's. */
  release: string;
  made: string;
  commit: string;
  places: CleanPlace[];
};

/** Every `Reason` in `place-cleaner/src/types.ts`. */
const reasons = new Set([
  "fine",
  "good-evidence",
  "overture-closed",
  "website-closed",
  "left-register",
  "replaced-at-door",
  "closed-for-now",
  "maybe-closed",
  "one-weak-source",
  "low-score",
  "gone-from-overture",
  "not-food",
  "maybe-not-food",
  "maybe-home",
  "double",
  "maybe-double",
  "by-hand",
]);

/** Entries are joined within 100 m. This leaves room, and stays in the squares that a phone looks through. */
const furthestOld = 1000;
const longestText = 500;
const longestAge = 7 * 24 * 60 * 60 * 1000;

type Fields = Record<string, unknown>;
type Check = (value: unknown, all: Fields) => boolean;

/** An ID of Overture's. */
export const isId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(value);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.length <= longestText && !/\p{Cc}/u.test(value);
const isBetween = (value: unknown, least: number, most: number): value is number =>
  typeof value === "number" && value >= least && value <= most;
const isTime = (value: unknown) =>
  typeof value === "string" &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString() === value;
/** Whether anybody would see something, rather than only spaces of no width. */
export const isVisible = (text: string) => /[\p{L}\p{N}\p{S}\p{P}]/u.test(text);
/**
 * Ask this before `webAddress` or `instagramPage`. Node 24 crashes on some names of sites with other letters,
 * also when they are written with "%", and nothing can catch that.
 */
export const isPlainAddress = (value: unknown): value is string =>
  typeof value === "string" && /^https?:\/\/[a-z\d._-]+([/?#][\x21-\x7e]*)?$/i.test(value);
/** A link must come out as it went in. */
const isLink = (value: unknown) => isPlainAddress(value) && webAddress(value) === value;
const orNone =
  (check: Check): Check =>
  (value, all) =>
    value === undefined || check(value, all);

/** What each field of the description must be, apart from what the lines say. */
const inDescription = ({ code }: PublishedCountry): Record<string, Check> => ({
  format: (value) => value === 1,
  country: (value) => value === code,
  release: (value) => typeof value === "string" && /^\d{4}-\d\d-\d\d\.\d{1,3}$/.test(value),
  made: isTime,
  commit: isText,
});

/** What each field of a line must be. */
const inLine = ({ box }: PublishedCountry): Record<string, Check> => ({
  id: isId,
  name: (value) => isText(value) && isVisible(value),
  kind: (value) => typeof value === "string" && kinds.includes(value),
  food: orNone((value) => typeof value === "string" && Object.hasOwn(foods, value)),
  address: isText,
  longitude: (value) => isBetween(value, box.west, box.east),
  latitude: (value) => isBetween(value, box.south, box.north),
  website: orNone((value) => isLink(value) && !isSocial(value as string)),
  menu: orNone(isLink),
  instagram: orNone((value) => isPlainAddress(value) && instagramPage(value) === value),
  answer: (value) => value === "shown" || value === "search",
  reason: (value) => typeof value === "string" && reasons.has(value),
  sure: (value, { answer }) => (answer === "shown" ? isBetween(value, 0.5, 1) : value === 0.4),
  // After the position, which it is compared with.
  replaces: orNone(
    (value, place) =>
      Array.isArray(value) && value.every((old) => isOld(old, place as unknown as Position)),
  ),
});

function isOld(value: unknown, place: Position) {
  if (!isObject(value) || !isId(value.id)) return false;
  const { longitude, latitude } = value;
  if (typeof longitude !== "number" || typeof latitude !== "number") return false;
  return metresBetween({ longitude, latitude }, place) <= furthestOld;
}

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The object in this text, with every field checked. `where` starts each error. */
function readObject(text: string, checks: Record<string, Check>, where: string) {
  const value = parsed(text);
  if (!isObject(value)) throw new Error(`${where}: it isn't a JSON object`);
  for (const [field, check] of Object.entries(checks)) {
    if (!check(value[field], value)) throw new Error(`${where}: ${field}`);
  }
  return value;
}

/** Undefined when it isn't JSON. The error of `JSON.parse` would show some of the text. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Throws with what is wrong. `text` is the list, already opened. */
export function readCleanList(text: string, about: string, country: PublishedCountry): CleanList {
  const description = readObject(about, inDescription(country), "Description");
  const lines = text.split("\n");
  // Each line ends with one, so nothing comes after the last.
  if (lines.at(-1) === "") lines.pop();
  const checks = inLine(country);
  const places = lines.map((line, index) =>
    toPlace(readObject(line, checks, `Line ${index + 1}`) as unknown as CleanPlace),
  );
  checkCounts(description, places);
  checkIds(places);
  const { release, made, commit } = description as Omit<CleanList, "country" | "places">;
  return { country: country.code, release, made, commit, places };
}

/** Only the fields that we know. */
function toPlace(line: Omit<CleanPlace, "replaces"> & { replaces?: Old[] }): CleanPlace {
  const { id, name, kind, food, address, longitude, latitude } = line;
  const { website, menu, instagram, answer, reason, sure, replaces = [] } = line;
  return {
    id,
    name,
    kind,
    ...(food && { food }),
    address,
    longitude,
    latitude,
    ...(website && { website }),
    ...(menu && { menu }),
    ...(instagram && { instagram }),
    answer,
    reason,
    sure,
    replaces: replaces.map((old) => ({
      id: old.id,
      longitude: old.longitude,
      latitude: old.latitude,
    })),
  };
}

/** A list that was cut off halfway has fewer lines than its description says. */
function checkCounts({ places: said, answers }: Fields, places: CleanPlace[]) {
  if (said !== places.length) throw new Error("Description: places");
  for (const wanted of ["shown", "search"] as const) {
    const count = places.filter(({ answer }) => answer === wanted).length;
    if (!isObject(answers) || answers[wanted] !== count) {
      throw new Error(`Description: answers.${wanted}`);
    }
  }
}

/** No ID is there twice, and none that was replaced is still a place. */
function checkIds(places: CleanPlace[]) {
  const ids = new Set<string>();
  for (const [index, { id }] of places.entries()) {
    if (ids.has(id)) throw new Error(`Line ${index + 1}: id, which is there twice`);
    ids.add(id);
  }
  const replaced = new Set<string>();
  for (const [index, { replaces }] of places.entries()) {
    const wrong = (what: string) =>
      new Error(`Line ${index + 1}: replaces, with an ID that ${what}`);
    for (const { id } of replaces) {
      if (ids.has(id)) throw wrong("is also a place");
      if (replaced.has(id)) throw wrong("is there twice");
      replaced.add(id);
    }
  }
}

/** Why a list made then can't be used now, in words, or undefined. */
export function tooOld(made: string, now: Date): string | undefined {
  const age = now.getTime() - Date.parse(made);
  if (Number.isNaN(age)) return "What says when the list was made isn't a time.";
  if (age < 0) return "The list was made in the future.";
  if (age > longestAge) return "The list was made more than seven days ago.";
  return undefined;
}
