import { useMemo, useSyncExternalStore } from "react";
import { type DishRating, type Rating, ratingOf } from "./dish-ratings";
import { db, fromLists, toLists, newId, whenOpen } from "./db";
import {
  noteChange,
  readWantRows,
  refreshStatus,
  sendPhotos,
  takeOffWants,
  wantKey,
} from "./outbox";
import { mayBeNewer } from "./exact-kind";
import { type Flagged, readFlagged, whenFlaggedChange } from "./flagged";
import { eachName, plainName, sameName } from "./names";
import { maxPhotos, deletePhoto, keepPhotos, photoUri } from "./photos";
import type { Position } from "./squares";
import { isWebLink } from "./web-link";

export const kinds = [
  "Coffee",
  "Restaurant",
  "Pub or bar",
  "Bakery",
  "Sweets and desserts",
  "Drinks",
  "Takeaway",
] as const;
export type Kind = (typeof kinds)[number];

/** More than one of each, as in "No bakeries here". */
export const kindWords: Record<Kind, string> = {
  Coffee: "coffee places",
  Restaurant: "restaurants",
  "Pub or bar": "pubs or bars",
  Bakery: "bakeries",
  "Sweets and desserts": "sweet and dessert places",
  Drinks: "juice and bubble tea places",
  Takeaway: "takeaways",
};

/** Someone who sees a visit because they were there, and both of you share meals. */
export type SharedWith = {
  /** Their account. */
  id: string;
  /** What `people` says, letter for letter. An older app that takes it off so stops the sharing too. */
  name: string;
  /** The key that the server gave the two of you. Another one means that you stopped since. */
  agreement: string;
};

/** The meal that a visit is part of: someone else's visit, which they tagged this person in. */
export type Joins = {
  /** Whose it is. */
  person: string;
  visit: string;
  /** The key that the server gave the two of you, as in `SharedWith`. */
  agreement: string;
};

/**
 * Where a place comes among those with the same dish, kept on a visit that had it. The lowest `at` is the
 * best. Without `at`, it is a "No thanks" to finding the best of that dish. See best-dishes.ts.
 */
export type Best = { dish: string; at?: number };

export type Visit = {
  id: string;
  /** The day of the visit, like 2026-12-23. */
  visitedOn: string;
  /** From 1 to 10, to one decimal place. */
  score: number;
  /** In the order they were added. */
  dishes: string[];
  /** How those were that this person rated. Only those in `sharedWith` see it. */
  dishRatings: DishRating[];
  /** Who else was there. Only names, and only this person sees them. */
  people: string[];
  /** Those of them who see it. Missing when nobody does. */
  sharedWith?: SharedWith[];
  /** Everyone named at that meal sees this visit. Missing when it is a meal of its own. */
  joins?: Joins;
  pricePence?: number;
  note?: string;
  /** Whether people in its lists may read the note. */
  noteShared: boolean;
  /** File names, in the order they were added. */
  photos: string[];
  /** Its photos that a check flagged. No screen shows them, and `photos` leaves them out. */
  flaggedPhotos?: Flagged[];
  /** The IDs of the lists it is in, even any that this person can no longer open. */
  lists: string[];
  /** Missing when it says nothing of your best of a dish. */
  bests?: Best[];
};

/** What is kept about a place itself, so it stays even if the place leaves the public data. */
export type PlaceInfo = {
  name: string;
  kind: Kind;
  /** Overture's ID. A place added by hand, or before the app knew real places, has none. */
  overtureId?: string;
  address?: string;
  position?: Position;
  /** Someone just picked the kind themselves, so place files must never correct it. */
  isKindChosen?: boolean;
  /**
   * From the place files only, never in the diary or the account; a draft on this phone may hold it: the IDs
   * of the entries that became this place. For a place from elsewhere, all its other IDs. See `withOtherIds`.
   */
  replaces?: string[];
};

type OnList = PlaceInfo & {
  id: string;
  /** Another place on your lists has the same name, so its address must be shown. */
  sharesName: boolean;
};

export type Place = OnList & {
  /** The average of its visits, as the spec asks, to one decimal place. */
  score: number;
  /** Newest first. */
  visits: [Visit, ...Visit[]];
  /** The Monday of the week when "It's been a while" last showed it. */
  suggestedIn?: string;
  /** Someone asked "It's been a while" to leave it out. */
  isNotSuggested?: boolean;
};

