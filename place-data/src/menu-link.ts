import { hostOf, siteOf } from "./links.ts";
import type { Page } from "./page.ts";

/** A link that may lead to a menu. One with `isGuess` counts only if its page then looks like a menu. */
export type MenuLink = { address: string; isGuess: boolean; says: string };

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

/** Whether a link says that it is about something else than an ordinary meal. */
export const isOtherMeal = (says: string) => never.test(says) || other.test(says);

export const isListOfPlaces = (site: string) => listsOfPlaces.test(site);

/** The same for the folders above a page, where "/the-old-bell/menu" is only the name of a pub. */
const neverFolder =
  /\b(book|bookings?|reservations?|allergens?|nutrition(al)?|gifts?|vouchers?|weddings?|functions?|jobs?|careers?|privacy|cookies?|terms|archive|blog|news|reviews?|gallery|basket|cart|checkout|account|recipes?|franchise|hire|conference|funerals?|wakes?|sample)\b/;
/** Folders of a shop, whose goods have prices too. */
const shopFolder = /\b(shop|store|products?|collections?|category)\b/;

const lead =
  "(our|the|a|see|view|read|open|explore|discover|browse|check out|click here for|click for|to|full|all|latest|current|new|main|pdf|download|online|la carte|food|dinner|restaurant|cafe|and)";
/** A link that says nothing but that it is the menu. */
const plainlyMenu = new RegExp(`^(${lead} )*menus?( pdf| here)?$`);
/** What sites say instead of "menu". Words for one shop's goods, such as "Our range", aren't here. */
const meal = new RegExp(
  `^(${lead} )*(food|foods|dishes|a la carte|food (and )?drinks?|eat|eat (and )?drink|drink (and )?eat|dinner|mains|lunch (and )?dinner)( menu)?$`,
);
/** An order page shows what there is to eat, but so does a shop that sells tea in boxes. */
const order =
  /^((start|place) )?((your|an) )?((online|food|takeaway) )?order(ing)?( (now|online|here|food|takeaway))*$/;

/** Sites that aren't the place's own page, whatever the link says. */
const social =
  /(^|\.)(facebook|fb|instagram|twitter|x|tiktok|youtube|youtu|linktr|whatsapp|wa|apple|goo|bit)\.[a-z.]+$/;
/** Companies that do nothing but show menus or take orders for food. Their pages are often drawn later. */
const menuHosts = /(\.menu|(^|\.)(square\.site|flipdish\.com|tenkites\.com|slerp\.com))$/;

/** What sites call their own front page. */
const front = /^\/(index|home|default)?(\.(html?|php|aspx?))?\/?$/i;

export function isFrontPage(address: string) {
  const { pathname, search } = new URL(address);
  return front.test(pathname) && !search;
}

export const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Words in an address: "/Food-Menu_2026.pdf" is "food menu 2026 pdf". */
export function wordsIn(address: string) {
  const { pathname, search } = new URL(address);
  const text = `${pathname} ${search}`.replace(/%[0-9a-f]{2}/gi, " ");
  return plain(text.replace(/([a-z])([A-Z])/g, "$1 $2"));
}

/** Whether an address is about something else than a meal, such as a shop, bookings or Christmas. */
export function isOtherThing(address: string) {
  const path = wordsIn(address);
  const last = wordsIn(lastPart(address)).replace(/\b(bar|coffee|tea|drinks?)\b/g, "");
  return never.test(last) || other.test(last) || neverFolder.test(path) || shopFolder.test(path);
}

export const isFile = (address: string) => /\.pdf$/i.test(new URL(address).pathname);

/** The best few links that may lead to the place's menu, the best first. */
export function menuLinks({ links, toldMenus }: Page, page: string): MenuLink[] {
  const here = siteOf(page);
  if (listsOfPlaces.test(here)) return [];
  const best = new Map<string, number>();
  const guesses = new Map<string, number>();
  const orders = new Set<string>();
  const note = (list: Map<string, number>, address: string, score: number) => {
    if (score > (list.get(address) ?? 0)) list.set(address, score);
  };
  const isPageItself = (address: string) =>
    plainAddress(address) === plainAddress(page) || isFrontPage(address);
  for (const { address, says } of links) {
    if (isPageItself(address) && isOurs(address, here)) continue;
    const words = plain(says);
    note(best, address, scoreOf(words, address, here));
    note(guesses, address, guessOf(words, address, here));
    if (order.test(words)) orders.add(address);
  }
  // One for each branch, and nothing says which of them this place is.
  if (orders.size > 1) for (const address of orders) guesses.delete(address);
  for (const address of toldMenus) {
    if (!isPageItself(address) && !never.test(wordsIn(address))) {
      note(best, address, isOurs(address, here) || isFile(address) ? 6 : 0);
    }
  }
  const inOrder = (list: Map<string, number>, most: number) =>
    [...list]
      .filter(([, score]) => score > 0)
      .toSorted((a, b) => b[1] - a[1])
      .map(([address]) => address)
      .slice(0, most);
  const sure = inOrder(best, 3);
  // Each guess costs a request, so there are few, and only when nothing says "menu".
  const others = inOrder(guesses, 3)
    .filter((address) => !sure.includes(address))
    .slice(0, Math.min(2, 3 - sure.length));
  const said = (address: string) => {
    const texts = links.filter((link) => link.address === address).map((link) => plain(link.says));
    return texts.find((words) => plainlyMenu.test(words)) ?? texts[0] ?? "";
  };
  return [
    ...sure.map((address) => ({ address, isGuess: false, says: said(address) })),
    ...others.map((address) => ({ address, isGuess: true, says: said(address) })),
  ];
}

