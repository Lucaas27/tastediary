import { placesAddress } from "./server";
import { Paths } from "expo-file-system";
import { deleteDatabaseSync, openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
import { useSyncExternalStore } from "react";
import { correctKinds, mustWait, squaresUnsure } from "./correct-kinds";
import { readKind } from "./exact-kind";
import type { Kind, PlaceInfo } from "./places";
import { readSetting, saveSetting } from "./settings";
import { squaresAround, type PlaceRow, type Position, type SquareFile } from "./squares";
import { noticeTooOld, saysVersion } from "./version";

// The UK's food and drink places, copied to the phone a few map squares at a time and
// searched here, so it works on poor signal and nobody's searches reach the server.
//
// A screen calls `savePlacesAround` when it knows where to look, and `searchUkPlaces` as
// often as it likes, before, during and after.

/** A place ready to be saved, and how far it is from where you searched. */
export type UkPlace = PlaceInfo & { overtureId: string; position: Position; metresAway: number };

const server = `${placesAddress}/places`;
const day = 24 * 60 * 60 * 1000;
/** Enough for a dozen towns, at most a few dozen megabytes. */
const squaresKept = 100;

// Kept apart from the visits. Nothing here is precious: it can all be downloaded again, so a
// new layout starts from empty instead of needing migrations.
//
// The squares show roughly where someone has been, so they live in the cache folder, which
// never goes into a backup, and only their order of use is kept, not the time.
const layout = 2;
const copyName = "uk-places.db";
const db = openCopy();

/** One that can't be opened is thrown away for a new one, or it would stop the app at each start. */
function openCopy() {
  try {
    return openAndPrepare(copyName);
  } catch (error) {
    console.error(error);
  }
  try {
    deleteDatabaseSync(copyName, Paths.cache.uri);
    return openAndPrepare(copyName);
  } catch (error) {
    console.error(error);
    // Lasts until the app closes, which still finds places.
    return openAndPrepare(":memory:");
  }
}

function openAndPrepare(name: string) {
  const opened = openDatabaseSync(name, undefined, Paths.cache.uri);
  try {
    prepare(opened);
    return opened;
  } catch (error) {
    // An open one can't be deleted.
    opened.closeSync();
    throw error;
  }
}

function prepare(opened: SQLiteDatabase) {
  const [found] = opened.getAllSync<{ user_version: number }>("PRAGMA user_version");
  if (found?.user_version === layout) return;
  if (found?.user_version === 1) {
    // The same tables, but maybe squares from before places had links. It asks at once whether there
    // are newer ones, instead of up to a day later. The old ones stay until those arrive.
    opened.execSync(`DELETE FROM current; PRAGMA user_version = ${layout};`);
    return;
  }
  opened.execSync(`
    DROP TABLE IF EXISTS squares;
    DROP TABLE IF EXISTS current;
    CREATE TABLE squares (
      name TEXT PRIMARY KEY NOT NULL,
      version TEXT NOT NULL,
      places TEXT NOT NULL,
      last_used INTEGER NOT NULL
    );
    CREATE TABLE current (
      only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
      version TEXT NOT NULL,
      checked_at INTEGER NOT NULL
    );
    PRAGMA user_version = ${layout};`);
}

class NoSignal extends Error {}

const onTheirWay = new Map<string, Promise<unknown>>();

/** The map moves on before a download ends, and most of the squares it then needs are the same. */
function download(path: string) {
  const already = onTheirWay.get(path);
  if (already) return already;
  const asked = ask(path).finally(() => onTheirWay.delete(path));
  onTheirWay.set(path, asked);
  return asked;
}

/** Throws unless the answer is JSON from our server. A café's Wi-Fi sign-in page isn't. */
async function ask(path: string): Promise<unknown> {
  const response = await fetch(`${server}/${path}`, {
    signal: AbortSignal.timeout(20_000),
    headers: saysVersion(),
  }).catch(() => {
    throw new NoSignal();
  });
  noticeTooOld(response);
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  return response.json();
}

/**
 * Asks at most once a day, and again at the next search after a try that failed. Without signal, the
 * version we last heard of will do.
 */
async function currentVersion(): Promise<{ version?: string; noSignal?: boolean }> {
  const [known] = db.getAllSync<{ version: string; checked_at: number }>("SELECT * FROM current");
  if (known && Math.abs(Date.now() - known.checked_at) < day) return known;
  try {
    const { version } = (await download("current")) as { version?: unknown };
    if (typeof version !== "string") return { version: known?.version };
    db.runSync("INSERT OR REPLACE INTO current (only_row, version, checked_at) VALUES (1, ?, ?)", [
      version,
      Date.now(),
    ]);
    return { version };
  } catch (error) {
    return { version: known?.version, noSignal: error instanceof NoSignal };
  }
}

/** Higher than any square's so far. */
const newest = "(SELECT coalesce(max(last_used), 0) + 1 FROM squares)";

/** Says whether it came, or failed for want of a signal. */
async function saveSquare(name: string, version: string) {
  try {
    const file = (await download(`${version}/${name}`)) as Partial<SquareFile>;
    if (!Array.isArray(file.places)) return { isSaved: false, noSignal: false };
    db.runSync(
      `INSERT OR REPLACE INTO squares (name, version, places, last_used) VALUES (?, ?, ?, ${newest})`,
      [name, version, JSON.stringify(file.places)],
    );
    opened.delete(name);
    joined.set(name, joinedIn(file.places));
    correct(file.places);
    return { isSaved: true, noSignal: false };
  } catch (error) {
    // The copy from before, if there is one, stays.
    return { isSaved: false, noSignal: error instanceof NoSignal };
  }
}

/** The search goes on without it, such as when the diary couldn't be opened. */
function correct(rows: PlaceRow[]) {
  try {
    correctKinds(rows);
  } catch (error) {
    console.error(error);
  }
}

let correcting = false;
/**
 * Once after the update, corrects saved places by the squares that were here already. One square at a
 * time, because reading a city's takes a moment.
 */
export async function correctByOldSquares() {
  if (correcting || readSetting("kinds-corrected") || mustWait()) return;
  correcting = true;
  try {
    for (const name of squaresUnsure()) {
      const [saved] = db.getAllSync<{ places: string }>(
        "SELECT places FROM squares WHERE name = ?",
        [name],
      );
      if (!saved) continue;
      correct(JSON.parse(saved.places) as PlaceRow[]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    saveSetting("kinds-corrected", "yes");
  } catch (error) {
    console.error(error);
  } finally {
    correcting = false;
  }
}

/**
 * Downloads the squares around a position that the phone doesn't have, or has an old copy of.
 * Never throws. `missing` is how many it still has no copy of at all: 0 means a search covers
 * everything nearby, and 9 means there is nothing to search yet. `noSignal` is whether that was
 * because our server couldn't be reached at all.
 */
export async function savePlacesAround(
  position: Position,
): Promise<{ missing: number; noSignal: boolean }> {
  const names = squaresAround(position);
  const { version, noSignal = false } = await currentVersion();
  const failures = [noSignal];
  if (version) {
    const saved = versionsOf(names);
    const wanted = names.filter((name) => saved.get(name) !== version);
    const tried = await Promise.all(wanted.map((name) => saveSquare(name, version)));
    failures.push(...tried.map((one) => one.noSignal));
    if (tried.some(({ isSaved }) => isSaved)) sayArrived();
  }
  db.runSync(`UPDATE squares SET last_used = ${newest} WHERE name IN (${marks(names)})`, names);
  db.runSync(
    `DELETE FROM squares WHERE name NOT IN
     (SELECT name FROM squares ORDER BY last_used DESC, rowid DESC LIMIT ${squaresKept})`,
  );
  const missing = names.length - versionsOf(names).size;
  return { missing, noSignal: missing > 0 && failures.includes(true) };
}

let arrivals = 0;
const waiting = new Set<() => void>();
function sayArrived() {
  arrivals++;
  for (const hear of waiting) hear();
}
const listen = (hear: () => void) => {
  waiting.add(hear);
  return () => void waiting.delete(hear);
};

/** Another number each time that squares have come to the phone, for a screen to read them again. */
export const useArrivals = () => useSyncExternalStore(listen, arrivalsNow);
/** The same outside a screen. */
export function arrivalsNow() {
  return arrivals;
}

const marks = (values: unknown[]) => values.map(() => "?").join(", ");

const versionsOf = (names: string[]) =>
  new Map(
    db
      .getAllSync<{ name: string; version: string }>(
        `SELECT name, version FROM squares WHERE name IN (${marks(names)})`,
        names,
      )
      .map(({ name, version }) => [name, version]),
  );

type Searchable = { name: string; words: string[]; addressWords: string[] };
type Opened = Searchable & { row: PlaceRow };

/** The squares of the last search, ready to search again on the next key press. */
let opened = new Map<string, Opened[]>();

function openSquares(names: string[]) {
  const missing = names.filter((name) => !opened.has(name));
  const rows =
    missing.length === 0
      ? []
      : db.getAllSync<{ name: string; places: string }>(
          `SELECT name, places FROM squares WHERE name IN (${marks(missing)})`,
          missing,
        );
  const read = new Map(rows.map(({ name, places }) => [name, places]));
  const next = new Map<string, Opened[]>();
  for (const name of names) {
    const saved = read.get(name);
    const places = opened.get(name) ?? (saved && (JSON.parse(saved) as PlaceRow[]).map(open));
    if (places) next.set(name, places);
  }
  opened = next;
  return withoutReplaced([...next.values()].flat(), ({ row }) => row);
}

/** The IDs of the entries that a place replaced. Anything that makes no sense there is ignored. */
export function replacedIn(row: PlaceRow): string[] {
  const replaced: unknown = row[10];
  if (!Array.isArray(replaced)) return [];
  return replaced.flatMap((one: unknown) => {
    const id: unknown = Array.isArray(one) ? one[0] : undefined;
    return typeof id === "string" && id ? [id] : [];
  });
}

/**
 * Two squares side by side can be from different months. Then one may still have an entry that a place in
 * the other replaced. Two that say so of each other both stay, or neither would show.
 */
function withoutReplaced<One>(all: One[], rowOf: (one: One) => PlaceRow) {
  const newIds = new Map<string, string>();
  for (const one of all) {
    const row = rowOf(one);
    for (const old of replacedIn(row)) newIds.set(old, row[0]);
  }
  if (newIds.size === 0) return all;
  return all.filter((one) => {
    const [id] = rowOf(one);
    const newId = newIds.get(id);
    return newId === undefined || newIds.get(newId) === id;
  });
}

/**
 * Every place in the squares around a position, for matching what someone said. It downloads what is
 * missing first, but waits no longer than `patience`. `isAll` is false when a square is still missing.
 */
export async function allPlacesAround(position: Position, patience: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    savePlacesAround(position),
    new Promise((resolve) => {
      timer = setTimeout(resolve, patience);
    }),
  ]);
  clearTimeout(timer);
  const names = squaresAround(position);
  // Not `openSquares`: tidying thousands of names for a search is slow, and nobody searches here yet.
  const saved = db.getAllSync<{ places: string }>(
    `SELECT places FROM squares WHERE name IN (${marks(names)})`,
    names,
  );
  return {
    rows: withoutReplaced(
      saved.flatMap(({ places }) => JSON.parse(places) as PlaceRow[]),
      (row) => row,
    ),
    isAll: saved.length === names.length,
  };
}

const open = (row: PlaceRow): Opened => ({ row, ...searchable(row[1], row[3]) });

/** Made once for each name in a long list, because tidying the words is the slow part. */
export function searchable(text: string, address: string): Searchable {
  const name = plain(text);
  return { name, words: name.split(" "), addressWords: plain(address).split(" ") };
}

/** "The Café & Bar" and "cafe and bar" are the same to someone typing. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the (?=.)/, "");

const shortened: Record<string, string> = {
  street: "st",
  road: "rd",
  lane: "ln",
  avenue: "ave",
  drive: "dr",
  square: "sq",
  place: "pl",
};

/**
 * The name with the number and street, the same for a place that the files list twice: "12-14 Mill St"
 * and "12-14 Mill Street". Undefined without a number in a street, because branches of a chain can share
 * all the rest. "Unit 1" is in every retail park.
 */
export function doorOf({ name, address = "" }: Pick<PlaceInfo, "name" | "address">) {
  const door = address
    .split(",")
    .map(plain)
    .find((part) => /^\d+[a-z]?( \d+[a-z]?)? \p{L}{2}/u.test(part));
  if (!door) return undefined;
  const words = door.split(" ").map((word) => shortened[word] ?? word);
  return `${plain(name)}/${words.join(" ")}`;
}

/** From 0, not a match, to 1, the exact name. */
function nameMatch({ name, words, addressWords }: Searchable, wanted: string) {
  if (name === wanted) return 1;
  if (name.startsWith(wanted)) return 0.9;
  const typed = wanted.split(" ");
  const inName = typed.filter((start) => words.some((word) => word.startsWith(start)));
  if (inName.length === typed.length) return 0.75;
  // "costa deansgate"
  const inAddress = (start: string) => addressWords.some((word) => word.startsWith(start));
  if (inName.length > 0 && typed.every((start) => inName.includes(start) || inAddress(start))) {
    return 0.7;
  }
  // "mcdonalds" for "Mc Donald's"
  return name.replaceAll(" ", "").includes(wanted.replaceAll(" ", "")) ? 0.5 : 0;
}

/** Whether typing this finds a place on your own lists, judged as the search judges real ones. */
export const finds = (text: string, { name, address = "" }: { name: string; address?: string }) =>
  finder(text)(searchable(name, address)) > 0;

/** How well each name matches what was typed, from 0 to 1. */
export function finder(text: string) {
  const wanted = plain(text);
  return (one: Searchable) => nameMatch(one, wanted);
}

/** Close enough over a few kilometres, and much quicker than the exact sum. */
export function metresBetween(a: Position, b: Position) {
  const metresPerDegree = 111_195;
  const squeeze = Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(
    (a.latitude - b.latitude) * metresPerDegree,
    (a.longitude - b.longitude) * metresPerDegree * squeeze,
  );
}

/**
 * Whether a place may be put forward unasked. Less sure ones are too often closed, or not places at all:
 * those are only found by their name.
 */
export const isShown = (row: PlaceRow) => row[6] >= 0.5;

type Match = { place: UkPlace; match: number; isShown: boolean; rank: number };

/** The name counts most, then the distance, then how sure we are that the place exists. */
function matchesAround(wanted: string, near: Position): Match[] {
  const matches: Match[] = [];
  for (const candidate of openSquares(squaresAround(near))) {
    const match = wanted ? nameMatch(candidate, wanted) : 0;
    if (wanted && match === 0) continue;
    const place = placeOf(candidate.row, near);
    matches.push({
      place,
      match,
      isShown: isShown(candidate.row),
      rank: match * 2 + 1 / (1 + place.metresAway / 1000) + candidate.row[6] * 0.4,
    });
  }
  return matches.sort((a, b) => b.rank - a.rank);
}

/**
 * The first few. Among names that fit equally well, the shown ones come first, and each group of those
 * keeps the spots that it has in the list.
 */
function shownFirst(sorted: Match[], limit: number) {
  const groups = new Map<number, Match[]>();
  for (const isTurn of [true, false]) {
    for (const one of sorted) {
      if (one.isShown !== isTurn) continue;
      const group = groups.get(one.match);
      if (group) group.push(one);
      else groups.set(one.match, [one]);
    }
  }
  return sorted.slice(0, limit).map(({ match }) => groups.get(match)!.shift()!);
}

/**
 * Searches the copies on the phone around a position, best first. Without any text, it suggests what's
 * nearby, and leaves out what isn't shown.
 */
export function searchUkPlaces(text: string, near: Position, limit = 20): UkPlace[] {
  const wanted = plain(text);
  const matches = matchesAround(wanted, near);
  const found = wanted ? matches : matches.filter((one) => one.isShown);
  return shownFirst(found, limit).map(({ place }) => place);
}

/** The places that someone could name aloud around a position: also those that aren't suggested. */
export const ukPlacesToSay = (near: Position, limit: number): UkPlace[] =>
  matchesAround("", near)
    .slice(0, limit)
    .map(({ place }) => place);

/**
 * Every place on the phone within so many metres, or only the shown ones, the nearest first.
 * `searchUkPlaces` won't do for that: there, a well-known place further away can come before the one they
 * are at.
 */
export const ukPlacesNear = (here: Position, metres: number, onlyShown = false): UkPlace[] =>
  openSquares(squaresAround(here))
    .filter(({ row }) => !onlyShown || isShown(row))
    .map(({ row }) => placeOf(row, here))
    .filter(({ metresAway }) => metresAway <= metres)
    .sort((a, b) => a.metresAway - b.metresAway);

/**
 * The one place on the phone that a maps app must mean, by its name and where it put the pin. Maps
 * differ by a few metres, and one may say "Dishoom" where another says "Dishoom Covent Garden".
 * Undefined when none fits or more than one does: then a person has to choose.
 *
 * With an `address`, the pin is only the middle of its postcode. Then it looks further, and the
 * number in the street says which one it is.
 */
export function sharedNamed(name: string, pin: Position, address?: string) {
  const wanted = plain(name);
  if (!wanted) return undefined;
  const near = openSquares(squaresAround(pin))
    .map((one) => ({ name: one.name, place: placeOf(one.row, pin) }))
    .filter(({ place }) => place.metresAway <= (address ? 500 : 200));
  const numbers = numbersIn(address);
  const isThere = ({ place }: (typeof near)[number]) => {
    const its = numbersIn(place.address);
    return its.length > 0 && its.every((number) => numbers.includes(number));
  };
  const named = near.filter((one) => one.name === wanted);
  const same = named.length > 1 && named.some(isThere) ? named.filter(isThere) : named;
  const alike = near.filter(
    (one) =>
      (address ? isThere(one) : one.place.metresAway <= 75) &&
      one.name !== "" &&
      (`${wanted} `.startsWith(`${one.name} `) || `${one.name} `.startsWith(`${wanted} `)),
  );
  const [found, another] = same.length > 0 ? same : alike;
  if (!found || another) return undefined;
  const { metresAway: _, ...place } = found.place;
  return place;
}

const numbersIn = (address = ""): string[] => address.match(/\d+/g) ?? [];

/** West, south, east and north. */
export type Bounds = [west: number, south: number, east: number, north: number];

/**
 * The places on the phone inside these bounds, the surest first. It looks no further than the
 * squares around the middle, which is more than a screen when names are readable.
 *
 * Leaves out other kinds before counting to the limit, or a city's bakeries would lose their room to
 * its restaurants.
 */
export function ukPlacesWithin(
  [west, south, east, north]: Bounds,
  kind?: Kind,
  limit = 300,
): UkPlace[] {
  const middle = { longitude: (west + east) / 2, latitude: (south + north) / 2 };
  return openSquares(squaresAround(middle))
    .filter(({ row }) => {
      const [, , , , longitude, latitude] = row;
      const isInside =
        longitude >= west && longitude <= east && latitude >= south && latitude <= north;
      const isWanted = kind === undefined || kindOf(row) === kind;
      return isInside && isWanted && isShown(row);
    })
    .sort((a, b) => b.row[6] - a.row[6])
    .slice(0, limit)
    .map(({ row }) => placeOf(row, middle));
}

/** A real place that was opened from somewhere else than a search or a map, until the app closes. */
let lastOpened: UkPlace | undefined;
export function noteOpened({ overtureId, position, ...place }: PlaceInfo) {
  if (overtureId && position) lastOpened = { ...place, overtureId, position, metresAway: 0 };
}

/** A place from the area last searched or shown on a map, or the one that was just opened. */
export function recentUkPlace(id: string): UkPlace | undefined {
  if (lastOpened?.overtureId === id) return lastOpened;
  const place = [...opened.values()].flat().find(({ row }) => row[0] === id);
  return place && placeOf(place.row, { longitude: place.row[4], latitude: place.row[5] });
}

type OnPhone = Pick<PlaceInfo, "overtureId" | "position">;

/**
 * The row of a saved place, or of the one that replaced it, from the squares around it that are on the
 * phone. It downloads nothing, so our server never hears that someone opened a place.
 */
export function rowOnPhone({ overtureId, position }: OnPhone): PlaceRow | undefined {
  if (!overtureId || !position) return undefined;
  const names = squaresAround(position);
  // SQLite finds the right square, because reading all nine of a city's takes a moment.
  const saved = db.getAllSync<{ places: string }>(
    `SELECT places FROM squares WHERE name IN (${marks(names)}) AND instr(places, ?) > 0`,
    [...names, JSON.stringify(overtureId)],
  );
  const rows = saved.flatMap(({ places }) => JSON.parse(places) as PlaceRow[]);
  return (
    rows.find(([id]) => id === overtureId) ??
    rows.find((row) => replacedIn(row).includes(overtureId))
  );
}

/** For each ID of a place that replaced others, all of its IDs, the new one first. */
type JoinedIds = Map<string, string[]>;
/** That of each square, read once, because many screens ask about hundreds of places at a time. */
const joined = new Map<string, JoinedIds>();

function joinedIn(rows: PlaceRow[]): JoinedIds {
  const found: JoinedIds = new Map();
  for (const row of rows) {
    const oldIds = replacedIn(row);
    if (oldIds.length === 0) continue;
    const ids = [row[0], ...oldIds];
    for (const id of ids) found.set(id, [...(found.get(id) ?? []), ...ids]);
  }
  return found;
}

/** Those squares that the app had when it opened. Few have such a place, and only those are read whole. */
function readJoined(names: string[]) {
  const missing = names.filter((name) => !joined.has(name));
  if (missing.length === 0) return;
  for (const name of missing) joined.set(name, new Map());
  const saved = db.getAllSync<{ name: string; places: string }>(
    // Only what a place replaced is a list in a list in a row. In a name, a quotation mark has a \ before it.
    `SELECT name, places FROM squares WHERE name IN (${marks(missing)}) AND instr(places, ',[["') > 0`,
    missing,
  );
  for (const { name, places } of saved) {
    joined.set(name, joinedIn(JSON.parse(places) as PlaceRow[]));
  }
}

/** Every ID that a real place has in the squares on this phone, its own first. None for one without an ID. */
export function idsOnPhone({ overtureId, position }: OnPhone): string[] {
  if (!overtureId) return [];
  if (!position) return [overtureId];
  const names = squaresAround(position);
  readJoined(names);
  return [
    ...new Set([overtureId, ...names.flatMap((name) => joined.get(name)?.get(overtureId) ?? [])]),
  ];
}

/**
 * A place that didn't come from the place files, with its other IDs, so that `samePlace` and `findSaved`
 * know it. Those from our server, a link or a plan have only the ID that someone saved.
 */
export function withOtherIds<One extends PlaceInfo>(place: One): One {
  const others = idsOnPhone(place).filter((id) => id !== place.overtureId);
  if (others.every((id) => place.replaces?.includes(id))) return place;
  return { ...place, replaces: [...new Set([...(place.replaces ?? []), ...others])] };
}

export function placeOf(row: PlaceRow, near: Position): UkPlace {
  const [overtureId, name, , address, longitude, latitude] = row;
  const position = { longitude, latitude };
  const replaces = replacedIn(row);
  return {
    overtureId,
    name,
    kind: kindOf(row),
    address: address || undefined,
    position,
    metresAway: metresBetween(near, position),
    ...(replaces.length > 0 && { replaces }),
  };
}

/** A kind added after this version of the app shouldn't break it. */
const kindOf = ([, , kind, , , , , , exactKind]: PlaceRow): Kind =>
  readKind({ kind, exactKind }) ?? "Restaurant";
