import type { Links } from "../../app/src/link-format.ts";
import { chainMenu } from "./chain-menus.ts";
import type { CleanPlace } from "./clean-list.ts";
import { ownersWishes, type Wish } from "./owners-wishes.ts";
import type { OverturePlace } from "./place.ts";

/** Names in an address that only say where a click came from. */
const tracking = /^(utm_.*|fbclid|gclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|y_source|_ga|igshid)$/i;
/** Longer ones are nearly always broken, and every phone nearby would download them. */
const longest = 300;

/**
 * An ordinary web address, tidied, or undefined. Everything that reaches a phone or that we open goes
 * through here, because anybody can put anything in Overture's sources or on a page.
 */
export function webAddress(text: string | null | undefined, from?: string) {
  if (!text || text.length > 2000) return undefined;
  const url = URL.parse(text.trim(), from);
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) return undefined;
  // Never a password, an unusual port, or a number or a name without a dot in place of a site.
  if (url.username || url.password || url.port) return undefined;
  if (!/^([a-z0-9_-]+\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/.test(url.hostname)) return undefined;
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (tracking.test(name)) url.searchParams.delete(name);
  }
  if (url.href.endsWith("?")) url.search = "";
  return url.href.length <= longest ? url.href : undefined;
}

export const hostOf = (address: string) => new URL(address).hostname;

/** The site without "www." or "m.", as people know it. */
export const siteOf = (address: string) => hostOf(address).replace(/^(www|m)\./, "");

const isOn = (address: string, site: string) =>
  siteOf(address) === site || siteOf(address).endsWith(`.${site}`);

/** Pages of Instagram that aren't anyone's own. */
const notSomeone = /^(p|reels?|explore|stories|accounts|tv|share|about|instagram)$/i;

/** Someone's own page on Instagram, in its plainest form. */
export function instagramPage(text: string | null | undefined) {
  const address = webAddress(text);
  if (!address || !isOn(address, "instagram.com")) return undefined;
  const name = new URL(address).pathname.split("/").find(Boolean)?.replace(/^@/, "") ?? "";
  if (!/^[\w.]{1,30}$/.test(name) || notSomeone.test(name)) return undefined;
  return `https://www.instagram.com/${name.toLowerCase()}`;
}

/** What the owner of this website asked us, if they did. */
export const wishFor = (website: string, wishes = ownersWishes): Wish | undefined =>
  Object.entries(wishes).find(([site]) => isOn(website, site))?.[1];

/**
 * What Overture says, unless the website's owner asked for something else. Nobody has looked yet whether
 * the website still works.
 */
export function linksOf(
  place: Pick<OverturePlace, "websites" | "socials">,
  wishes = ownersWishes,
): Links {
  const websites = (place.websites ?? []).flatMap((text) => webAddress(text) ?? []);
  if (websites.some((address) => wishFor(address, wishes) === "no links")) return {};
  // Many have their Instagram or Facebook page as their website.
  const listed = websites.find((address) => !isSocial(address));
  const wish = listed ? wishFor(listed, wishes) : undefined;
  const website = (typeof wish === "object" && wish.website) || listed;
  const instagram = [...(place.socials ?? []), ...websites].map(instagramPage).find(Boolean);
  return { ...(website && { website }), ...(instagram && { instagram }) };
}

/**
 * What a clean list says, unless the website's owner asked for something else. The cleaner has looked
 * already whether the website works. A menu without a website isn't shown.
 */
export function cleanLinks(place: CleanPlace, wishes = ownersWishes): Links {
  const links = linksOf(
    { websites: [place.website ?? null], socials: [place.instagram ?? null] },
    wishes,
  );
  if (!place.website || !links.website) return links;
  const wish = wishFor(place.website, wishes);
  const wished = typeof wish === "object" ? wish.menu : undefined;
  const menu = wished ?? place.menu ?? chainMenu(links.website);
  return { ...links, ...(menu && { menu }) };
}

export const isSocial = (address: string) =>
  ["instagram.com", "facebook.com", "fb.com", "fb.me"].some((site) => isOn(address, site));
