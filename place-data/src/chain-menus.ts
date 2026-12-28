import { siteOf } from "./links.ts";

/**
 * The menus of chains whose websites turn our check down, or hide the menu from it. These were looked
 * up one by one. Each is the chain's own page for the whole country, so a branch can differ a little. Leave out a chain
 * that only shows a menu after asking for a branch or a postcode, such as Domino's.
 */
const menus: Record<string, string> = {
  "allbarone.co.uk": "https://www.allbarone.co.uk/foodmenu",
  "cocodimama.co.uk": "https://www.cocodimama.co.uk/menus",
  "emberinns.co.uk": "https://www.emberinns.co.uk/menus/mainmenu",
  "harvester.co.uk": "https://www.harvester.co.uk/menus/mainmenu",
  "millerandcarter.co.uk": "https://www.millerandcarter.co.uk/menus/food",
  "oneills.co.uk": "https://www.oneills.co.uk/mainmenu",
  "sizzlingpubs.co.uk": "https://www.sizzlingpubs.co.uk/food-menu",
  "starbucks.co.uk": "https://www.starbucks.co.uk/menu/featured",
  "stonehouserestaurants.co.uk": "https://www.stonehouserestaurants.co.uk/main-menu",
  "tobycarvery.co.uk": "https://www.tobycarvery.co.uk/menus/carverymenu",
  "vintageinn.co.uk": "https://www.vintageinn.co.uk/mainmenu",
  "wimpy.uk.com": "https://wimpy.uk.com/menus/anytime-meals",
  "zizzi.co.uk": "https://www.zizzi.co.uk/menus",
};

/** The menu of the chain that this website belongs to, if it is one of ours. */
export function chainMenu(website: string) {
  const site = siteOf(website);
  return Object.entries(menus).find(([chain]) => site === chain || site.endsWith(`.${chain}`))?.[1];
}