const plainAddress = (address: string) =>
  address.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

const isOurs = (address: string, here: string) => {
  const there = siteOf(address);
  return there === here || there.endsWith(`.${here}`) || here.endsWith(`.${there}`);
};

/** "/our-menu/meat-dishes" is a page below the menu, and only its last part says what it is. */
export const lastPart = (address: string) =>
  address.replace(/\/$/, "").replace(/.*\/(?=[^/])/, "https://x.example/");

function scoreOf(text: string, address: string, here: string) {
  const path = wordsIn(address);
  const last = wordsIn(lastPart(address));
  const isMenuPage = /^(our |food |the )*menus?( (html?|php|aspx?))?$/.test(last);
  // A whole card can be a link, with a dish and its description in it. Then only the address counts.
  const says = isMenuPage && text.length > 60 ? "" : text;
  const inText = /\bmenus?\b/.test(says);
  const inPath = /\bmenus?\b/.test(path);
  if (!inText && !inPath) return 0;
  const isMeal = meal.test(says);
  if (!inText && !isMeal && !/\bmenus?\b/.test(last)) return 0;
  if (says.length > 60 || never.test(says) || never.test(last)) return 0;
  if (neverFolder.test(path)) return 0;
  // Another site's page is only trusted when it is a file that the link calls a menu.
  if (!isOurs(address, here) && !(inText && isFile(address))) return 0;
  let score = inText ? 5 : isMeal ? 4 : 2;
  if (/^(our |the |view |see |full |food |main |all |a la carte |download )*menus?$/.test(says))
    score += 3;
  if (/\b(food|main|a la carte|dinner|evening|all day)\b/.test(`${says} ${path}`)) score += 2;
  if (inText && inPath) score += 1;
  // "Food and drinks menu" is fine, and so is one of a site with "bar" in its other folders.
  const isFood = /\b(food|main)\b/;
  if (other.test(says) && !isFood.test(says)) return 0;
  // Some call their only menu "Menu" and start it at the coffees.
  if (other.test(last) && !isFood.test(last)) {
    if (!plainlyMenu.test(says)) return 0;
    score -= 5;
  }
  if (part.test(says) || part.test(last)) score -= 4;
  return score;
}

/** Links that don't say "menu", or that lead to another site. */
function guessOf(says: string, address: string, here: string) {
  const path = wordsIn(address);
  if (never.test(wordsIn(lastPart(address))) || neverFolder.test(path)) return 0;
  if (shopFolder.test(path)) return 0;
  const isMenu = plainlyMenu.test(says);
  if (!isOurs(address, here)) {
    const there = siteOf(address);
    if (listsOfPlaces.test(there) || social.test(there)) return 0;
    return isMenu ? 3 : order.test(says) ? 1 : 0;
  }
  if (other.test(path) && !/\bfood\b/.test(path)) return 0;
  return meal.test(says) ? 2 : order.test(says) ? 1 : 0;
}

/** Fewer prices than this can be an offer, or the cost of a booking. */
const fewestPrices = 8;

/** Whether a page is a menu itself. */
export const showsMenu = (page: Page) =>
  page.prices >= fewestPrices || /\bmenus?\b/i.test(page.title);

/**
 * Whether a page that we only guessed at shows a menu, or has a link to one that the
 * front page hasn't.
 */
export function looksLikeMenu(page: Page, { address, says }: MenuLink, home: Page) {
  if (showsMenu(page)) return true;
  // The other links on an order page can be about anything, such as lunches for offices.
  if (order.test(says)) return false;
  if (plainlyMenu.test(says) && menuHosts.test(hostOf(address))) return true;
  const known = new Set(home.links.map((link) => link.address));
  return page.links.some(
    (link) =>
      plainlyMenu.test(plain(link.says)) &&
      (isFile(link.address) || /\bmenus?\b/.test(wordsIn(link.address))) &&
      !known.has(link.address),
  );
}

/**
 * Where the menu often is on a site whose front page is drawn by a program, so that it has no links to
 * read. Undefined for any other page.
 */
export function menuToTry({ links, hasCode }: Page, page: string) {
  const here = siteOf(page);
  if (!hasCode || !isFrontPage(page) || listsOfPlaces.test(here)) return undefined;
  const leadsOn = links.some(
    ({ address }) =>
      isOurs(address, here) && !isFrontPage(address) && !never.test(wordsIn(address)),
  );
  return leadsOn ? undefined : new URL("/menu", page).href;
}

/**
 * Whether the page at "/menu" is one. Many sites answer every address with the same page, so it must say
 * something about a menu that the front page doesn't, or be called one by the program that made it.
 */
export function isTriedMenu(tried: Page, address: string, home: Page) {
  if (!/\/menus?\/?$/i.test(new URL(address).pathname)) return false;
  const saysMenu = ({ title }: Page) => /\bmenus?\b/i.test(title);
  return (
    /^((pages?|views?|app) )*((our|food|the) )*menus?( (index|page|show|view))*$/.test(
      plain(tried.madeBy.replace(/([a-z])([A-Z])/g, "$1 $2")),
    ) ||
    (saysMenu(tried) && !saysMenu(home)) ||
    (tried.prices >= fewestPrices && home.prices < fewestPrices)
  );
}
