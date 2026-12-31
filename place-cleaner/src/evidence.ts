import type { Joined } from "./join.ts";
import { coreName, isTelling, likenessOf, metresBetween, plainName } from "./names.ts";
import type { Remembered } from "./memory.ts";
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
type Before = Pick<Remembered, "wasInRegister" | "missing"> &
  Partial<
    Pick<
      Remembered,
      | "reason"
      | "wasHome"
      | "wasPremises"
      | "registerId"
      | "registerSaid"
      | "wasReplaced"
      | "council"
    >
  >;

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

/** Everything we know about one place, and which entry of the register it matched last, to remember. */
export function evidenceFor(
  place: Joined,
  known: Known,
): Evidence & { council?: string; registerId?: string } {
  const { language, register, websites, before, chains } = known;
  const found = register?.find(place);
  const own = found ? undefined : ownEntry(place, known);
  // The entry that it had is a home now, because its address is gone.
  const match = found ?? (own?.isHome ? own : undefined);
  const council = match?.council ?? before?.council;
  // Never a home's.
  const registerId = match ? (match.isHome ? undefined : match.id) : before?.registerId;
  const said = inRegister(place, match, own, register, before);
  const isPremises = match
    ? match.isHome && /^(restaurant|pub)/i.test(match.type)
    : said.register === "home" && before?.wasPremises;
  // The keys come from strangers, so "constructor" may not find what every object has.
  const site =
    place.website && websites && Object.hasOwn(websites, place.website)
      ? websites[place.website]
      : undefined;
  const menu = site?.isDead ? undefined : site?.menu;
  return {
    ...said,
    ...(before?.reason === "good-evidence" && { wasGood: true as const }),
    ...(isPremises && { isPremises: true as const }),
    isReplacedAtDoor:
      !match &&
      registerOf(said) !== "public" &&
      ((said.register === "unread" && before?.wasReplaced === true) ||
        (register !== undefined && isReplaced(place, register, known))),
    website: websiteOf(place, site),
    saysClosed: site?.saysClosed ?? false,
    saysShop: site?.saysShop ?? false,
    isAboutPlace: isAbout(place, site?.isAbout ?? []),
    ...(menu && { menu }),
    missing: before?.missing ?? 0,
    isChain: isBranch(place, chains, language),
    ...(council && { council }),
    ...(registerId && { registerId }),
  };
}

/** What the register says, or what it said last time if it couldn't be read. */
export const registerOf = ({ register, lastRegister }: Said) =>
  register === "unread" ? (lastRegister ?? register) : register;

type Said = Pick<Evidence, "register" | "lastRegister">;

/**
 * The entry that it matched last, wherever that is now. Not when a council gave it to the next business: then
 * it has quite another name, and Overture has a place for that one.
 */
function ownEntry(place: Tidied, { language, register, before, places }: Known) {
  const entry = before?.registerId ? register?.entryWith(before.registerId) : undefined;
  if (!entry || !places(entry)) return entry;
  const [old, now] = [coreName(place.name, language), coreName(entry.name, language)];
  // A slip in the spelling isn't another name.
  return isOtherName(old, now, language) && likenessOf(old, now) < 0.5 ? undefined : entry;
}

function inRegister(
  place: Tidied,
  match: Registered | undefined,
  own: Registered | undefined,
  register: Matcher | undefined,
  before: Before | undefined,
): Said {
  if (match) return { register: match.isHome ? "home" : "public" };
  // A second home with its name hides the match. That may not put a home back on the map.
  if (before?.wasHome) return { register: "home" };
  const unread = (lastRegister = before?.registerSaid): Said => ({
    register: "unread",
    ...(lastRegister && { lastRegister }),
  });
  if (!register) return unread();
  // Its address or name changed, so we no longer find it. That doesn't make it gone.
  if (own) return unread("public");
  if (!register.isRead(place)) return unread();
  if (!before?.wasInRegister) return { register: "never" };
  // Its neighbours may be another council's, so only its own can say that it is gone.
  const { council, registerId } = before;
  if (registerId && council && register.hasRead(council)) return { register: "lost" };
  // No later month can say more, so in the end that it was there once doesn't keep what Overture left out.
  if (council && !register.isListed(council) && before.missing >= 6) return { register: "unread" };
  return unread();
}

