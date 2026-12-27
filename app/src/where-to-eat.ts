import { dishesAt, latestRating, ratingOf } from "./dish-ratings";
import {
  centreOf,
  type Fancy,
  foodAt,
  foodsOf,
  foodsSaid,
  isFood,
  isIn,
  keyOf,
  likedWords,
  widerThan,
} from "./food-kinds";
import type { Audience, Member, SharedEntry, SharedList } from "./lists";
import type { MyTaste } from "./my-taste";
import { plainName } from "./names";
import { neverFinder } from "./never";
import { wantKey } from "./outbox";
import { type Kind, kinds, type Place, type PlaceInfo, type Want } from "./places";
import type { Food, PlaceRow, Position } from "./squares";
import { doorOf, metresBetween, placeOf } from "./uk-places";

// "Where should I eat?" Works out the ideas and their order from the diary, the lists that this phone
// keeps, the scores in public lists and the files of UK places. It asks nobody and draws nothing. The
// words beside each idea are in `eat-words.ts`.

/** A place that someone scored below this is never an idea, whosever score it is. */
export const goodEnough = 6;
/** How many ideas show at first, and how many more each time. */
export const ideasAtOnce = 10;
/** Of this many ideas in a row, one is somewhere new, while there is one. */
const oneNewIn = 3;
/** Places that nobody has scored, at most. After so many, nobody is still looking. */
const mostUnscored = 60;
/** Less sure ones are too often closed. The map leaves them out too. */
const sureEnough = 0.5;
/** Two entries with the same name, number and street are one place, unless they are further apart. */
const sameDoor = 1000;

export type PublicScore = PlaceInfo & {
  overtureId: string;
  position: Position;
  score: number;
  people: number;
};
/** What this phone heard about scores in public lists, and the part of the UK that it is about. */
export type PublicScores = {
  places: PublicScore[];
  /** There are more places than were sent. */
  more: boolean;
  middle: Position;
  metres: number;
};

/** Something another person shared, and the list that it is in. */
export type Shared = SharedEntry & { listId: string };

/** Someone who shares a list or their average scores with this person. */
export type Sharer = { person: Member; lists: number; hasScores: boolean; names: string[] };
/** What someone who shares scores gave a real place, on average. */
export type Average = { personId: string; overtureId: string; score: number };

const isShared = ({ audience }: { audience: Audience }) => audience !== "me";

/** Everyone who shares scores or a list with this person, once each, by the name that they have in the diary. */
export function sharersIn(
  lists: SharedList[],
  me: string | undefined,
  agreed: (Omit<Member, "joined"> & { names: string[] })[] = [],
): Sharer[] {
  const found = new Map<string, Sharer>();
  for (const { names, ...one } of agreed) {
    const person = { ...one, name: names[0] ?? one.name, joined: true };
    const all = [...new Set([person.name, ...names, one.name])];
    found.set(one.id, { person, lists: 0, hasScores: true, names: all });
  }
  for (const { people } of lists.filter(isShared)) {
    for (const person of people) {
      if (!person.joined || person.id === me) continue;
      const known = found.get(person.id);
      if (known) known.lists += 1;
      else found.set(person.id, { person, lists: 1, hasScores: false, names: [person.name] });
    }
  }
  return [...found.values()].sort((a, b) => a.person.name.localeCompare(b.person.name));
}

/** What those people put in the lists, each thing once, although it may be in several. */
export function sharedIn(
  lists: SharedList[],
  sharers: Sharer[],
  contentOf: (listId: string) => { entries: SharedEntry[] } | undefined,
): Shared[] {
  const ids = new Set(sharers.map(({ person }) => person.id));
  const found = new Map<string, Shared>();
  for (const { id: listId } of lists.filter(isShared)) {
    for (const entry of contentOf(listId)?.entries ?? []) {
      const key = `${entry.personId}/${entry.id}`;
      if (ids.has(entry.personId) && !found.has(key)) found.set(key, { ...entry, listId });
    }
  }
  return [...found.values()];
}

