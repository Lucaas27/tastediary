import { type MyTaste, longestFood, mostInList, noTaste, type TasteList } from "./my-taste";
import { sameName } from "./names";
import { foods } from "./taste-foods";

// Sorts what someone said about food into what they love, aren't keen on and never eat. It is done on the
// phone, by rules, and nothing of it is sent. It takes only what is clear: something left out is quickly
// added by hand, and something in the wrong list could go unseen.

const me = "i(?:'m| am|'ve| have|'d| would| do)?";
const other =
  "(?:my|your|his|her|our|their|the) \\w+(?: and (?:my|your) \\w+)?|(?:he|she|they|we|you|people|everyone|it)(?:'s|'re)?";
const how =
  "(?:(?:also|really|absolutely|totally|just|always|particularly|especially|definitely|actually|quite|do|am|is|are) )*";
const cues: { list?: TasteList; words: string }[] = [
  // Not clear enough to sort, and what follows belongs to it.
  {
    words:
      "(?:don't|do not) (?:really|often|usually|always|normally|tend to) eat|(?:rarely|hardly ever|hardly|only|mostly|mainly|usually|sometimes) eats?|used to (?:love|like|hate|eat)|(?:could|would|should) (?:love|like)|(?:don't|do not) (?:mind|hate|dislike)|(?:not|never) (?:hated?|disliked?)",
  },
  {
    list: "neverEats",
    words:
      "never (?:ever )?(?:eats?|eaten|have|touch)|(?:don't|do not|doesn't|can't|cannot|can not|won't|will not) (?:ever )?(?:eat|touch)|(?:can't|cannot|can not) have|allergic to",
  },
  {
    list: "notKeen",
    words:
      "not (?:too |very |really |that |so |particularly |overly |all that )?(?:keen on|into|fond of)|not (?:really )?an? (?:big |huge |massive )?fan of|(?:don't|do not|doesn't|never) (?:really |much |particularly )*(?:likes?|liked|love|enjoy|fancy)|(?:hates?|dislikes?|can't stand|cannot stand|can't bear)",
  },
  {
    list: "loves",
    words:
      "(?:loves?|likes?|adores?|enjoys?)|(?:an? )?(?:big |huge |massive )?fan of|(?:mad|crazy) about|obsessed with|keen on|into|fond of|can't get enough of|my favourites?(?: \\w+)? (?:is|are)",
  },
];
// Numbered groups, because named ones are lost in the app itself: there, matchAll() gives none.
const cue = new RegExp(
  `(?:\\b(?:(${me})|(${other})) )?\\b${how}(?:${cues
    .map(({ words }) => `(${words})`)
    .join("|")})\\b`,
  "gi",
);

/** What people call themselves, and what they then never eat. */
const diets: Record<string, string[]> = {
  vegetarian: ["meat", "fish", "shellfish"],
  veggie: ["meat", "fish", "shellfish"],
  vegan: ["meat", "fish", "shellfish", "dairy", "eggs", "honey"],
  pescatarian: ["meat"],
};
const diet = new RegExp(`\\bi(?:'m| am) (?:an? )?(${Object.keys(diets).join("|")})\\b`, "gi");

/** One food, although it says "and". */
const pairs =
  /\b(fish|mac|macaroni|bangers|sweet|surf|ham|cheese|bread|rice|salt|chicken|steak|pie|egg|eggs|sausage) and (chips|cheese|mash|sour|turf|onion|butter|peas|beans|pepper|vinegar|waffles)\b/gi;
const joined = "\u2060";

const filler =
  /^(?:(?:um|uh|er|erm|well|like|also|probably|definitely|really|all|any|some|the|an?|most|eating|having|things like|stuff like|lots of|loads of|a bit of|a good|good|obviously) )+/i;
const onlyFiller =
  /^(?:um|uh|er|erm|well|also|really|it|that|this|them|everything|anything|something|things|stuff|food|all|most|a|the|to|so|too|much|etc|and so on)$/i;
/** Whatever comes after one of these depends on it, or is about something else. */
const unclear =
  /\b(?:i|i'm|i've|he|she|it|it's|we|they|you|when|if|unless|when|how|sometimes|maybe|perhaps|much|enough|many|often|lots?|every day|at|who|what|never|not|don't|can't|is|are|was|were|does|for|to|on|them|my \w+(?!'))\b/i;
