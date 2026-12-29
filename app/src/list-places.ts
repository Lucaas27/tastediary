import type { Member, SharedEntry } from "./lists";
import { wantKey } from "./outbox";
import { countOf, listed, samePlace } from "./places";

// Turns what people put in a shared list into places, with everyone's scores. Nothing here asks the
// server or draws anything.

/** Whose list it is and who is in it, for the parts of a screen that name people. */
export type Group = {
  listId: string;
  ownerId?: string;
  /** Whoever is holding the phone. */
  me?: string;
  people: Member[];
  /** People from outside a public list who said something in it. */
  guests?: Member[];
  /** When the server last answered. */
  asOf?: number;
  /** Whether this person is in it with someone else, and it isn't "Only me". */
  isTogether?: boolean;
  /** For someone looking at a public list that they aren't in. */
  isPublic?: boolean;
  /** For those at a meal, who needn't be in any list. See meals.ts. */
  isMeal?: boolean;
  /** Asks for that public list again, because the phone never keeps it. */
  reload?: () => Promise<void>;
};

export type Reviewed = SharedEntry & Required<Pick<SharedEntry, "visit">>;

export type PersonScore = { personId: string; score: number };

/** A place in a shared list, with everything anyone put there about it. */
export type SharedPlace = {
  /** Goes in the address of the place's screen. */
  key: string;
  place: SharedEntry["place"];
  /** Another place in the list has the same name, so its address must be shown. */
  sharesName: boolean;
  /** The latest visit first. */
  visits: Reviewed[];
  /** From people who want to go, the latest first. */
  wants: SharedEntry[];
  /** One for each person who has been, not yet rounded. The highest first. Hidden ones aren't in it. */
  scores: PersonScore[];
  /** Whoever has been, but whose every score there is hidden from you for now. */
  hidden: string[];
};

const isReviewed = (entry: SharedEntry): entry is Reviewed => entry.visit !== undefined;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** To one decimal place, like every score. */
export const rounded = (score: number) => Math.round(score * 10) / 10;

export const entryKey = ({ personId, id }: Pick<SharedEntry, "personId" | "id">) =>
  `${personId}/${id}`;

/** Which scores are hidden from you for now, by `entryKey`, and the meal each is in. See hidden-scores.ts. */
export type Hidden = ReadonlyMap<string, string>;

/** Takes out what gives a hidden score away. The place, the day, the dishes and the photos stay. */
export function withoutHidden<T extends SharedEntry>(entry: T, hidden: Hidden): T {
  const hiddenIn = hidden.get(entryKey(entry));
  if (!hiddenIn || !entry.visit) return entry;
  return { ...entry, hiddenIn, visit: { ...entry.visit, score: undefined, note: undefined } };
}

/** The same place put in by several people is one place, by the diary's own rule. */
export function groupPlaces(all: SharedEntry[], hidden: Hidden): SharedPlace[] {
  const entries = all.map((entry) => withoutHidden(entry, hidden));
  const byId = new Map<string, SharedEntry[]>();
  const byName: SharedEntry[][] = [];
  for (const entry of entries) {
    const { overtureId } = entry.place;
    // Real places are found by ID at once. Only the few without one are compared one by one.
    const group = overtureId
      ? byId.get(overtureId)
      : byName.find(([first]) => first && samePlace(first.place, entry.place));
    if (group) group.push(entry);
    else if (overtureId) byId.set(overtureId, [entry]);
    else byName.push([entry]);
  }
  const places = [...byId.values(), ...byName].map(placeFrom);
  const named = new Map<string, SharedPlace>();
  for (const place of places) {
    const name = place.place.name.trim().toLocaleLowerCase("en-GB");
    const other = named.get(name);
    if (other) other.sharesName = place.sharesName = true;
    named.set(name, place);
  }
  return places;
}