/**
 * Whether the one business at its door is another that Overture has too. With several it is a shared building,
 * such as a food court. `find` has already looked for its own name at this door. What it can't tell is a name
 * of only signs, or one inside the other, as in "Example Noodles / Test Café".
 */
function isReplaced(place: Tidied, register: Matcher, { language, places }: Known) {
  const [only, ...others] = register.atDoor(place);
  if (!only || others.length || !places(only)) return false;
  if (register.atNumber(place).length > 1) return false;
  // The old one can be its restaurant or bar.
  if (/hotel/i.test(`${only.type} ${only.name}`)) return false;
  const [old, now] = [coreName(place.name, language), coreName(only.name, language)];
  return isOtherName(old, now, language);
}

/** Neither has the other inside, and they don't start alike. A name of only signs says nothing. */
const isOtherName = (old: string, now: string, language: string) =>
  old !== "" && !hasWords(old, now) && !hasWords(now, old) && !startsAlike(old, now, language);

/**
 * Such as "Example London" and "Example Pizzeria", which is one place under two names. Only the first word,
 * because the last is often the town, and not one like "pizza", which any two can have.
 */
function startsAlike(one: string, other: string, language: string) {
  const [word = "", first] = [one.split(" ")[0], other.split(" ")[0]];
  return word === first && isTelling(word, language);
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

/** Whether Overture still has it, open. Otherwise it isn't on the map, so it may not keep another off it. */
export const isOpenNow = ({ status }: Tidied, missing: number) =>
  missing < 2 && status !== "permanently_closed" && status !== "temporarily_closed";

/**
 * Says of a business in the register whether Overture has it too, and doesn't call it closed for good. One that
 * is closed for a while still has its door. `missing` says of a place for how many releases Overture has left
 * it out.
 */
export function placesIn(
  places: Tidied[],
  register: Matcher,
  missing: (place: Tidied) => number = () => 0,
) {
  const found = new Set<Registered>();
  for (const place of places) {
    const isThere = place.status !== "permanently_closed" && missing(place) < 2;
    const match = isThere ? register.find(place) : undefined;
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
function ownSite({ website }: Tidied) {
  const site = URL.parse(website ?? "")?.hostname.replace(/^(?:www|m)\./, "");
  if (!site) return undefined;
  return anybodys.some((one) => site === one || site.endsWith(`.${one}`)) ? undefined : site;
}

/**
 * What `isBranch` needs: names that at least five places have and that share a website of their own, at more
 * than 300 m from each other, so not one place that is listed twice. The name stands alone if a third of all
 * places with it are on that website, and else together with the website.
 */
export function chainsIn(places: Tidied[], language: string): Set<string> {
  const named = Map.groupBy(places, ({ name }) => coreName(name, language));
  // Nothing is left of a name of only signs.
  named.delete("");
  const chains = new Set<string>();
  for (const [name, all] of named) {
    if (all.length < 5) continue;
    for (const [site, sharing] of Map.groupBy(all, ownSite)) {
      if (!site || !areApart(sharing)) continue;
      chains.add(onSite(name, site));
      if (sharing.length * 3 >= all.length) chains.add(name);
    }
  }
  return chains;
}

/**
 * Whether it is a branch of one of the chains. A common name isn't enough: five people who bake at home can
 * all be "The Cake Lady", also when two others are a chain, and a branch is never taken for a home.
 */
export function isBranch(place: Tidied, chains: Set<string>, language: string) {
  const name = coreName(place.name, language);
  const site = ownSite(place);
  return chains.has(name) || (site !== undefined && chains.has(onSite(name, site)));
}

/** A plain name has no "|". */
const onSite = (name: string, site: string) => `${name}|${site}`;

const areApart = (places: Tidied[]) =>
  places.some((one) => places.some((other) => metresBetween(one, other) > 300));
