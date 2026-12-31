import { loadSmallAreas } from "./areas";
import {
  endsWith,
  findPlace,
  placesSaid,
  placesVisited,
  plainWords,
  shortName,
} from "./phone-match";
import { sameName } from "./names";
import { type Place, type PlaceInfo, samePlace, type Want } from "./places";
import { mapStart } from "./search-area";
import {
  isTownName,
  movedOn,
  onTheWay,
  type SaidArea,
  type SaidTown,
  townSaid,
} from "./spoken-town";
import type { PlaceRow, Position } from "./squares";
import { allPlacesAround, metresBetween, placeOf, replacedIn } from "./uk-places";

// Looks for a place in the town that someone said, when that isn't where the search is. The phone
// compares all of that town's places itself. None of their names may be sent, only the one that is
// found or chosen, because the privacy page promises no more than the places nearby.

/** A place that someone could mean. */
export type Candidate = {
  place: PlaceInfo;
  saved?: Place | Want;
  metresAway?: number;
  /** Its name goes nowhere unless it is the one they mean, as one added by hand. */
  isPrivate: boolean;
};

/** What a town comes to. Without one, the places nearby are all there is. */
export type Elsewhere =
  | { found: Candidate; town: string }
  /** The town is clear, and the place in it isn't. `could` has those to choose from, if any. */
  | { found?: undefined; could?: Candidate[]; area: SaidArea };

/** Closer than this and the search is already there, in metres. */
const alreadyThere = 3000;
/** Longer, and choosing the place by hand is quicker. */
const patience = 4000;
/** Two entries for the same name this close are one place, listed twice. */
const sameSpot = 75;

/** They ate first, and went to the town later: "and then we went to Leeds". */
const wentLater =
  /\b(?:then|before|after that|afterwards|later)(?: \w+){0,2} (?:went|going|drove|driving|headed|heading|travelled|got the train)(?: (?:back|over|up|down|on))?$/;

/**
 * Whether the town was only on the way to a place nearby: "we met in Stockport first and then got the
 * train to Pier Nine". Only when they say that they moved on. Anything unclear is looked for there.
 */
function isPassed({ isSure, before, after }: SaidTown, nearby: string[]) {
  if (!isSure) return false;
  return before.some((text, index) => {
    const [earlier] = placesVisited(text, nearby, isTownName);
    if (earlier) return !endsWith(text, earlier.name) && wentLater.test(plainWords(text));
    const [next] = placesVisited(after[index]!, nearby, isTownName);
    return next !== undefined && onTheWay.test(plainWords(text)) && movedOn.test(next.before);
  });
}

/** The town to look in, or undefined when the places nearby are the ones to look among. */
export async function otherTown(
  heard: string[],
  nearby: string[],
  people: string[],
  /** Where the search is looking, if it is. */
  area: Position | undefined,
): Promise<{ said: SaidTown; found?: string; isWithin: boolean } | undefined> {
  await loadSmallAreas();
  const said = await townSaid(heard, area ?? mapStart(), people);
  if (!said) return undefined;
  const found = findPlace(heard, nearby, isTownName) ?? undefined;
  // "Bristol Fish Bar" is here, and Bristol is only in its name.
  if (found && !findPlace(said.rest, nearby, isTownName)) return undefined;
  if (isPassed(said, nearby)) return undefined;
  const away = (one: SaidArea) => (area ? metresBetween(area, one.position) : Infinity);
  if (said.areas.some((one) => away(one) <= alreadyThere)) return undefined;
  // At the edge of a city, what is around you is in that city too.
  const isWithin = said.areas.some((one) => away(one) <= one.reach);
  return found && isWithin ? undefined : { said, found, isWithin };
}

type Known = { place: PlaceInfo; saved?: Place | Want; row?: PlaceRow; area: SaidArea };

const spotOf = ({ place, row }: Known): Position | undefined =>
  row ? { longitude: row[4], latitude: row[5] } : place.position;
const metresTo = (from: Position, one: Known) => {
  const spot = spotOf(one);
  return spot ? metresBetween(from, spot) : 0;
};
const isSpot = (a: Known, b: Known) => {
  const [one, two] = [spotOf(a), spotOf(b)];
  return one && two ? metresBetween(one, two) <= sameSpot : false;
};

