// Finds places, people and days in what someone said, by how they sound. It runs on the phone after the
// words were turned into fields, so that the names in a diary never leave it. The limits were measured
// on made-up visits, spoken and then heard by the iPhone's recognisers: change one only with a test.

/** As plain letters, for comparing. "Bill's & Co" is "bills and co". */
export const plainWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/’/g, "'")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[-.,;:!?/]/g, " ")
    .replace(/'/g, "")
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/ +/g, " ")
    .trim();
const wordsOf = (text: string) => plainWords(text).split(" ").filter(Boolean);

/** One word of what was heard, with what `plainWords` loses: capitals and pauses. */
export type Token = { word: string; text: string; isCapital: boolean; stop: "" | "," | "." };

export function tokensOf(version: string) {
  const tokens: Token[] = [];
  for (const text of version.split(/\s+/)) {
    const words = plainWords(text).split(" ").filter(Boolean);
    const isShort = /^st\.$/i.test(text);
    const stop = isShort ? "" : /[.!?;]["”’)]*$/.test(text) ? "." : /[,:]$/.test(text) ? "," : "";
    const last = tokens.at(-1);
    // A dash on its own is a pause too.
    if (words.length === 0 && last && !last.stop) last.stop = ",";
    for (const [index, word] of words.entries()) {
      tokens.push({
        word,
        text: index === 0 ? text : "",
        isCapital: /^[^\p{L}]*\p{Lu}/u.test(text),
        stop: index === words.length - 1 ? stop : "",
      });
    }
  }
  return tokens;
}

/** Names that aren't said the way they are written. Add to it freely. */
const said = new Map(
  Object.entries({
    siobhan: "shivorn",
    aoife: "eefa",
    niamh: "neev",
    saoirse: "seersha",
    eilidh: "aylee",
    caoimhe: "keeva",
    joao: "jwow",
    sean: "shorn",
    xanthe: "zanthee",
    hugh: "hyoo",
    geoff: "jeff",
    stephen: "steeven",
    phoebe: "feebee",
    chloe: "klowee",
    zoe: "zowee",
    ciara: "keera",
    roisin: "rosheen",
    oisin: "osheen",
    tadhg: "tige",
    isla: "ila",
    joaquin: "wakeen",
    jose: "hosay",
    xavier: "zavier",
    yves: "eev",
    agnieszka: "agneshka",
    pho: "fur",
    nguyen: "win",
    gnocchi: "nyocky",
    leicester: "lester",
  }),
);

/** How English spelling sounds, in this order. A capital stands for a sound of two letters. */
const spellings: [RegExp, string][] = [
  [/^kn/g, "n"],
  [/^wr/g, "r"],
  [/^x/g, "z"],
  [/tch/g, "C"],
  [/sch/g, "sk"],
  [/sh/g, "S"],
  [/ch/g, "C"],
  [/ph/g, "f"],
  [/igh/g, "i"],
  [/gh/g, "g"],
  [/th/g, "T"],
  [/ck/g, "k"],
  [/dg/g, "J"],
  [/qu/g, "kw"],
  [/q/g, "k"],
  [/x/g, "ks"],
  [/c(?=[eiy])/g, "s"],
  [/c/g, "k"],
  [/j/g, "J"],
  [/ge$/g, "J"],
  [/tion/g, "Sn"],
  [/zz/g, "ts"],
  [/wh/g, "w"],
  [/([aeiou])h(?![aeiou])/g, "$1"],
  [/(?<=[aeiou])r(?![aeiou])/g, ""],
  [/(?<=[^aeiou])y$/g, "i"],
];

// The same words come back for every name, and this is slow on a phone.
const sounds = new Map<string, string>();
function soundOfWord(word: string) {
  let sound = sounds.get(word);
  if (sound === undefined) {
    sound = spellings.reduce(
      (all, [letters, becomes]) => all.replace(letters, becomes),
      said.get(word) ?? word,
    );
    if (sounds.size > 2000) sounds.clear();
    sounds.set(word, sound);
  }
  return sound;
}

/** Roughly how a name sounds, so that "Anna" and "Ana" come out the same. */
export const soundOf = (text: string) => soundOfWords(wordsOf(text));
const soundOfWords = (words: string[]) =>
  words
    .map(soundOfWord)
    .join("")
    .replace(/[aeiou]+/g, (vowels) => vowels.charAt(0))
    .replace(/(.)\1+/g, "$1");

const isVowel = (sound: string) => "aeiou".includes(sound);
/** Sounds that are easily taken for each other. */
const alike = ["pbfv", "tdT", "kg", "szSCJ", "mn", "lr", "vw", "fT"];
/** What a missing sound costs. Vowels are the first to be misheard. */
const weight = (sound: string) => (isVowel(sound) ? 0.45 : "hwy".includes(sound) ? 0.5 : 1);
function swap(a: string, b: string) {
  if (a === b) return 0;
  if (isVowel(a) && isVowel(b)) return 0.2;
  if (isVowel(a) || isVowel(b)) return 1;
  return alike.some((group) => group.includes(a) && group.includes(b)) ? 0.4 : 1;
}

// The two above for every pair of letters, worked out once, because `similar` runs thousands of times.
const letters = 128;
const weights = Array.from({ length: letters }, (_, code) => weight(String.fromCharCode(code)));
const swaps = weights.flatMap((_, a) =>
  weights.map((__, b) => swap(String.fromCharCode(a), String.fromCharCode(b))),
);
function weightOf(sound: string) {
  let sum = 0;
  for (let at = 0; at < sound.length; at += 1) sum += weights[sound.charCodeAt(at)]!;
  return sum;
}

/** From 0 to 1, between two that `soundOf` made. Gives 0 early when it can't be more than `atLeast`. */
export function similar(a: string, b: string, atLeast = 0) {
  if (!a || !b) return 0;
  const weightA = weightOf(a);
  const weightB = weightOf(b);
  const most = Math.max(weightA, weightB);
  // Whatever one has more of has to go.
  if (1 - Math.abs(weightA - weightB) / most < atLeast) return 0;
  // The usual count of changes between two words, one row at a time, with each change weighed.
  const costs = [0];
  for (let at = 0; at < b.length; at += 1) costs.push(costs[at]! + weights[b.charCodeAt(at)]!);
  for (let row = 0; row < a.length; row += 1) {
    const from = a.charCodeAt(row);
    const gone = weights[from]!;
    let diagonal = costs[0]!;
    costs[0] = diagonal + gone;
    for (let column = 0; column < b.length; column += 1) {
      const to = b.charCodeAt(column);
      const above = costs[column + 1]!;
      // The first sound of a name is the one that people hear best.
      const swapped = swaps[from * letters + to]! * (row === 0 && column === 0 ? 1.5 : 1);
      costs[column + 1] = Math.min(above + gone, costs[column]! + weights[to]!, diagonal + swapped);
      diagonal = above;
    }
  }
  return Math.max(0, 1 - costs[b.length]! / most);
}

/** Every run of up to `longest` words, with how it sounds. */
type Heard = {
  from: number;
  count: number;
  words: string;
  sound: string;
  /** Worked out once it is asked for. */
  isAside?: boolean;
};
const runsOf = new Map<string, Heard[]>();
function runsIn(text: string, longest: number) {
  const key = `${longest} ${text}`;
  let runs = runsOf.get(key);
  if (runs) return runs;
  runs = [];
  const words = wordsOf(text);
  for (let from = 0; from < words.length; from += 1) {
    for (let count = 1; count <= longest && from + count <= words.length; count += 1) {
      const run = words.slice(from, from + count);
      runs.push({ from, count, words: run.join(" "), sound: soundOfWords(run) });
    }
  }
  // Only what one person is saying now is worth keeping.
  if (runsOf.size > 60) runsOf.clear();
  runsOf.set(key, runs);
  return runs;
}

/** How well a name fits its best run of words, anywhere in the text. */
export function heardAs(name: string, text: string) {
  const own = soundOf(name);
  let best = 0;
  for (const { sound } of runsIn(text, wordsOf(name).length + 2)) {
    best = Math.max(best, similar(own, sound, best));
  }
  return best;
}
const bestOf = (versions: string[], fit: (version: string) => number) =>
  Math.max(0, ...versions.map(fit));

/** Never a name on their own. */
const small = new Set(
  (
    "a again an and at cash eight fine five for four friday from good great had he her his i in is " +
    "it last love loved monday my next night nine no not of okay on one our pounds quid saturday " +
    "seven she six so some sunday table ten that the they this three thursday time to today tuesday " +
    "two was we wednesday were with work yesterday"
  ).split(" "),
);

const limits = {
  person: 0.62,
  /** For a name that only the phone found. */
  personMissed: 0.74,
  /** Two people closer than this could both be meant. */
  personGap: 0.08,
  place: 0.7,
  placeGap: 0.12,
  /** Another place, heard this clearly, could be the one that was meant. */
  placeSaid: 0.85,
  placeFromAI: 0.55,
  placeFromAIShort: 0.7,
  dish: 0.8,
};
/** Names with fewer sounds than this fit almost anything. */
const shortest = 7;

const hadFood = /\b(?:had|ate|ordered|having)(?: (?:the|a|an|some))?$/;

const withoutSmall = (words: string) =>
  words
    .split(" ")
    .filter((word) => !small.has(word))
    .join(" ");

/** Only where a place is said: at the start, or after "at", "to" or "in". */
function placeFit(name: string, version: string, isTown: IsTown) {
  const own = soundOf(name);
  const spoken = wordsOf(version);
  let best = 0;
  for (const run of runsIn(version, wordsOf(name).length + 2)) {
    const { from, count, words, sound } = run;
    if (from > 2 && !["at", "to", "in"].includes(spoken[from - 1]!)) continue;
    // "Went to Bristol" isn't the Bristol Bar, and "I had the lamb" isn't The Lamb.
    if (words !== plainWords(name) && isTown(withoutSmall(words))) continue;
    if (hadFood.test(spoken.slice(Math.max(0, from - 2), from).join(" "))) continue;
    if (isAside(spoken, run)) continue;
    if (count > 1 || !small.has(words)) best = Math.max(best, similar(own, sound, best));
  }
  return own.length >= shortest ? best : best - 0.04 * (shortest - own.length);
}

/** Whether these words name a town. The phone knows them all; see `isTownName` in `spoken-town.ts`. */
type IsTown = (words: string) => boolean;
const noTown: IsTown = () => false;

/** The places that sound most like something that was said, the closest first. */
export function closestPlaces(versions: string[], names: string[], isTown = noTown) {
  const named = versions.flatMap((version) => placesNamed(version, names, isTown));
  const fitOf = (name: string) =>
    Math.max(
      bestOf(versions, (version) => placeFit(name, version, isTown)),
      ...named
        .filter((one) => one.name === name)
        .map(({ fit, isAside: only, isStray }) => (only || isStray ? fit - 0.3 : fit)),
    );
  return names.map((name) => ({ name, fit: fitOf(name) })).sort((a, b) => b.fit - a.fit);
}

/** Whether a name was said, wherever it is. A short one has to be said as it is written. */
const isSaid = (name: string, version: string) =>
  soundOf(name).length < shortest
    ? ` ${plainWords(version)} `.includes(` ${plainWords(name)} `)
    : heardAs(name, version) >= limits.placeSaid;

/** The place that was clearly said, if there is one. Then no other name needs to be sent. */
export function findPlace(versions: string[], names: string[], isTown = noTown) {
  const named = versions.flatMap((version) => placesNamed(version, names, isTown));
  // "Green Fig, sorry, I mean Pier Nine" takes someone who understands it. So does "Rosa's" with two of
  // them nearby, and "we were going to go to Rosa's but the queue was massive".
  if (new Set(named.filter((one) => !one.isStray).map(({ name }) => name)).size > 1) return null;
  let found = named.find((one) => one.isSure)?.name;
  if (!found) {
    // "At Tom's" can be his home, and "out of the oven" no place at all.
    if (named.length > 0) return null;
    const [first, second] = closestPlaces(versions, names, isTown);
    if (!first || first.fit < limits.place) return null;
    if (first.fit - (second?.fit ?? 0) < limits.placeGap) return null;
    found = first.name;
  }
  // "Kiln" is said in "Kiln House" too, and is no other place then.
  const isAlone = versions.every((version) =>
    names.every(
      (name) =>
        name === found ||
        !isSaid(name, version) ||
        (named.length > 0 && ` ${plainWords(found)} `.includes(` ${plainWords(name)} `)),
    ),
  );
  return isAlone ? found : null;
}

/** The places that someone says they went to, and not only talks about, with the words before each. */
export const placesVisited = (version: string, names: string[], isTown = noTown) =>
  placesNamed(version, names, isTown)
    .filter((one) => !one.isAside && !one.isStray)
    .sort((a, b) => a.from - b.from)
    .map(({ name, from }) => ({ name, before: wordsOf(version).slice(0, from).join(" ") }));

/** Whether the last words are this name, as in "we went to Kiln House". */
export function endsWith(text: string, name: string) {
  const own = soundOf(name);
  const words = wordsOf(text);
  const longest = Math.min(words.length, wordsOf(name).length + 2);
  for (let count = 1; count <= longest; count += 1) {
    if (similar(own, soundOfWords(words.slice(-count))) >= limits.place) return true;
  }
  return false;
}

// Another town can have twenty thousand places, against forty nearby. So a cheap look at the
// consonants comes first, and only what could be the name is compared by sound. So many names also fit
// ordinary words by chance, so more is asked of one before it counts as said.

/** Words that say what a place is, not which. A place is found without them, and never by them. */
const plainThings = new Set(
  (
    "restaurant restaurants bar bars pub pubs cafe cafes coffee shop kitchen grill bistro brasserie " +
    "diner deli bakery takeaway tearoom tearooms tea room rooms house pizza pizzas pizzeria pizzaria " +
    "napoletana burger burgers kebab kebabs sushi ramen noodle noodles curry tapas thai indian " +
    "italian chinese japanese korean vietnamese greek turkish spanish mexican lebanese persian " +
    "french british american cuisine food foods street eatery lounge and the of ltd limited uk " +
    "place spot somewhere restaurante ristorante trattoria city centre new nice little lovely best " +
    "amazing brilliant fantastic great good big small old local cute tiny quick lunch dinner " +
    "breakfast brunch tea drinks drink meal roast pie pies chips fish chicken steak pasta tacos " +
    "wine beer beers cocktail cocktails cake cakes sandwich sandwiches birthday anniversary date " +
    "weekend family friends mates work trip market festival called tried visited for with but had " +
    "really very just then there here where which who what when this my our try went"
  ).split(" "),
);
const isPlain = (word: string) => plainThings.has(word) || small.has(word);
/** After a name, these are part of it: "Kiln House" isn't "Kiln". */
const goesOn = new Set(
  (
    "house bar kitchen grill bistro brasserie deli diner bakery lounge room rooms tap inn arms corner " +
    "garden gardens street road lane yard club social shack station tavern market"
  ).split(" "),
);
/** The name of a place can start after one of these. */
const leadsTo = ["at", "to", "in", "called", "tried", "visited", "from"];
/** What someone ate can't be where they were. */
const leadsToFood = ["had", "ate", "for", "got", "having", "ordered", "shared", "loved", "love"];

/** Which group of consonants each letter is in, from "a". 0 is one that is easily missed. */
const groups = [..."01230120022455012023010202"].map(Number);
const nameStart = (name: string) => (name.startsWith("The ") ? 4 : 0);
/**
 * The consonants of a name in a few numbers: one bit for each two that follow each other. Works
 * straight from the letters, because tidying a name first would take most of the time.
 */
function outline(name: string) {
  let bits = 0;
  let before = 0;
  let found = 0;
  for (let at = nameStart(name); at < name.length && found < 7; at += 1) {
    const letter = (name.charCodeAt(at) | 32) - 97;
    const group = letter >= 0 && letter < 26 ? groups[letter]! : 0;
    if (group === 0 || group === before) continue;
    bits |= 1 << (before * 5 + group - 1);
    before = group;
    found += 1;
  }
  return bits;
}
function countBits(bits: number) {
  let count = 0;
  for (let left = bits; left !== 0; left &= left - 1) count += 1;
  return count;
}

/** A name as people say it: "Rudy's Pizza Napoletana - Peter Street, Leeds" is "rudys". */
export function shortName(name: string, town = "", isWhole = false) {
  const words = wordsOf(name.split(/ [-–|@] |[(,|]/)[0]!);
  const inTown = wordsOf(town);
  if (words.length > 1 && words[0] === "the") words.shift();
  const all = words.join(" ");
  if (isWhole) return all;
  while (words.length > 1 && (isPlain(words.at(-1)!) || inTown.includes(words.at(-1)!)))
    words.pop();
  return words.every(isPlain) ? all : words.join(" ");
}

const limitsElsewhere = {
  /** Spelled as it was heard counts as 1. */
  sure: 0.84,
  gap: 0.12,
  /** Close enough to offer. */
  offer: 0.72,
  /** For each sound that a name has less than `shortest`. */
  short: 0.05,
  /** For a name that goes on after what was said, as "Bill's Spinningfields" after "Bill's". */
  longer: 0.1,
};
// Long, chatty speech names a place by its short name, anywhere in it, and others that it only talks
// about. All the ways to say each name are compared with what was said, and where they stand tells which.

/** Said without meaning anything, so a name can come after them. */
const fillers = new Set("um uh er erm hmm like just this the a place spot called".split(" "));
/** What can come before the first name, as in "so yeah last night Rosa's with Ana". */
const openers = new Set(
  "so yeah yep right ok well um uh er erm hmm like just last this morning afternoon evening".split(
    " ",
  ),
);
const leadsToPlace = new Set(
  "at to in into called tried visited did hit booked chose picked mean sorry actually no".split(
    " ",
  ),
);
/** It is only compared with, or near where they went, or somewhere that they go at other times. */
const compared =
  /\b(?:than|as good as|instead of|rather than|remind(?:s|ed) (?:me|us) of|similar to|(?:bit|lot|just|much|kind of) like|next (?:door )?to|near|opposite|behind|past|(?:corner|road|street|door|up|down|across|over) from|(?:usually|normally|nearly|almost)(?: \w+){0,3}|used to(?: \w+){0,2}|next time(?: \w+){0,6}|(?:couldnt|didnt|cant) (?:get|go|make)(?: \w+){0,4})(?: (?:at|to|in|the))*$/;
/** They meant to go there. Whether they did is in what comes next. */
const meantTo =
  /\b(?:going to|gonna|meant to|supposed to|want(?:ed)? to|planning|planned|hoping|thinking (?:of|about)|thought about|fancied|tried to|trying to)(?: \w+){0,6}$/;
const butDidnt = /\b(?:but|instead|ended up|queue|full|rammed|packed|shut|closed|booked)\b/;
const wasShut =
  /^(?:\w+ ){0,3}(?:but|was|were|had) (?:\w+ ){0,5}(?:full|rammed|packed|shut|closed|queue|booked|no tables?|no space)\b.*\b(?:went|ended up|walked|headed|tried|instead|popped|settled)\b/;
function isAside(words: string[], run: Heard) {
  if (run.isAside === undefined) {
    const { from, count } = run;
    const before = words.slice(Math.max(0, from - 9), from).join(" ");
    const after = words.slice(from + count, from + count + 22);
    run.isAside =
      compared.test(before) ||
      (meantTo.test(before) && butDidnt.test(after.slice(0, 10).join(" "))) ||
      wasShut.test(after.join(" "));
  }
  return run.isAside;
}

/** What a place is, when its name begins with it. */
const kindFirst = /^(?:cafe|caffe|bar|restaurant|restaurante|ristorante|trattoria|pizzeria) /;

/** One way to say a name. `cost` is for less than all of it. */
type Way = {
  words: string;
  cost: number;
  sound: string;
  count: number;
  isWhole: boolean;
  /** Long enough to be a name wherever it is said. */
  isLong: boolean;
};

/** The ways people say a name: all of it, "Rosa's" for "Rosa's Pizza Napoletana", and its beginning. */
function waysToSay(name: string, isTown: IsTown): Way[] {
  const whole = shortName(name, "", true);
  const short = shortName(name);
  const all = new Map([[whole, 0]]);
  const add = (words: string, cost: number) => {
    // "In Bristol" isn't the Bristol Bar.
    if (!all.has(words) && !words.split(" ").every(isPlain) && !isTown(words)) all.set(words, cost);
  };
  // "Rosa's Thai" for "Rosa's Thai Cafe", down to "Rosa's"
  const every = whole.split(" ");
  for (let count = every.length - 1; count > short.split(" ").length; count -= 1) {
    add(every.slice(0, count).join(" "), 0);
  }
  add(short, 0);
  // "Marguerite" for "Café Marguerite"
  add(short.replace(kindFirst, ""), 0);
  const words = short.split(" ");
  for (let count = words.length - 1; count > 0; count -= 1) {
    const isEnough = count > 1 || words[0]!.length > 3;
    if (isEnough && !isPlain(words[count - 1]!)) {
      add(words.slice(0, count).join(" "), limitsElsewhere.longer);
    }
  }
  return [...all].map(([way, cost]) => {
    const sound = soundOf(way);
    const count = way.split(" ").length;
    const isWhole = way === plainWords(name);
    return {
      words: way,
      cost,
      sound,
      count,
      isWhole,
      isLong: count > 1 && sound.length >= shortest,
    };
  });
}

type Named = {
  name: string;
  from: number;
  to: number;
  fit: number;
  /** Only talked about. */
  isAside: boolean;
  /** Nothing says that it is a place, as in "Tom's birthday". */
  isStray: boolean;
  /** Clear enough to need nobody else. */
  isSure: boolean;
};

// Asked about the same words several times for one visit, and slow on a phone.
const lastNamed = new Map<string, Named[]>();
/** Every place that was named, with where. More than one for the same words: either could be meant. */
function placesNamed(version: string, names: string[], isTown: IsTown): Named[] {
  const key = [isTown === noTown, version, ...names].join("\n");
  let named = lastNamed.get(key);
  if (!named) {
    named = findNamed(version, names, isTown);
    // Only what one person is saying now is worth keeping.
    if (lastNamed.size > 20) lastNamed.clear();
    lastNamed.set(key, named);
  }
  return named;
}

/** What comes before a word says whether it can begin the name of a place. */
function startsIn(tokens: Token[]) {
  let isFirst = true;
  /** The word that leads to the next one, leaving out what means nothing. */
  let lead = "";
  return tokens.map(({ word, text }, at) => {
    const before = tokens[at - 1]?.word ?? "";
    const isFood = leadsToFood.includes(before) || leadsToFood.includes(lead);
    const start = {
      before,
      isFood,
      isLed: !isFood && (isFirst || leadsToPlace.has(lead)),
      isAfterTo: !isFood && leadsToPlace.has(lead),
      isOwner: /['’]s\b/.test(text),
    };
    isFirst &&= openers.has(word) || small.has(word);
    if (leadsToPlace.has(word) || !fillers.has(word)) lead = word;
    return start;
  });
}

function findNamed(version: string, names: string[], isTown: IsTown): Named[] {
  const tokens = tokensOf(version);
  const spoken = tokens.map(({ word }) => word);
  const starts = startsIn(tokens);
  const found: Named[] = [];
  const consider = (name: string, way: Way, run: Heard) => {
    const { from, count, sound } = run;
    const { before, isFood, isLed, isAfterTo, isOwner } = starts[from]!;
    const to = from + count;
    const words = run.words.replace(/^the (?=.)/, "");
    const isSame = words === way.words;
    // The beginning of a name has to be said just as it is written.
    if (!isSame && way.cost > 0) return;
    // "In" and "to" come before towns, which the beginning of a name often is.
    const isVague = !way.isWhole && way.count === 1 && !isOwner;
    if (isVague && before === "the" && !/^the /i.test(name)) return;
    if (isVague && way.cost > 0 && ["in", "to", "from"].includes(before)) return;
    /** "The oven" and "the old mill" are things, unless they are written as names. */
    const isThing =
      (before === "the" || run.words.startsWith("the ")) &&
      !(way.isWhole && way.count > 1) &&
      !tokens[to - 1]!.isCapital;
    const isClear = way.isLong && !isFood && !isThing;
    const only = isAside(spoken, run);
    if (!isLed && !isClear && !only && !isOwner && !isThing) return;
    if (!isSame && words.split(" ").every(isPlain)) return;
    // A name doesn't go on after a pause.
    if (tokens.slice(from, to - 1).some(({ stop }) => stop)) return;
    const few = Math.max(0, shortest - way.sound.length) * limitsElsewhere.short;
    const fit = (isSame ? 1 : similar(way.sound, sound, limitsElsewhere.sure) - few) - way.cost;
    if (fit < limitsElsewhere.sure) return;
    // "Kiln House" isn't "Kiln".
    const next = tokens[to - 1]!.stop ? undefined : spoken[to];
    if (next && goesOn.has(next) && !wordsOf(name).includes(next)) return;
    // "Tom's" alone is as often someone's home, birthday or idea. Only a place with no other name
    // counts, and only when nothing that could be his comes next.
    const isLone = way.count === 1 && (isOwner || /^(?:the )?[^ ]+['’]s\b/i.test(name));
    const mayBeHis = isLone && !(way.isWhole && (!next || small.has(next)));
    found.push({
      name,
      from,
      to,
      fit,
      isAside: only,
      isStray: !only && !isClear && !(mayBeHis ? isAfterTo : isLed),
      isSure: (isLed || isClear) && !only && !mayBeHis && !isThing,
    });
  };
  for (const name of names) {
    for (const way of waysToSay(name, isTown)) {
      for (const run of runsIn(version, way.count + 1)) {
        if (run.count >= way.count - 1) consider(name, way, run);
      }
    }
  }
  // "Wilson's Bakery" is that one, and not also "Wilson's Oyster Bar".
  const worth = ({ fit, from, to }: Named) => fit + (to - from) * 0.02;
  return found.filter(
    (one) =>
      !found.some((other) => {
        if (other.name === one.name || other.from >= one.to || one.from >= other.to) return false;
        const isAsLong = other.to - other.from === one.to - one.from;
        return worth(other) - worth(one) > (isAsLong ? limits.placeGap : 0);
      }),
  );
}

/** So many at most are compared by sound. */
const mostCompared = 200;
const longestSaid = 5;

type Run = {
  words: string;
  sound: string;
  count: number;
  /** What `outline` gives. */
  bits: number;
  bitCount: number;
  /** False for "Kiln" in "Kiln House", and for "Salt" in "Smoke & Salt". */
  isAll: boolean;
};

/** Every few words that could be the name of a place, by where they stand. */
function namesIn(versions: string[], atEnd: boolean) {
  const runs = new Map<string, Run>();
  for (const version of versions) {
    const tokens = tokensOf(version);
    for (let from = 0; from < tokens.length; from += 1) {
      const before = tokens[from - 1];
      const isFood = before !== undefined && leadsToFood.includes(before.word);
      const canStart = from <= 2 ? !isFood : leadsTo.includes(before!.word);
      if (atEnd ? isFood : !canStart) continue;
      const joins = before && !before.stop && before.word === "and" ? tokens[from - 2] : before;
      const isInside =
        joins !== undefined && !before!.stop && joins.isCapital && !isPlain(joins.word);
      for (let count = 1; count <= longestSaid && from + count <= tokens.length; count += 1) {
        const run = tokens.slice(from, from + count);
        const last = run.at(-1)!;
        const next = last.stop ? undefined : tokens[from + count];
        const words = run
          .map(({ word }) => word)
          .join(" ")
          .replace(/^the (?=.)/, "");
        const isName = !small.has(last.word) && !words.split(" ").every(isPlain);
        if (isName && (!atEnd || from + count === tokens.length)) {
          const goesFurther =
            next !== undefined &&
            (goesOn.has(next.word) || (next.isCapital && !small.has(next.word)));
          const isAll = !isInside && !goesFurther;
          const bits = outline(words);
          if (!runs.get(words)?.isAll) {
            const sound = soundOf(words);
            const length = words.split(" ").length;
            runs.set(words, {
              words,
              sound,
              count: length,
              bits,
              bitCount: countBits(bits),
              isAll,
            });
          }
        }
        // A name doesn't go on after a pause.
        if (last.stop) break;
      }
    }
  }
  return [...runs.values()];
}

/** How much of a run's consonants a name has, from 0 to 1. */
function sharedWith(name: string, own: number, { bits, bitCount, words }: Run) {
  const both = own & bits;
  if (bitCount > 2) return both === 0 ? 0 : countBits(both) / bitCount;
  // Too little to go by, so it has to be spelled the same from the start.
  if (both !== bits) return 0;
  const from = nameStart(name);
  return name.slice(from, from + 3).toLowerCase() === words.slice(0, 3) ? 1 : 0;
}

/** How many letters are the same at the start, up to 6. */
function sameStart(name: string, words: string) {
  const from = nameStart(name);
  let count = 0;
  while (count < 6 && count < words.length) {
    if ((name.charCodeAt(from + count) | 32) !== (words.charCodeAt(count) | 32)) break;
    count += 1;
  }
  return count;
}

type Said = { name: string; index: number; fit: number; words: number; isWhole: boolean };

/**
 * The places in another town that someone could have named, the closest first, as indexes in `names`.
 * They are `sure` when nothing else fits: then one is the place, and more are its branches.
 * With `atEnd` a name counts only as the last words.
 */
export function placesSaid(
  versions: string[],
  names: string[],
  { town, atEnd = false }: { town?: string; atEnd?: boolean } = {},
): { sure: boolean; places: number[] } {
  const runs = namesIn(versions, atEnd);
  const likely: { index: number; share: number; close: Run[] }[] = [];
  for (let index = 0; runs.length > 0 && index < names.length; index += 1) {
    const name = names[index]!;
    const own = outline(name);
    let share = 0;
    let close: Run[] | undefined;
    for (const run of runs) {
      const part = sharedWith(name, own, run);
      if (part < 0.5) continue;
      // Of all that fit, the ones that start with the same letters come first, and then the longer runs.
      share = Math.max(share, part + sameStart(name, run.words) / 4 + run.bitCount / 100);
      if (close) close.push(run);
      else close = [run];
    }
    if (close) likely.push({ index, share, close });
  }
  likely.sort((a, b) => b.share - a.share);

  const found: Said[] = [];
  for (const { index, close } of likely.slice(0, mostCompared)) {
    const name = shortName(names[index]!, town);
    const words = name.split(" ");
    const whole = shortName(names[index]!, town, true);
    let best: Said | undefined;
    const consider = (own: string, run: Run, cost: number) => {
      const sound = soundOf(own);
      const isShort = Math.max(0, shortest - sound.length) * limitsElsewhere.short;
      const isSame = own === run.words;
      const fit = (isSame ? 1 : similar(sound, run.sound, limitsElsewhere.offer) - isShort) - cost;
      const isBetter = !best || fit > best.fit || (fit === best.fit && run.count > best.words);
      if (fit >= limitsElsewhere.offer && isBetter) {
        best = { name, index, fit, words: run.count, isWhole: cost === 0 };
      }
    };
    for (const run of close) {
      const cost = run.isAll ? 0 : limitsElsewhere.longer;
      consider(name, run, cost);
      if (whole !== name) consider(whole, run, cost);
      if (words.length > run.count && run.isAll) {
        const start = words.slice(0, run.count).join(" ");
        if (!start.split(" ").every(isPlain)) consider(start, run, limitsElsewhere.longer);
      }
    }
    if (best) found.push(best);
  }
  found.sort((a, b) => b.fit - a.fit || b.words - a.words || a.index - b.index);
  const [first] = found;
  if (!first) return { sure: false, places: [] };
  const branches = found.filter(({ name }) => name === first.name);
  const other = found.find(({ name }) => name !== first.name);
  // Two names said in full, as in "Green Fig, sorry, I mean Pier Nine", are for a person to choose
  // from. One inside the other, as "Dairy" in "Old Dairy", isn't.
  const isClear =
    first.isWhole &&
    first.fit >= limitsElsewhere.sure &&
    (!other ||
      first.fit - other.fit >= limitsElsewhere.gap ||
      (first.fit === 1 && ` ${first.name} `.includes(` ${other.name} `)));
  return { sure: isClear, places: (isClear ? branches : found).map(({ index }) => index) };
}

/** Whether a name was said, or the short one that people use for it. */
const isNamed = (name: string, version: string, isTown: IsTown) =>
  waysToSay(name, isTown).some(({ words }) => ` ${plainWords(version)} `.includes(` ${words} `)) ||
  placesNamed(version, [name], isTown).length > 0;

/** Takes the AI's place only if it sounds like something that was said. None: ask the person. */
export function checkPlace(
  ai: string | null,
  versions: string[],
  names: string[],
  isTown = noTown,
) {
  const name = ai ? names.find((one) => plainWords(one) === plainWords(ai)) : undefined;
  if (name) {
    const isShort = soundOf(name).length < shortest;
    const enough = isShort ? limits.placeFromAIShort : limits.placeFromAI;
    if (bestOf(versions, (version) => heardAs(name, version)) >= enough) return name;
    if (versions.some((version) => isNamed(name, version, isTown))) return name;
  }
  return findPlace(versions, names, isTown);
}

/**
 * Where in the text the name of someone who was there can stand: soon after "with" or "and", in the
 * same sentence, or before "said". Any further, and a dish would be taken for a person.
 */
function companionsIn(version: string) {
  const words: string[] = [];
  const spots = new Set<number>();
  for (const sentence of version.split(/[.!?;]+(?:\s|$)/)) {
    /** How many more words can begin a name. */
    let left = 0;
    for (const word of wordsOf(sentence)) {
      const before = words.at(-1) ?? "";
      const isLink = word === "and" && left > 0;
      // The other two are how "with" is misheard.
      if (isLink || ["with", "whiff", "width"].includes(word)) left = namesInARow;
      else if (["my", "the", "a", "from"].includes(word)) {
        // As in "with my mum", but not in "loved the beef".
        if (!["with", "and", "from", "my", "the"].includes(before)) left = 0;
      } else if (small.has(word) || /^\d+$/.test(word)) left = 0;
      else if (left > 0) {
        spots.add(words.length);
        left -= 1;
      }
      const isDoing = ["said", "hated", "paid", "thought", "gave", "didnt"].includes(word);
      if (isDoing && words.length > 0) spots.add(words.length - 1);
      words.push(word);
    }
  }
  return { words, spots };
}
/** "With Ana, Ben, Carl", when nobody says "and". */
const namesInARow = 3;

const personFit = (name: string, heard: string) =>
  plainWords(name) === plainWords(heard) ? 1 : similar(soundOf(name), soundOf(heard));

export type WhoWasThere = {
  people: string[];
  /** Those of them that only sounded like it, or are new. */
  check: string[];
  /** Where two people in the diary fit. The first is among `people`, until someone chooses. */
  asks: { heard: string; could: string[] }[];
};

/** Turns the names the AI heard into those that the diary has, and adds any that it missed. */
export function matchPeople(ai: string[], versions: string[], diary: string[]): WhoWasThere {
  let people: string[] = [];
  const check = new Set<string>();
  const asks: WhoWasThere["asks"] = [];
  const texts = versions.map(companionsIn);

  for (const heard of ai) {
    if (!plainWords(heard) || small.has(plainWords(heard))) continue;
    const fits = diary
      .map((name) => ({ name, fit: personFit(name, heard) }))
      .filter(({ fit }) => fit >= limits.person)
      .sort((a, b) => b.fit - a.fit || (a.name < b.name ? 1 : -1));
    const [best] = fits;
    if (best) {
      // Written another way, it only sounded like it.
      if (plainWords(best.name) !== plainWords(heard)) {
        check.add(best.name);
        const could = fits.filter(({ fit }) => fit > best.fit - limits.personGap);
        if (could.length > 1) asks.push({ heard, could: could.map(({ name }) => name) });
      }
      if (!people.includes(best.name)) people.push(best.name);
      continue;
    }
    // A new name counts only where one can stand, so "Bonita was okay" is a dish, not a person.
    const name = wordsOf(heard);
    const stands = texts.some(({ words, spots }) =>
      [...spots].some((spot) => name.every((word, index) => words[spot + index] === word)),
    );
    if (stands && !people.includes(heard)) {
      people.push(heard);
      check.add(heard);
    }
  }

  for (const { words, spots } of texts) {
    const found: { name: string; fit: number; from: number; count: number }[] = [];
    for (const from of spots) {
      for (let count = 1; count <= 3 && from + count <= words.length; count += 1) {
        const heard = words.slice(from, from + count).join(" ");
        if (count === 1 && small.has(heard)) continue;
        for (const name of diary) {
          const fit = personFit(name, heard);
          if (fit >= limits.personMissed) found.push({ name, fit, from, count });
        }
      }
    }
    found.sort(
      (a, b) => b.fit - a.fit || a.count - b.count || b.from - a.from || (a.name < b.name ? 1 : -1),
    );
    const taken = new Set<number>();
    for (const { name, from, count } of found) {
      const spot = Array.from({ length: count }, (_, index) => from + index);
      if (spot.some((index) => taken.has(index))) continue;
      for (const index of spot) taken.add(index);
      if (people.includes(name)) continue;
      // What the AI made of the same words goes.
      const heard = words.slice(from, from + count).join(" ");
      people = people.filter(
        (one) =>
          diary.includes(one) ||
          !(heard.includes(plainWords(one)) || plainWords(one).includes(heard)),
      );
      people.push(name);
      check.add(name);
    }
  }
  return {
    people,
    check: [...check].filter((name) => people.includes(name)),
    asks: asks.filter(({ could }) => people.includes(could[0]!)),
  };
}

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const weekdaySaid = new RegExp(`\\b(${weekdays.join("|")})\\b(?! roast)`);

/** Works out the plain words for a day. The AI's date counts only when there are none. */
export function findDay(ai: string | null, versions: string[], today: string) {
  // At noon, so that no change of the clocks moves it.
  const before = (days: number) => new Date(Date.parse(`${today}T12:00:00Z`) - days * 86_400_000);
  const dayOf = (days: number) => before(days).toISOString().slice(0, 10);
  for (const version of versions) {
    const text = plainWords(version);
    const date = /\bthe (\d{1,2})(?:st|nd|rd|th)\b/.exec(text)?.[1];
    if (date) {
      for (let days = 0; days < 62; days += 1) {
        if (before(days).getUTCDate() === Number(date)) return dayOf(days);
      }
    }
    if (/\b(day before yesterday|night before last)\b/.test(text)) return dayOf(2);
    if (/\b(yesterday|last night)\b/.test(text)) return dayOf(1);
    const weekday = weekdaySaid.exec(text)?.[1];
    if (weekday) {
      const last = (before(0).getUTCDay() - weekdays.indexOf(weekday) + 7) % 7 || 7;
      return dayOf(text.includes(`${weekday} before last`) ? last + 7 : last);
    }
  }
  const isPossible = ai && /^\d{4}-\d\d-\d\d$/.test(ai) && ai <= today && ai >= dayOf(366);
  return isPossible ? ai : null;
}

/** Out of range is empty. Pounds, not pence. "£16.07" is "sixteen pounds, seven". */
export function checkNumbers(aiScore: number | null, aiPrice: number | null) {
  const isScore = aiScore !== null && aiScore >= 1 && aiScore <= 10;
  let score = isScore ? Math.round(aiScore * 10) / 10 : null;
  let price = aiPrice !== null && aiPrice > 0 ? aiPrice : null;
  const pence = price === null ? 0 : Math.round((price % 1) * 100);
  if (score === null && price !== null && pence >= 1 && pence <= 9) {
    score = pence;
    price = Math.trunc(price);
  }
  return { score, price };
}

/** Whether to look at a dish again: the AI is unsure, or it sounds like nothing that was said. */
export const dishNeedsCheck = (name: string, unsure: string[], versions: string[]) =>
  unsure.some((one) => [plainWords(name), "dish", "dishes"].includes(plainWords(one))) ||
  bestOf(versions, (version) => heardAs(name, version)) < limits.dish;

/**
 * Which dish on the form someone means, so that "loved the biryani" rates the chicken biryani that is
 * already there. Undefined when none fits, or two do.
 */
export function dishMeant(name: string, onForm: string[]) {
  const same = onForm.find((dish) => plainWords(dish) === plainWords(name));
  if (same) return same;
  const closest = onForm
    .map((dish) => ({ dish, fit: similar(soundOf(dish), soundOf(name)) }))
    .sort((a, b) => b.fit - a.fit)[0];
  if (closest && closest.fit >= limits.dish) return closest.dish;
  const mentioned = wordsOf(name);
  const having = onForm.filter((dish) => {
    const words = wordsOf(dish);
    return mentioned.length > 0 && mentioned.every((word) => words.includes(word));
  });
  return new Set(having.map(plainWords)).size === 1 ? having[0] : undefined;
}
