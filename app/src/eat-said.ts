import { type Fancy, foodsSaid } from "./food-kinds";
import { matchPeople, plainWords, soundOf, tokensOf } from "./phone-match";
import type { Kind } from "./places";
import { type SaidArea, townSaid } from "./spoken-town";
import type { Position } from "./squares";

// "For me, Ana and Sam in Leeds, and we fancy a curry": finds the town, the people and the kind of food in
// what someone said, on the phone, by rules. Nothing of it is sent. Whatever wasn't said stays as it was,
// and a name that it doesn't know is given back, so that the screen can say so.

export type EatSaid = {
  /** Undefined when no town was said. */
  town?: SaidArea | "near-me";
  /** The IDs of the others. Undefined when nobody was named, and empty for "just me". */
  eating?: string[];
  fancy?: Fancy;
  /** Names of people, places or foods that weren't found. */
  missed: string[];
  /** A name that fits more than one. It is left for the person to pick. */
  unclear?: { what: "person" | "town"; name: string };
};

/** Someone with several names is here once for each. */
type Known = { id: string; name: string };
const isOne = (known: Known[]) => new Set(known.map(({ id }) => id)).size === 1;

const kindsSaid: [RegExp, Kind][] = [
  [/\b(?:coffees?|cafes?|coffee shop|flat whites?|lattes?|cappuccinos?|espressos?)\b/, "Coffee"],
  [/\b(?:bakery|bakeries|cakes?|pastry|pastries|croissants?)\b/, "Bakery"],
  [/\b(?:takeaways?|take away|take out|takeout)\b/, "Takeaway"],
  // After "chocolate cake", which a bakery has.
  [
    /\b(?:sweets|sweet shops?|something sweet|(?<!hot )chocolates?|fudge|candy|doughnuts?|donuts?)\b/,
    "Sweets and desserts",
  ],
  // Before "bar", because of a juice bar. "A drink" is at a pub or bar, as most people mean it.
  [/\b(?:juices?|smoothies?|bubble teas?|boba)\b/, "Drinks"],
  [/\b(?:pubs?|bars?|pints?|beers?|cocktails?|drinks?)\b/, "Pub or bar"],
  [/\b(?:restaurants?)\b/, "Restaurant"],
];
const no =
  /\b(?:not|no|dont|any\w+ but|except|apart from|instead of|without|never|hate|hates|but not)(?: \w+){0,2}$/;

/** What they fancy, by what is said first. "Not Indian" is no wish, and goes no further than a pause. */
function fancySaid(text: string): Fancy | undefined {
  const parts = text.split(/[,.;:!?]+|(?<!\bany\w+ )\bbut\b(?! not)/i).map(plainWords);
  const isWanted = (part: string, at: number) => !no.test(part.split(" ").slice(0, at).join(" "));
  for (const part of parts) {
    const food = foodsSaid(part).find(({ at }) => isWanted(part, at));
    // The kind of place stands in for this food wherever one is picked.
    if (food?.food === "desserts") return { kind: "Sweets and desserts" };
    if (food) return { food: food.food };
  }
  for (const part of parts) {
    for (const [said, kind] of kindsSaid) {
      const found = said.exec(part);
      const at = found && part.slice(0, found.index).split(" ").filter(Boolean).length;
      if (at !== null && isWanted(part, at)) return { kind };
    }
  }
  return undefined;
}

const nearMe =
  /\b(?:near me|near us|around here|round here|near here|nearby|close by|where (?:i am|we are))\b/;
const onlyMe = /\b(?:just me|only me|just for me|by myself|on my own|alone)\b/;

/** Words with a capital that are nobody's name. */
const notNames = new Set(
  (
    "i im ill id ive we were well me us my a an the and for with in at near around to of or so but just " +
    "somewhere anywhere something some place places where what who lets let please can could tonight today " +
    "tomorrow lunch dinner breakfast brunch tea monday tuesday wednesday thursday friday saturday sunday " +
    "find show food eat eating want fancy fancies like likes love looking hungry good nice yes no ok okay hi " +
    "hey maybe also then both all everyone near uk christmas"
  ).split(" "),
);
const firstOf = (name: string) => name.trim().split(/\s+/)[0]!;

/** Who was named, by how the names sound. Each is known by the first name too. */
function peopleSaid(versions: string[], known: Known[]) {
  // The names stand after these, which the matching for a visit doesn't know.
  const texts = versions.map(
    (version) =>
      `with ${version.replace(/\b(?:for|me|taking|bringing|joined by|plus)\b/gi, (word) =>
        word.toLowerCase() === "me" ? "" : "with",
      )}`,
  );
  const names = [...new Set(known.flatMap(({ name }) => [name, firstOf(name)]))];
  const heard = new Set(matchPeople([], texts, names).people);
  // Said just as it is written, a name counts wherever it stands.
  for (const token of versions.flatMap(tokensOf)) {
    const same = names.filter((name) => token.isCapital && plainWords(name) === token.word);
    for (const name of same) heard.add(name);
  }
  // "Sam Low", when there is another Sam.
  for (const { name } of known) {
    const isWhole = name.trim().includes(" ");
    const isSaid = (version: string) =>
      ` ${plainWords(version)} `.includes(` ${plainWords(name)} `);
    if (isWhole && versions.some(isSaid)) heard.add(name);
  }
  const ids = new Set<string>();
  let unclear: string | undefined;
  for (const name of heard) {
    const full = known.filter((one) => plainWords(one.name) === plainWords(name));
    const could = full.length > 0 ? full : known.filter((one) => firstOf(one.name) === name);
    if (isOne(could)) ids.add(could[0]!.id);
  }
  for (const name of heard) {
    const could = known.filter((one) => plainWords(firstOf(one.name)) === plainWords(name));
    if (could.length > 0 && !isOne(could) && !could.some(({ id }) => ids.has(id))) unclear = name;
  }
  return { ids: [...ids], heard: [...heard], unclear };
}