function placeFrom(entries: SharedEntry[]): SharedPlace {
  const newest = [...entries].sort((a, b) => b.addedAt - a.addedAt);
  const visits = newest
    .filter(isReviewed)
    .sort((a, b) => b.visit.visitedOn.localeCompare(a.visit.visitedOn));
  const byPerson = new Map<string, number[]>();
  for (const { personId, visit } of visits) {
    if (visit.score === undefined) continue;
    byPerson.set(personId, [...(byPerson.get(personId) ?? []), visit.score]);
  }
  const { place } = newest[0]!;
  return {
    key: wantKey(place),
    // One person may have added it before it had an address.
    place: { ...place, address: newest.find((entry) => entry.place.address)?.place.address },
    sharesName: false,
    visits,
    wants: newest.filter((entry) => !isReviewed(entry)),
    scores: [...byPerson]
      .map(([personId, scores]) => ({ personId, score: mean(scores) }))
      .sort((a, b) => b.score - a.score),
    hidden: [...new Set(visits.map(({ personId }) => personId))].filter((id) => !byPerson.has(id)),
  };
}

/**
 * Finds a place by any way its people wrote it, so its address works after one of them leaves. A
 * notification knows only one visit, so that finds its place too.
 */
export const findPlace = (places: SharedPlace[], key: string) =>
  places.find((place) =>
    entriesOf(place).some((entry) => wantKey(entry.place) === key || entryKey(entry) === key),
  );

export const entriesOf = ({ visits, wants }: SharedPlace): SharedEntry[] => [...visits, ...wants];

/** Everyone counts once, however often they went. Zero while every score is hidden. */
const averageOf = ({ scores }: Pick<SharedPlace, "scores">) =>
  scores.length > 0 ? mean(scores.map(({ score }) => score)) : 0;

const lastAdded = (entries: SharedEntry[]) => Math.max(...entries.map(({ addedAt }) => addedAt));

/**
 * What each tab shows. A place is in one tab only: "Been" once anyone has been. The best come
 * first, those with only hidden scores last, and the one reviewed last is also at the top of the screen.
 */
export function arrange(places: SharedPlace[]) {
  const been = places
    .filter(({ visits }) => visits.length > 0)
    .sort(
      (a, b) =>
        averageOf(b) - averageOf(a) ||
        b.visits[0]!.visit.visitedOn.localeCompare(a.visits[0]!.visit.visitedOn),
    );
  const latest = been.reduce<SharedPlace | undefined>(
    (top, place) => (top && lastAdded(top.visits) >= lastAdded(place.visits) ? top : place),
    undefined,
  );
  return {
    latest,
    been,
    toTry: places
      .filter(({ visits }) => visits.length === 0)
      .sort((a, b) => lastAdded(b.wants) - lastAdded(a.wants)),
  };
}

/** Everyone in the list who said "Interested" about a place to try. Someone who left never counts. */
export const interestedIn = ({ people }: Group, { wants }: SharedPlace) =>
  people.map(({ id }) => id).filter((id) => wants.some((want) => want.interested?.includes(id)));

/** The places both of two people are interested in. In a bigger group, those most would go to first. */
export function pickTogether(group: Group, toTry: SharedPlace[]) {
  const isPair = group.people.length === 2;
  return toTry
    .map((place) => ({ place, count: interestedIn(group, place).length }))
    .filter(({ count }) => count >= (isPair ? 2 : 1))
    .sort((a, b) => b.count - a.count)
    .map(({ place }) => place);
}

/** "You’re both interested", or who is. */
export function interestLine(group: Group, who: string[]) {
  const all = group.people.length;
  if (who.length === 0) return undefined;
  if (who.length === all) {
    return all === 2 ? "You’re both interested" : `All ${all} of you are interested`;
  }
  if (all > 2) return `${who.length} of ${all} interested: ${namesOf(group, who)}`;
  return who[0] === group.me ? "You’re interested" : `${nameOf(group, who[0]!)} is interested`;
}