/** Everything in a town, with your own places first. */
async function placesIn(area: SaidArea, saved: (Place | Want)[]) {
  const { rows, isAll } = await allPlacesAround(area.position, patience);
  const reach = Math.max(area.reach, 5000);
  const mine = saved
    .filter(({ position }) => !position || metresBetween(area.position, position) <= reach)
    .map((place) => ({ place, saved: place, area }));
  const ids = new Set(mine.map(({ place }) => place.overtureId).filter(Boolean));
  // One that another entry replaced goes by both names, its own and the new one.
  const renamed = rows.flatMap((row) => {
    const oldIds = ids.has(row[0]) ? [] : replacedIn(row);
    if (oldIds.length === 0) return [];
    return mine
      .filter(({ place }) => place.overtureId && oldIds.includes(place.overtureId))
      .filter(({ place }) => !sameName(place.name, row[1]))
      .map((one): Known => ({ ...one, place: { ...one.place, name: row[1] } }));
  });
  const others = rows
    .filter((row) => ![row[0], ...replacedIn(row)].some((id) => ids.has(id)))
    .map((row): Known => ({ place: { name: row[1], kind: "Restaurant" }, row, area }));
  const known: Known[] = [...mine, ...renamed, ...others];
  return { known, isAll };
}

const candidateOf = ({ place, saved, row, area }: Known): Candidate => {
  if (saved || !row) return { place, saved, isPrivate: true };
  // How far it is from the middle of the town means nothing to someone.
  const { metresAway: _, ...found } = placeOf(row, area.position);
  return { place: found, isPrivate: true };
};

/** Looks for the place in the town that was said. Undefined: go on with the places nearby. */
export async function lookElsewhere(
  { said, found: nearby, isWithin }: NonNullable<Awaited<ReturnType<typeof otherTown>>>,
  near: Candidate[],
  saved: (Place | Want)[],
): Promise<Elsewhere | undefined> {
  const [area] = said.areas;
  const here = near.filter(({ place }) => place.name === nearby);
  /** "Kiln House in Leeds", and not "Kiln House, we met in Leeds first". */
  const isRightAfter = !nearby || said.before.some((text) => endsWith(text, nearby));
  const nothing = () => {
    if (!said.isSure || isWithin) return undefined;
    return isRightAfter ? { area: area! } : { could: here, area: area! };
  };
  const towns = await Promise.all(said.areas.map((one) => placesIn(one, saved)));
  const versions = said.isSure ? said.rest : said.before.filter(Boolean);
  const isFirst = versions.length === 0;
  const results = towns.map(({ known }, index) => {
    const names = known.map(({ place }) => place.name);
    const options = { town: said.areas[index]!.name, atEnd: !said.isSure && !isFirst };
    const { sure, places } = placesSaid(isFirst ? said.rest : versions, names, options);
    const all: Known[] = [];
    for (const place of places) {
      const one = known[place]!;
      const same = all.findIndex(
        (other) =>
          (one.saved && other.saved === one.saved) ||
          (shortName(other.place.name) === shortName(one.place.name) && isSpot(other, one)),
      );
      // Of the same place twice, the one that Overture is surer of. Your own come first.
      if (same < 0) all.push(one);
      else if ((all[same]!.row?.[6] ?? 1) < (one.row?.[6] ?? 0)) all[same] = one;
    }
    // Of a chain, the ones in the middle of town first.
    const middle = said.areas[index]!.position;
    if (sure) all.sort((a, b) => metresTo(middle, a) - metresTo(middle, b));
    return { sure, all };
  });
  const clear = results.filter(({ sure }) => sure);
  const isAll = towns.every((town) => town.isAll);
  const all = (clear.length > 0 ? clear : said.isSure ? results : []).flatMap((one) => one.all);
  // Your own place without a pin is in both, when two towns have the same name.
  const fits = all.filter(
    ({ saved: mine }, at) => !mine || all.findIndex((other) => other.saved === mine) === at,
  );
  const [first] = fits;
  if (!first) return nothing();
  // At the edge of the same city, only something better than what is nearby counts.
  if (clear.length === 0 && isWithin) return undefined;

  const could = fits.map(candidateOf);
  const others = here.filter(({ place }) => !could.some((one) => samePlace(one.place, place)));
  /** The same name is around the corner too, and the town is no clear sign. */
  const isEither = others.length > 0 && !(said.isSure && isRightAfter);
  // One of your own without a pin could be anywhere.
  const isThere = first.row !== undefined || first.place.position !== undefined;
  if (clear.length > 0 && could.length === 1 && isAll && isThere && !isEither) {
    return { found: could[0]!, town: first.area.name };
  }
  return {
    could: isEither ? [...others.slice(0, 2), ...could] : could,
    area: clear.length > 0 ? first.area : area!,
  };
}