/** A visit in the diary, with the place it was to. */
export type Entry = { visit: Visit; place: Place };

/** Somewhere you want to try. A place is either this or a `Place` with visits, never both. */
export type Want = OnList & {
  note?: string;
  /** The web page where you saw it. Nobody else ever gets it. */
  link?: string;
  lists: string[];
};

type VisitDetails = Omit<
  Visit,
  | "id"
  | "visitedOn"
  | "photos"
  | "dishes"
  | "dishRatings"
  | "people"
  | "sharedWith"
  | "joins"
  | "lists"
  | "noteShared"
  | "bests"
> & {
  /** Today, unless it says otherwise. */
  visitedOn?: string;
  dishes?: string[];
  dishRatings?: DishRating[];
  people?: string[];
  /** Who among them was added just now and sees it. Whoever saw it before still does, if they are in it. */
  tagged?: SharedWith[];
  /** Left out, it stays as it was, and a new visit keeps its note private. */
  noteShared?: boolean;
};

export type NewVisit = VisitDetails & {
  /** A place already on a list, by its ID here, or a new one. */
  place: PlaceInfo | { id: string };
  /** Where the prepared photos are now. They are copied, not moved. */
  photos?: string[];
  /** Only lists that someone ticked for this visit. It is in none unless it says so. */
  lists?: string[];
  joins?: Joins;
};

export type ChangedVisit = VisitDetails & {
  /** The names of photos to delete. The others stay, even any that another phone added meanwhile. */
  removedPhotos: string[];
  /** Where newly prepared photos are now. */
  newPhotos: string[];
  /** Only the lists ticked and unticked just now. It stays in, or out of, all the others. */
  addedLists?: string[];
  removedLists?: string[];
};

type PlaceColumns = {
  place_id: string;
  name: string;
  kind: Kind;
  overture_id: string | null;
  address: string | null;
  longitude: number | null;
  latitude: number | null;
};

const placeColumns = `places.name, places.kind, places.overture_id, places.address,
  places.longitude, places.latitude`;

const toOnList = (row: PlaceColumns): OnList => ({
  id: row.place_id,
  name: row.name,
  kind: row.kind,
  overtureId: row.overture_id ?? undefined,
  address: row.address ?? undefined,
  position:
    row.longitude === null || row.latitude === null
      ? undefined
      : { longitude: row.longitude, latitude: row.latitude },
  sharesName: false,
});

type Row = PlaceColumns & {
  suggested_in: string | null;
  not_suggested: number;
  id: string;
  visited_on: string;
  score: number;
  price_pence: number | null;
  note: string | null;
  note_shared: number;
  shared_with: string;
  joins: string | null;
  lists: string;
  bests: string;
};

export function toBests(column: string) {
  const all = JSON.parse(column) as Best[];
  return all.length > 0 ? all : undefined;
}

export function toSharedWith(column: string) {
  const all = JSON.parse(column) as SharedWith[];
  return all.length > 0 ? all : undefined;
}

export const toJoins = (column: string | null) =>
  column === null ? undefined : (JSON.parse(column) as Joins);

type Extras = Pick<Visit, "dishes" | "dishRatings" | "people" | "photos" | "flaggedPhotos">;

const toVisit = (row: Row, extras: Extras): Visit => ({
  id: row.id,
  visitedOn: row.visited_on,
  score: row.score,
  pricePence: row.price_pence ?? undefined,
  note: row.note ?? undefined,
  noteShared: row.note_shared === 1,
  sharedWith: toSharedWith(row.shared_with),
  joins: toJoins(row.joins),
  lists: toLists(row.lists),
  bests: toBests(row.bests),
  ...extras,
});

/** A visit's rows from another table, in order, by the visit's ID. */
function readByVisit(table: "dishes" | "companions" | "photos", column: "name" | "file") {
  const found = new Map<string, string[]>();
  for (const { visit_id, value } of db.getAllSync<{ visit_id: string; value: string }>(
    `SELECT visit_id, ${column} AS value FROM ${table} ORDER BY position`,
  )) {
    found.set(visit_id, [...(found.get(visit_id) ?? []), value]);
  }
  return (visitId: string) => found.get(visitId) ?? [];
}

