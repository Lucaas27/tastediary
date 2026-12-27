import { findDistrict, findPostcode, smallAreasNamed } from "./areas";
import { plainWords, similar, soundOf, type Token, tokensOf } from "./phone-match";
import type { Position } from "./squares";
import { listedTowns, type Town } from "./towns";
import { metresBetween } from "./uk-places";

// Finds the town, smaller area or postcode where someone says a visit was. A name counts only where a
// location is said, because "Bakewell tart", "London Road Cafe" and a friend called Chester are none.
// Nothing here leaves the phone.

/** Somewhere that was said, and how far it reaches, in metres. */
export type SaidArea = { name: string; position: Position; reach: number };

export type SaidTown = {
  /** Two when the same name is in two parts of the UK and either could be meant. */
  areas: SaidArea[];
  /** Said as a location, as in "in Leeds". Otherwise it only follows a name, as in "Dishoom Leeds". */
  isSure: boolean;
  /** What was heard, without the location, for finding the place's name in it. */
  rest: string[];
  /** What was heard before the location, and after it. */
  before: string[];
  after: string[];
};

/** The words, with "Saint" as towns have it here. */
const wordsWithTowns = (version: string) =>
  tokensOf(version).map((token) => (token.word === "saint" ? { ...token, word: "st" } : token));

const listOf = (words: string) => new Set(words.split(" "));

/** Towns and villages that nearly always mean something else after "in". */
const never = listOf(
  "march street church hope wales town city centre bermuda california canada dallas egypt gibraltar " +
    "holland houston jerusalem lisbon melbourne moscow palestine philadelphia quebec sydney toronto " +
    "england scotland ireland britain",
)
  .add("new york")
  .add("new zealand");

/** Towns that are also ordinary words. Without a capital they are only that. */
const ordinary = listOf(
  "writing waiting certain front waste straight falling filling reading bath deal sandwich battle rye ash eye over hook stone sale bury hove slough barking " +
    "welling fleet felling flint bow leek hale yarm ware lee chard tilbury lees sandy mold crook par " +
    "comber heath grove wick cove send diss settle bream beer bugle dollar wool mere wing broadway " +
    "redding sway valley forth hermitage pant pool croft holt locking grain bridge stock rake camber " +
    "shap rock hillside saline horning rode shaw bean ham wells",
);
/** Towns that are first names too. After a name of a place, they are more often who was there. */
const firstNames = listOf(
  "chester lincoln nelson barry stanley dudley preston ashton kelty shirley ripley brandon carlisle " +
    "bradford stafford warwick clifton leighton holly beverley florence lee ross skye jarrow chelsea " +
    "camden brent stirling",
);

/** What follows a town's name when it is part of a longer one, or a dish. */
const goesOn = listOf(
  "road street st lane avenue square hill park gate bridge house hall arms inn tavern tap taproom " +
    "cafe coffee bar pub kitchen grill restaurant bistro brasserie diner deli bakery bakehouse " +
    "tearoom tearooms tea chippy fish fryer pizza pizzeria kebab kebabs tandoori balti spice curry " +
    "burger burgers noodle noodles sushi steakhouse smokehouse chop chophouse brewery brewhouse " +
    "brewing roastery roasters oyster social club hotel lounge rooms dining eatery canteen " +
    "tart tarts pudding puddings sauce cake cakes cheese sausage sausages pie pies ham bun buns " +
    "pasty pasties dressing gin ale beer lamb crab shrimps blue gold",
);
/** What can follow a town that only stands after a name. Anything else could be about a person. */
const endsThere = listOf(
  "yesterday last today tonight this on with for at monday tuesday wednesday thursday friday " +
    "saturday sunday one two three four five six seven eight nine ten",
);
const isEnd = (next: Token | undefined, last: Token) =>
  !next || last.stop !== "" || endsThere.has(next.word) || /^\d/.test(next.word);

/** Just before "in Leeds", these say that it is about something else than the visit. */
const otherThings =
  /\b(ones?|liv(e|es|ed|ing)|(i|we|they|who|to) work|work(s|ed|ing)|born|gr[eo]w(n|ing)?|raised|trained|moved|based|made|brewed|roasted|caught|farmed|bred|chef|owner|office|studie[sd]|studying)( (up|over|down|back|out))?$/;