/** A kind that someone likes, and what to call it: "ramen", when that is what they have. */
type Liked = { fancy: Fancy; isLove: boolean; words: string };

/** Who is meant in a reason. `you` is whoever holds the phone. */
export type Who = "you" | (string & {});

export type Score = {
  /** To one decimal place. */
  value: number;
  from: "you" | "eaters" | "sharers" | "public";
  /** Each person's own average, yours first. Empty for public lists. */
  by: { who: Who; score: number }[];
  people: number;
};

export type Idea = {
  key: string;
  place: PlaceInfo;
  /** Its ID here, when it is in the diary or on the want to try list. */
  savedId?: string;
  fancy: Fancy;
  /** From where they are, or from the middle of the town. */
  metres: number;
  score?: Score;
  /** Nobody who is eating has been, as far as this phone knows. */
  isNew: boolean;
  /** Those eating who haven't been, when someone else has. */
  newFor: Who[];
  /** Those eating who want to try it. */
  wantedBy: Who[];
  /** How many are eating. */
  eaters: number;
  /** Why a place that nobody scored or wants is here at all: who likes that kind, and which. */
  likes?: Liked & { who: Who[] };
  /** Whether we would know of a score in public lists. */
  knowsPublic: boolean;
  /** For your own: the last day there, and a dish you still love. */
  lastVisit?: string;
  visits?: number;
  lovedDish?: string;
  photo?: string;
  /** What others put in a list about it. */
  shared: Shared[];
};

export type Asked = {
  here: Position;
  /** How far from there. */
  metres: number;
  places: Place[];
  wants: Want[];
  shared: Shared[];
  /** From everyone who shares scores, eating or not. */
  averages?: Average[];
  /** The others who are eating. */
  eating: string[];
  /** Every name in the diary of each person who shares scores, by their ID. */
  diaryNames?: Map<string, string[]>;
  /** Undefined until they are here, and without a connection or an account. */
  publicScores?: PublicScores;
  rows: PlaceRow[];
  taste?: MyTaste;
  /** What they picked. */
  fancy?: Fancy;
};

const mean = (scores: number[]) => scores.reduce((sum, one) => sum + one, 0) / scores.length;
const rounded = (score: number) => Math.round(score * 10) / 10;
const add = <Key, One>(map: Map<Key, One[]>, key: Key, one: One) => {
  const some = map.get(key);
  if (some) some.push(one);
  else map.set(key, [one]);
};

// What someone likes.

/** For or against one kind, from one visit. */
type Sign = "loved" | "good" | "bad";
const goodVisit = 8;
type Been = { place: PlaceInfo; score: number; dishes: { name: string; rating?: string }[] };

/**
 * The kinds that visits show someone likes. It takes two good visits, and at least twice as many good as
 * bad ones: one visit is no habit. A kind of place is less telling than a kind of food, so it takes more.
 */
function likedIn(visits: Been[], inFiles: Map<string, Food>) {
  const signs = new Map<string, { fancy: Fancy; all: Sign[] }>();
  /** Whether they had ramen itself wherever there was ramen or noodles. */
  let isAllRamen = true;
  const note = (fancy: Fancy, sign: Sign) => {
    const key = keyOf(fancy);
    const one = signs.get(key) ?? { fancy, all: [] };
    one.all.push(sign);
    signs.set(key, one);
  };
  for (const { place, score, dishes } of visits) {
    const whole: Sign | undefined =
      score >= goodVisit ? "good" : score < goodEnough ? "bad" : undefined;
    const about = new Map<Food, Sign | undefined>();
    const food = foodAt(place, inFiles);
    if (food) about.set(food, whole);
    for (const { name, rating } of dishes) {
      const sign = rating === "loved" ? "loved" : rating === "not-again" ? "bad" : whole;
      for (const one of foodsOf(name)) {
        // One visit counts once, by the best that it says.
        if (about.get(one) !== "loved" && (rating || !about.has(one))) about.set(one, sign);
      }
    }
    for (const [one, sign] of about) if (sign) note({ food: one }, sign);
    if (about.has("ramen") && !dishes.some(({ name }) => foodsOf(name).includes("ramen"))) {
      isAllRamen = false;
    }
    // Everyone goes to restaurants.
    if (place.kind !== "Restaurant" && whole) note({ kind: place.kind }, whole);
  }
  const likes = new Map<string, Liked>();
  for (const [key, { fancy, all }] of signs) {
    const bad = all.filter((sign) => sign === "bad").length;
    const good = all.length - bad;
    if (good < ("kind" in fancy ? 3 : 2) || good < bad * 2) continue;
    const loved = all.filter((sign) => sign === "loved").length;
    const isRamen = "food" in fancy && fancy.food === "ramen" && isAllRamen;
    const words = isRamen ? "ramen" : likedWords(fancy);
    likes.set(key, { fancy, isLove: loved >= 2 || (bad === 0 && good >= 5), words });
  }
  return likes;
}

