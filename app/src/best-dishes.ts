import {
  type DishGroup,
  groupCalled,
  groupNames,
  isInGroup,
  isWide,
  isWorthFinding,
  widestGroup,
} from "./dish-groups";
import { latestRating } from "./dish-ratings";
import { eachName } from "./names";
import {
  capital,
  type Entry,
  type Kind,
  type Place,
  readEntries,
  saveBests,
  type Visit,
  type Want,
} from "./places";
import { readSetting, saveSetting } from "./settings";

// "Your best ramen": every place where you had one, the best first. It is about the dish and not the
// place's score. Where each place came is kept on one of its visits, so that it is saved to the account
// with it. See docs/adr/2026-12-28-your-best-dish-is-kept-on-its-visits.md.

/** Two questions at most after a save, and never about a place that already has its turn. */
const mostQuestions = 2;
/** The app offers it once you have had a dish at this many places. */
const offeredFrom = 3;

/** A place where you had one. */
export type Tried = {
  place: Place;
  /** The latest visit with it, and what it was called then. */
  visit: Visit;
  dish: string;
  /** Your own, of the latest visit with it that has one. */
  photo?: string;
  /** Where it comes, the lowest first. Missing until you were asked, or moved it. */
  at?: number;
};

const placesIn = (entries: Entry[]) => [...new Set(entries.map(({ place }) => place))];
const atIn = (visit: Visit, group: DishGroup) =>
  visit.bests?.find((one) => one.dish === group && one.at !== undefined)?.at;

function triedAt(place: Place, group: DishGroup): Tried | undefined {
  const having = place.visits.flatMap((visit) => {
    const dish = visit.dishes.find((one) => isInGroup(one, group));
    return dish === undefined ? [] : [{ visit, dish }];
  });
  const [latest] = having;
  if (!latest) return undefined;
  const photo = having.find(({ visit }) => visit.photos.length > 0)?.visit.photos[0];
  const at = place.visits.map((visit) => atIn(visit, group)).find((one) => one !== undefined);
  return { place, ...latest, ...(photo && { photo }), ...(at !== undefined && { at }) };
}

const worth = { loved: 2, ok: 1, "not-again": 0 };
/** A first guess, until you say so yourself: how you rated the dish, then the visit, then the latest. */
function byGuess(a: Tried, b: Tried) {
  const rated = ({ place, dish }: Tried) => worth[latestRating(place, dish) ?? "ok"];
  return (
    rated(b) - rated(a) ||
    b.visit.score - a.visit.score ||
    b.visit.visitedOn.localeCompare(a.visit.visitedOn)
  );
}

/** Every place where you had one, the best first. Those you were never asked about come last. */
export function bestOrder(entries: Entry[], group: DishGroup): Tried[] {
  const tried = placesIn(entries).flatMap((place) => triedAt(place, group) ?? []);
  const isPlaced = ({ at }: Tried) => at !== undefined;
  return [
    ...tried.filter(isPlaced).sort((a, b) => a.at! - b.at! || byGuess(a, b)),
    ...tried.filter((one) => !isPlaced(one)).sort(byGuess),
  ];
}

/** Those started without having had one yet. The others are known by their places. */
function readStarted(): DishGroup[] {
  try {
    const all: unknown = JSON.parse(readSetting("best-dishes") ?? "[]");
    return Array.isArray(all) ? all.filter((one): one is string => typeof one === "string") : [];
  } catch {
    return [];
  }
}

/** The dishes whose best you are finding, the one had last first. */
export function startedIn(entries: Entry[]): DishGroup[] {
  const found = entries.flatMap(({ visit }) =>
    (visit.bests ?? []).flatMap(({ dish, at }) => (at === undefined ? [] : [dish])),
  );
  return [...new Set([...found, ...readStarted()])];
}

const saidNo = (entries: Entry[], group: DishGroup) =>
  entries.some(({ visit }) =>
    visit.bests?.some(({ dish, at }) => dish === group && at === undefined),
  );

// ---- After a visit is saved

/** A question about a new place: against `others`, which are in order, between `from` and `to`. */
export type Asking = {
  group: DishGroup;
  mine: Tried;
  others: Tried[];
  from: number;
  to: number;
  asked: number;
  /** What the last answer was, and against which place. */
  last?: { answer: Answer; other: Tried };
};
export type Answer = "mine" | "other" | "same";