const compares = /\b(than|reminds?|reminded|used to|next time|(just|bit|lot|much) like|like the)\b/;
const takesBack = /\b(sorry|i mean|no|actually|wait|rather)\b/;
const goes = listOf(
  "went go gone going been got came come trip popped drove travelled nipped over up down out back",
);
const fillers = listOf(
  "the centre center middle heart of central downtown north south east west city sunny lovely",
);

const near = 30_000;
const smallReach = 1500;
const longestName = 5;

type Index = {
  byName: Map<string, Town[]>;
  sounds: { town: Town; sound: string }[];
};
let index: Index | undefined;
/** Also the way people say them: "Hull", "Stoke" and "Camden". */
function townIndex(): Index {
  if (index) return index;
  const byName = new Map<string, Town[]>();
  const add = (name: string, town: Town) => {
    const same = byName.get(name);
    if (!same) byName.set(name, [town]);
    else if (!same.includes(town)) same.push(town);
  };
  const short: [string, Town][] = [];
  for (const { town, plain } of listedTowns()) {
    const name = plain.replace(/^saint /, "st ");
    add(name, town);
    const [first, rest] = name.split(/ (?:upon|on|under|in|by|cum|le|next)(?: the)? /);
    if (rest) short.push([first!, town]);
    if (name.startsWith("royal ")) short.push([name.slice(6), town]);
    if (name.endsWith(" town")) short.push([name.slice(0, -5), town]);
  }
  for (const [name, town] of short) add(name, town);
  // The biggest first again, now that "Newcastle" is also "Newcastle upon Tyne".
  const order = new Map(listedTowns().map(({ town }, at) => [town, at]));
  for (const same of byName.values()) same.sort((a, b) => order.get(a)! - order.get(b)!);
  const named = (name: string) => byName.get(name)?.[0];
  for (const [said, name] of [
    ["hull", "kingston upon hull"],
    ["kingston", "kingston upon thames"],
    ["derry", "londonderry county borough"],
    ["londonderry", "londonderry county borough"],
  ] as const) {
    const town = named(name);
    if (town) byName.set(said, [town]);
  }
  index = { byName, sounds: [] };
  return index;
}
/** How the ends of towns are said, which isn't how they are written. */
const endings: [RegExp, string][] = [
  [/(bury|berry)\b/g, "beri"],
  [/(borough|burgh|boro|burra)\b/g, "bra"],
  [/cester\b/g, "ster"],
  [/w(ick|ich)\b/g, "ik"],
  [/ham\b/g, "am"],
  [/mouth\b/g, "muth"],
];
const townSound = (name: string) =>
  soundOf(endings.reduce((all, [ending, sound]) => all.replace(ending, sound), plainWords(name)));
/** Only towns that many people could mean. A village that sounds like a word is more often the word. */
const wellKnown = 700;
function townSounds() {
  const all = townIndex();
  if (all.sounds.length === 0) {
    all.sounds = listedTowns()
      .slice(0, wellKnown)
      .map(({ town, plain }) => ({ town, sound: townSound(plain) }));
  }
  return all.sounds;
}

/** Whether someone who says only this means a town, as "Bristol" for the Bristol Bar. */
export const isTownName = (words: string) =>
  townIndex().byName.has(words) || smallAreasNamed(words).length > 0;

/** They were there before or after the meal, as in "we met in Stockport first". */
export const onTheWay =
  /\b(?:(?:met|meet|meeting)(?: \w+)?|parked|stopped(?: off)?|been|shopping|started(?: off)?|changed|picked \w+)(?: up)?(?: (?:for|a|all|day|drinks?|off|over|round|around|with|\w+ing)){0,4}$/;

/**
 * Going from one town to another. A taxi or a walk can stay inside one, and a time word alone says
 * nothing: "before the gig in Leeds" is in Leeds.
 */
