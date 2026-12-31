import { coreName, doorOf, isSameName, metresBetween, plainName, unitsOf } from "./names.ts";
import type { Answer, Old, Tidied } from "./types.ts";

export type Joined = Tidied & { replaces: Old[]; isMaybeDouble: boolean };

/** `missing` counts the releases in a row without it, this one included. */
type Before = Map<string, { answer: Answer; replaces: Old[]; missing?: number }>;

/** Two entries of one place are never further apart. */
const furthest = 100;

type Door = {
  units: ReturnType<typeof unitsOf>;
  /** Undefined without a number. Then there is no street either. */
  numbers?: string[];
  street?: string;
  /** "3/12" can be flat 3 at number 12, so it isn't a row of numbers. */
  isUnclear: boolean;
};

type Entry = {
  place: Tidied;
  /** Its core name. */
  name: string;
  /** Only what no place further away has too. */
  phone?: string;
  page?: string;
  door: Door;
  /** Others with the same name within 100 m. The less sure ones among them go from surest to least sure. */
  alike: Entry[];
};

/**
 * Makes one place of entries that are surely the same, and marks those that may be. Two different places
 * must never become one, so each doubt leaves both. The places come back in the order of their IDs.
 */
export function join(places: Tidied[], before: Before, language: string): Joined[] {
  const entries = places.toSorted(surestFirst(before)).map((place): Entry => ({
    place,
    name: coreName(place.name, language),
    door: readDoor(place),
    alike: [],
  }));
  shareOnlyNearby(entries, "phone");
  shareOnlyNearby(entries, "page");
  findAlike(entries, language);

  // The surest goes first. An entry that is replaced never replaces others, so nothing chains.
  const replaced = new Set<Entry>();
  const kept: { entry: Entry; doubles: Entry[] }[] = [];
  for (const entry of entries) {
    if (replaced.has(entry)) continue;
    const doubles = entry.alike.filter(
      (other) => !replaced.has(other) && isSurelyOne(entry, other),
    );
    for (const double of doubles) replaced.add(double);
    kept.push({ entry, doubles });
  }

  // An ID that is still an entry is listed only by the place that it joined just now.
  const listed = new Set(places.map(({ id }) => id));
  // One that is marked may not be shown, so it is no reason to mark another.
  const unmarked = new Set<Entry>();
  return kept
    .map(({ entry, doubles }) => {
      const isMaybeDouble = entry.alike.some(
        (other) => unmarked.has(other) && !areDifferent(entry, other),
      );
      if (!isMaybeDouble) unmarked.add(entry);
      const earlier = [entry, ...doubles]
        .flatMap(({ place }) => before.get(place.id)?.replaces ?? [])
        .filter(({ id }) => !listed.has(id) && listed.add(id));
      const now = doubles.map(({ place: { id, longitude, latitude } }) => ({
        id,
        longitude,
        latitude,
      }));
      const whole = doubles.reduce(
        (place, double) => withLacking(place, double.place),
        entry.place,
      );
      return { ...whole, replaces: [...now, ...earlier], isMaybeDouble };
    })
    .toSorted(byId);
}

const byId = (a: Tidied, b: Tidied) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The order in which entries win. What was shown last month goes first, so that IDs don't jump about. */
function surestFirst(before: Before) {
  // A place that is open would go with the closed entry that replaced it.
  const isOpen = ({ status }: Tidied) => Number(status !== "permanently_closed");
  // What Overture has left out twice makes room for its new entry. After once it may come back.
  const isThere = ({ id }: Tidied) => Number((before.get(id)?.missing ?? 0) < 2);
  // One that was left out once stays as it was, so a new entry doesn't take its place.
  const wasThere = ({ id }: Tidied) => {
    const old = before.get(id);
    return old?.answer === "shown" ? 2 : Number(old?.answer === "search" && old.missing === 1);
  };
  const known = ({ website, phone, street, food }: Tidied) =>
    [website, phone, street, food].filter(Boolean).length;
  return (a: Tidied, b: Tidied) =>
    isOpen(b) - isOpen(a) ||
    isThere(b) - isThere(a) ||
    wasThere(b) - wasThere(a) ||
    known(b) - known(a) ||
    b.confidence - a.confidence ||
    byId(a, b);
}

