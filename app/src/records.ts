import { type DishRating, type Rating, ratingOf, ratings } from "./dish-ratings";
import { db, fromLists, mostLists, toLists } from "./db";
import { isExact, isLater, readKind, written } from "./exact-kind";
import { plainName } from "./names";
import { maxPhotos } from "./photos";
import {
  type Best,
  type Joins,
  type Kind,
  readDishRatings,
  type SharedWith,
  toBests,
  toJoins,
  toSharedWith,
} from "./places";
import { isWebLink } from "./web-link";

// How places and visits are written outside this phone's database, in accounts. Those live for years, so never change what these fields mean. Only add to them.
export type SavedPlace = {
  id: string;
  name: string;
  /** One that every version of the app knows. `readKind` in exact-kind.ts says which it really is. */
  kind: Kind;
  /**
   * Missing while nobody knows for sure: an older app and older place files say "Bakery" of a sweet shop.
   */
  exactKind?: Kind;
  overtureId?: string;
  address?: string;
  position?: { longitude: number; latitude: number };
  createdAt: string;
};
/** Someone else's place, with the kind that this phone shows. */
export type SharedPlace = Omit<SavedPlace, "id" | "createdAt" | "exactKind">;
export type SavedVisit = {
  id: string;
  placeId: string;
  visitedOn: string;
  score: number;
  pricePence?: number;
  note?: string;
  /** Whether people in its lists may read the note. Missing means no. */
  noteShared?: boolean;
  dishes: string[];
  /**
   * How the dishes were, for their owner and those tagged in the meal. One for a dish that isn't on the visit any more means
   * nothing: an older app took the dish off. Missing from what an older app saved. This one always
   * says so, even when there are none, because the server keeps what isn't mentioned.
   */
  dishRatings?: DishRating[];
  people: string[];
  /** Who sees it because they were there. Missing means nobody does. */
  sharedWith?: SharedWith[];
  /** The meal of someone else's that it is part of. Missing means none. */
  joins?: Joins;
  /**
   * Where its place comes among those with the same dish. Missing means nothing was said. The people this
   * person finds their best with get the order, and never this.
   */
  bests?: Best[];
  photos: string[];
  /** The IDs of the lists it is in. Missing from what was saved before there were any: in none. */
  lists?: string[];
  createdAt: string;
};
export type SavedWant = {
  placeId: string;
  note?: string;
  /** The web page where they saw it. Only its owner ever gets it. */
  link?: string;
  lists?: string[];
  createdAt: string;
};

/** How a visit or a place to try is written in an account, with its place inside. */
export type VisitBody = Omit<SavedVisit, "id" | "placeId"> & { place: SavedPlace };
export type WantBody = Omit<SavedWant, "placeId"> & { place: SavedPlace };

// Every field this version knows. The types make sure that a new one is added here too.
const knownInPlace: Record<keyof SavedPlace, true> = {
  id: true,
  name: true,
  kind: true,
  exactKind: true,
  overtureId: true,
  address: true,
  position: true,
  createdAt: true,
};
const knownInBoth = { place: true, note: true, lists: true, createdAt: true } as const;
const knownInWant: Record<keyof WantBody, true> = { ...knownInBoth, link: true };
const knownInVisit: Record<keyof VisitBody | "wouldGoBack", true> = {
  ...knownInBoth,
  visitedOn: true,
  score: true,
  // No longer asked, and the answers are deleted. Known only so that one that still comes in is passed
  // over, not kept as a newer version's.
  wouldGoBack: true,
  pricePence: true,
  noteShared: true,
  dishes: true,
  dishRatings: true,
  people: true,
  sharedWith: true,
  joins: true,
  bests: true,
  photos: true,
};

const without = (body: object, known: object) =>
  Object.fromEntries(Object.entries(body).filter(([field]) => !(field in known)));

/**
 * What a newer version of the app said that this one doesn't know, as its row holds it. A change
 * here sends everything again, and without this it would erase that for every phone. The server's
 * limit for the whole body also limits this.
 */
