import type { Joined } from "./join.ts";
import { coreName, plainName } from "./names.ts";
import type { matcher, Registered } from "./register.ts";
import type { Evidence, Tidied } from "./types.ts";

/**
 * What we learned about websites, by their address in Overture. The first four are what `websites.json` has.
 * It doesn't say yet when a website turned us down, so such a one counts as working.
 */
export type WebsiteMemory = Record<
  string,
  {
    isDead?: true;
    /** The day on which it failed. Once isn't enough to call it dead. */
    failed?: string;
    menu?: string;
    to?: string;
    saysClosed?: true;
    saysShop?: true;
    /** The names, postcodes or IDs of ours that its pages have. One website can be of many places. */
    isAbout?: string[];
  }
>;

type Matcher = ReturnType<typeof matcher>;

/** What we remember of the register and Overture from last time. */
type Before = {
  wasInRegister: boolean;
  /** Its last match was a home. */
  wasHome?: boolean;
  /** The council of its last match. */
  council?: string;
  missing: number;
};

type Known = {
  language: string;
  /** Left out when it couldn't be read at all. */
  register?: Matcher;
  websites?: WebsiteMemory;
  before?: Before;
  /** From `chainsIn`. */
  chains: Set<string>;
  /** Whether Overture has this business too: from `placesIn`. */
  places: (at: Registered) => boolean;
};

/** Everything we know about one place, and the council of its last match, to remember for next time. */
export function evidenceFor(place: Joined, known: Known): Evidence & { council?: string } {
  const { language, register, websites, before, chains } = known;
  const match = register?.find(place);
  const council = match?.council ?? before?.council;
  // The keys come from strangers, so "constructor" may not find what every object has.
  const site =
    place.website && websites && Object.hasOwn(websites, place.website)
      ? websites[place.website]
      : undefined;
  const menu = site?.isDead ? undefined : site?.menu;
  return {
    register: inRegister(place, match, register, before),
    isReplacedAtDoor: !match && register !== undefined && isReplaced(place, register, known),
    website: websiteOf(place, site),
    saysClosed: site?.saysClosed ?? false,
    saysShop: site?.saysShop ?? false,
    isAboutPlace: isAbout(place, site?.isAbout ?? []),
    ...(menu && { menu }),
    missing: before?.missing ?? 0,
    isChain: chains.has(coreName(place.name, language)),
    ...(council && { council }),
  };
}

function inRegister(
  place: Tidied,
  match: Registered | undefined,
  register: Matcher | undefined,
  before: Before | undefined,
): Evidence["register"] {
  if (match) return match.isHome ? "home" : "public";
  // A second home with its name hides the match. That may not put a home back on the map.
  if (before?.wasHome) return "home";
  if (!register) return "unread";
  if (!register.isRead(place)) return "unread";
  if (!before?.wasInRegister) return "never";
  // Its neighbours may be another council's, so only its own can say that it is gone.
  return before.council && register.hasRead(before.council) ? "lost" : "unread";
}

/**
 * Whether the one business at its door is another that Overture has too. With several it is a shared building,
 * such as a food court. `find` has already looked for its own name at this door. What it can't tell is a name
 * of only signs, or one inside the other, as in "Example Noodles / Test Café".
 */
function isReplaced(place: Tidied, register: Matcher, { language, places }: Known) {
  const [only, ...others] = register.atDoor(place);
  if (!only || others.length || !places(only)) return false;
  const [old, now] = [coreName(place.name, language), coreName(only.name, language)];
  return old !== "" && !hasWords(old, now) && !hasWords(now, old);
}

const hasWords = (long: string, short: string) => ` ${long} `.includes(` ${short} `);

function websiteOf({ website }: Tidied, site: WebsiteMemory[string] | undefined) {
  if (!website) return "none";
  if (!site) return "unknown";
  if (site.isDead) return "dead";
  return site.failed ? "unknown" : "works";
}

/** Whether what a website names has this place's ID, name or postcode. */
function isAbout({ id, name, postcode }: Tidied, named: string[]) {
  const wanted = [plainName(name), unspaced(postcode)].filter(Boolean);
  return named.some(
    (text) => text === id || wanted.includes(plainName(text)) || wanted.includes(unspaced(text)),
  );
}

const unspaced = (text: string) => text.toLowerCase().replaceAll(" ", "");

/** Says of a business in the register whether Overture has it too, and doesn't call it closed for good. */
export function placesIn(places: Tidied[], register: Matcher) {
  const found = new Set<Registered>();
  for (const place of places) {
    const match = place.status === "permanently_closed" ? undefined : register.find(place);
    if (match) found.add(match);
  }
  return (at: Registered) => found.has(at);
}

/** The core names that at least five places have. */
export function chainsIn(places: Tidied[], language: string): Set<string> {
  const counts = new Map<string, number>();
  for (const place of places) {
    const name = coreName(place.name, language);
    // Nothing is left of a name of only signs.
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count >= 5).map(([name]) => name));
}