/** How the dishes on each visit were, by the visit's ID. */
export function readDishRatings() {
  const found = new Map<string, DishRating[]>();
  for (const { visit_id, dish, rating } of db.getAllSync<DishRating & { visit_id: string }>(
    "SELECT visit_id, name AS dish, rating FROM dishes WHERE rating IS NOT NULL ORDER BY position",
  )) {
    const rated = found.get(visit_id) ?? [];
    // Two of the same dish say the same.
    if (!ratingOf(rated, dish)) found.set(visit_id, [...rated, { dish, rating }]);
  }
  return (visitId: string) => found.get(visitId) ?? [];
}

const average = (scores: number[]) =>
  Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10;

/**
 * Places with the highest score first and, between equals, the most recent visit first. Entries
 * with the latest visit first.
 */
function readPlaces(): { places: Place[]; entries: Entry[] } {
  const rows = db.getAllSync<Row>(
    `SELECT visits.*, ${placeColumns}, places.suggested_in, places.not_suggested
     FROM visits JOIN places ON places.id = visits.place_id
     ORDER BY visited_on DESC, visits.created_at DESC, visits.rowid DESC`,
  );
  const dishes = readByVisit("dishes", "name");
  const dishRatings = readDishRatings();
  const people = readByVisit("companions", "name");
  const photos = readByVisit("photos", "file");
  const found = new Map<string, Place>();
  const entries: Entry[] = [];
  for (const row of rows) {
    let place = found.get(row.place_id);
    const files = photos(row.id);
    const flaggedPhotos = readFlagged().filter(({ photo }) => files.includes(photo));
    const visit = toVisit(row, {
      dishes: dishes(row.id),
      dishRatings: dishRatings(row.id),
      people: people(row.id),
      photos: files.filter((file) => !flaggedPhotos.some(({ photo }) => photo === file)),
      ...(flaggedPhotos.length > 0 && { flaggedPhotos }),
    });
    if (place) {
      place.visits.push(visit);
    } else {
      place = {
        ...toOnList(row),
        score: row.score,
        visits: [visit],
        suggestedIn: row.suggested_in ?? undefined,
        isNotSuggested: row.not_suggested === 1,
      };
      found.set(row.place_id, place);
    }
    entries.push({ visit, place });
  }
  const all = [...found.values()];
  for (const place of all) place.score = average(place.visits.map(({ score }) => score));
  return { places: all.sort((a, b) => b.score - a.score), entries };
}

/** Newest first. */
const readWants = (): Want[] =>
  db
    .getAllSync<PlaceColumns & { note: string | null; link: string | null; lists: string }>(
      `SELECT wants.place_id, wants.note, wants.link, wants.lists, ${placeColumns}
       FROM wants JOIN places ON places.id = wants.place_id
       ORDER BY wants.created_at DESC, wants.rowid DESC`,
    )
    .map((row) => ({
      ...toOnList(row),
      note: row.note ?? undefined,
      link: row.link ?? undefined,
      lists: toLists(row.lists),
    }));

let places: Place[] = [];
let entries: Entry[] = [];
let wants: Want[] = [];
const listeners = new Set<() => void>();
whenOpen(reloadPlaces);
whenFlaggedChange(reloadPlaces);

export function reloadPlaces() {
  ({ places, entries } = readPlaces());
  wants = readWants();
  const byName = new Map<string, OnList>();
  for (const place of [...places, ...wants]) {
    const other = byName.get(plainName(place.name));
    if (other) other.sharesName = place.sharesName = true;
    byName.set(plainName(place.name), place);
  }
  refreshStatus();
  for (const listener of listeners) listener();
}

/** Hears of every change to the diary, whatever made it. */
export const watchPlaces = (listener: () => void) => subscribe(listener);
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePlaces = () => useSyncExternalStore(subscribe, () => places);
/** Every visit, the latest first. */
export const readEntries = () => entries;
export const useEntries = () => useSyncExternalStore(subscribe, () => entries);
export const useWants = () => useSyncExternalStore(subscribe, () => wants);

/** How much is in this phone's diary. */
export function useTotals() {
  const been = usePlaces();
  const toTry = useWants();
  return useMemo(() => {
    const visits = been.flatMap((place) => place.visits);
    return {
      places: been.length + toTry.length,
      visits: visits.length,
      photos: visits.flatMap(({ photos }) => photos).length,
    };
  }, [been, toTry]);
}

export type Person = { name: string; visits: number };

