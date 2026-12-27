import { readSetting, saveSetting } from "./settings";
import type { Position } from "./squares";
import { finder, metresBetween, searchable } from "./uk-places";

// The UK's towns, for browsing public lists. `place-data/src/towns.ts` makes the file.

export type Town = {
  name: string;
  /** Empty when it says no more than the name. */
  county: string;
  latitude: number;
  longitude: number;
  /** How far its places reach from the middle. */
  km: number;
};

const reach = (people: number) =>
  people > 5_000_000 ? 20 : people > 250_000 ? 8 : people > 50_000 ? 5 : 3;

type Listed = { town: Town; words: ReturnType<typeof searchable> };
let all: Listed[] | undefined;
/** The biggest first. Read only once someone looks for a town. */
function towns() {
  all ??= (require("./towns.json") as [string, string, number, number, number][]).map(
    ([name, county, latitude, longitude, people]) => ({
      town: { name, county, latitude, longitude, km: reach(people) },
      words: searchable(name, county),
    }),
  );
  return all;
}

/** Every town with its name as it is compared, the biggest first. */
export const listedTowns = () => towns().map(({ town, words }) => ({ town, plain: words.name }));

/** How well each town matches, from above 0 to 1, with the biggest first. */
export function matchTowns(text: string) {
  const match = finder(text);
  return towns()
    .map(({ town, words }) => ({ town, score: match(words) }))
    .filter(({ score }) => score > 0);
}

/** Those whose names start with the words come before those that only contain them. */
export function findTowns(text: string, limit = 12) {
  if (text.trim() === "") {
    return towns()
      .slice(0, limit)
      .map(({ town }) => town);
  }
  const matches = matchTowns(text);
  const starts = matches.filter(({ score }) => score >= 0.9);
  const others = matches.filter(({ score }) => score < 0.9);
  return [...starts, ...others].slice(0, limit).map(({ town }) => town);
}

/** The town whose middle is the closest. */
export function nearestTown(position: Position) {
  let best: { town: Town; metres: number } | undefined;
  for (const { town } of towns()) {
    const metres = metresBetween(position, town);
    if (!best || metres < best.metres) best = { town, metres };
  }
  return best!.town;
}

const kmPerDegree = 111.2;

/** The biggest town that reaches this far, as people would call it: Soho is in London. Only for the UK. */
export function cityAt({ longitude, latitude }: Position) {
  // Flat sums without square roots, because a big diary asks this thousands of times. Over the UK
  // they are near enough.
  const north = kmPerDegree;
  const east = kmPerDegree * Math.cos((latitude * Math.PI) / 180);
  let nearest: Town | undefined;
  let least = Infinity;
  for (const { town } of towns()) {
    const x = (town.longitude - longitude) * east;
    const y = (town.latitude - latitude) * north;
    const squared = x * x + y * y;
    // The biggest come first.
    if (squared < town.km * town.km) return town;
    if (squared < least) {
      nearest = town;
      least = squared;
    }
  }
  return nearest!;
}

const nameInFull = ({ name, county }: Town) => `${name}, ${county}`;

/** Further from every UK town than this is somewhere else. */
const farthest = 50_000;

/** The town someone is in or closest to. Undefined outside the UK. */
export function townNear(position: Position) {
  const town = nearestTown(position);
  return metresBetween(position, town) <= farthest ? town : undefined;
}

/** The town chosen last, on this phone only. */
export function lastTown() {
  const saved = readSetting("town");
  return saved === undefined
    ? undefined
    : towns().find(({ town }) => nameInFull(town) === saved)?.town;
}
export const keepTown = (town: Town) => saveSetting("town", nameInFull(town));