export const movedOn =
  /\b(?:(?:got|took|caught|on) (?:the|a) (?:train|coach)|drove|headed (?:back|over|home)|came (?:back|home)|back (?:to|into)|way home)\b/;
/** Straight on to somewhere else, as in "first and then got the train to Kiln House". */
function wentStraightOn(between: string) {
  const [, before, after] = new RegExp(`^(.*?)${movedOn.source}(.*)$`).exec(between) ?? [];
  if (before === undefined || after === undefined) return false;
  const isVisit = /\b(?:went to|ate|had|lunch|dinner|at)\b/.test(before);
  return !isVisit && /(?:^| )to(?: \w+){1,5}$/.test(after);
}

/** Makes the lists ready while someone is still speaking. */
export function readyTowns() {
  townSounds();
}

type Match = { areas: SaidArea[]; count: number; isExact: boolean };

const ofTown = ({ name, latitude, longitude, km }: Town): SaidArea & { within?: string } => ({
  name,
  position: { latitude, longitude },
  reach: km * 1000,
});

/** Everywhere with this name, the likeliest first, and only one when it is clear which. */
function areasNamed(
  name: string,
  around: Position,
  isCapital: boolean,
  after: Token[],
): SaidArea[] {
  if (never.has(name) || (!isCapital && ordinary.has(name))) return [];
  const metres = ({ position }: SaidArea) => metresBetween(around, position);
  const towns = (townIndex().byName.get(name) ?? [])
    .map((town) => ({ ...ofTown(town), within: town.county }))
    .filter(({ reach }) => isCapital || reach > 3000);
  const small = (isCapital ? smallAreasNamed(name) : [])
    .map((area) => ({ ...area, reach: smallReach }))
    .sort((a, b) => metres(a) - metres(b));
  const all = [...towns, ...small];
  if (all.length < 2) return all;

  // "Newport, Shropshire" and "Clifton in Bristol" say which.
  const said = after.slice(0, 5).map(({ word }) => word);
  if (said[0] === "in" || said[0] === "near") said.shift();
  for (let count = Math.min(4, said.length); count > 0; count -= 1) {
    const wider = said.slice(0, count).join(" ");
    const inside = all.filter(({ within }) => ` ${plainWords(within)} `.includes(` ${wider} `));
    const isPlace = wider.length > 3 && inside.length > 0;
    if (isPlace) return inside.slice(0, 1);
    const [town] = townIndex().byName.get(wider) ?? [];
    if (!town || ordinary.has(wider)) continue;
    const middle = ofTown(town);
    const [close] = all
      .filter(({ position }) => metresBetween(position, middle.position) < middle.reach + 5000)
      .slice(0, 1);
    if (close) return [close];
  }

  const [first, second] = towns;
  if (!first) {
    const [one, two] = small;
    return metres(one!) < near / 2 || !two ? [one!] : [one!, two];
  }
  if (metres(first) < near) return [first];
  const closer = [...towns.slice(1), ...small.slice(0, 1)].find((one) => metres(one) < near);
  if (closer) return [first, closer];
  return second && second.reach === first.reach && first.reach < 5000 ? [first, second] : [first];
}

/** The area whose name starts at a word, the longest that fits. */
function areaAt(tokens: Token[], from: number, around: Position): Match | undefined {
  for (let count = Math.min(longestName, tokens.length - from); count > 0; count -= 1) {
    const run = tokens.slice(from, from + count);
    if (run.slice(0, -1).some(({ stop }) => stop)) continue;
    const name = run.map(({ word }) => word).join(" ");
    const isCapital = run[0]!.isCapital;
    const areas = areasNamed(name, around, isCapital, tokens.slice(from + count));
    if (areas.length > 0) return { areas, count, isExact: true };
  }
  return undefined;
}

