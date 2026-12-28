import type { Links } from "../../app/src/link-format.ts";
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

/** Pages of Instagram and Facebook that aren't anyone's own. */
const notSomeone =
  /^(p|reels?|explore|stories|accounts|tv|sharer|share|groups|events|pages|people|login|home|watch|photo|photos|profile|hashtag|help|policies|facebook|instagram)(\.php)?$/i;

/** Someone's own page on Instagram or Facebook, in its plainest form. */
export function socialAddress(text: string | null | undefined) {
  const address = webAddress(text);
  if (!address) return undefined;
  const { pathname, searchParams } = new URL(address);
  const parts = pathname.split("/").filter(Boolean);
  if (isOn(address, "instagram.com")) {
    const name = parts[0]?.replace(/^@/, "") ?? "";
    if (!/^[\w.]{1,30}$/.test(name) || notSomeone.test(name)) return undefined;
    return `https://www.instagram.com/${name.toLowerCase()}`;
  }
  if (!isOn(address, "facebook.com") && !isOn(address, "fb.com")) return undefined;
  const number =
    searchParams.get("id") ?? (/^(pages|people)$/.test(parts[0] ?? "") && parts.at(-1));
  const name = parts[0] === "p" ? /-(\d{6,})$/.exec(parts[1] ?? "")?.[1] : number || parts[0];
  if (!name || !/^[\w.-]{2,100}$/.test(name) || notSomeone.test(name)) return undefined;
  return `https://www.facebook.com/${name}`;
}

/**
 * British numbers, and Irish ones, for the places near the border. Nearly every other number that
 * Overture has for a UK place is a mistake. Leaves out 09 and 070 numbers, which can cost pounds a minute.
 */
export function phoneNumber(text: string | null | undefined) {
  const number = (text ?? "").replace(/[\s().-]/g, "");
  return /^\+(44(?!9|70)[1-9]\d{8,9}|353[1-9]\d{7,8})$/.test(number) ? number : undefined;
}

/** What the owner of this website asked us, if they did. */
export const wishFor = (website: string, wishes = ownersWishes): Wish | undefined =>
  Object.entries(wishes).find(([site]) => isOn(website, site))?.[1];

/**
 * What Overture says, unless the website's owner asked for something else. Nobody has looked yet whether
 * the website still works.
 */
export function linksOf(
  place: Pick<OverturePlace, "websites" | "phones" | "socials">,
  wishes = ownersWishes,
): Links {
  const websites = (place.websites ?? []).flatMap((text) => webAddress(text) ?? []);
  if (websites.some((address) => wishFor(address, wishes) === "no links")) return {};
  // Many have their Facebook page as their website.
  const social = [...(place.socials ?? []), ...websites].flatMap(
    (text) => socialAddress(text) ?? [],
  );
  const listed = websites.find((address) => !isSocial(address));
  const wish = listed ? wishFor(listed, wishes) : undefined;
  const website = (typeof wish === "object" && wish.website) || listed;
  const phone = (place.phones ?? []).map(phoneNumber).find(Boolean);
  const best = social.find((address) => isOn(address, "instagram.com")) ?? social[0];
  return { ...(website && { website }), ...(phone && { phone }), ...(best && { social: best }) };
}

const isSocial = (address: string) =>
  ["instagram.com", "facebook.com", "fb.com", "fb.me"].some((site) => isOn(address, site));