const foodsNamed = (said: string) => foodsSaid(said).map(({ food }) => food);

/** What they said themselves counts for more than what the visits show. */
function myLikes(places: Place[], taste: MyTaste | undefined, inFiles: Map<string, Food>) {
  const likes = likedIn(
    places.flatMap((place) =>
      place.visits.map(({ score, dishes, dishRatings }) => ({
        place,
        score,
        dishes: dishes.map((name) => ({
          name,
          rating: ratingOf(dishRatings, name),
        })),
      })),
    ),
    inFiles,
  );
  const notKeen = (taste?.notKeen ?? []).flatMap(foodsNamed);
  for (const [key, { fancy }] of likes) {
    if ("food" in fancy && notKeen.some((food) => isIn(fancy.food, food))) likes.delete(key);
  }
  for (const said of taste?.loves ?? []) {
    for (const food of foodsNamed(said)) {
      if (notKeen.includes(food)) continue;
      // "Noodles" or "ramen", as they said it.
      const words = food === "ramen" ? said.trim().toLowerCase() : likedWords({ food });
      likes.set(keyOf({ food }), { fancy: { food }, isLove: true, words });
    }
  }
  return likes;
}

// What someone never eats.

/** Whether a kind of food is nearly all something that this person never eats. It is no promise either way. */
function clashFinder(neverEats: string[]) {
  const find = neverFinder(neverEats);
  const named = neverEats.flatMap(foodsNamed);
  const known = new Map<string, boolean>();
  return (fancy: Fancy) => {
    const key = keyOf(fancy);
    let clashes = known.get(key);
    if (clashes === undefined) {
      const centre = centreOf(fancy);
      clashes =
        ("food" in fancy && named.some((food) => isIn(fancy.food, food))) ||
        (centre !== undefined && find(centre) !== undefined);
      known.set(key, clashes);
    }
    return clashes;
  };
}

// The ideas.

type Found = {
  place: PlaceInfo;
  mine?: Place;
  want?: Want;
  shared: Shared[];
  open?: PublicScore;
  averages: Average[];
};

const isAllNotAgain = (place: Place) => {
  const rated = dishesAt(place).flatMap(({ rating }) => rating ?? []);
  return rated.length > 0 && rated.every((rating) => rating === "not-again");
};

/** Whether they would rather not go back: by their average, by the last time, or by every dish. */
const isPoor = (place: Place) =>
  place.score < goodEnough || place.visits[0].score < goodEnough || isAllNotAgain(place);

