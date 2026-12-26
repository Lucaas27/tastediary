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
type Run = { from: number; count: number; words: string; sound: string };
const runsOf = new Map<string, Run[]>();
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
  if (runsOf.size > 20) runsOf.clear();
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

/** Only where a place is said: at the start, or after "at", "to" or "in". */
function placeFit(name: string, version: string) {
  const own = soundOf(name);
  const spoken = wordsOf(version);
  let best = 0;
  for (const { from, count, words, sound } of runsIn(version, wordsOf(name).length + 2)) {
    if (from > 2 && !["at", "to", "in"].includes(spoken[from - 1]!)) continue;
    if (count > 1 || !small.has(words)) best = Math.max(best, similar(own, sound, best));
  }
  return own.length >= shortest ? best : best - 0.04 * (shortest - own.length);
}

/** The places that sound most like something that was said, the closest first. */
export const closestPlaces = (versions: string[], names: string[]) =>
  names
    .map((name) => ({ name, fit: bestOf(versions, (version) => placeFit(name, version)) }))
    .sort((a, b) => b.fit - a.fit);

/** Whether a name was said, wherever it is. A short one has to be said as it is written. */
const isSaid = (name: string, version: string) =>
  soundOf(name).length < shortest
    ? ` ${plainWords(version)} `.includes(` ${plainWords(name)} `)
    : heardAs(name, version) >= limits.placeSaid;

/** The place that was clearly said, if there is one. Then no other name needs to be sent. */
export function findPlace(versions: string[], names: string[]) {
  const [first, second] = closestPlaces(versions, names);
  if (!first || first.fit < limits.place) return null;
  if (first.fit - (second?.fit ?? 0) < limits.placeGap) return null;
  // "Green Fig, sorry, I mean Pier Nine" takes someone who understands it.
  const isAlone = versions.every((version) =>
    names.every((name) => name === first.name || !isSaid(name, version)),
  );
  return isAlone ? first.name : null;
}

/** Takes the AI's place only if it sounds like something that was said. None: ask the person. */
export function checkPlace(ai: string | null, versions: string[], names: string[]) {
  const name = ai ? names.find((one) => plainWords(one) === plainWords(ai)) : undefined;
  if (name) {
    const isShort = soundOf(name).length < shortest;
    const enough = isShort ? limits.placeFromAIShort : limits.placeFromAI;
    if (bestOf(versions, (version) => heardAs(name, version)) >= enough) return name;
  }
  return findPlace(versions, names);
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