/** Everyone you've been out with, the most recent first. */
export function peopleIn(all: Place[]): Person[] {
  const visits = all
    .flatMap((place) => place.visits)
    .sort((a, b) => b.visitedOn.localeCompare(a.visitedOn));
  const found = new Map<string, Person>();
  // The same name twice on one visit is still one visit.
  for (const name of visits.flatMap(({ people }) => eachName(people))) {
    const person = found.get(plainName(name));
    if (person) person.visits += 1;
    else found.set(plainName(name), { name: name.trim(), visits: 1 });
  }
  return [...found.values()];
}

export function usePeople() {
  const all = usePlaces();
  return useMemo(() => peopleIn(all), [all]);
}

/** A place's photos, those from its highest-scored visit first. */
export const photosOf = (place: Place) =>
  [...place.visits].sort((a, b) => b.score - a.score).flatMap(({ photos }) => photos);

const hasReplaced = ({ replaces }: PlaceInfo, { overtureId }: PlaceInfo) =>
  overtureId !== undefined && replaces !== undefined && replaces.includes(overtureId);

/**
 * Real places are the same when their IDs are, or when one replaced the other in the public list. Never by
 * their name, because branches of a chain share one. It decides only between two places that have no ID.
 */
export const samePlace = (a: PlaceInfo, b: PlaceInfo): boolean =>
  a.overtureId || b.overtureId
    ? a.overtureId === b.overtureId || hasReplaced(a, b) || hasReplaced(b, a)
    : plainName(a.name) === plainName(b.name);

/**
 * The one of these that is this place. Someone may have saved two entries before one replaced the other, so
 * the exact ID goes before one that was replaced.
 */
export function findSaved<One extends PlaceInfo>(all: One[], place: PlaceInfo): One | undefined {
  const { overtureId } = place;
  const exact = overtureId && all.find((other) => other.overtureId === overtureId);
  return exact || all.find((other) => samePlace(other, place));
}

/** The address of a place that could be confused with another on your lists. */
export const addressToTellApart = (place: Place | Want) =>
  place.sharesName ? (place.address ?? "No address") : undefined;