/** All of them, the best first. */
export function findIdeas(asked: Asked): Idea[] {
  const { here, metres: reach, places, wants, shared, eating, publicScores, rows } = asked;
  const inFiles = filesFood(rows);
  const clashes = clashFinder(asked.taste?.neverEats ?? []);
  const awayOf = ({ position }: PlaceInfo) => (position ? metresBetween(here, position) : Infinity);
  const isHere = (place: PlaceInfo) => awayOf(place) <= reach;

  const found = new Map<string, Found>();
  const at = (place: PlaceInfo) => {
    const key = wantKey(place);
    const one = found.get(key) ?? { place, shared: [], averages: [] };
    found.set(key, one);
    return one;
  };
  for (const place of places) if (isHere(place)) at(place).mine = place;
  for (const want of wants) if (isHere(want)) at(want).want = want;
  for (const entry of shared) if (isHere(entry.place)) at(entry.place).shared.push(entry);
  for (const average of averagesInFiles(asked))
    if (isHere(average.place)) at(average.place).averages.push(average);
  for (const place of publicInFiles(publicScores?.places ?? [], rows, here)) {
    if (isHere(place)) at(place).open = place;
  }

  const fancyOf = (place: PlaceInfo): Fancy => {
    const food = foodAt(place, inFiles);
    return food ? { food } : { kind: place.kind };
  };
  /** One whose food nobody knows is there for a dish that someone had. */
  const hasDish = ({ mine, shared: all }: Found, food: Food) =>
    [...(mine?.visits ?? []), ...all.flatMap(({ visit }) => visit ?? [])]
      .flatMap(({ dishes }) => dishes)
      .some((dish) => foodsOf(dish).some((one) => isIn(one, food)));
  const isFancied = (one: Found, fancy: Fancy) => {
    const picked = asked.fancy;
    if (!picked) return true;
    if ("kind" in picked) return one.place.kind === picked.kind;
    if ("food" in fancy) return isIn(fancy.food, picked.food);
    const isForMeals = fancy.kind === "Restaurant" || fancy.kind === "Takeaway";
    return isForMeals && hasDish(one, picked.food);
  };
  const knowsPublic = (place: PlaceInfo) =>
    publicScores !== undefined &&
    !publicScores.more &&
    place.overtureId !== undefined &&
    place.position !== undefined &&
    metresBetween(publicScores.middle, place.position) <= publicScores.metres;

  const scored: Idea[] = [];
  const wanted: Idea[] = [];
  for (const [key, one] of found) {
    const { place, mine, want } = one;
    const fancy = fancyOf(place);
    if (!isFancied(one, fancy) || clashes(fancy) || (mine && isPoor(mine))) continue;
    const byPerson = new Map<string, number[]>();
    for (const { personId, visit } of one.shared) if (visit) add(byPerson, personId, visit.score);
    // It counts every visit of theirs, so it goes before the ones that happen to be in a list.
    for (const { personId, score } of one.averages) byPerson.set(personId, [score]);
    const others = [...byPerson].map(([who, scores]) => ({ who, score: mean(scores) }));
    const eaters = others.filter(({ who }) => eating.includes(who));
    // One of them wouldn't want to go back, however good the average.
    if (eaters.some(({ score }) => score < goodEnough)) continue;
    const score = scoreOf(mine, eaters, others, one.open);
    if (score && score.value < goodEnough) continue;

    const withYou = new Set(mine?.visits.flatMap(({ people }) => people.map(plainName)));
    const wasWithYou = (who: string) =>
      asked.diaryNames?.get(who)?.some((name) => withYou.has(plainName(name))) ?? false;
    const been = new Set<Who>([
      ...(mine ? ["you"] : []),
      ...eaters.map(({ who }) => who),
      ...eating.filter(wasWithYou),
    ]);
    const everyone: Who[] = ["you", ...eating];
    const wantedBy: Who[] = [
      ...(want ? ["you"] : []),
      ...eating.filter((who) => one.shared.some((e) => !e.visit && e.personId === who)),
    ];
    const idea: Idea = {
      key,
      place: infoOf(place),
      savedId: mine?.id ?? want?.id,
      fancy,
      metres: awayOf(place),
      score,
      isNew: been.size === 0,
      newFor: been.size === 0 ? [] : everyone.filter((who) => !been.has(who)),
      wantedBy,
      eaters: everyone.length,
      knowsPublic: knowsPublic(place),
      lastVisit: mine?.visits[0].visitedOn,
      visits: mine?.visits.length,
      lovedDish: mine && lovedAt(mine),
      photo: mine && bestPhoto(mine),
      shared: one.shared,
    };
    if (score) scored.push(idea);
    else if (wantedBy.length > 0) wanted.push(idea);
  }
  scored.sort(
    (a, b) =>
      b.score!.value - a.score!.value ||
      b.score!.people - a.score!.people ||
      a.metres - b.metres ||
      a.key.localeCompare(b.key),
  );
  wanted.sort((a, b) => b.wantedBy.length - a.wantedBy.length || a.metres - b.metres);
  return withSomewhereNew([
    ...scored,
    ...wanted,
    ...unscored(asked, inFiles, found, clashes, knowsPublic),
  ]);
}