/** Names that were said where a person or a town stands, and that nothing here knows. */
function namesMissed(text: string, isKnown: (word: string) => boolean, hasTown: boolean) {
  const tokens = tokensOf(text);
  const missed: string[] = [];
  let place: "who" | "where" | undefined;
  for (const [at, { word, isCapital, stop, text: written }] of tokens.entries()) {
    if (["for", "with", "me", "taking", "bringing"].includes(word)) place = "who";
    else if (["in", "near", "around"].includes(word)) place = "where";
    else if (word !== "and" && !isCapital) place = undefined;
    const isName = isCapital && !notNames.has(word) && !isKnown(word);
    if (isName && (place === "who" || (place === "where" && !hasTown))) {
      const name = written.replace(/[^\p{L}\p{N}'’-]+$/u, "").replace(/['’]s$/, "");
      const before = tokens[at - 1];
      const isSameName =
        before?.isCapital && !before.stop && missed.length > 0 && place === "where";
      if (isSameName) missed.push(`${missed.pop()} ${name}`);
      else missed.push(name);
    }
    if (stop === ".") place = undefined;
  }
  return missed;
}

/** "We fancy noodles", when it is no kind that we have. */
function foodMissed(text: string) {
  const [, said] =
    /\b(?:fancy|fancies|craving|want|wants|feel like)(?: (?:some|a|an))? ([a-z]+(?: food)?)\b/i.exec(
      text.replace(/[’']/g, ""),
    ) ?? [];
  const isVague =
    /^(?:something|somewhere|anything|anywhere|food|to|it|the|good|nice|new|place|meal|bite|quick|proper|lunch|dinner|not|no|eating|going|in|for|with|us|me)\b/i;
  return said && !isVague.test(said) ? said : undefined;
}

/** Load the small areas first. `around` tells which of two towns with the same name is meant. */
export async function eatSaid(
  versions: string[],
  known: Known[],
  around: Position,
): Promise<EatSaid> {
  const [first = ""] = versions;
  const plain = versions.map(plainWords);
  const fancy = versions.map(fancySaid).find(Boolean);
  const { ids, heard, unclear: whichPerson } = peopleSaid(versions, known);

  const isNear = plain.some((text) => nearMe.test(text));
  let town = await townSaid(versions, around, heard);
  if (!town && !isNear) town = await townAlone(versions, known, around);
  const [area, other] = town?.areas ?? [];

  const heardSounds = new Set(
    heard.flatMap((name) => plainWords(name).split(" ")).map((word) => soundOf(word)),
  );
  const names = new Set(known.flatMap(({ name }) => plainWords(name).split(" ")));
  // "For Sam's birthday" says nothing about who is eating, but Sam isn't unknown.
  const isKnown = (word: string) =>
    heardSounds.has(soundOf(word)) ||
    names.has(word.replace(/s$/, "")) ||
    names.has(word) ||
    foodsSaid(word).length > 0 ||
    inTown.has(word);
  const inTown = new Set(plainWords(area?.name ?? "").split(" "));
  const missed = namesMissed(first, isKnown, area !== undefined || isNear);
  const food = fancy ? undefined : foodMissed(first);
  if (food && !missed.some((name) => plainWords(name) === plainWords(food))) missed.push(food);

  const isAlone =
    ids.length === 0 && plain.some((text) => onlyMe.test(text) || /\bfor me\b/.test(text));
  return {
    town: area && !other ? area : area ? undefined : isNear ? "near-me" : undefined,
    eating: ids.length > 0 ? ids : isAlone && missed.length === 0 && !whichPerson ? [] : undefined,
    fancy,
    missed: [...new Set(missed)],
    unclear: whichPerson
      ? { what: "person", name: firstOf(whichPerson) }
      : area && other
        ? { what: "town", name: area.name }
        : undefined,
  };
}

/** "Leeds", with nothing before it. Only a name that is exactly a town's, as anything else could be a guess. */
async function townAlone(versions: string[], known: Known[], around: Position) {
  for (const version of versions) {
    const tokens = tokensOf(version);
    const names = new Set(known.flatMap(({ name }) => plainWords(name).split(" ")));
    for (const [at, token] of tokens.entries()) {
      if (!token.isCapital || notNames.has(token.word) || names.has(token.word)) continue;
      const rest = tokens.slice(at).map(({ text }) => text);
      const found = await townSaid([`in ${rest.join(" ")}`], around, []);
      const name = plainWords(found?.areas[0]?.name ?? "");
      if (name && plainWords(rest.join(" ")).startsWith(name)) return found;
    }
  }
  return undefined;
}