const known = Object.values(foods).flat();
const single = (text: string) =>
  text
    .toLowerCase()
    .replace(/ies\b/g, "y")
    .replace(/(?:s|es)\b/g, "");
const bySingle = new Map(
  known.flatMap((food) => {
    const names = [food, food.replace(/ food$/, "")];
    return names.map((name) => [single(name), food] as const);
  }),
);

/** "Curry crispy things", said in one breath. Undefined unless all of it is known. */
function knownIn(text: string): string[] | undefined {
  const whole = bySingle.get(single(text));
  if (whole) return [whole];
  const words = text.split(" ");
  for (let at = words.length - 1; at > 0; at -= 1) {
    const first = bySingle.get(single(words.slice(0, at).join(" ")));
    const rest = first && knownIn(words.slice(at).join(" "));
    if (rest) return [first, ...rest];
  }
  return undefined;
}

const isFood = (one: string, mostWords: number) =>
  /\p{L}{2}/u.test(one) &&
  one.length <= longestFood &&
  one.split(" ").length <= mostWords &&
  !onlyFiller.test(one) &&
  !unclear.test(one);

function foodsIn(text: string, list: TasteList): string[] {
  const [said = ""] = text.split(/\b(?:because|but|as i|i(?:'m|'ve)?)\b/i);
  // The rules for what is never eaten know what to do with "meat except chicken".
  const [, before = said, except = ""] =
    /^(.*?)(\b(?:except|apart from|other than|no|not|without)\b.*)$/i.exec(said) ?? [];
  const all = before
    .replace(pairs, `$1 and${joined}$2`)
    .split(/,|;|&|\band\b(?!\u2060)|\bor\b|\bnor\b|\bplus\b/i)
    .map((one) => one.replaceAll(`and${joined}`, "and ").replaceAll(/\s+/g, " ").trim())
    .map((one) => one.replace(filler, "").replace(/ (?:too|as well|either|at all|please)$/i, ""))
    .map((one) =>
      list === "neverEats"
        ? one.replace(
            /^(?:anything|food|things|dishes) (?:with|that has|containing|made with) /i,
            "",
          )
        : one,
    )
    .filter((one) => isFood(one, 5))
    .flatMap((one) => knownIn(one) ?? [one]);
  const last = all.at(-1);
  if (list !== "neverEats" || !last || !/^(?:except|apart|other)/i.test(except)) return all;
  const whole = `${last} ${except.replace(/[\s,]+$/, "")}`;
  // Without its exception it would say more than they did.
  return [...all.slice(0, -1), ...(isFood(whole, 10) ? [whole] : [])];
}

function sort(version: string): MyTaste {
  const found: MyTaste = { loves: [], notKeen: [], neverEats: [] };
  const add = (list: TasteList, all: string[]) => {
    for (const food of all) {
      const isThere = found[list].some((one) => sameName(one, food));
      if (!isThere && found[list].length < mostInList) found[list].push(food);
    }
  };
  const text = version.normalize("NFC").replaceAll(/[‘’`]/g, "'").replaceAll(/\s+/g, " ");
  let isMine = true;
  for (const sentence of text.split(/[.!?\n]+/)) {
    for (const [, name = ""] of sentence.matchAll(diet)) {
      add("neverEats", diets[name.toLowerCase()] ?? []);
    }
    const said = [...sentence.matchAll(cue)];
    said.forEach((match, at) => {
      const [all, isMe, isOther, ...cued] = match;
      if (isMe || isOther) isMine = isMe !== undefined;
      const list = cues.find((_, index) => cued[index])?.list;
      if (!isMine || !list) return;
      const words = sentence.slice(match.index + all.length, said[at + 1]?.index);
      add(list, foodsIn(words.replace(/\b(?:and|but|or|so|then)\s*$/i, ""), list));
    });
    isMine = true;
  }
  return found;
}

/** `versions` are those of each recogniser. The first one that says something counts. */
export function sortTaste(versions: string[]): MyTaste {
  const all = versions.map(sort);
  return all.find((one) => Object.values(one).some((list) => list.length > 0)) ?? noTaste;
}