/**
 * With the name, address and position from the place files, where they have it. The answer's own come from
 * people's phones.
 */
function publicInFiles(scores: PublicScore[], rows: PlaceRow[], here: Position): PublicScore[] {
  const ids = new Set(scores.map(({ overtureId }) => overtureId));
  const real = new Map(rows.filter(([id]) => ids.has(id)).map((row) => [row[0], row]));
  return scores.map((score) => {
    const row = real.get(score.overtureId);
    if (!row) return score;
    const { name, kind, address, position } = placeOf(row, here);
    return { ...score, name, kind, address, position };
  });
}

/**
 * With the place itself, from the diary, the lists or the place files. The server sends only its ID. One that
 * this phone doesn't know, or doesn't have yet, can't be shown.
 */
function averagesInFiles({ averages = [], places, wants, shared, rows, here }: Asked) {
  if (averages.length === 0) return [];
  const ids = new Set(averages.map(({ overtureId }) => overtureId));
  const known = new Map<string, PlaceInfo>();
  const note = (place: PlaceInfo) => {
    if (place.overtureId && ids.has(place.overtureId)) known.set(place.overtureId, place);
  };
  for (const row of rows) if (ids.has(row[0])) note(placeOf(row, here));
  for (const { place } of shared) note(place);
  for (const want of wants) note(want);
  for (const place of places) note(place);
  return averages.flatMap((average) => {
    const place = known.get(average.overtureId);
    return place ? [{ ...average, place }] : [];
  });
}

const infoOf = ({ name, kind, overtureId, address, position }: PlaceInfo): PlaceInfo => ({
  name,
  kind,
  overtureId,
  address,
  position,
});

/** Theirs who are eating, else those they share a list with, else the average in public lists. */
function scoreOf(
  mine: Place | undefined,
  eaters: Score["by"],
  others: Score["by"],
  open: PublicScore | undefined,
): Score | undefined {
  const of = (from: Score["from"], by: Score["by"]): Score => ({
    value: rounded(mean(by.map(({ score }) => score))),
    from,
    by: by.map(({ who, score }) => ({ who, score: rounded(score) })),
    people: by.length,
  });
  const eating = [
    ...(mine ? [{ who: "you", score: mean(mine.visits.map(({ score }) => score)) }] : []),
    ...eaters,
  ];
  if (eating.length > 0) return of(mine && eaters.length === 0 ? "you" : "eaters", eating);
  if (others.length > 0) return of("sharers", others);
  return open && { value: open.score, from: "public", by: [], people: open.people };
}

const lovedAt = (place: Place) =>
  place.visits
    .flatMap(({ dishes }) => dishes)
    .find((dish) => latestRating(place, dish) === "loved");

function bestPhoto({ visits }: Place) {
  let best: Place["visits"][number] | undefined;
  for (const visit of visits) {
    if (visit.photos.length > 0 && (!best || visit.score > best.score)) best = visit;
  }
  return best?.photos[0];
}

let lastFiles: { rows: PlaceRow[]; food: Map<string, Food> } | undefined;
/** The kind of food of each place that has one, read once for each area. */
export function filesFood(rows: PlaceRow[]) {
  if (lastFiles?.rows !== rows) {
    const food = new Map<string, Food>();
    for (const row of rows) if (isFood(row[7])) food.set(row[0], row[7]);
    lastFiles = { rows, food };
  }
  return lastFiles.food;
}