const addPlace = (
  id: string,
  { name, kind, overtureId, address, position, isKindChosen = false }: PlaceInfo,
) =>
  db.runSync(
    `INSERT INTO places (id, name, kind, kind_checked, overture_id, address, longitude, latitude)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      name.trim(),
      kind,
      // Older place files say "Bakery" of a sweet shop. Someone who adds a place by hand picks its kind.
      Number(isKindChosen || !overtureId || !mayBeNewer(kind)),
      overtureId ?? null,
      address?.trim() || null,
      position?.longitude ?? null,
      position?.latitude ?? null,
    ],
  );

/** Saves on this phone. Refuses a place that's already in either tab. */
export function saveWant({
  note,
  link,
  lists,
  ...place
}: PlaceInfo & { note?: string; link?: string; lists?: string[] }) {
  if ([...places, ...wants].some((other) => samePlace(other, place))) {
    throw new Error("Already on the list");
  }
  const id = newId();
  db.withTransactionSync(() => {
    addPlace(id, place);
    db.runSync(
      "INSERT INTO wants (place_id, note, link, lists, changed_at) VALUES (?, ?, ?, ?, ?)",
      [
        id,
        note?.trim() || null,
        isWebLink(link) ? link : null,
        fromLists(lists),
        noteChange("want", wantKey({ ...place, name: place.name.trim() })),
      ],
    );
  });
  reloadPlaces();
}

/** Puts a place to try in a list, or takes it out, and changes nothing else about it. */
export function putWantInList(id: string, listId: string, isIn: boolean) {
  const want = wants.find((candidate) => candidate.id === id);
  const row = readWantRows().find(({ place_id }) => place_id === id);
  if (!want || !row) throw new Error("No longer on the list");
  const others = want.lists.filter((other) => other !== listId);
  db.withTransactionSync(() => {
    db.runSync("UPDATE wants SET lists = ?, changed_at = ? WHERE place_id = ?", [
      fromLists(isIn ? [...others, listId] : others),
      noteChange("want", row.key, { after: row.changed_at }),
      id,
    ]);
  });
  reloadPlaces();
}

/**
 * Changes what kind of place saved ones are, for sure. Every visit to them goes to the account again,
 * because each of them carries its place.
 */
export function changeKinds(changes: { id: string; kind: Kind }[]) {
  const all = new Map([...places, ...wants].map((place) => [place.id, place]));
  const changed = changes.flatMap(({ id, kind }) => {
    const place = all.get(id);
    if (!place) throw new Error("No longer on the list");
    return place.kind === kind ? [] : [{ place, kind }];
  });
  if (changed.length === 0) return;
  db.withTransactionSync(() => {
    for (const { place, kind } of changed) {
      db.runSync("UPDATE places SET kind = ?, kind_checked = 1 WHERE id = ?", [kind, place.id]);
      for (const visit of "visits" in place ? place.visits : []) {
        db.runSync("UPDATE visits SET changed_at = ? WHERE id = ?", [
          noteChange("visit", visit.id),
          visit.id,
        ]);
      }
      for (const want of readWantRows(place.id)) {
        db.runSync("UPDATE wants SET changed_at = ? WHERE place_id = ?", [
          noteChange("want", want.key, { after: want.changed_at }),
          place.id,
        ]);
      }
    }
  });
  reloadPlaces();
}
export const changeKind = (id: string, kind: Kind) => changeKinds([{ id, kind }]);

export function removeWant(id: string) {
  db.withTransactionSync(() => {
    takeOffWants(id);
    db.runSync("DELETE FROM places WHERE id = ? AND id NOT IN (SELECT place_id FROM visits)", [id]);
  });
  reloadPlaces();
}

/**
 * Saves on this phone, with its photos or not at all. A place already on the list gets another
 * visit, and comes off "Want to try". The lists it was in as a place to try aren't passed on: a
 * visit shows far more, such as a score and photos, and nobody has ticked a list for that yet.
 */
/** Gives the ID of the new visit. */
export function saveVisit(visit: NewVisit) {
  const id = newId();
  keepPhotos(visit.photos ?? [], (files) => insertVisit(id, visit, files));
  reloadPlaces();
  return id;
}

const flaggedIn = ({ flaggedPhotos = [] }: Visit) => flaggedPhotos.map(({ photo }) => photo);

/** Deletes a visit and its photos for good. A place with no visits left comes off the list. */
export function deleteVisit(id: string) {
  const place = places.find(({ visits }) => visits.some((visit) => visit.id === id));
  const visit = place?.visits.find((candidate) => candidate.id === id);
  if (!place || !visit) return;
  const [next] = place.visits.filter((other) => other !== visit);
  db.withTransactionSync(() => {
    // The place keeps where it comes for as long as it is in the diary.
    if (next && visit.bests) writeBests(next.id, [...visit.bests, ...(next.bests ?? [])]);
    noteChange("visit", id);
    db.runSync("DELETE FROM visits WHERE id = ?", [id]);
    db.runSync("DELETE FROM places WHERE id = ? AND id NOT IN (SELECT place_id FROM visits)", [
      place.id,
    ]);
  });
  // Only once the visit is gone, so that a visit that stays never loses its photos.
  for (const name of [...visit.photos, ...flaggedIn(visit)]) deletePhoto(photoUri(name));
  reloadPlaces();
}

/** Changes a visit, with its photos or not at all. It stays at the same place. */
export function changeVisit(id: string, visit: ChangedVisit) {
  const before = places.flatMap(({ visits }) => visits).find((candidate) => candidate.id === id);
  if (!before) throw new Error("No longer saved");
  // Nobody saw a flagged one to take it off, so it stays.
  const kept = before.photos
    .filter((name) => !visit.removedPhotos.includes(name))
    .concat(flaggedIn(before));
  // Another phone may have added some too, and the account takes no visit with more than this.
  const newPhotos = visit.newPhotos.slice(0, maxPhotos - kept.length);
  const lists = before.lists
    .filter((list) => !visit.removedLists?.includes(list))
    .concat(visit.addedLists ?? []);
  keepPhotos(newPhotos, (files) =>
    db.withTransactionSync(() => {
      db.runSync(
        `UPDATE visits
         SET visited_on = ?, score = ?, price_pence = ?, note = ?,
           note_shared = ?, shared_with = ?, lists = ?, changed_at = ?
         WHERE id = ?`,
        [...visitValues(visit, before), fromLists(lists), noteChange("visit", id), id],
      );
      for (const table of ["dishes", "companions", "photos"]) {
        db.runSync(`DELETE FROM ${table} WHERE visit_id = ?`, [id]);
      }
      insertExtras(id, visit, [...kept, ...files]);
      sendPhotos(files);
    }),
  );
  for (const name of before.photos) {
    if (!kept.includes(name)) deletePhoto(photoUri(name));
  }
  reloadPlaces();
}

/** Shares saved visits with someone on them, and changes nothing else about those. */
export function shareVisits(ids: string[], tagsFor: (visit: Visit) => SharedWith[]) {
  const wanted = new Set(ids);
  db.withTransactionSync(() => {
    for (const visit of places.flatMap(({ visits }) => visits)) {
      if (!wanted.has(visit.id)) continue;
      const tagged = tagsFor(visit);
      const shared = sharedWithNow({ ...visit, tagged }, visit.sharedWith);
      db.runSync("UPDATE visits SET shared_with = ?, changed_at = ? WHERE id = ?", [
        JSON.stringify(shared),
        noteChange("visit", visit.id),
        visit.id,
      ]);
    }
  });
  reloadPlaces();
}

/** Makes a saved visit part of a meal, or takes it out of one, and changes nothing else about it. */
export function joinMeal(visitId: string, joins?: Joins) {
  db.withTransactionSync(() =>
    db.runSync("UPDATE visits SET joins = ?, changed_at = ? WHERE id = ?", [
      joins ? JSON.stringify(joins) : null,
      noteChange("visit", visitId),
      visitId,
    ]),
  );
  reloadPlaces();
}

const writeBests = (visitId: string, bests: Best[]) =>
  db.runSync("UPDATE visits SET bests = ?, changed_at = ? WHERE id = ?", [
    JSON.stringify(bests),
    noteChange("visit", visitId),
    visitId,
  ]);

/** Says where places come among those with the same dish, and changes nothing else about their visits. */
export function saveBests(changes: { id: string; bests: Best[] }[]) {
  const here = new Set(entries.map(({ visit }) => visit.id));
  // One that was deleted meanwhile must not be sent as if it were new.
  const left = changes.filter(({ id }) => here.has(id));
  if (left.length === 0) return;
  db.withTransactionSync(() => {
    for (const { id, bests } of left) writeBests(id, bests);
  });
  reloadPlaces();
}

/** Says how a dish on a saved visit was, or takes that back, and changes nothing else about it. */
export function rateDish(visitId: string, dish: string, rating?: Rating) {
  db.withTransactionSync(() => {
    const same = db
      .getAllSync<{ position: number; name: string }>(
        "SELECT position, name FROM dishes WHERE visit_id = ?",
        [visitId],
      )
      .filter(({ name }) => sameName(name, dish));
    if (same.length === 0) throw new Error("No longer on the visit");
    for (const { position } of same) {
      db.runSync("UPDATE dishes SET rating = ? WHERE visit_id = ? AND position = ?", [
        rating ?? null,
        visitId,
        position,
      ]);
    }
    db.runSync("UPDATE visits SET changed_at = ? WHERE id = ?", [
      noteChange("visit", visitId),
      visitId,
    ]);
  });
  reloadPlaces();
}

/** The server takes no more. */
export const mostTagged = 20;

/** Who sees it now: those who did and those tagged just now, for as long as their name is on it. */
function sharedWithNow({ people = [], tagged = [] }: VisitDetails, before: SharedWith[] = []) {
  const names = people.map((name) => name.trim());
  const isNew = ({ id }: SharedWith) => tagged.some((one) => one.id === id);
  return [...before.filter((one) => !isNew(one)), ...tagged]
    .filter(({ name }) => names.includes(name))
    .slice(0, mostTagged);
}

const visitValues = (visit: VisitDetails, before?: Pick<Visit, "noteShared" | "sharedWith">) => [
  visit.visitedOn ?? today(),
  Math.round(visit.score * 10) / 10,
  visit.pricePence ?? null,
  visit.note?.trim() || null,
  // Without a note there is nothing to share, and the next one starts private.
  Number(Boolean(visit.note?.trim()) && (visit.noteShared ?? before?.noteShared ?? false)),
  JSON.stringify(sharedWithNow(visit, before?.sharedWith)),
];

function insertExtras(
  visitId: string,
  { dishes, dishRatings = [], people }: VisitDetails,
  files: string[],
) {
  const insert = (table: string, column: string, values: string[]) =>
    values.forEach((value, position) =>
      db.runSync(`INSERT INTO ${table} (visit_id, position, ${column}) VALUES (?, ?, ?)`, [
        visitId,
        position,
        value,
      ]),
    );
  const names = (all: string[] = []) => all.map((name) => name.trim()).filter(Boolean);
  names(dishes).forEach((name, position) =>
    db.runSync("INSERT INTO dishes (visit_id, position, name, rating) VALUES (?, ?, ?, ?)", [
      visitId,
      position,
      name,
      ratingOf(dishRatings, name) ?? null,
    ]),
  );
  insert("companions", "name", names(people));
  insert("photos", "file", files);
}

function insertVisit(visitId: string, visit: NewVisit, files: string[]) {
  const { place } = visit;
  const all = [...places, ...wants];
  const known = "id" in place ? all.find(({ id }) => id === place.id) : findSaved(all, place);
  if (!known && "id" in place) throw new Error("No longer on the list");
  const placeId = known?.id ?? newId();
  db.withTransactionSync(() => {
    if (!("id" in place)) {
      if (!known) addPlace(placeId, place);
      else if (!known.position && place.position && known.overtureId === place.overtureId) {
        // Somewhere saved with only a name gets its pin the next time. Never that of another entry.
        db.runSync("UPDATE places SET longitude = ?, latitude = ? WHERE id = ?", [
          place.position.longitude,
          place.position.latitude,
          placeId,
        ]);
      }
    }
    takeOffWants(placeId);
    db.runSync(
      `INSERT INTO visits (id, place_id, visited_on, score, price_pence, note, note_shared,
          shared_with, joins, lists, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        visitId,
        placeId,
        ...visitValues(visit),
        visit.joins ? JSON.stringify(visit.joins) : null,
        fromLists(visit.lists),
        noteChange("visit", visitId),
      ],
    );
    insertExtras(visitId, visit, files);
    sendPhotos(files);
  });
}