/** How alike two names have to be. A short one is like too many words, so it must sound the same. */
const soundsLike = (sounds: number) => (sounds < 5 ? 1 : sounds < 8 ? 0.9 : 0.86);
const fewestSounds = 4;
/** A town that was slightly misheard. It must have a capital, as the recognisers give to names. */
function areaLike(tokens: Token[], from: number): Match | undefined {
  let best: (Match & { fit: number }) | undefined;
  for (let count = 1; count <= 3 && from + count <= tokens.length; count += 1) {
    const run = tokens.slice(from, from + count);
    if (!run[0]!.isCapital || run.slice(0, -1).some(({ stop }) => stop)) break;
    // "In Lincoln's"
    if (/['’]s\b/.test(run.at(-1)!.text)) break;
    const sound = townSound(run.map(({ word }) => word).join(" "));
    if (sound.length < fewestSounds) continue;
    for (const { town, sound: own } of townSounds()) {
      const least = Math.max(soundsLike(Math.min(own.length, sound.length)), best?.fit ?? 0);
      const fit = similar(own, sound, least);
      if (fit >= least && fit > (best?.fit ?? 0)) {
        best = { areas: [ofTown(town)], count, isExact: false, fit };
      }
    }
  }
  return best;
}

/** "M20 2GH", or "M20" after "in". */
async function postcodeAt(tokens: Token[], from: number, isAfterIn: boolean) {
  const [one, two] = [tokens[from]!, tokens[from + 1]];
  const isStart = /^[a-z]{1,2}\d[a-z\d]?$/.test(one.word);
  const isWhole = /^[a-z]{1,2}\d[a-z\d]?\d[a-z]{2}$/.test(one.word);
  const hasRest = isStart && !one.stop && two && /^\d[a-z]{2}$/.test(two.word);
  const areaOf = (name: string, position: Position, count: number): Match => ({
    areas: [{ name, position, reach: smallReach }],
    count,
    isExact: true,
  });
  if (isWhole || hasRest) {
    const code = (hasRest ? `${one.word} ${two.word}` : one.word).toUpperCase();
    const position = await findPostcode(code).catch(() => undefined);
    if (position) return areaOf(code, position, hasRest ? 2 : 1);
  }
  const code = one.word.toUpperCase();
  const position = isStart && isAfterIn ? findDistrict(code) : undefined;
  return position && areaOf(code, position, 1);
}

type Mention = Match & {
  isSure: boolean;
  /** The words of the location, with "in". */
  from: number;
  to: number;
};

const followsGoing = (tokens: Token[], at: number) =>
  tokens.slice(Math.max(0, at - 3), at).some(({ word, stop }) => goes.has(word) && !stop);

/** Where in what was heard a location is said. */
async function mentionsIn(tokens: Token[], around: Position, people: Set<string>) {
  const mentions: Mention[] = [];
  let sentence = 0;
  for (let at = 0; at < tokens.length; at += 1) {
    if (at > 0 && tokens[at - 1]!.stop === ".") sentence = at;
    const { word, stop } = tokens[at]!;
    const isIn = word === "in" || word === "near" || word === "around";
    const isTo = word === "to" && followsGoing(tokens, at);
    if ((isIn || isTo) && !stop) {
      let start = at + 1;
      let found: Match | undefined;
      while (start < tokens.length) {
        found = (await postcodeAt(tokens, start, true)) ?? areaAt(tokens, start, around);
        if (found || !fillers.has(tokens[start]!.word) || tokens[start]!.stop) break;
        start += 1;
      }
      if (!found && start < tokens.length) found = areaLike(tokens, start);
      if (!found) continue;
      const last = tokens[start + found.count - 1]!;
      const next = tokens[start + found.count];
      const before = tokens.slice(sentence, at).map((one) => one.word);
      const isPerson = word === "near" && people.has(last.word);
      const isName = !last.stop && next && goesOn.has(next.word);
      const isElsewhere = otherThings.test(before.join(" ")) || compares.test(before.join(" "));
      // "Went to Lincoln Arms": after "to", only what ends it shows that it was the town.
      const isWhole = isIn || isEnd(next, last) || ["and", "we", "i", "in"].includes(next!.word);
      if (isPerson || isName || isElsewhere || !isWhole) continue;
      const to = start + found.count;
      mentions.push({ ...found, isSure: true, from: at, to });
      at = to - 1;
      continue;
    }
    const whole = await postcodeAt(tokens, at, false);
    if (whole) {
      mentions.push({ ...whole, isSure: true, from: at, to: at + whole.count });
      at += whole.count - 1;
      continue;
    }
    // Right after a name: "Dishoom Leeds, a nine". Or first of all: "Leeds, Dishoom, a nine".
    const before = tokens[at - 1];
    if (before && (before.stop === "." || notAName.has(before.word))) continue;
    if (
      !tokens[at]!.isCapital ||
      people.has(word) ||
      ordinary.has(word) ||
      firstNames.has(word) ||
      goesOn.has(word)
    )
      continue;
    const found = areaAt(tokens, at, around);
    // "Burger Foundry" ends like a small area in Dudley. Without "in", only a town counts.
    if (!found || found.areas[0]!.reach === smallReach) continue;
    const last = tokens[at + found.count - 1]!;
    const next = tokens[at + found.count];
    if (at === 0 ? last.stop === "" : !isEnd(next, last) || at - sentence > 7) continue;
    mentions.push({ ...found, isSure: false, from: at, to: at + found.count });
    at += found.count - 1;
  }
  return mentions;
}
/** A town after one of these isn't after the name of a place. */
const notAName = listOf(
  "with and the a an my her his our their from by of for was were had ate said loved good great real " +
    "some i we he she they at to in near around",
);

/** The location of a visit, as it was said. Load the small areas first. */
export async function townSaid(
  versions: string[],
  around: Position,
  people: string[],
): Promise<SaidTown | undefined> {
  const diary = new Set(people.flatMap((name) => plainWords(name).split(" ")));
  const texts = await Promise.all(
    versions.map(async (version) => {
      const tokens = wordsWithTowns(version);
      return { tokens, mentions: await mentionsIn(tokens, around, diary) };
    }),
  );
  const picked = texts.flatMap(({ tokens, mentions }) => {
    const sure = mentions.filter(({ isSure }) => isSure);
    let [best = mentions[0]] = sure;
    for (const next of sure.slice(1)) {
      const between = tokens.slice(best!.to, next.from).map(({ word }) => word);
      const [outer, inner] = [best!.areas[0]!, next.areas[0]!];
      const isInside =
        inner.reach < outer.reach && metresBetween(inner.position, outer.position) < outer.reach;
      // "In London, in Soho", and "in Leeds, sorry, in York".
      // "We met in Stockport first, then went to Kiln House in Leeds"
      const isPast = onTheWay.test(
        plainWords(
          tokens
            .slice(0, best!.from)
            .map(({ word }) => word)
            .join(" "),
        ),
      );
      const isLeft = isPast && wentStraightOn(between.join(" "));
      if (isInside || isLeft || takesBack.test(between.join(" "))) best = next;
    }
    return best ? [best] : [];
  });
  const [best] = picked.sort(
    (a, b) => Number(b.isSure) - Number(a.isSure) || Number(b.isExact) - Number(a.isExact),
  );
  if (!best) return undefined;

  const isSame = ({ areas: [one] }: Mention) =>
    metresBetween(one!.position, best.areas[0]!.position) < near;
  const cut = texts.map(({ tokens, mentions }) => ({
    tokens,
    mention: mentions.find((one) => isSame(one) && one.isSure === best.isSure),
    all: mentions.filter(isSame),
  }));
  const textOf = (tokens: Token[]) => tokens.map(({ text }) => text).join(" ");
  return {
    areas: best.areas,
    isSure: best.isSure,
    // A pause stays where it was, because the name of a place ends there.
    rest: cut.map(({ tokens, all }) =>
      tokens
        .map(({ text }, at) => {
          const isCut = all.some(({ from, to }) => at >= from && at < to);
          return isCut ? "" : all.some(({ from }) => from === at + 1) ? `${text},` : text;
        })
        .filter(Boolean)
        .join(" "),
    ),
    before: cut.map(({ tokens, mention }) =>
      mention ? textOf(tokens.slice(0, mention.from)) : "",
    ),
    after: cut.map(({ tokens, mention }) => (mention ? textOf(tokens.slice(mention.to)) : "")),
  };
}