/** Places nearby of a kind that someone likes, or that they picked, a few of each kind in turn. */
function unscored(
  asked: Asked,
  inFiles: Map<string, Food>,
  known: Map<string, Found>,
  clashes: (fancy: Fancy) => boolean,
  knowsPublic: (place: PlaceInfo) => boolean,
): Idea[] {
  const { here, metres: reach, places, shared, eating, rows, taste, fancy: picked } = asked;
  const averages = eating.length > 0 ? averagesInFiles(asked) : [];
  const liked = new Map<string, Liked & { who: Who[] }>();
  const note = (who: Who, likes: ReturnType<typeof likedIn>) => {
    for (const [key, { fancy, isLove, words }] of likes) {
      const one = liked.get(key) ?? { who: [], fancy, isLove, words };
      one.who.push(who);
      if (one.words !== words) one.words = likedWords(fancy);
      one.isLove &&= isLove;
      liked.set(key, one);
    }
  };
  note("you", myLikes(places, taste, inFiles));
  for (const person of eating) {
    const visits = shared.flatMap(({ personId, place, visit }): Been[] =>
      visit && personId === person
        ? [{ place, score: visit.score, dishes: visit.dishes.map((name) => ({ name })) }]
        : [],
    );
    // A place in a list says more, because it comes with dishes.
    const inLists = new Set(visits.map(({ place }) => wantKey(place)));
    for (const { personId, place, score } of averages) {
      if (personId === person && !inLists.has(wantKey(place)))
        visits.push({ place, score, dishes: [] });
    }
    note(person, likedIn(visits, inFiles));
  }
  if (picked && !liked.has(keyOf(picked))) {
    liked.set(keyOf(picked), {
      who: [],
      fancy: picked,
      isLove: false,
      words: likedWords(picked),
    });
  }

  const byLike = new Map<string, Idea[]>();
  const nearby: { idea: Idea; sure: number }[] = [];
  for (const row of rows) {
    if (row[6] < sureEnough) continue;
    const place = placeOf(row, here);
    if (place.metresAway > reach || known.has(wantKey(place))) continue;
    const food = foodAt(place, inFiles);
    const fancy: Fancy = food ? { food } : { kind: place.kind };
    const isPicked =
      !picked || ("kind" in picked ? place.kind === picked.kind : food && isIn(food, picked.food));
    if (!isPicked || clashes(fancy)) continue;
    const under = food && widerThan(food);
    const likes =
      (food && liked.get(keyOf({ food }))) ||
      (under && liked.get(keyOf({ food: under }))) ||
      liked.get(keyOf({ kind: place.kind }));
    if (!likes) continue;
    const idea: Idea = {
      key: wantKey(place),
      place: infoOf(place),
      fancy,
      metres: place.metresAway,
      isNew: true,
      newFor: [],
      wantedBy: [],
      eaters: eating.length + 1,
      likes,
      knowsPublic: knowsPublic(place),
      shared: [],
    };
    nearby.push({ idea, sure: row[6] });
  }
  // The files list some places twice. Yours stays, and then the one that Overture is surer of.
  const doors = new Map<string, PlaceInfo[]>();
  const isListed = (place: PlaceInfo) => {
    const door = doorOf(place);
    if (!door) return false;
    const listed = doors.get(door)?.some(({ position }) => {
      return position && place.position && metresBetween(position, place.position) <= sameDoor;
    });
    if (!listed) add(doors, door, place);
    return listed;
  };
  for (const { place } of known.values()) isListed(place);
  nearby.sort((a, b) => b.sure - a.sure || a.idea.metres - b.idea.metres);
  for (const { idea } of nearby) {
    if (!isListed(idea.place)) add(byLike, keyOf(idea.likes!.fancy), idea);
  }
  const order = [...liked.values()]
    .sort(
      (a, b) =>
        b.who.length - a.who.length ||
        Number(b.isLove) - Number(a.isLove) ||
        Number("food" in b.fancy) - Number("food" in a.fancy),
    )
    .flatMap(({ fancy }) => byLike.get(keyOf(fancy)) ?? []);
  const queues = [...new Set(order.map(({ likes }) => keyOf(likes!.fancy)))].map((key) =>
    byLike.get(key)!.sort((a, b) => a.metres - b.metres),
  );
  const ideas: Idea[] = [];
  for (let turn = 0; ideas.length < mostUnscored && queues.some((one) => one[turn]); turn += 1) {
    for (const queue of queues) if (queue[turn]) ideas.push(queue[turn]!);
  }
  return ideas.slice(0, mostUnscored);
}

