import type { Rating } from "./dish-ratings";
import { dateWords, type DatesSaid, findDates } from "./diary-dates";
import { foodCalled, foodsIn, singles } from "./food-kinds";
import { foodsKnown } from "./food-words";
import { plainWords, shortName, similar, soundOf, type Token, tokensOf } from "./phone-match";
import { type Entry, type Kind } from "./places";
import { type SaidArea, townSaid } from "./spoken-town";
import type { Food, Position } from "./squares";
import { listedTowns } from "./towns";
import { metresBetween } from "./uk-places";

// "Where did I have that great ramen last spring?": finds the dish, place, person, town, dates and score in
// a question about the diary, on the phone, by rules. Nothing of it is sent. Every word is either
// understood or given back in `missed`, so that an answer never quietly leaves something out.

export type Filter =
  /**
   * `words` are all in the name of one dish, each in one of its spellings. A dish or a place of the kind
   * `food` counts too.
   */
  | { type: "food"; label: string; words: string[][]; food?: Food }
  | { type: "kind"; label: string; kind: Kind }
  | { type: "place"; label: string; ids: string[] }
  /** More than one name when both could be meant: "Sam Low or Sam Okoro". */
  | { type: "person"; label: string; names: string[] }
  | { type: "town"; label: string; areas: SaidArea[] }
  | ({ type: "dates" } & DatesSaid)
  | { type: "score"; label: string; least: number; most: number }
  | { type: "rating"; label: string; rating: Rating }
  /** Only the last visit that fits, for "What did I spend last time?" */
  | { type: "latest"; label: string };

export type Asks =
  | "visits"
  | "spent"
  | "spent on average"
  | "scored on average"
  | "count"
  | "places";

export type Question = {
  asks: Asks;
  /** What the answer is about when several visits fit: the best one, or the latest. */
  first: "best" | "latest";
  filters: Filter[];
  /** The parts that weren't understood, as they were written. */
  missed: string[];
  /** Whether it is put as a question, and not as words to search for, such as "ramen Ana" or "April". */
  isPut: boolean;
};

const listOf = (words: string) => new Set(words.split(/\s+/));

/** These say nothing more about which visits are meant. */
const fillers = listOf(
  `where wheres what whats which when whens did do does have has had having i im ive id me my mine we weve us our
   you your can could would should to a an the that this those these it its is was were are am be been being at in
   on of for with from by and there then so far ever all any some um er please hey ok tell show find list give
   search see remember know look about up out go goes going went gone get gets got getting eat eats ate eaten
   eating order orders ordered ordering try tries tried trying visit visits visited visiting diary log logged
   food foods meal meals place places somewhere spot spots thing things dish dishes time times total totals
   altogether much money sort kind type called named went like anything anywhere something
   everything everywhere    hav wat wen whre dod`,
);
/** Everything after one of these is left out: "except Ana and Tom", "food but not coffee". */
const exclusions = listOf(
  `without except excepting exclude excludes excluding excl not never no non neither but besides apart instead
   minus barring ignore ignoring omit omitting skip skipping sans unless
   didnt dont doesnt havent hasnt hadnt wasnt werent arent aint isnt`,
);
/** The one thing after one of these is the opposite, or something this can't work out. */
const turns = listOf(
  `nor or before after until till over under above below between than other least most more less`,
);
const questionWords = listOf(
  "what whats where wheres when whens which who whos whose whom why how hows wat whre",
);
/** These put a question when they come first. */
const firstWords = listOf(
  "did do does have has was were is are am can could show find list tell give search",
);
/** Real words that the diary can't answer. They are here so that none is taken for a spelling mistake. */
const beyond = listOf(
  `around lunch lunches lunchtime dinner dinners supper evening evenings morning mornings afternoon night nights midday
   cheap cheaper cheapest expensive dear dearest first second third only just every each per who whom why how many
   people friends friend family someone everyone anyone alone myself wine beer drink drinks new old open near
   nearby recently often usually sometimes always again quick quickly fancy plate plates course starter starters
   christmas birthday easter holiday holidays weekends mondays tuesdays wednesdays thursdays
   fridays saturdays sundays`,
);
const askWords = listOf(
  `spend spent spending cost costs paid pay average score scored scores rating rated price prices many often
   loved great good amazing best favourite brilliant excellent fantastic delicious terrible awful`,
);

const kindsNamed: [RegExp, Kind][] = [
  [/\b(?:coffee shops?|coffee places?|coffees?|cafes?)\b/, "Coffee"],
  [/\b(?:bakery|bakeries)\b/, "Bakery"],
  [/\b(?:takeaways?|take away|take out|takeouts?)\b/, "Takeaway"],
  // "Everything bar coffee" leaves coffee out.
  [
    /\b(?:pubs? (?:or|and) bars?|bars? (?:or|and) pubs?|pubs?|(?<!\b(?:everything|everywhere|anything|anywhere|all) )bars?)\b/,
    "Pub or bar",
  ],
  [/\b(?:restaurants?)\b/, "Restaurant"],
];
/** Whole phrases, read before any food in them. "Bubble tea" alone is something that they had. */
const kindPhrases: [RegExp, Kind][] = [
  [
    /\b(?:sweets? and desserts?|(?:sweets?|candy|chocolate|fudge|desserts?|doughnut|donut) (?:shops?|places?|parlours?))\b/,
    "Sweets and desserts",
  ],
  [/\b(?:juice|smoothie|bubble tea) (?:bars?|shops?|places?)\b/, "Drinks"],
];
const kindWords =
  "coffee coffees cafe cafes bakery bakeries takeaway takeaways pub pubs bar bars restaurant restaurants " +
  "sweet sweets juice smoothie smoothies";