export const unknownIn = (kind: "visit" | "want", body: { place: object }) =>
  JSON.stringify({
    ...without(body, kind === "visit" ? knownInVisit : knownInWant),
    place: { ...without(body.place, knownInPlace), ...laterKind(body.place) },
  });
/** One that only a newer version knows is passed on too, until someone here chooses another. */
const laterKind = ({ exactKind }: { exactKind?: unknown }) =>
  isLater(exactKind) ? { exactKind } : {};

/** Puts that back. What this version knows wins, wherever it says something. */
export function withUnknown<Body extends VisitBody | WantBody>(body: Body, column: string): Body {
  const unknown = JSON.parse(column) as { place?: object };
  return {
    ...unknown,
    ...said(body),
    place: { ...unknown.place, ...said(body.place) },
  };
}
const said = <T extends object>(fields: T) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as T;

/** Everything on this phone, as it is written in an account. */
export function readRecords() {
  const inOrder = (table: string, column: string) => {
    const found = new Map<string, string[]>();
    for (const row of db.getAllSync<{ visit_id: string; value: string }>(
      `SELECT visit_id, ${column} AS value FROM ${table} ORDER BY position`,
    )) {
      found.set(row.visit_id, [...(found.get(row.visit_id) ?? []), row.value]);
    }
    return (id: string) => found.get(id) ?? [];
  };
  const dishes = inOrder("dishes", "name");
  const dishRatings = readDishRatings();
  const people = inOrder("companions", "name");
  const photos = inOrder("photos", "file");
  return {
    places: db
      .getAllSync<{
        id: string;
        name: string;
        kind: Kind;
        kind_checked: number;
        overture_id: string | null;
        address: string | null;
        longitude: number | null;
        latitude: number | null;
        created_at: string;
      }>("SELECT * FROM places ORDER BY rowid")
      .map((row): SavedPlace => ({
        id: row.id,
        name: row.name,
        ...written(row.kind),
        // Said for sure, "Bakery" would stop every phone from finding out that it is a sweet shop.
        exactKind: row.kind_checked === 1 ? row.kind : undefined,
        overtureId: row.overture_id ?? undefined,
        address: row.address ?? undefined,
        position:
          row.longitude === null || row.latitude === null
            ? undefined
            : { longitude: row.longitude, latitude: row.latitude },
        createdAt: row.created_at,
      })),
    visits: db
      .getAllSync<{
        id: string;
        place_id: string;
        visited_on: string;
        score: number;
        price_pence: number | null;
        note: string | null;
        note_shared: number;
        shared_with: string;
        joins: string | null;
        bests: string;
        lists: string;
        created_at: string;
      }>("SELECT * FROM visits ORDER BY rowid")
      .map((row): SavedVisit => ({
        id: row.id,
        placeId: row.place_id,
        visitedOn: row.visited_on,
        score: row.score,
        pricePence: row.price_pence ?? undefined,
        note: row.note ?? undefined,
        noteShared: row.note_shared === 1 || undefined,
        dishes: dishes(row.id),
        dishRatings: dishRatings(row.id),
        people: people(row.id),
        sharedWith: toSharedWith(row.shared_with),
        joins: toJoins(row.joins),
        bests: toBests(row.bests),
        photos: photos(row.id),
        lists: toLists(row.lists),
        createdAt: row.created_at,
      })),
    wants: db
      .getAllSync<{
        place_id: string;
        note: string | null;
        link: string | null;
        lists: string;
        created_at: string;
      }>("SELECT * FROM wants ORDER BY rowid")
      .map((row): SavedWant => ({
        placeId: row.place_id,
        note: row.note ?? undefined,
        link: row.link ?? undefined,
        lists: toLists(row.lists),
        createdAt: row.created_at,
      })),
  };
}

/**
 * Finds places on this phone that match saved ones. The same place may have another ID here, if it
 * was typed in again. It reads every place once, so get another after any of them has gone.
 */