/** The best goes first, so that a new best takes one question. Then the middle of the rest. */
const facing = ({ from, to, asked }: Asking) => (asked === 0 ? 0 : Math.floor((from + to) / 2));
/** The place to compare with now. Nothing once it is known well enough. */
export const rivalOf = (asking: Asking): Tried | undefined =>
  asking.asked < mostQuestions && asking.from < asking.to
    ? asking.others[facing(asking)]
    : undefined;

export function answered(asking: Asking, answer: Answer): Asking {
  const other = rivalOf(asking);
  if (!other) return asking;
  const index = facing(asking);
  const next = { ...asking, asked: asking.asked + 1, last: { answer, other } };
  if (answer === "mine") return { ...next, to: index };
  // Level with it is right behind it.
  return { ...next, from: index + 1, ...(answer === "same" && { to: index + 1 }) };
}

/** Where it comes among the others, from 0. What the answers leave open is guessed. */
export function placeOf({ mine, others, from, to }: Asking) {
  const left = others.slice(from, to).findIndex((other) => byGuess(mine, other) < 0);
  return left < 0 ? to : from + left;
}

/** What the card asks about a visit that was just saved, if anything. */
export type BestStep =
  | { step: "offer"; group: DishGroup; places: number; times: number }
  | { step: "ask"; asking: Asking };

export function afterSavingBest(entries: Entry[], id: string): BestStep | undefined {
  const entry = entries.find(({ visit }) => visit.id === id);
  if (!entry) return undefined;
  const { visit, place } = entry;
  const started = startedIn(entries).filter((group) =>
    visit.dishes.some((dish) => isInGroup(dish, group)),
  );
  for (const group of started) {
    const order = bestOrder(entries, group);
    const mine = order.find((one) => one.place === place);
    if (!mine || mine.at !== undefined) continue;
    const others = order.filter(({ at }) => at !== undefined);
    // It says which one was just saved, also when a later visit there had one too.
    const dish = visit.dishes.find((one) => isInGroup(one, group))!;
    return {
      step: "ask",
      asking: {
        group,
        mine: { ...mine, visit, dish, photo: visit.photos[0] ?? mine.photo },
        others,
        from: 0,
        to: others.length,
        asked: 0,
      },
    };
  }
  for (const dish of visit.dishes) {
    // Someone who looks for their best flat white doesn't want to hear about coffee after each.
    if (started.some((group) => isInGroup(dish, group))) continue;
    const group = widestGroup(dish);
    if (!group || !isWorthFinding(group) || saidNo(entries, group)) continue;
    const having = entries.filter((one) => one.visit.dishes.some((had) => isInGroup(had, group)));
    const places = placesIn(having).length;
    // Only the first time at a place, so not at every visit until there is an answer.
    const isNewThere = having.filter((one) => one.place === place).length === 1;
    if (places >= offeredFrom && isNewThere)
      return { step: "offer", group, places, times: having.length };
  }
  return undefined;
}

// ---- Changing it

type Changes = Parameters<typeof saveBests>[0];
const without = (visit: Visit, group: DishGroup) =>
  (visit.bests ?? []).filter(({ dish }) => dish !== group);
const withAt = (visit: Visit, group: DishGroup, at?: number): Changes[number] => ({
  id: visit.id,
  bests: [...without(visit, group), at === undefined ? { dish: group } : { dish: group, at }],
});

/** The new places in line, changing as few visits as it can. `order` is how it should be. */
function inLine(group: DishGroup, order: Tried[], moved?: Tried): Changes {
  const index = moved ? order.indexOf(moved) : -1;
  const rest = order.filter((one) => one !== moved);
  const isInOrder = rest.every(
    ({ at }, place) => at !== undefined && (place === 0 || at > rest[place - 1]!.at!),
  );
  let line = order.map((_, place) => place + 1);
  if (index >= 0 && isInOrder) {
    const [before, after] = [order[index - 1]?.at, order[index + 1]?.at];
    const between =
      before === undefined
        ? (after ?? 2) - 1
        : after === undefined
          ? before + 1
          : (before + after) / 2;
    // Halved too often, there is no room left between two.
    if ((before === undefined || between > before) && (after === undefined || between < after))
      line = order.map(({ at }, place) => (place === index ? between : at!));
  }
  return order.flatMap(({ at, place, visit }, one) => {
    if (at === line[one]) return [];
    const holder = place.visits.find((other) => atIn(other, group) !== undefined) ?? visit;
    return [withAt(holder, group, line[one])];
  });
}