/** What people call a kind of food, where its name alone doesn't say it. Keyed as `singles` has it. */
const alsoCalled = new Map<string, { food?: Food; label: string; words?: string[] }>([
  ["roast dinner", { label: "Roast", words: ["roast"] }],
  ["ramen", { food: "ramen", label: "Ramen" }],
  // These are wider than the kind, or not quite it, so the filter says both.
  ["noodle", { food: "ramen", label: "Noodles or ramen" }],
  ["curry", { food: "indian", label: "Curry or Indian" }],
  ["bbq", { food: "barbecue", label: "Barbecue" }],
  ["breakfast", { food: "breakfast", label: "Breakfast and brunch" }],
  ["brunch", { food: "breakfast", label: "Breakfast and brunch" }],
  ["veggie", { food: "vegetarian", label: "Vegetarian" }],
  ["chippy", { food: "fish_and_chips", label: "Fish and chips" }],
]);
/** "Chicken" is any dish with chicken in it here, not only a place that fries it. */
const onlyWords = listOf("chicken");

/** Before one of these, a word is something they ate, even when a place has that name. */
const beforeFood = listOf(
  "have had having ate eat eating order ordered some good great that best of",
);
const beforePerson = listOf("with and plus did");
const beforePlace = listOf("at to from visit visited in called");