export function placeFinder() {
  // Matched as `samePlace` does, without going through thousands of places for each visit.
  const ids = new Set<string>();
  const byOvertureId = new Map<string, string>();
  const byName = new Map<string, string>();
  const know = (id: string, name: string, overtureId?: string | null) => {
    ids.add(id);
    const [known, key] = overtureId ? [byOvertureId, overtureId] : [byName, plainName(name)];
    if (!known.has(key)) known.set(key, id);
  };
  for (const { id, name, overture_id } of db.getAllSync<{
    id: string;
    name: string;
    overture_id: string | null;
  }>("SELECT id, name, overture_id FROM places")) {
    know(id, name, overture_id);
  }
  const find = ({ id, name, overtureId }: SavedPlace) => {
    if (ids.has(id)) return id;
    return overtureId ? byOvertureId.get(overtureId) : byName.get(plainName(name));
  };
  /** `changedAt` is when whatever names this place was last changed. */
  const findOrAdd = (place: SavedPlace, changedAt: number) => {
    const { longitude = null, latitude = null } = place.position ?? {};
    const id = find(place);
    if (id) {
      // Somewhere saved with only a name gets its pin.
      db.runSync(
        "UPDATE places SET longitude = ?, latitude = ? WHERE id = ? AND longitude IS NULL",
        [longitude, latitude, id],
      );
      takeKind(id, place, changedAt);
      return id;
    }
    db.runSync(
      `INSERT INTO places (id, name, kind, kind_checked, overture_id, address, longitude,
         latitude, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        place.id,
        place.name,
        readKind(place)!,
        Number(isExact(place)),
        place.overtureId ?? null,
        place.address ?? null,
        longitude,
        latitude,
        place.createdAt,
      ],
    );
    know(place.id, place.name, place.overtureId);
    return place.id;
  };
  return { find, findOrAdd };
}

/**
 * Gives a place here the kind that a visit or a want from the account says, which was changed at that
 * time. The last thing changed there knows best, in any order. Two exceptions, because an older app says
 * "Bakery" of a sweet shop: that doesn't undo one we are sure of, and becoming sure needs no later change.
 */
function takeKind(id: string, place: SavedPlace, changedAt: number) {
  const [mine] = db.getAllSync<{ kind: Kind; kind_checked: number; latest: number }>(
    `SELECT kind, kind_checked, (SELECT coalesce(max(changed_at), 0)
       FROM (SELECT changed_at FROM visits WHERE place_id = ?1
         UNION ALL SELECT changed_at FROM wants WHERE place_id = ?1)) AS latest
     FROM places WHERE id = ?1`,
    [id],
  );
  if (!mine) return;
  const isSure = isExact(place);
  const wasSure = mine.kind_checked === 1;
  const isSameToOlder = written(mine.kind).kind === place.kind;
  if (isSameToOlder && wasSure && !isSure && !isLater(place.exactKind)) return;
  const isNews = isSameToOlder && isSure && !wasSure;
  if (changedAt < mine.latest && !isNews) return;
  db.runSync("UPDATE places SET kind = ?, kind_checked = ? WHERE id = ?", [
    readKind(place)!,
    Number(isSure),
    id,
  ]);
}

/** Writes a visit and everything in it. */
export function insertRecord(
  visit: Omit<SavedVisit, "placeId">,
  placeId: string,
  changedAt: number,
  unknown: string,
) {
  db.runSync(
    `INSERT INTO visits
       (id, place_id, visited_on, score, price_pence, note, note_shared, shared_with, joins, bests, lists,
        created_at, changed_at, unknown)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      visit.id,
      placeId,
      visit.visitedOn,
      visit.score,
      visit.pricePence ?? null,
      visit.note ?? null,
      Number(visit.noteShared ?? false),
      JSON.stringify(visit.sharedWith ?? []),
      visit.joins ? JSON.stringify(visit.joins) : null,
      JSON.stringify(visit.bests ?? []),
      fromLists(visit.lists),
      visit.createdAt,
      changedAt,
      unknown,
    ],
  );
  visit.dishes.forEach((name, position) =>
    db.runSync("INSERT INTO dishes (visit_id, position, name, rating) VALUES (?, ?, ?, ?)", [
      visit.id,
      position,
      name,
      ratingOf(visit.dishRatings ?? [], name) ?? null,
    ]),
  );
  const extras = { companions: visit.people, photos: visit.photos };
  for (const [table, values] of Object.entries(extras)) {
    const column = table === "photos" ? "file" : "name";
    values.forEach((value, position) =>
      db.runSync(`INSERT INTO ${table} (visit_id, position, ${column}) VALUES (?, ?, ?)`, [
        visit.id,
        position,
        value,
      ]),
    );
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const isListOf = <T>(value: unknown, isOne: (item: unknown) => item is T): value is T[] =>
  Array.isArray(value) && value.every(isOne);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= 2000;
const isDishRating = (value: unknown): value is DishRating =>
  isRecord(value) && isText(value.dish) && ratings.includes(value.rating as Rating);
export const isDishRatings = (value: unknown): value is DishRating[] =>
  isListOf(value, isDishRating);
const isSharedWith = (value: unknown): value is SharedWith =>
  isRecord(value) && isText(value.id) && isText(value.name) && isText(value.agreement);
const isJoins = (value: unknown): value is Joins =>
  isRecord(value) && isText(value.person) && isText(value.visit) && isText(value.agreement);
const isBest = (value: unknown): value is Best =>
  isRecord(value) && isText(value.dish) && (value.at === undefined || Number.isFinite(value.at));
const isMissingOr = <T>(value: unknown, isOne: (item: unknown) => item is T) =>
  value === undefined || isOne(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,100}$/.test(value);
// Goes into a file's address, so it can't be allowed to point anywhere else.
const isPhotoName = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,100}\.jpe?g$/i.test(value);
const isDay = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // "2026-02-31" would quietly become 3 March.
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};
// What the server takes, so that nothing it kept is refused here.
const isLists = (value: unknown): value is string[] =>
  isListOf(value, (id): id is string => typeof id === "string" && id.length <= 100) &&
  value.length <= mostLists;