/** Today where the phone is, not in UTC, so a late dinner keeps its own date. */
export function today(now = new Date()) {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** "2026-12-23" as that day on this phone. */
export function toDate(day: string) {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/** "Saturday 26 December", or "Friday 8 January 2027" for another year. */
export function dayName(visitedOn: string, length: "long" | "short" = "long") {
  if (visitedOn === today()) return "Today";
  const date = toDate(visitedOn);
  const name = date.toLocaleDateString("en-GB", {
    weekday: length,
    day: "numeric",
    month: length,
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
  // With a year, it comes with a comma after the weekday.
  return name.replace(",", "");
}

/** "December", or "December 2025" for another year. */
export function monthName(day: string) {
  const date = toDate(day);
  const isThisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-GB", {
    month: "long",
    ...(isThisYear ? {} : { year: "numeric" }),
  });
}

/** "Sam", "Sam and Priya", or "Sam, Priya and Mum". */
export const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** What you had and who with: "Miso ramen, Tea, with Sam". Empty if it says neither. */
export function visitLine({ dishes, people }: Pick<Visit, "dishes" | "people">) {
  const company = people.length > 0 ? `with ${listed(people)}` : "";
  return capital([...dishes, company].filter(Boolean).join(", "));
}

/** Reads "12", "12.5" or "£12.50" as pence. Undefined means it isn't a price. */
export function toPence(text: string) {
  const match = /^£?\s*(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return undefined;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export const toPounds = (pence: number) => `£${(pence / 100).toFixed(2)}`;

/** "December 2026" for 2026-12, always with the year. */
export const monthAndYear = (month: string) =>
  toDate(month).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

/**
 * "today", "yesterday", "12 December", or "12 December 2024" for another year. For a month such as
 * 2026-12, which is all that people outside a public list know of a visit, "December 2026".
 */
export function dateName(day: string, month: "long" | "short" = "long") {
  if (day.length === "2026-12".length) return monthAndYear(day);
  if (day === today()) return "today";
  const now = toDate(today());
  if (day === today(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) {
    return "yesterday";
  }
  const date = toDate(day);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month,
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** How long before one visit another was: "5 days earlier". */
export function gapName(later: string, earlier: string) {
  // Rounded, because the days when clocks change aren't 24 hours long.
  const days = Math.round((toDate(later).getTime() - toDate(earlier).getTime()) / 86_400_000);
  if (days === 0) return "Same day";
  const [count, unit] =
    days < 14
      ? [days, "day"]
      : days < 61
        ? [Math.round(days / 7), "week"]
        : days < 730
          ? [Math.round(days / 30.44), "month"]
          : [Math.round(days / 365.25), "year"];
  return `${count} ${unit}${count === 1 ? "" : "s"} earlier`;
}

/** For the start of a line. */
export const capital = (text: string) => text.charAt(0).toLocaleUpperCase("en-GB") + text.slice(1);

export const countOf = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;
