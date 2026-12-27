import { foodsKnown } from "./food-words";
import { type MyTaste, longestFood, mostInList, noTaste, type TasteList } from "./my-taste";
import { sameName } from "./names";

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
const passing = /(?: (?:too|as well|either|at all|please|yeah|yes|you know|actually|really))+$/i;
/** Said in passing. A food has at least one word that isn't here. */
const notFood = new Set(
  "a,all,also,and,any,anything,basically,bit,bits,dish,dishes,else,er,erm,etc,everything,food,foods,good,great,honestly,just,kind,like,meal,meals,most,much,nice,no,nothing,of,ok,okay,on,one,ones,other,please,really,right,say,so,some,something,sort,stuff,thank,thanks,that,the,them,thing,things,think,this,to,too,type,uh,um,very,well,yeah,yep,yes,you,know".split(
    ",",
  ),
);
/** Whatever comes after one of these depends on it, or is about something else. */
const unclear =
  /\b(?:i|i'm|i've|he|she|it|it's|we|they|you|when|if|unless|when|how|sometimes|maybe|perhaps|much|enough|many|often|lots?|every day|at|who|what|never|not|don't|can't|is|are|was|were|does|for|to|on|them|my \w+(?!'))\b/i;
/** Says when, and never what. */
const when =
  /\b(?:today|tonight|tomorrow|yesterday|(?:right |just )?now|at the moment|at present|currently|lately|recently|nowadays|these days|later on|this (?:morning|afternoon|evening|week|weekend|month|year))\b/gi;
/** `foodsKnown` does this for what it knows. This is for the rest, such as "tapas stuff". */
const vagueEnd = / (?:(?:kind|sort|type) of )?(?:stuff|things?|bits)(?: like that)?$/i;
/**
 * Someone who never eats "vegetarian food" eats meat, but the rules for what is never eaten read it as what
 * they are, and would leave out all meat. "Non-halal" is what they mean.
 */
const isDiet = (one: string) =>
  /\b(?:vegan|vegetarian|veggie|pescatarian|plant.based|meat.free|halal|kosher)\b/i.test(
    one.replace(/\bnon[- ]\w+/gi, ""),
  );

const isFood = (one: string, mostWords: number) =>
  /\p{L}{2}/u.test(one) &&
  one.length <= longestFood &&
  one.split(" ").length <= mostWords &&
  !one
    .toLowerCase()
    .split(" ")
    .every((word) => notFood.has(word)) &&
  one.search(when) === -1 &&
  !unclear.test(one);

function foodsIn(text: string, list: TasteList): string[] {
  // "I love ramen today" is still love. "I don't fancy fish tonight" says nothing about tomorrow.
  const [said = ""] = (list === "loves" ? text.replaceAll(when, ",") : text).split(
    /\b(?:because|but|as i|i(?:'m|'ve)?)\b/i,
  );
  // The rules for what is never eaten know what to do with "meat except chicken".
  const [, before = said, except = ""] =
    /^(.*?)(\b(?:except|apart from|other than|no|not|without)\b.*)$/i.exec(said) ?? [];
  const all = before
    .replace(pairs, `$1 and${joined}$2`)
    .split(/,|;|&|\band\b(?!\u2060)|\bor\b|\bnor\b|\bplus\b/i)
    .map((one) => one.replaceAll(`and${joined}`, "and ").replaceAll(/\s+/g, " ").trim())
    .map((one) => one.replace(filler, "").replace(passing, ""))
    .map((one) =>
      list === "neverEats"
        ? one.replace(
            /^(?:anything|food|things|dishes) (?:with|that has|containing|made with) /i,
            "",
          )
        : one,
    )
    .flatMap(
      (one) => foodsKnown(one) ?? [one.replace(vagueEnd, "")].filter((food) => isFood(food, 5)),
    )
    .filter((one) => list !== "neverEats" || !isDiet(one));
  const last = all.at(-1);
  if (list !== "neverEats" || !last || !/^(?:except|apart|other)/i.test(except)) return all;
  const whole = `${last} ${except.replace(/[\s,]+$/, "")}`;
  // Without its exception it would say more than they did.
  return [...all.slice(0, -1), ...(isFood(whole, 10) && !isDiet(whole) ? [whole] : [])];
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