const isBetween = (value: unknown, low: number, high: number) =>
  typeof value === "number" && value >= low && value <= high;

const isPosition = (value: unknown): value is SavedPlace["position"] =>
  isRecord(value) && isBetween(value.longitude, -180, 180) && isBetween(value.latitude, -90, 90);
export const isPlace = (value: unknown): value is SavedPlace =>
  isRecord(value) &&
  isId(value.id) &&
  isText(value.name) &&
  readKind(value) !== undefined &&
  isMissingOr(value.overtureId, isText) &&
  isMissingOr(value.address, isText) &&
  isMissingOr(value.position, isPosition) &&
  isText(value.createdAt);
/** One from outside that `isPlace` let through, without what only its owner's diary needs. */
export function sharedPlace(place: SavedPlace): SharedPlace {
  const { id: _, createdAt: __, exactKind: ___, ...shared } = place;
  return { ...shared, kind: readKind(place)! };
}
export const isVisit = (value: unknown): value is SavedVisit =>
  isRecord(value) &&
  isId(value.id) &&
  isId(value.placeId) &&
  isDay(value.visitedOn) &&
  isBetween(value.score, 1, 10) &&
  (value.pricePence === undefined ||
    (Number.isInteger(value.pricePence) && isBetween(value.pricePence, 0, 1e9))) &&
  isMissingOr(value.note, isText) &&
  (value.noteShared === undefined || typeof value.noteShared === "boolean") &&
  isListOf(value.dishes, isText) &&
  isMissingOr(value.dishRatings, isDishRatings) &&
  isListOf(value.people, isText) &&
  isMissingOr(value.sharedWith, (all) => isListOf(all, isSharedWith)) &&
  isMissingOr(value.joins, isJoins) &&
  isMissingOr(value.bests, (all) => isListOf(all, isBest)) &&
  isListOf(value.photos, isPhotoName) &&
  value.photos.length <= maxPhotos &&
  // Each is one file on this phone. The database refuses one that another visit has.
  new Set(value.photos).size === value.photos.length &&
  isMissingOr(value.lists, isLists) &&
  isText(value.createdAt);
export const isWant = (value: unknown): value is SavedWant =>
  isRecord(value) &&
  isId(value.placeId) &&
  isMissingOr(value.note, isText) &&
  isMissingOr(value.link, isWebLink) &&
  isMissingOr(value.lists, isLists) &&
  isText(value.createdAt);
