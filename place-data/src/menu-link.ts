import { siteOf } from "./links.ts";
import type { Page } from "./page.ts";

/** Lists of many places. A menu there may be another place's, or an order form. */
const listsOfPlaces =
  /(^|\.)(just-eat|deliveroo|ubereats|hungryhouse|foodhub|tripadvisor|yell|yelp|whatpub|camra|view|bigreddirectory|beerintheevening|1map|opentable|google|booking|foursquare|hungryhuman|evri|greatukpubs|restaurantguru|sluurpy)\.[a-z.]+$/;

/** Not a menu to read, whatever else the link says. */
const never =
  /\b(book|booking|bookings|reserve|reservations?|allergens?|allerg(y|ies)|nutrition(al)?|calories?|gifts?|vouchers?|weddings?|functions?|funerals?|wakes?|toggle|close|skip|navigation|jobs?|careers?|privacy|cookies?|terms|sample|archive|past|blog|news|reviews?|gallery|basket|cart|checkout|log ?in|sign ?in|sign ?up|account|conference|hire|venue|loyalty|rewards?|recipes?|subscribe|newsletter|press|franchise|contact|previous|old)\b/;

/** A menu for something else than an ordinary meal. Worse than no link at all. */
const other =
  /\b(drinks?|wines?|cocktails?|beers?|ales?|gins?|whisk(e?)y|spirits|bar|coffees?|teas?|kids?|child(ren)?s?|little|junior|dogs?|christmas|xmas|festive|boxing|new years?|nye|valentines?|mothers?|fathers?|easter|halloween|burns|party|parties|group|buffet|catering|corporate|event|events|platters?|gluten|gf|coeliac|nut|dairy|hog|bbq hire|afternoon|high|cream|room service|kiosk|download our app)\b/;

/** Part of what a place serves. Shown when there is nothing better. */
const part =
  /\b(set|pre ?theatre|sunday|sundays|desserts?|puddings?|breakfast|brunch|lunch|early bird|specials?|offers?|deals?|tasting|vegan|vegetarian|halal|takeaway|take away|delivery|order)\b/;

/** What sites call their own front page. */
const front = /^\/(index|home|default)?(\.(html?|php|aspx?))?\/?$/i;

export function isFrontPage(address: string) {
  const { pathname, search } = new URL(address);
  return front.test(pathname) && !search;
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Words in an address: "/Food-Menu_2026.pdf" is "food menu 2026 pdf". */
function wordsIn(address: string) {
  const { pathname, search } = new URL(address);
  const text = `${pathname} ${search}`.replace(/%[0-9a-f]{2}/gi, " ");
  return plain(text.replace(/([a-z])([A-Z])/g, "$1 $2"));
}

const isFile = (address: string) => /\.pdf$/i.test(new URL(address).pathname);

/** The best few links that may lead to the place's menu, the best first. */
export function menuLinks({ links, toldMenus }: Page, page: string): string[] {
  const here = siteOf(page);
  if (listsOfPlaces.test(here)) return [];
  const best = new Map<string, number>();
  const note = (address: string, score: number) => {
    if (score > (best.get(address) ?? 0)) best.set(address, score);
  };
  const isPageItself = (address: string) =>
    plainAddress(address) === plainAddress(page) || isFrontPage(address);
  for (const { address, says } of links) {
    if (!isPageItself(address)) note(address, scoreOf(plain(says), address, here));
  }
  for (const address of toldMenus) {
    if (!isPageItself(address) && !never.test(wordsIn(address))) {
      note(address, isOurs(address, here) || isFile(address) ? 6 : 0);
    }
  }
  return [...best]
    .filter(([, score]) => score > 0)
    .toSorted((a, b) => b[1] - a[1])
    .map(([address]) => address)
    .slice(0, 3);
}

const plainAddress = (address: string) =>
  address.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

const isOurs = (address: string, here: string) => {
  const there = siteOf(address);
  return there === here || there.endsWith(`.${here}`) || here.endsWith(`.${there}`);
};

function scoreOf(says: string, address: string, here: string) {
  const path = wordsIn(address);
  const inText = /\bmenus?\b/.test(says);
  const inPath = /\bmenus?\b/.test(path);
  if (!inText && !inPath) return 0;
  // "/our-menu/meat-dishes" is a page below the menu, and only its last part says what it is.
  const last = wordsIn(address.replace(/\/$/, "").replace(/.*\/(?=[^/])/, "https://x.example/"));
  if (!inText && !/\bmenus?\b/.test(last)) return 0;
  if (says.length > 60 || never.test(says) || never.test(path)) return 0;
  // Another site's page is only trusted when it is a file that the link calls a menu.
  if (!isOurs(address, here) && !(inText && isFile(address))) return 0;
  let score = inText ? 5 : 2;
  if (/^(our |the |view |see |full |food |main |all |a la carte |download )*menus?$/.test(says))
    score += 3;
  if (/\b(food|main|a la carte|dinner|evening|all day)\b/.test(`${says} ${path}`)) score += 2;
  if (inText && inPath) score += 1;
  // "Food and drinks menu" is fine, and so is one of a site with "bar" in its other folders.
  const isFood = /\b(food|main)\b/;
  if (other.test(says) && !isFood.test(says)) return 0;
  if (other.test(last) && !isFood.test(last)) return 0;
  if (part.test(says) || part.test(last)) score -= 4;
  return score;
}