/** Brings the next new place forward whenever there would be too many in a row where they have been. */
export function withSomewhereNew<One extends { isNew: boolean }>(ideas: One[]): One[] {
  const fresh = ideas.filter(({ isNew }) => isNew);
  const been = ideas.filter(({ isNew }) => !isNew);
  const place = new Map(ideas.map((idea, index) => [idea, index]));
  const all: One[] = [];
  let inARow = 0;
  while (fresh.length > 0 && been.length > 0) {
    const isFreshNext = place.get(fresh[0]!)! < place.get(been[0]!)! || inARow === oneNewIn - 1;
    all.push((isFreshNext ? fresh : been).shift()!);
    inARow = isFreshNext ? 0 : inARow + 1;
  }
  return [...all, ...fresh, ...been];
}

/** How many kinds of food come straight after Coffee, before the other kinds of place. */
const foodsFirst = 3;

/** What to pick from: the app's kinds of place, and the kinds of food that are here, the liked ones first. */
export function fanciesHere({
  here,
  metres,
  places,
  wants,
  shared,
  publicScores,
  rows,
  taste,
}: Omit<Asked, "eating" | "fancy">): Fancy[] {
  const inFiles = filesFood(rows);
  const likes = myLikes(places, taste, inFiles);
  const clashes = clashFinder(taste?.neverEats ?? []);
  const count = new Map<Food, number>();
  const note = (food: Food | undefined) => {
    if (food) count.set(food, (count.get(food) ?? 0) + 1);
  };
  const seen = new Set<string>();
  for (const row of rows) {
    const position = { longitude: row[4], latitude: row[5] };
    if (row[6] < sureEnough || metresBetween(here, position) > metres) continue;
    seen.add(row[0]);
    note(isFood(row[7]) ? row[7] : foodsOf(row[1])[0]);
  }
  for (const place of [
    ...places,
    ...wants,
    ...shared.map((entry) => entry.place),
    ...(publicScores?.places ?? []),
  ]) {
    if (!place.position || metresBetween(here, place.position) > metres) continue;
    if (!place.overtureId || !seen.has(place.overtureId)) note(foodAt(place, inFiles));
  }
  // "Japanese" is there for a sushi place and a ramen place, but not for two sushi places.
  const under = new Map<Food, Food[]>();
  for (const food of count.keys()) {
    const group = widerThan(food);
    if (group) add(under, group, food);
  }
  for (const [group, some] of under) {
    if (!count.has(group) && some.length < 2) continue;
    const all = some.reduce((sum, food) => sum + count.get(food)!, 0);
    count.set(group, (count.get(group) ?? 0) + all);
  }
  const isLiked = (food: Food) => Number(likes.has(keyOf({ food })));
  const foods = [...count]
    .filter(([food]) => !clashes({ food }))
    .sort(([a, manyA], [b, manyB]) => isLiked(b) - isLiked(a) || manyB - manyA)
    .map(([food]): Fancy => ({ food }));
  const [first, ...others] = kinds.map((kind: Kind): Fancy => ({ kind }));
  return [first!, ...foods.slice(0, foodsFirst), ...others, ...foods.slice(foodsFirst)];
}