/** With the website, phone number and address of the other where it has none. */
function withLacking(place: Tidied, { website, phone, street, address, postcode }: Tidied): Tidied {
  return {
    ...place,
    ...(!place.website && website && { website }),
    ...(!place.phone && phone && { phone }),
    // Without a street the address is only a town or postcode.
    ...(!place.street && street && { street, address }),
    ...(!place.postcode &&
      postcode &&
      (!place.street || streetIn(place.street) === streetIn(street)) && { postcode }),
  };
}

const streetIn = (street: string) => doorOf(street)?.street ?? plainName(street);

/** One page, however its address is written. */
const pageOf = (website: string) =>
  website.replace(/^https?:\/\/(?:www\.)?/, "").replace(/\/$/, "");

const contacts = {
  phone: ({ phone }: Tidied) => phone,
  page: ({ website }: Tidied) => website && pageOf(website),
};

/** Notes a phone number or page, unless places too far apart have it, like the head office of a chain. */
function shareOnlyNearby(entries: Entry[], field: "phone" | "page") {
  for (const [value, group] of nearbyWith(entries, ({ place }) => place, contacts[field])) {
    for (const entry of group) entry[field] = value;
  }
}

/** The places with each phone number or page that several have, all within 100 m. */
export const sharingContact = (places: Tidied[], field: "phone" | "page") =>
  nearbyWith(places, (place) => place, contacts[field])
    .map(([, group]) => group)
    .filter((group) => group.length > 1);

/** Everyone with each value, if they are all within 100 m. */
function nearbyWith<One>(
  all: One[],
  placeOf: (one: One) => Tidied,
  read: (place: Tidied) => string | undefined,
) {
  const sharing = new Map<string, One[]>();
  for (const one of all) {
    const value = read(placeOf(one));
    if (!value) continue;
    const group = sharing.get(value);
    if (group) group.push(one);
    else sharing.set(value, [one]);
  }
  // A chain has thousands, but one of the first few is nearly always too far already.
  return [...sharing].filter(([, group]) =>
    group.every((one, index) =>
      group
        .slice(0, index)
        .every((other) => metresBetween(placeOf(one), placeOf(other)) <= furthest),
    ),
  );
}

/** Fills `alike`. It looks only in the squares of 100 m around each, among names with the same first word. */
function findAlike(entries: Entry[], language: string) {
  // A little more than 100 m, for the rounding. Away from the equator a degree of longitude is shorter.
  const high = 101 / 111_195;
  const north = entries.reduce((most, { place }) => Math.max(most, Math.abs(place.latitude)), 0);
  const wide = high / Math.cos((north * Math.PI) / 180);
  const squares = new Map<string, Entry[]>();
  for (const entry of entries) {
    // Names of only signs say nothing.
    if (!entry.name) continue;
    const word = entry.name.split(" ", 1)[0]!;
    const x = Math.floor(entry.place.longitude / wide);
    const y = Math.floor(entry.place.latitude / high);
    for (const dx of [-1, 0, 1]) {
      for (const dy of [-1, 0, 1]) {
        for (const other of squares.get(`${x + dx} ${y + dy} ${word}`) ?? []) {
          if (metresBetween(other.place, entry.place) > furthest) continue;
          if (!haveOneName(other, entry, language)) continue;
          entry.alike.push(other);
          other.alike.push(entry);
        }
      }
    }
    const square = `${x} ${y} ${word}`;
    const there = squares.get(square);
    if (there) there.push(entry);
    else squares.set(square, [entry]);
  }
}

/** The same as `isSameName`, which is slow, so it is only asked when one name starts with the other. */
const haveOneName = (a: Entry, b: Entry, language: string) =>
  a.name === b.name ||
  ((a.name.startsWith(`${b.name} `) || b.name.startsWith(`${a.name} `)) &&
    isSameName(a.place, b.place, language));

/** For two that are alike: they share something hard, and nothing speaks against it. */
const isSurelyOne = (a: Entry, b: Entry) =>
  isLikelyOne(a, b) && !isRatherAnother(a, b) && !isRatherAnother(b, a);

/** Whether `one` may as well be a third entry, which is another place than `two`. Then it would be a guess. */
const isRatherAnother = (one: Entry, two: Entry) =>
  one.alike.some(
    (other) =>
      isLikelyOne(one, other) &&
      // A Costa without a unit can be the one at unit 3 and the one at unit 4.
      (areDifferent(two, other) ||
        // Of two businesses at one door it is the one whose phone number or page it has, if any.
        (haveOtherContacts(two.place, other.place) &&
          (shareContact(one, other) || !shareContact(one, two)))),
  );