/** One or more mistakes of a finger: a letter missing, extra, or two swapped. */
function isTypo(typed: string, word: string) {
  if (typed === word || typed.length < 4 || word.length < 5) return false;
  const most = word.length >= 9 ? 2 : 1;
  if (Math.abs(typed.length - word.length) > most) return false;
  const isSwapped =
    typed.length === word.length && [...typed].sort().join() === [...word].sort().join();
  if (typed[0] !== word[0] && !isSwapped) return false;
  // Another letter in a short word is more often another word, such as "plate" for "place".
  const isOtherWord = typed.length === word.length && !isSwapped && word.length < 7;
  return !isOtherWord && changes(typed, word) <= most;
}
/** How many letters to add, leave out, change or swap with the next one. */
function changes(a: string, b: string) {
  const rows = [Array.from({ length: b.length + 1 }, (_, at) => at)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const isSame = a[i - 1] === b[j - 1];
      let least = Math.min(
        rows[i - 1]![j]! + 1,
        row[j - 1]! + 1,
        rows[i - 1]![j - 1]! + Number(!isSame),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        least = Math.min(least, rows[i - 2]![j - 2]! + 1);
      }
      row.push(least);
    }
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

type Named = { ids: Set<string>; names: Set<string> };
/** Every name in a diary, ready to look up. */
type Names = {
  /** By the whole name, and by the name without "Kitchen" or the town. */
  places: Map<string, Named>;
  shortPlaces: Map<string, Named>;
  people: Map<string, Set<string>>;
  dishWords: Set<string>;
  /** Dishes of more than one word, and the parts of them, as in "mac and cheese". */
  dishRuns: Set<string>;
  positions: Position[];
  /** Everything that a spelling mistake could be meant for. */
  spelled: string[];
  /** The words of dishes by how they sound. */
  dishSounds?: Map<string, string[]>;
};
const letter = /\p{L}/u;
/** Letters that `plainWords` drops, because they are in another script. */
const isOtherScript = (text: string) =>
  [...text.normalize("NFKD")].some(
    (one) => one > "\u024f" && letter.test(one) && !/[ḀỀ-ỿ]/.test(one),
  );
/** Like `plainWords`, but a name in another script stays as it is. */
const plainly = (text: string) =>
  isOtherScript(text)
    ? text
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
        .trim()
    : plainWords(text);
/** As `tokensOf`, with the words that it drops. */
function wordsAsked(text: string) {
  const tokens: Token[] = [];
  for (const part of text.split(/\s+/).filter(Boolean)) {
    const isOther = isOtherScript(part);
    const own = isOther ? [] : tokensOf(part);
    const last = tokens.at(-1);
    if (own.length > 0) tokens.push(...own);
    // An emoji stands for a word too.
    else if (isOther || /\p{So}/u.test(part)) {
      const stop = /[.!?;。！？]$/.test(part) ? "." : /[,:、，]$/.test(part) ? "," : "";
      tokens.push({ word: plainly(part) || "?", text: part, isCapital: false, stop });
    } else if (last && !last.stop) last.stop = ",";
  }
  return tokens;
}

const longestName = 6;
// The diary is a new list whenever it changes.
const ready = new WeakMap<Entry[], Names>();
function namesOf(entries: Entry[]): Names {
  const known = ready.get(entries);
  if (known) return known;
  const names: Names = {
    places: new Map(),
    shortPlaces: new Map(),
    people: new Map(),
    dishWords: new Set(),
    dishRuns: new Set(),
    positions: [],
    spelled: [],
  };
  const places = new Set(entries.map(({ place }) => place));
  for (const { id, name, position } of places) {
    if (position) names.positions.push(position);
    const add = (to: Names["places"], called: string) => {
      const one = to.get(called) ?? { ids: new Set(), names: new Set() };
      one.ids.add(id);
      one.names.add(name);
      if (called) to.set(called, one);
    };
    const whole = plainly(name).replace(/^the (?=.)/, "");
    add(names.places, whole);
    const short = shortName(name);
    if (short !== whole) add(names.shortPlaces, short);
  }
  for (const name of new Set(entries.flatMap(({ visit }) => visit.people))) {
    const plain = plainly(name);
    for (const called of new Set([plain, plain.split(" ")[0]!])) {
      if (called)
        names.people.set(called, (names.people.get(called) ?? new Set()).add(name.trim()));
    }
  }
  for (const dish of new Set(entries.flatMap(({ visit }) => visit.dishes))) {
    const words = singles(dish);
    words.forEach((word, from) => {
      if (!/^\d*$/.test(word)) names.dishWords.add(word);
      for (let count = 2; count <= 4 && from + count <= words.length; count += 1) {
        names.dishRuns.add(words.slice(from, from + count).join(" "));
      }
    });
  }
  names.spelled = [
    ...new Set([
      ...askWords,
      ..."without except excluding apart instead besides minus".split(" "),
      ...dateWords,
      ...fillers,
      ...kindWords.split(" "),
      ...names.dishWords,
      ..."ramen noodles curry pizza burger sushi breakfast brunch chinese indian italian japanese mexican biryani".split(
        " ",
      ),
    ]),
  ];
  ready.set(entries, names);
  return names;
}

let towns: Set<string> | undefined;
const townNames = () => (towns ??= new Set(listedTowns().map(({ plain }) => plain)));

const isFoodWord = (word: string) =>
  foodsIn(word).length > 0 || foodCalled(word) !== undefined || foodsKnown(word) !== undefined;

/** A word as the dishes of the diary have it. Only one that they don't have may sound like it. */
function spellingsOf(names: Names, word: string) {
  if (names.dishWords.has(word)) return [word];
  if (!names.dishSounds) {
    names.dishSounds = new Map();
    for (const other of names.dishWords) {
      const sound = soundOf(other);
      names.dishSounds.set(sound, [...(names.dishSounds.get(sound) ?? []), other]);
    }
  }
  // "Corn" and "con" sound the same because an "r" is hardly heard, but it is always written.
  const rs = (text: string) => text.replace(/[^r]|r(?=r)/g, "").length;
  const alike = (names.dishSounds.get(soundOf(word)) ?? []).filter(
    (other) =>
      rs(other) === rs(word) && !(isFoodWord(word) && isFoodWord(other) && !isSame(word, other)),
  );
  return [word, ...alike];
}
/** Whether two words that are both foods are one food, spelled in two ways. */
const isSame = (a: string, b: string) =>
  foodsIn(a).some(({ food }) => foodsIn(b).some((other) => other.food === food));

type Part = {
  from: number;
  to: number;
  filter?: Filter;
  /** "Ana's favourite" and "what did Ana pay" ask about Ana, which nobody but her knows. */
  isTheirs?: boolean;
  /** "York" for "York Cafe", unless it turns out to be the town. */
  mayBeTown?: boolean;
};

/** What a question says, except for its town. `free` are the words that nothing has taken yet. */
class Reading {
  tokens: Token[];
  words: string[];
  parts: Part[] = [];
  asks: Asks = "visits";
  first: Question["first"] = "latest";

  constructor(
    readonly asked: string,
    readonly names: Names,
  ) {
    this.tokens = wordsAsked(asked);
    this.words = this.tokens.map(({ word }) => word);
  }
  isFree = (at: number) =>
    at < this.words.length && !this.parts.some(({ from, to }) => at >= from && at < to);
  /** Whether it belongs to a name, as in "Where The Pancakes Are". */
  isName = (at: number) =>
    this.parts.some(({ from, to, filter }) => filter !== undefined && at >= from && at < to);
  areFree(from: number, count: number) {
    return Array.from({ length: count }, (_, index) => from + index).every(this.isFree);
  }
  take(from: number, count: number, filter?: Filter, isTheirs = false) {
    this.parts.push({ from, to: from + count, filter, isTheirs });
  }
  /** The words, with "_" for each that is taken. */
  text = () => this.words.map((word, at) => (this.isFree(at) ? word : "_")).join(" ");
  /** Takes every match of a rule. */
  match(rule: RegExp, make: (found: RegExpExecArray, at: number) => Filter | boolean | void) {
    for (let from = 0; ;) {
      const text = this.text();
      const all = new RegExp(rule.source, "g");
      all.lastIndex = from;
      const found = all.exec(text);
      if (!found) return;
      from = found.index + found[0].length + 1;
      // A space at either end belongs to no word, or a word that no rule read would count as read.
      const start = found.index + found[0].length - found[0].trimStart().length;
      const at = text.slice(0, start).split(" ").length - 1;
      found[0] = found[0].trim();
      const filter = make(found, at);
      if (filter === false) continue;
      this.take(at, found[0].split(" ").length, typeof filter === "object" ? filter : undefined);
    }
  }
}

const isTurn = (word: string) => turns.has(word) || exclusions.has(word);
const isDateWord = (word: string) => dateWords.includes(word);

/** Finds the places and people of the diary, as they are written or nearly. */
function takeNames(one: Reading, how: "whole" | "nearly" | "short") {
  const isExact = how !== "nearly";
  const { names, words, tokens } = one;
  // Only a word that means nothing else can be a name with a mistake in it.
  const isOdd = words.map((word) => !isExact && !isKnown(names, word) && !isOtherScript(word));
  for (let from = 0; from < words.length; from += 1) {
    for (let count = Math.min(longestName, words.length - from); count > 0; count -= 1) {
      if (!one.areFree(from, count)) continue;
      if (!isExact && !isOdd.slice(from, from + count).includes(true)) continue;
      const run = words.slice(from, from + count).join(" ");
      // "Sam's" is often typed without its sign.
      const isOwners =
        /['’]s$/.test(tokens[from + count - 1]!.text) ||
        (count === 1 && !names.people.has(run) && names.people.has(run.replace(/s$/, "")));
      const own = isOwners ? run.replace(/s$/, "") : run;
      const before = words[from - 1] ?? "";
      const place = isExact
        ? (placeCalled(names, own, before, how) ?? placeCalled(names, run, before, how))
        : placeLike(names, run);
      const person = isExact ? names.people.get(own) : personLike(names, own);
      const isWord =
        fillers.has(own) ||
        turns.has(own) ||
        exclusions.has(own) ||
        beyond.has(own) ||
        askWords.has(own) ||
        isDateWord(own);
      // "Last April" is a month, and "in Chester" a town.
      const isWhen =
        isDateWord(own) &&
        (/^(?:in|last|since|this|during|of|until|before|after|between|past|on|\d+)$/.test(before) ||
          /^(?:20\d\d|\d{1,2})$/.test(words[from + count] ?? ""));
      if (isWhen || (!isExact && isWord)) continue;
      const isPerson =
        person &&
        !/^(?:in|near|around|at|to|on)$/.test(before) &&
        (!isWord || isDateWord(own) || beforePerson.has(before));
      const isPlace =
        place &&
        (!isWord || isDateWord(own) || beforePlace.has(before)) &&
        !(count === 1 && isFoodWord(own) && beforeFood.has(before));
      if (isPlace && !(isPerson && beforePerson.has(before))) {
        const all = [...place.names];
        const label = place.ids.size > 1 ? `${all[0]} (${place.ids.size} places)` : all[0]!;
        one.take(from, count, { type: "place", label, ids: [...place.ids] });
        // "At York" is the cafe, but "in York" and "been to York" are the town.
        one.parts.at(-1)!.mayBeTown =
          how === "short" && !names.places.has(own) && !/^(?:at|called)$/.test(before);
      } else if (isPerson) {
        const all = [...person];
        const exact = all.filter((name) => plainly(name) === own);
        const could = exact.length > 0 ? exact : all;
        // "Sam" and "sam" are one person, written two ways.
        const label = [...new Map(could.map((name) => [plainly(name), name])).values()];
        const isAlone = before === "did" && !/^and$/.test(words[from + count] ?? "");
        one.take(
          from,
          count,
          { type: "person", label: label.join(" or "), names: could },
          isOwners || isAlone,
        );
      } else continue;
      break;
    }
  }
}
function placeCalled({ places, shortPlaces }: Names, run: string, before: string, how: string) {
  const whole = places.get(run);
  const short = shortPlaces.get(run);
  // "Corner Curry" is "corner" for short, which could be any corner.
  const isClear = run.includes(" ") || beforePlace.has(before);
  if (!short || !isClear) return whole;
  // "Oak gril" is nearly "Oak Grill", so the shorter names wait until those have been looked for.
  if (!whole && how === "whole") return undefined;
  return whole
    ? {
        ids: new Set([...whole.ids, ...short.ids]),
        names: new Set([...whole.names, ...short.names]),
      }
    : short;
}
function placeLike({ places }: Names, run: string) {
  if (run.length < 6) return undefined;
  const sound = soundOf(run);
  const found = [...places].filter(([name]) => {
    if (name.length < 6 || Math.abs(name.length - run.length) > 3) return false;
    const most = name.length >= 10 ? 2 : 1;
    // Its number is what tells "Table 4" from "Table 5".
    if (name.replace(/\D/g, "") !== run.replace(/\D/g, "")) return false;
    return changes(run, name) <= most || similar(sound, soundOf(name), 0.9) >= 0.9;
  });
  return found.length === 1 ? found[0]![1] : undefined;
}
function personLike({ people }: Names, run: string) {
  const isSwapped = (name: string) =>
    name.length > 3 &&
    changes(run, name) === 1 &&
    [...run].sort().join() === [...name].sort().join();
  const found = [...people].filter(
    ([name]) => run.length > 2 && (soundOf(name) === soundOf(run) || isSwapped(name)),
  );
  return found.length === 1 ? found[0]![1] : undefined;
}

const isKnown = (names: Names, word: string) =>
  [fillers, turns, exclusions, beyond, askWords, questionWords].some((list) => list.has(word)) ||
  isDateWord(word) ||
  ` ${kindWords} `.includes(` ${word} `) ||
  names.dishWords.has(singles(word)[0] ?? word) ||
  isFoodWord(word) ||
  townNames().has(word);

/** Puts right a spelling mistake in a word that nothing knows. */
function spell(one: Reading) {
  const { names, words } = one;
  words.forEach((word, at) => {
    if (!one.isFree(at) || word.length < 4 || /\d/.test(word)) return;
    if (isKnown(names, word)) return;
    const could = names.spelled.filter((other) => isTypo(word, other));
    // "Spend" and "spent" are both fine, but not "pie" and "pier".
    const [best] = could.sort((a, b) => changes(word, a) - changes(word, b));
    if (best) words[at] = best;
  });
}

const score = (label: string, least: number, most = 10): Filter => ({
  type: "score",
  label,
  least,
  most,
});

function takeAsks(one: Reading) {
  // Money that was said is a price to look for, which this can't do, and never a score.
  const isMoney = (at: number) =>
    /[£$€]/.test(one.tokens[at]?.text ?? "") ||
    /^(?:pounds?|quid|p|euros?)$/.test(one.words[at + 1] ?? "");
  const number = "(10|[1-9])(?: ?out of 10| 10)?";
  const scored = (make: (value: number) => Filter) => (found: RegExpExecArray, at: number) => {
    const from = at + found[0].split(" ").findIndex((word) => /^\d/.test(word));
    // 8.5 is two words here.
    return !isMoney(from) && !/\d[.,]\d/.test(one.tokens[from]!.text) && make(Number(found[1]));
  };

  one.match(
    /\b(?:(?:shouldnt|should not|dont|do not|didnt|did not|wouldnt|would not|not|never)(?: i| to| want to)*(?: (?:order|have|get|eat|try|go for|bother with))?(?: \w+)? again|avoid|hated|hate|disliked|(?:didnt|did not|dont|do not|not|did i not)(?: i)? (?:like|enjoy))\b/,
    (found) =>
      // A name or a dish between them would be lost.
      !/ (?!it\b|there\b|that\b|order\b|have\b|get\b|eat\b|try\b|for\b|with\b|to\b|i\b)\w+ again$/.test(
        found[0],
      ) &&
      !found[0].includes("_") && { type: "rating", label: "Not again", rating: "not-again" },
  );
  one.match(/\b(?:loved it|loved|love)\b/, () => ({
    type: "rating",
    label: "Loved it",
    rating: "loved",
  }));
  const more = "(?: (?:or|and) (?:more|higher|over|above|better|up))";
  one.match(
    new RegExp(`\\b(?:at least |scored |gave (?:it )?|rated )?(?:an? )?${number}${more}`),
    scored((value) => score(`${value} or more`, value)),
  );
  one.match(
    new RegExp(`\\bat least (?:an? )?${number}\\b`),
    scored((value) => score(`${value} or more`, value)),
  );
  one.match(
    new RegExp(
      `\\b(?:over|above|more than|higher than|better than) (?:an? )?${number}(?! (?:times|visits|days|weeks|months))\\b`,
    ),
    scored((value) => score(`Over ${value}`, value + 0.1)),
  );
  one.match(
    new RegExp(
      `\\b(?:under|below|less than|lower than) (?:an? )?${number}(?! (?:times|visits|days|weeks|months))\\b`,
    ),
    scored((value) => score(`Under ${value}`, 1, value - 0.1)),
  );
  one.match(
    new RegExp(`\\b(?:gave|give|given|got|scored|rated)(?: it)?(?: an?)? ${number}(?! _)\\b`),
    scored((value) => score(`Score ${value}`, value, value)),
  );
  one.match(
    /\b(10|[1-9]) (?:out of )?10\b/,
    scored((value) => score(`Score ${value}`, value, value)),
  );

  one.match(
    /\b(?:(?:whats |what is |what was )?(?:my |the )?average (?:score|rating)|(?:score|rate|rated|scored)(?: \w+)? on average)\b/,
    (found) => {
      if (found[0].includes("_")) return false;
      one.asks = "scored on average";
      return true;
    },
  );
  const isAverage = /\b(?:average|averages)\b/.test(one.text());
  one.match(
    /\b(?:how much (?:money )?(?:(?:did|do|have|has|does) (?:(?:i|we|it|that) )?)?)?(?:spend|spent|spending|cost|costs|paid|pay|price|prices)\b/,
    () => {
      one.asks = isAverage ? "spent on average" : "spent";
      return true;
    },
  );
  if (one.asks === "spent on average") one.match(/\b(?:on |the |my )?average\b/, () => true);
  one.match(/\bhow much(?: money)? (?:was|were|is|for|on)\b/, () => {
    one.asks = isAverage ? "spent on average" : "spent";
    return true;
  });
  if (one.asks === "spent" || one.asks === "spent on average") {
    one.match(/\bhow much(?: money)?\b/, () => true);
  }
  one.match(
    /\bhow (?:many (?:different )?places|many (?:restaurants|pubs|cafes|bakeries|bars|(?:sweet|dessert|juice|smoothie|bubble tea) (?:shops|bars)))\b/,
    (found, at) => {
      if (one.asks !== "visits") return false;
      one.asks = "places";
      // The kind itself is still to be read.
      if (/places$/.test(found[0])) return true;
      one.take(at, 2);
      return false;
    },
  );
  one.match(/\b(?:how many (?:times|visits|meals)|how often|number of (?:times|visits))\b/, () => {
    if (one.asks !== "visits") return false;
    one.asks = "count";
    return true;
  });
  one.match(
    /\b(?:best|favourite|favorite|top|highest scoring|highest scored|highest rated)\b/,
    () => {
      one.first = "best";
      return true;
    },
  );
  const great = "(?:really |very |so |super )?";
  one.match(
    new RegExp(
      `\\b${great}(?:great|amazing|brilliant|excellent|fantastic|incredible|delicious|lovely|wonderful|outstanding|really good|very good|so good)\\b`,
    ),
    () => {
      one.first = "best";
      return score("8 or more", 8);
    },
  );
  one.match(/\b(?:good|nice|tasty)\b/, () => {
    one.first = "best";
    return score("7 or more", 7);
  });
  one.match(/\b(?:really |very |so )?(?:bad|terrible|awful|horrible|rubbish|disgusting)\b/, () =>
    score("4 or less", 1, 4),
  );
}

function takeLatest(one: Reading) {
  const isTotal = one.asks !== "visits";
  one.match(
    /\b(?:the |my )?(?:last|latest|most recent|previous) (?:time|visit|meal)\b|\b(?:last|latest|most recently|most recent)\b(?! _| \d| few| couple)/,
    () => {
      if (one.asks !== "visits" && one.asks !== "spent") return false;
      one.first = "latest";
      return isTotal ? { type: "latest", label: "Latest visit" } : true;
    },
  );
}

function takeDates(one: Reading, today: string) {
  // Of "in 2026, minus December" only the year is asked for.
  const out = leftOut(one);
  const isOut = (at: number) => out.some(({ from, to }) => at >= from && at < to);
  const text = one.words.map((word, at) => (one.isFree(at) && !isOut(at) ? word : "_"));
  const found = findDates(text.join(" "), today);
  if (!found || !one.areFree(found.at, found.count)) return;
  const { at, count, from, to, label } = found;
  one.take(at, count, { type: "dates", from, to, label });
}

function takeFood(one: Reading) {
  const { names, words } = one;
  for (const [rule, kind] of kindPhrases)
    one.match(rule, () => ({ type: "kind", label: kind, kind }));
  /** Several words that are one thing: "fish and chips", or a dish in the diary. */
  for (let from = 0; from < words.length; from += 1) {
    for (let count = 4; count > 1; count -= 1) {
      if (from + count > words.length || !one.areFree(from, count)) continue;
      const run = words.slice(from, from + count);
      const plain = singles(run.join(" "));
      const food = foodCalled(run.join(" "));
      const isDish =
        names.dishRuns.has(plain.join(" ")) ||
        foodsIn(run.join(" ")).some((named) => named.count === count);
      const isNamed = plain.some((word) => !fillers.has(word) && !isTurn(word));
      const edges = [run[0]!, run.at(-1)!];
      if (!isNamed || edges.some((word) => fillers.has(word)) || !(food || isDish)) continue;
      const also = alsoCalled.get(plain.join(" "));
      one.take(from, count, {
        type: "food",
        label: also?.label ?? capitalised(run.join(" ")),
        words: (also?.words ?? plain).map((word) => spellingsOf(names, word)),
        food,
      });
      break;
    }
  }
  for (const [rule, kind] of kindsNamed)
    one.match(rule, () => ({ type: "kind", label: kind, kind }));

  const isDishWord = (at: number) => {
    const word = words[at]!;
    if (!one.isFree(at) || fillers.has(word) || isTurn(word) || beyondHere(word)) return false;
    // "On a Sunday" isn't the Sunday roast, and "at breakfast" is a time.
    if (isDateWord(word)) return false;
    if (/^(?:breakfast|brunch)$/.test(word) && /^(?:at|for)$/.test(words[at - 1] ?? ""))
      return false;
    return names.dishWords.has(singles(word)[0] ?? "") || isFoodWord(word);
  };
  // The diary may have wine, even if nothing else knows it.
  const beyondHere = (word: string) =>
    beyond.has(word) &&
    !(
      /^(?:wine|beer)$/.test(word) ||
      (names.dishWords.has(word) && /^(?:new|old|open|second|first)$/.test(word))
    );
  for (let from = 0; from < words.length; from += 1) {
    if (!isDishWord(from)) continue;
    const cuisine = foodCalled(words[from]!);
    let to = from + 1;
    if (!cuisine || onlyWords.has(words[from]!)) {
      while (to < words.length && isDishWord(to) && one.tokens[to - 1]!.stop === "") to += 1;
    }
    const said = words.slice(from, to).join(" ");
    const plain = singles(said);
    const also = alsoCalled.get(plain.join(" "));
    const food = onlyWords.has(plain.join(" ")) ? undefined : foodCalled(said);
    one.take(from, to - from, {
      type: "food",
      label: also?.label ?? capitalised(said),
      words: plain.map((word) => spellingsOf(names, word)),
      food: also?.food ?? food,
    });
    from = to - 1;
  }
  // "How many ramens have I had" is answered in visits.
  one.match(/\bhow many\b/, (_, at) => {
    const next = one.parts.find(({ from, filter }) => from === at + 2 && filter);
    if (one.asks !== "visits" || !/^(?:food|kind)$/.test(next?.filter?.type ?? "")) return false;
    one.asks = "count";
    return true;
  });
}
const cuisines =
  /\b(?:indian|italian|japanese|chinese|thai|mexican|korean|french|greek|spanish|turkish|british|vietnamese|portuguese|lebanese|caribbean|african|pakistani|nepalese|bangladeshi|brazilian|persian)\b/g;
/** "indian curry" as "Indian curry". */
export const withCuisines = (text: string) =>
  text.replace(cuisines, (word) => word.charAt(0).toUpperCase() + word.slice(1));
const capitalised = (text: string) => {
  const named = withCuisines(text);
  return named.charAt(0).toUpperCase() + named.slice(1);
};

/** Reads everything but the town. */
function read(text: string, entries: Entry[], today: string) {
  const one = new Reading(text, namesOf(entries));
  takeNames(one, "whole");
  takeNames(one, "nearly");
  takeNames(one, "short");
  spell(one);
  takeAsks(one);
  takeDates(one, today);
  takeLatest(one);
  takeFood(one);
  return one;
}

/**
 * The words from "except" to the end, or to the question when that comes after. What is left out never
 * becomes something to look for, even if that drops more than was meant: it is all named as missed.
 */
function leftOut(one: Reading) {
  const { words, tokens } = one;
  const text = (at: number) => words.slice(at).join(" ");
  const found: { from: number; to: number }[] = [];
  const putAt = words.map((word, at) => questionWords.has(word) && !one.isName(at));
  for (let at = 0; at < words.length; at += 1) {
    if (!one.isFree(at)) continue;
    const isBehind =
      /^(?:excluded|omitted|ignored|left out|not (?:included|counted)|aside(?! from))\b/.test(
        text(at),
      );
    const isAhead =
      exclusions.has(words[at]!) ||
      /^(?:other than|rather than|opposed to|aside from|save for|bar|(?:leave|leaving) out)\b/.test(
        text(at),
      ) ||
      (/^outside (?:of )?\w/.test(text(at)) && !fillers.has(words[at + 1]!)) ||
      /^outside of\b/.test(text(at)) ||
      (words[at] === "less" && words[at - 1] !== "or" && !/^less (?:than|\d)/.test(text(at)));
    if (!isBehind && !isAhead) continue;
    let from = at;
    if (isBehind) {
      const isAsk = (before: number) =>
        one.parts.some(
          ({ filter, from: start, to }) => !filter && start <= before && to > before,
        ) || tokens[before]!.stop !== "";
      while (from > 0 && !isAsk(from - 1)) from -= 1;
      while (from < at && one.isFree(from) && fillers.has(words[from]!)) from += 1;
    }
    // "Apart from Dishoom, what did I spend?" But not "without what I had at Dishoom".
    const to = putAt.slice(0, at).includes(true) ? -1 : putAt.lastIndexOf(true);
    found.push({ from, to: to > at ? to : words.length });
    at = found.at(-1)!.to - 1;
  }
  return found;
}

/** Drops what comes after "without" or "or", and collects every word that nothing took. */
function finish(one: Reading): Question {
  const { words, tokens } = one;
  const missed: string[] = [];
  const say = (from: number, to: number) =>
    tokens
      .slice(from, to)
      .map(({ text }) => text)
      .join(" ")
      .replace(/^[^\p{L}\p{N}\p{So}£$€]+|[^\p{L}\p{N}\p{So}\p{M}]+$/gu, "");
  const isPlain = (at: number) => one.isFree(at) && fillers.has(words[at]!);
  const out = leftOut(one);
  const parts = one.parts
    .filter((part) => !out.some(({ from, to }) => part.from < to && part.to > from))
    .sort((a, b) => a.from - b.from);
  const isTotal = one.asks !== "visits";
  const turnsAt = new Set<number>();
  // Two foods joined by "and" are two sums to add up, and not the visits that had both.
  const isWhat = (part?: Part) => part?.filter?.type === "food" || part?.filter?.type === "kind";
  parts.forEach((part, index) => {
    const next = parts[index + 1];
    const isJoined = next && next.from === part.to + 1 && words[part.to] === "and";
    if (isTotal && isJoined && isWhat(part) && isWhat(next)) turnsAt.add(part.to);
  });
  const isAboutThem = isTotal || one.first === "best";
  const dropped = new Set(parts.filter(({ isTheirs }) => isTheirs && isAboutThem));
  for (const part of dropped) missed.push(say(part.from, part.to));
  for (let at = 0; at < words.length; at += 1) {
    const gone = out.find(({ from }) => from === at);
    if (gone) {
      missed.push(say(gone.from, gone.to));
      at = gone.to - 1;
      continue;
    }
    if (!one.isFree(at) || (isPlain(at) && !turnsAt.has(at))) continue;
    let to = at + 1;
    const end = out.find(({ from }) => from > at)?.from ?? words.length;
    // "What other ramen" is any ramen, and more than was asked for.
    if ((turns.has(words[at]!) && words[at] !== "other") || turnsAt.has(at)) {
      while (isPlain(to)) to += 1;
      const next = parts.find(({ from, filter }) => from === to && filter);
      if (next) {
        dropped.add(next);
        to = next.to;
      } else while (to < end && one.isFree(to) && !isPlain(to)) to += 1;
    } else while (to < end && one.isFree(to) && !isPlain(to) && !turns.has(words[to]!)) to += 1;
    const text = say(at, to);
    if (text) missed.push(text);
    at = to - 1;
  }
  const kept = parts
    .filter((part) => part.filter && !dropped.has(part))
    .map(({ filter }) => filter!);
  return {
    asks: one.asks,
    first: one.first,
    filters: joined(kept),
    missed: [...new Set(missed)],
    isPut:
      /[?？]/.test(one.asked) ||
      firstWords.has(words[0]!) ||
      words.some((word, at) => questionWords.has(word) && !one.isName(at)),
  };
}

/** The same filter once, and two places or towns as one filter, because no visit is to both. */
function joined(filters: Filter[]) {
  const all: Filter[] = [];
  for (const filter of filters) {
    if (all.some((one) => one.type === filter.type && one.label === filter.label)) continue;
    const at = all.findIndex(({ type }) => type === filter.type);
    const before = all[at];
    const label = `${before?.label} or ${filter.label}`;
    if (before?.type === "place" && filter.type === "place") {
      all[at] = { type: "place", label, ids: [...before.ids, ...filter.ids] };
    } else if (before?.type === "town" && filter.type === "town") {
      all[at] = { type: "town", label, areas: [...before.areas, ...filter.areas] };
    } else all.push(filter);
  }
  return all;
}

/** Finds the town among the words that are left. Load the small areas first. */
async function takeTown(one: Reading, entries: Entry[], around: Position) {
  const { words, tokens, names } = one;
  const isLeft = (at: number) =>
    one.isFree(at) && !fillers.has(words[at]!) && !isTurn(words[at]!) && !beyond.has(words[at]!);
  const short = one.parts.filter(({ mayBeTown }) => mayBeTown);
  one.parts = one.parts.filter((part) => !short.includes(part));
  for (let from = 0; from < words.length; from += 1) {
    if (!isLeft(from)) continue;
    let to = from;
    while (to < words.length && isLeft(to)) to += 1;
    const lead = words.slice(Math.max(0, from - 2), from).join(" ");
    const isIn = /\b(?:in|near|around)(?: the| central| sunny)?$/.test(lead);
    const run = tokens.slice(from, to).map(({ word }) => word);
    // Nobody types the capitals, and here it can only be a name.
    const typed = run.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
    const found = await townSaid([`in ${typed}`], around, []);
    const left =
      found?.rest[0]?.split(/\s+/).filter((word) => /\w/.test(word)).length ?? run.length;
    const isHere = ({ position, reach }: SaidArea) =>
      names.positions.some((place) => metresBetween(place, position) <= reach);
    const areas = found?.areas ?? [];
    const could = areas.length > 1 ? areas.filter(isHere) : areas;
    const [area] = could;
    const count = run.length - left;
    const isExact = area && plainWords(area.name).startsWith(run.slice(0, count).join(" "));
    // Without "in" it has to be a bigger town, as it is written, with something of the diary in it.
    const isBig = isExact && area.reach >= 5000 && isHere(area);
    const isPlace = short.some((part) => part.from < from + count && part.to > from);
    const isSure = isPlace ? isExact && (isIn || isBig) : isIn || isBig;
    if (area && could.length === 1 && count > 0 && isSure) {
      one.take(from, count, { type: "town", label: area.name, areas: [area] });
    }
    from = to;
  }
  one.parts.push(...short.filter(({ from, to }) => one.areFree(from, to - from)));
  return one;
}

/** Undefined when nothing was understood, and then the ordinary search has to do. */
const useful = (question: Question): Question | undefined =>
  question.filters.length > 0 || question.asks !== "visits" || question.first === "best"
    ? question
    : undefined;

/** Reads a question that names no town, such as an example. */
export const readQuestion = (text: string, entries: Entry[], today: string) =>
  useful(finish(read(text, entries, today)));

/** Reads what someone typed, or the best of what was heard. Load the small areas first. */
export async function askedOf(
  versions: string[],
  entries: Entry[],
  today: string,
  around: Position,
): Promise<{ text: string; question?: Question }> {
  const all = await Promise.all(
    versions.map(async (text) => ({
      text,
      question: useful(finish(await takeTown(read(text, entries, today), entries, around))),
    })),
  );
  const lost = ({ question }: (typeof all)[number]) =>
    question ? question.missed.length - question.filters.length / 10 : Infinity;
  return all.reduce((best, one) => (lost(one) < lost(best) ? one : best));
}

export const without = (question: Question, filter: Filter): Question => ({
  ...question,
  filters: question.filters.filter((one) => one !== filter),
});
