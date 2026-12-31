import type { Joined } from "./join.ts";
import { coreName, metresBetween, plainName } from "./names.ts";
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
  // The old one can be its restaurant or bar.
  if (/hotel/i.test(`${only.type} ${only.name}`)) return false;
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

// Social pages, website builders, delivery and booking sites, directories and short links. Two strangers can
// both be there, so they say nothing about a chain. From the sites that most names in the UK's data use.
const anybodys = [
  ...["facebook.com", "fb.com", "fb.me", "instagram.com", "twitter.com", "x.com", "tiktok.com"],
  ...["youtube.com", "linktr.ee", "linkedin.com", "pinterest.com", "pinterest.co.uk"],
  ...["square.site", "wix.com", "wixsite.com", "business.site", "weebly.com", "wordpress.com"],
  ...["blogspot.com", "webs.com", "ueniweb.com", "myshopify.com", "godaddysites.com", "etsy.com"],
  ...["sumupstore.com", "sumup.link", "placeweb.site", "poi.place", "edan.io", "jany.io"],
  ...["just-eat.co.uk", "just-eat.com", "justeat.co.uk", "deliveroo.co.uk", "ubereats.com"],
  ...["hungryhouse.co.uk", "take-a-way.co.uk", "alleatapp.com", "touchtakeaway.net", "order.store"],
  ...["foodhub.co.uk", "app4food.co.uk", "chefonline.co.uk", "takeaway-finder.co.uk", "hkpcl.com"],
  ...[
    "opentable.co.uk",
    "opentable.com",
    "resdiary.com",
    "resos.com",
    "sevenrooms.com",
    "dojo.app",
  ],
  ...["dishcult.com", "tableagent.com", "designmynight.com", "eventbrite.co.uk", "skiddle.com"],
  ...["google.com", "goo.gl", "g.co", "g.page", "share.google", "bit.ly", "tinyurl.com"],
  ...["tripadvisor.co.uk", "tripadvisor.com", "yell.com", "yelp.co.uk", "yelp.com", "view.co.uk"],
  ...["bigreddirectory.com", "whatpub.com", "beerintheevening.com", "useyourlocal.com", "192.com"],
  ...["pubsgalore.co.uk", "inapub.co.uk", "cylex-uk.co.uk", "misterwhat.co.uk", "localstore.co.uk"],
  ...["hungryhuman.co.uk", "placestars.com", "allinlondon.co.uk", "companiesintheuk.co.uk"],
  ...["scoresonthedoors.org.uk", "foodhygieneratings.org.uk", "food.gov.uk", "wikipedia.org"],
  // A row of directories, each at an address of its own, such as "1map.top".
  ...["top", "pw"],
];

/** The site of a website, unless anybody can have a page there. */
function ownSite(website: string) {
  const site = new URL(website).hostname.replace(/^(?:www|m)\./, "");
  return anybodys.some((one) => site === one || site.endsWith(`.${one}`)) ? undefined : site;
}

/**
 * The core names that at least five places have and that are one business. The name alone isn't enough: five
 * people who bake at home can all be "The Cake Lady", and a chain is never taken for a home.
 */
export function chainsIn(places: Tidied[], language: string): Set<string> {
  const named = new Map<string, Tidied[]>();
  for (const place of places) {
    const name = coreName(place.name, language);
    // Nothing is left of a name of only signs.
    if (!name) continue;
    const others = named.get(name);
    if (others) others.push(place);
    else named.set(name, [place]);
  }
  return new Set(
    [...named].filter(([, all]) => all.length >= 5 && shareSite(all)).map(([name]) => name),
  );
}

/**
 * Whether one website has places more than 300 m apart, so not one place that is listed twice. They must be
 * a third of those with a website, because a few of the many called "Village Bakery" can be a chain.
 */
function shareSite(places: Tidied[]) {
  const withWebsite = places.filter(({ website }) => website);
  const bySite = Map.groupBy(withWebsite, ({ website }) => ownSite(website!));
  return [...bySite].some(
    ([site, sharing]) =>
      site !== undefined &&
      sharing.length * 3 >= withWebsite.length &&
      sharing.some((one) => sharing.some((other) => metresBetween(one, other) > 300)),
  );
}