export type Cups = {
  /** Missing if this person hasn't been. */
  mine?: number;
  /**
   * One other person's score, or the average of everyone who has been, or whose are hidden for now. Missing
   * if nobody else has been.
   */
  other?: PersonScore | { people: number; score: number } | HiddenScore;
};
export type HiddenScore = { hidden: string[] };
/** The person whose score a cup shows or hides. An average is nobody's. */
export const whoseCup = (other: Cups["other"]) =>
  !other
    ? undefined
    : "personId" in other
      ? other.personId
      : "hidden" in other && other.hidden.length === 1
        ? other.hidden[0]
        : undefined;

/**
 * The two scores to show. One other person's is shown as theirs. With more, it is the average,
 * which counts this person's score too. Hidden ones show only when there is no other score.
 */
export function cupsOf(
  place: Pick<SharedPlace, "scores" | "hidden">,
  me: string | undefined,
): Cups {
  const mine = place.scores.find(({ personId }) => personId === me);
  const others = place.scores.filter((one) => one !== mine);
  const [first] = others;
  return {
    mine: mine && rounded(mine.score),
    other:
      others.length > 1
        ? { people: place.scores.length, score: rounded(averageOf(place)) }
        : first
          ? { ...first, score: rounded(first.score) }
          : place.hidden.length > 0
            ? { hidden: place.hidden }
            : undefined,
  };
}

/**
 * The entry that "I've been too" starts from: a visit you were at and haven't scored, or else someone
 * else's latest.
 */
export function entryToFollow(place: SharedPlace, me: string | undefined) {
  const entries = entriesOf(place);
  return (
    entries.find(({ hiddenIn }) => hiddenIn) ??
    entries.find(({ personId }) => personId !== me) ??
    entries[0]!
  );
}

/** Their photos of a place, those from the highest-scored visit first, and from hidden ones last. */
export const shotsOf = ({ visits }: Pick<SharedPlace, "visits">) =>
  [...visits]
    .sort((a, b) => (b.visit.score ?? 0) - (a.visit.score ?? 0))
    .flatMap(({ personId, id, visit }) => visit.photos.map((photo) => ({ personId, id, photo })));

export const personIn = ({ people, guests = [] }: Group, personId: string) =>
  [...people, ...guests].find(({ id }) => id === personId);
export const nameOf = (group: Group, personId: string) =>
  personId === group.me ? "You" : (personIn(group, personId)?.name ?? "Someone");

/** Names for the middle of a sentence, with "you" last. */
export const namesOf = (group: Group, ids: string[]) =>
  listed([
    ...ids.filter((id) => id !== group.me).map((id) => nameOf(group, id)),
    ...(group.me && ids.includes(group.me) ? ["you"] : []),
  ]);

export type News = { total: number; from: string[]; text: string };

/**
 * What the others added since this person last looked. The server says only how many, and those
 * are the latest ones.
 */
export function newsIn(
  entries: SharedEntry[],
  count: number,
  me: string | undefined,
): News | undefined {
  const all = entries.flatMap((entry) => [
    {
      what: entry.visit ? "review" : "place to try",
      personId: entry.personId,
      at: entry.addedAt,
    },
    ...entry.comments.map(({ personId, at }) => ({ what: "comment", personId, at })),
    ...entry.reactions.map(({ personId, at }) => ({ what: "reaction", personId, at })),
  ]);
  const latest = all
    .filter(({ personId }) => personId !== me)
    .sort((a, b) => b.at - a.at)
    .slice(0, count);
  if (latest.length === 0) return undefined;
  const kinds = (["review", "comment", "reaction", "place to try"] as const).flatMap((what) => {
    const many = latest.filter((one) => one.what === what).length;
    if (many === 0) return [];
    if (many === 1) return `a ${what}`;
    return what === "place to try" ? `${many} places to try` : countOf(many, what);
  });
  return {
    total: latest.length,
    from: [...new Set(latest.map(({ personId }) => personId))],
    text: listed(kinds),
  };
}