const isLikelyOne = (a: Entry, b: Entry) =>
  (shareContact(a, b) || shareDoor(a, b)) && !areDifferent(a, b);

const shareContact = (a: Entry, b: Entry) =>
  (a.phone !== undefined && a.phone === b.phone) || (a.page !== undefined && a.page === b.page);

const shareDoor = (a: Entry, b: Entry) =>
  // When only one has a unit, the number can be that of a whole shopping centre.
  compareUnits(a.door, b.door) === "same" &&
  a.door.street === b.door.street &&
  compareNumbers(a.door, b.door) === "same" &&
  !haveOtherContacts(a.place, b.place);

/** Both the phone number and page differ. Then the door can be that of a building with two of them. */
const haveOtherContacts = (a: Tidied, b: Tidied) =>
  Boolean(a.phone && b.phone && a.website && b.website) &&
  a.phone !== b.phone &&
  pageOf(a.website!) !== pageOf(b.website!);

function areDifferent({ door: a, place: one }: Entry, { door: b, place: other }: Entry) {
  if (compareUnits(a, b) === "different") return true;
  if (!a.street || !b.street) return false;
  const isOneStreet =
    a.street === b.street ||
    // Some have the town after the street without a comma.
    a.street.startsWith(`${b.street} `) ||
    b.street.startsWith(`${a.street} `);
  const areOtherNumbers = compareNumbers(a, b) === "different";
  if (isOneStreet) return areOtherNumbers;
  return Boolean(one.phone && other.phone && one.phone !== other.phone);
}

function readDoor({ street, address }: Tidied): Door {
  const units = unitsOf(address);
  const door = doorOf(street);
  if (!door) return { units, isUnclear: false };
  const parts = door.numbers.split("-");
  const row = door.mayBeFlat ? { numbers: parts, isUnclear: true } : rowOf(parts);
  return { units, street: door.street, ...row };
}

/** "12-16" is 12, 14 and 16, because the odd ones are across the street. "12-15" is all four. */
function rowOf(parts: string[]): { numbers: string[]; isUnclear: boolean } {
  // With a letter, such as "12a-14", only what it names.
  if (parts.length === 1 || parts.some((part) => /\D/.test(part))) {
    return { numbers: [...new Set(parts)], isUnclear: false };
  }
  const first = Number(parts[0]);
  // "114-16" is short for 114-116.
  const end = parts.at(-1)!;
  const last = Number(parts[0]!.slice(0, -end.length) + end);
  // It can't run backwards, and a longer one is more likely something else.
  if (last < first || last - first > 40) return { numbers: parts, isUnclear: true };
  const step = (last - first) % 2 ? 1 : 2;
  const numbers = Array.from({ length: (last - first) / step + 1 }, (_, index) =>
    String(first + index * step),
  );
  // "10-2" is short for 10-12, or flat 10 at number 2. Few buildings have a flat 114.
  const mayBeFlat = first < 100 && Number(end) < first;
  return mayBeFlat
    ? { numbers: [...numbers, end], isUnclear: true }
    : { numbers, isUnclear: false };
}

/** Different when each has one that the other lacks. "maybe" when only one says more. */
function compareUnits(a: Door, b: Door): "same" | "maybe" | "different" {
  let isSame = a.units.size === b.units.size;
  for (const [kind, some] of a.units) {
    const others = b.units.get(kind);
    if (!others) {
      isSame = false;
      continue;
    }
    const shared = [...some].filter((unit) => others.has(unit)).length;
    if (shared < some.size && shared < others.size) return "different";
    if (shared < some.size || shared < others.size) isSame = false;
  }
  return isSame ? "same" : "maybe";
}

/** "maybe" when they overlap but neither has all of the other. */
function compareNumbers(a: Door, b: Door): "same" | "maybe" | "different" {
  if (!a.numbers || !b.numbers) return "maybe";
  const [numbers, others] = [a.numbers, b.numbers];
  const shared = numbers.filter((number) => others.includes(number)).length;
  if (!shared) return "different";
  const isEqual = shared === numbers.length && shared === others.length;
  if (isEqual && a.isUnclear === b.isUnclear) return "same";
  // Flats 3 and 5 at number 12.
  if (a.isUnclear && b.isUnclear) return "different";
  if (a.isUnclear || b.isUnclear) return "maybe";
  return shared === numbers.length || shared === others.length ? "same" : "maybe";
}
