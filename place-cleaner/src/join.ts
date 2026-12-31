import { coreName, doorOf, isSameName, metresBetween } from "./names.ts";
import type { Answer, Old, Tidied } from "./types.ts";

export type Joined = Tidied & { replaces: Old[]; isMaybeDouble: boolean };

type Before = Map<string, { answer: Answer; replaces: Old[] }>;

/** Two entries of one place are never further apart. */
const furthest = 100;

type Door = {
  unit?: string;
  /** Undefined without a number. Then there is no street either. */
  numbers?: Set<string>;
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
  /** Others with the same name within 100 m, the surest first. */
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
    door: readDoor(place.street),
    alike: [],
  }));
  shareOnlyNearby(entries, "phone", ({ phone }) => phone);
  shareOnlyNearby(entries, "page", ({ website }) => website && pageOf(website));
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
  const wasShown = ({ id }: Tidied) => Number(before.get(id)?.answer === "shown");
  const known = ({ website, phone, street, food }: Tidied) =>
    [website, phone, street, food].filter(Boolean).length;
  return (a: Tidied, b: Tidied) =>
    isOpen(b) - isOpen(a) ||
    wasShown(b) - wasShown(a) ||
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
    ...(!place.street && street && { street, address, postcode: place.postcode || postcode }),
  };
}

/** One page, however its address is written. */
const pageOf = (website: string) =>
  website.replace(/^https?:\/\/(?:www\.)?/, "").replace(/\/$/, "");

/** Notes a phone number or page, unless places too far apart have it, like the head office of a chain. */
function shareOnlyNearby(
  entries: Entry[],
  field: "phone" | "page",
  read: (place: Tidied) => string | undefined,
) {
  const sharing = new Map<string, Entry[]>();
  for (const entry of entries) {
    const value = read(entry.place);
    if (!value) continue;
    const group = sharing.get(value);
    if (group) group.push(entry);
    else sharing.set(value, [entry]);
  }
  for (const [value, group] of sharing) {
    // A chain has thousands, but one of the first few is nearly always too far already.
    const isNearby = group.every((one, index) =>
      group.slice(0, index).every((other) => metresBetween(one.place, other.place) <= furthest),
    );
    if (isNearby) for (const entry of group) entry[field] = value;
  }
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
  isLikelyOne(a, b) &&
  // Costa at unit 3 and Costa at unit 4 are both like a Costa without a unit. Which one it is, is a guess.
  !a.alike.some((other) => isLikelyOne(a, other) && areDifferent(b, other)) &&
  !b.alike.some((other) => isLikelyOne(b, other) && areDifferent(a, other));

const isLikelyOne = (a: Entry, b: Entry) => shareSomethingHard(a, b) && !areDifferent(a, b);

const shareSomethingHard = (a: Entry, b: Entry) =>
  (a.phone !== undefined && a.phone === b.phone) ||
  (a.page !== undefined && a.page === b.page) ||
  // When only one has a unit, the number can be that of a whole shopping centre.
  (a.door.unit === b.door.unit &&
    a.door.street === b.door.street &&
    compareNumbers(a.door, b.door) === "same");

function areDifferent({ door: a, place: one }: Entry, { door: b, place: other }: Entry) {
  if (a.unit && b.unit && a.unit !== b.unit) return true;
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

/** The unit, number and street, also of an address with only a unit. */
function readDoor(street: string): Door {
  // `doorOf` leaves out an address without a number, so it always gets one that we know again.
  const { unit, numbers, street: name } = doorOf(`${street}, 0 none`)!;
  if (name === "none") return { unit, isUnclear: false };
  const parts = numbers.split("-");
  const isUnclear = parts.length > 1 && /\d[a-z]?(?: | ?\/ ?)\d/i.test(street);
  return { unit, street: name, isUnclear, numbers: new Set(isUnclear ? parts : allIn(parts)) };
}

/** "12-16" is 12, 14 and 16, because the odd ones are across the street. "12-15" is all four. */
function allIn(parts: string[]) {
  const [first, last] = [Number(parts[0]), Number(parts.at(-1))];
  // Not "12a-14", and not "114-16". A longer row is more likely something else.
  if (!(last > first && last - first <= 40)) return parts;
  const step = (last - first) % 2 ? 1 : 2;
  const row = Array.from({ length: (last - first) / step + 1 }, (_, index) => first + index * step);
  return [...parts, ...row.map(String)];
}

/** "maybe" when they overlap but neither has all of the other. */
function compareNumbers(a: Door, b: Door): "same" | "maybe" | "different" {
  if (!a.numbers || !b.numbers) return "maybe";
  const [numbers, others] = [[...a.numbers], [...b.numbers]];
  const shared = numbers.filter((number) => others.includes(number)).length;
  if (!shared) return "different";
  const isEqual = shared === numbers.length && shared === others.length;
  if (isEqual && a.isUnclear === b.isUnclear) return "same";
  // Flats 3 and 5 at number 12.
  if (a.isUnclear && b.isUnclear) return "different";
  if (a.isUnclear || b.isUnclear) return "maybe";
  return shared === numbers.length || shared === others.length ? "same" : "maybe";
}
