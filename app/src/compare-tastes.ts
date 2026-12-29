import { type PersonScore, rounded, type SharedPlace } from "./list-places";

// How the scores of two people compare, in the places it is given. In a list, those are only what both put in
// that list, never anything else from either diary. For your taste twin, see `twin.ts`. Nothing here asks the
// server or draws anything.

/** Two scores this close count as agreeing. */
export const closeEnough = 1;
/** With fewer places than this, one meal would decide it. */
export const fewestShared = 3;
/** A score that says someone loved a place. */
export const lovedFrom = 8;
const mostDisagreements = 3;
const mostLoved = 10;

/** Any place, with one score for each person who may be compared. */
type Scored = { scores: PersonScore[] };
export type Compared<P extends Scored = SharedPlace> = {
  place: P;
  mine: number;
  theirs: number;
  gap: number;
};

const scoreOf = (scores: PersonScore[], personId: string) => {
  const found = scores.find((one) => one.personId === personId);
  return found && rounded(found.score);
};

export function compareTastes<P extends Scored>(places: P[], me: string, them: string) {
  const both: Compared<P>[] = [];
  const loved: { place: P; theirs: number }[] = [];
  for (const place of places) {
    const mine = scoreOf(place.scores, me);
    const theirs = scoreOf(place.scores, them);
    if (theirs === undefined) continue;
    // From the scores as they are shown, so that anyone can check it.
    if (mine !== undefined)
      both.push({ place, mine, theirs, gap: rounded(Math.abs(mine - theirs)) });
    else if (theirs >= lovedFrom) loved.push({ place, theirs });
  }
  const apart = both.filter(({ gap }) => gap > closeEnough);
  return {
    /** How many places both have reviewed. */
    shared: both.length,
    agreed: both.length - apart.length,
    disagreements: apart.sort((a, b) => b.gap - a.gap).slice(0, mostDisagreements),
    /** What the other person loved and this one hasn't reviewed in the list, the best first. */
    loved: loved.sort((a, b) => b.theirs - a.theirs).slice(0, mostLoved),
  };
}

/** The others, starting with whoever this person has the most places in common with. */
export function closestFirst(places: SharedPlace[], me: string, others: string[]) {
  const shared = new Map(others.map((one) => [one, compareTastes(places, me, one).shared]));
  return [...others].sort((a, b) => shared.get(b)! - shared.get(a)!);
}