/** Begins, from every place where you had one so far, in the order that your own ratings suggest. */
export function startBest(group: DishGroup) {
  const entries = readEntries();
  if (startedIn(entries).includes(group)) return;
  saveSetting("best-dishes", JSON.stringify([...readStarted(), group]));
  // An earlier "No thanks" goes.
  const answers = entries
    .filter(({ visit }) => visit.bests?.some(({ dish }) => dish === group))
    .map(({ visit }) => ({ id: visit.id, bests: without(visit, group) }));
  const changes = [...answers, ...inLine(group, bestOrder(entries, group))];
  saveBests([...new Map(changes.map((one) => [one.id, one])).values()]);
}

/** "No thanks". It is kept on that visit, so that no phone of yours asks again. */
export function declineBest(group: DishGroup, visitId: string) {
  const entry = readEntries().find(({ visit }) => visit.id === visitId);
  if (entry) saveBests([withAt(entry.visit, group)]);
}

/** Forgets the order. The visits stay, and the app doesn't offer it again. */
export function stopBest(group: DishGroup) {
  saveSetting("best-dishes", JSON.stringify(readStarted().filter((one) => one !== group)));
  const placed = readEntries().filter(({ visit }) => atIn(visit, group) !== undefined);
  saveBests(
    placed.map(({ visit }, index) =>
      index === 0 ? withAt(visit, group) : { id: visit.id, bests: without(visit, group) },
    ),
  );
}

/** Puts a new place where the answers say, and gives where that is, from 0. */
export function savePlaced(asking: Asking) {
  const index = placeOf(asking);
  const { group, mine, others } = asking;
  const order = [...others.slice(0, index), mine, ...others.slice(index)];
  saveBests(inLine(group, order, mine));
  return index;
}

/** Moves one to another place in the order, from 0. */
export function moveBest(group: DishGroup, placeId: string, to: number) {
  const order = bestOrder(readEntries(), group);
  const moved = order.find(({ place }) => place.id === placeId);
  if (!moved) return;
  const rest = order.filter((one) => one !== moved);
  saveBests(inLine(group, [...rest.slice(0, to), moved, ...rest.slice(to)], moved));
}

// ---- What to say

const ordinals = "second third fourth fifth sixth seventh eighth ninth tenth".split(" ");
const nth = (number: number) => {
  const [tens, ones] = [number % 100, number % 10];
  const end = tens > 10 && tens < 14 ? "th" : (["th", "st", "nd", "rd"][ones] ?? "th");
  return `${number}${end}`;
};
/** "best", "second best", "third best". `index` counts from 0. */
export const rankWords = (index: number) =>
  index === 0 ? "best" : `${ordinals[index - 1] ?? nth(index + 1)} best`;
/** "Best for Ana", "Second for you". */
export const placedWords = (index: number) =>
  index === 0 ? "Best" : capital(ordinals[index - 1] ?? nth(index + 1));

/** Everything you had, for how you write a dish yourself. */
export const dishesOf = (entries: Entry[]) => entries.flatMap(({ visit }) => visit.dishes);

// ---- Other ideas

/** Dishes to start with: those had at most places first. `count` is how many places. */
export function dishIdeas(entries: Entry[]): { name: string; group: DishGroup; count: number }[] {
  const started = new Set(startedIn(entries));
  const found = new Map<string, { name: string; places: Set<Place> }>();
  const note = (group: DishGroup | undefined, name: string, place: Place) => {
    if (!group || started.has(group) || !isWorthFinding(group)) return;
    const one = found.get(group) ?? { name, places: new Set() };
    one.places.add(place);
    found.set(group, one);
  };
  for (const { visit, place } of entries) {
    for (const dish of eachName(visit.dishes)) {
      const wide = widestGroup(dish);
      note(wide, wide && isWide(wide) ? capital(groupNames(wide)) : dish, place);
      const own = groupCalled(dish);
      if (own !== wide) note(own, dish, place);
    }
  }
  return [...found]
    .map(([group, { name, places }]) => ({ group, name, count: places.size }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** A place on "Want to try" that says it has the dish, by its name, your note or its kind. */
export const mayHave = (
  { name, note = "", kind }: Pick<Want, "name" | "note"> & { kind: Kind },
  group: DishGroup,
) => isInGroup(name, group) || isInGroup(note, group) || (group === "coffee" && kind === "Coffee");
