import { siteOf } from "./links.ts";
import {
  isFrontPage,
  isListOfPlaces,
  isOtherThing,
  isOtherMeal,
  lastPart,
  menuLinks,
  plain,
  wordsIn,
} from "./menu-link.ts";
import type { Page } from "./page.ts";
import type { OverturePlace } from "./place.ts";

// Where to look for a menu when the front page has none: on one more page of the same site, and only
// when a link there gives a good reason. A menu of another branch would be worse than none.

/** What we know of a place whose website this is. */
export type Whose = Pick<OverturePlace, "name" | "town" | "street" | "postcode">;

/** A page that may lead to the menu. */
export type Deeper = {
  address: string;
  /** It counts only if it then says that it is this place's. */
  isBranch: boolean;
  /** With enough prices, it is the menu itself. A furniture shop has pages called "Dining" with prices too. */
  canBeMenu: boolean;
};

/** What a hotel, a farm shop or a pub calls its page about eating there. */
const eatHere =
  /^((the|our|visit|discover|hotel|in|new) )*(restaurant|restaurant (and )?bar|bar (and )?(restaurant|grill|kitchen|food|dining)|cafe|cafe (and )?(bar|restaurant|bistro)|coffee shop|tea ?rooms?|dining|dining room|dine|dine (in|with us)|eat with us|eating|eating (and )?drinking|eat in|kitchen|bistro|brasserie|(eating|dining|dine|eat|food) (at|in) .{3,30}|pub|pub (and )?(restaurant|kitchen|food)|pub (food|grub)|bar (food|snacks)|food (and )?(drinks?|dining)|food|foods|our food|wine (and )?dine|drink (and )?dine)$/;

/** What a shop calls its goods too. */
const shopToo = /\b(dining|kitchen)\b/;

/** Words that a town or a name can share with anything. */
const common = new Set(
  "the and of at in on by near upon under street road lane house restaurant cafe bar pub inn hotel coffee tea shop kitchen bakery london city town centre center north south east west great little old new green park station market high".split(
    " ",
  ),
);

/** A file, in any case not a page with links. */
const isPicture = (address: string) =>
  /\.(pdf|jpe?g|png|gif|webp|svg|docx?)$/i.test(new URL(address).pathname);

const lastWords = (address: string) =>
  wordsIn(lastPart(address)).replace(/ (html?|php|aspx?)$/, "");

/** The page to open, if one link stands out. */
export function deeperLink({ links }: Page, page: string, whose: Whose[]): Deeper | undefined {
  const here = siteOf(page);
  if (!isFrontPage(page) || isListOfPlaces(here)) return undefined;
  const own = links
    .filter(
      ({ address }) => siteOf(address) === here && !isFrontPage(address) && !isPicture(address),
    )
    .filter(({ address }) => !isOtherThing(address))
    .map(({ address, says }) => ({ address, says: plain(says) }));
  // Many places share this website, so its pages about one of them are not for all.
  if (new Set(whose.map(({ postcode }) => postcode)).size > 1) return undefined;
  const branch = whose[0] && branchOf(whose[0], own, here);
  if (branch) return { address: branch, isBranch: true, canBeMenu: false };
  const food = own.find(
    ({ says, address }) => eatHere.test(says) || eatHere.test(lastWords(address)),
  );
  return food && { address: food.address, isBranch: false, canBeMenu: !shopToo.test(food.says) };
}

/** The only link that names where this place is, by its town, its street or what sets its name apart. */
function branchOf(whose: Whose, own: { address: string; says: string }[], here: string) {
  if (!whose.postcode) return undefined;
  const site = here.replace(/[^a-z0-9]/g, "");
  const words = (text: string | null) =>
    plain(text ?? "")
      .split(" ")
      // What is in the site's own name is in every link to itself.
      .filter((word) => word.length > 3 && !common.has(word) && !site.includes(word));
  const names = new Set([...words(whose.town), ...words(whose.street), ...words(whose.name)]);
  const fits = own.filter(
    ({ address, says }) =>
      says.length <= 40 && `${says} ${wordsIn(address)}`.split(" ").some((word) => names.has(word)),
  );
  const addresses = new Set(fits.map(({ address }) => address));
  return addresses.size === 1 ? fits[0]!.address : undefined;
}

const withoutSpaces = (text: string) => text.replace(/\s|&nbsp;|&#160;|\+|%20/g, "").toUpperCase();

/**
 * Whether a page is about this place: it has the postcode, which the front page hasn't. A front page with
 * it belongs to a place without branches, or lists them all, and then every page can.
 */
export function isAbout(html: string, frontHtml: string, whose: Whose[]) {
  const code = withoutSpaces(whose[0]?.postcode ?? "");
  return (
    code.length >= 5 &&
    withoutSpaces(html).includes(code) &&
    !withoutSpaces(frontHtml).includes(code)
  );
}

/** Words that a link to a place's own menu has. Any other may be the name of another branch or room. */
const known = new Set(
  `a la carte about after afternoon all and april at august autumn available bank bar beer board breakfast
  brunch cafe check chips click cocktail cocktails coffee currently daily daytime december deli delivery
  desserts dessert dine dining dinner discover dish dishes docx download drink drinks during early eat eating
  evening evenings everyday explore february festive find fish food for free friday from full gluten grill
  halal here holiday hot house htm html in january july june kitchen la latest light link lunch lunches
  lunchtime main mains march may menu menus monday month more new nibbles november now october of on online
  open order our out page pdf php pizza pizzas please price prices pub range read restaurant roast roasts
  sample sandwiches saturday season seasonal see served set small snack snacks specials spring starters
  summer sunday sundays take takeaway tapas tasting tea teas the this thursday to today todays tuesday two
  uploads vegan vegetarian version view web website wednesday week weekday weekly wine wines winter with
  your`.split(/\s+/),
);

/**
 * The menu that a deeper page links to, or undefined. Only one that is called a menu, and that can't be
 * the menu of another room or branch.
 */
export function deeperMenu(page: Page, url: string, front: Page, whose: Whose[]) {
  // "Our menus" can lead to what the front page calls "Our beers".
  const others = new Set(
    front.links.filter(({ says }) => isOtherMeal(plain(says))).map(({ address }) => address),
  );
  const found = menuLinks(page, url).filter(
    ({ address, isGuess }) => !isGuess && !others.has(address),
  );
  const names = new Set(whose.flatMap(({ name, town }) => plain(`${name} ${town}`).split(" ")));
  const isOurs = ({ says }: { says: string }) =>
    says
      .split(" ")
      .every((word) => !word || known.has(word) || names.has(word) || /^\d+$/.test(word));
  const best = found[0];
  // "Leeds menu" next to "York menu": this page is about several, and we may have the wrong one.
  if (!best || !found.every(isOurs)) return undefined;
  // "View menu" twice, for two rooms or branches.
  if (found.some((link) => link !== best && link.says === best.says)) return undefined;
  return best;
}
