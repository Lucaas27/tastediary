import { toFood, toKind } from "./kinds.ts";
import type { Found, Tidied } from "./types.ts";

// The address and links are copied from `place-data/src/place.ts` and `links.ts`. They must come out the
// same, or every place would look changed beside the live list.

/** One place of Overture, with everything written in one way. */
export function tidy(place: Found): Tidied {
  const food = toFood(place.categories);
  const websites = place.websites.flatMap((text) => webAddress(text) ?? []);
  const socials = place.socials.flatMap((text) => webAddress(text) ?? []);
  // Many have their Instagram or Facebook page as their website.
  const website = websites.find((address) => !isSocial(address));
  const instagram = [...socials, ...websites].map(instagramPage).find(Boolean);
  const phone = place.phones.map(phoneNumber).find(Boolean);
  return {
    id: place.id,
    name: cut(spaced(place.name)),
    kind: toKind(place.categories),
    ...(food && { food }),
    address: cut(toAddress(place)),
    street: toStreet(place.street),
    postcode: toPostcode(place.postcode),
    longitude: place.longitude,
    latitude: place.latitude,
    categories: place.categories,
    confidence: place.confidence,
    status: place.status,
    sources: place.sources.length,
    ...(website && { website }),
    ...(instagram && { instagram }),
    hasSocial: socials.length > 0 || websites.some(isSocial),
    ...(phone && { phone }),
  };
}

/** Every place, without those whose name is empty once tidied, as `collect` leaves out blank ones. */
export const tidyAll = (places: Found[]) => places.map(tidy).filter(({ name }) => isVisible(name));

/** Whether anybody would see something. The publisher asks the same of every name. */
export const isVisible = (text: string) => /[\p{L}\p{N}\p{S}\p{P}]/u.test(text);

/**
 * Control characters and invisible ones, which nobody means to be in a name. Tabs and line breaks are
 * left to become spaces. The tags stay after the black flag, which they spell a flag with.
 */
const unseen =
  /(?![\t-\r]|\u200c|\u200d|[\u{e0020}-\u{e007f}])[\p{Cc}\p{Cf}]|(?<![\u{1f3f4}\u{e0020}-\u{e007f}])[\u{e0020}-\u{e007f}]/gu;
/** The two joiners stay outside Latin text, where emoji and several scripts need them. */
const strayJoiner = /(?<![^\p{Script=Latin}\0-\x7f\s])(?:\u200c|\u200d)+/gu;

const spaced = (text: string | null) =>
  (text ?? "").replace(unseen, "").replace(strayJoiner, "").replace(/\s+/g, " ").trim();

/** The publisher refuses a whole list for one longer name or address. Never half of an emoji. */
const cut = (text: string) =>
  text
    .slice(0, 500)
    .replace(/[\ud800-\udbff]$/, "")
    .trim();

const capitalised = (text: string) =>
  text
    .toLowerCase()
    .replace(/(^|[^\p{L}'’\d])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());

/** Nearly a fifth of the addresses are in capitals, in whole or in part. */
const calm = (text: string) =>
  text === text.toUpperCase() ? capitalised(text) : text.replace(/\p{Lu}{4,}/gu, capitalised);

// Some arrive wrapped in quote marks.
const toStreet = (street: string | null) => calm(spaced((street ?? "").replaceAll('"', "")));

/** The street and town. The postcode stands in when there is no street. */
export function toAddress({ street, town, postcode }: Pick<Found, "street" | "town" | "postcode">) {
  const first = toStreet(street);
  const second = calm(spaced(town));
  if (!first) return [second, spaced(postcode).toUpperCase()].filter(Boolean).join(", ");
  return !second || saysTown(first, second) ? first : `${first}, ${second}`;
}

const postcodeAtEnd = /,?\s+[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}$/;

/** As its own part or at the end. "Bath Road" isn't the town of Bath, nor "Canterbury" Bury. */
function saysTown(street: string, town: string) {
  const wanted = town.toLowerCase();
  const written = street.toLowerCase().replace(postcodeAtEnd, "");
  return written.endsWith(` ${wanted}`) || written.split(/,\s*/).includes(wanted);
}

/** "m11aa" becomes "M1 1AA". What isn't a whole postcode only gets its capitals. */
function toPostcode(text: string | null) {
  const written = spaced(text).toUpperCase();
  const [, area, rest] =
    /^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})$/.exec(written.replaceAll(" ", "")) ?? [];
  return area ? `${area} ${rest}` : written;
}

/** With the country in front, such as +441614960000, or undefined for what can't be a number. */
function phoneNumber(text: string) {
  // Only the first of two numbers, and without an extension. In "+44 (0)161" the 0 isn't dialled.
  const first = text.split(/[/;,]|e?xt?\b/i)[0]!.replace("(0)", "");
  const digits = first.replace(/\D/g, "").replace(/^00/, "+");
  const isWhole = first.trim().startsWith("+") || /^\+|^440?\d{9,10}$/.test(digits);
  const whole = isWhole ? digits.replace("+", "") : `44${digits}`;
  const [, country, local] = /^(44)0?(\d+)$/.exec(whole) ?? [undefined, "", whole];
  const isRight = country ? /^\d{9,10}$/.test(local!) : /^[1-9]\d{7,14}$/.test(local!);
  return isRight && !/^(\d)\1*$/.test(local!) ? `+${country}${local}` : undefined;
}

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
  // Node 24 crashes, which nothing can catch, when it changes an address that it can't read again, as with some
  // other letters in the site's name, also written with "%". So those are refused, and no URL is changed here.
  if (!URL.canParse(url.href)) return undefined;
  const href = withoutExtras(url);
  return href.length <= longest ? href : undefined;
}

/** Without the part after "#", the names that only track, and an empty "?". */
function withoutExtras(url: URL) {
  const page = url.href.split("#")[0]!;
  const at = page.indexOf("?");
  if (at < 0) return page;
  const names = new URLSearchParams(url.search);
  const tracked = [...names.keys()].filter((name) => tracking.test(name));
  for (const name of tracked) names.delete(name);
  const query = tracked.length === 0 ? page.slice(at) : names.size > 0 ? `?${names}` : "";
  return query === "" || query.endsWith("?") ? page.slice(0, at) : page.slice(0, at) + query;
}

/** The site without "www." or "m.", as people know it. */
const siteOf = (address: string) => new URL(address).hostname.replace(/^(www|m)\./, "");

const isOn = (address: string, site: string) =>
  siteOf(address) === site || siteOf(address).endsWith(`.${site}`);

/** Pages of Instagram that aren't anyone's own. */
const notSomeone = /^(p|reels?|explore|stories|accounts|tv|share|about|instagram)$/i;

/** Someone's own page on Instagram, in its plainest form. */
export function instagramPage(text: string | null | undefined) {
  const address = webAddress(text);
  if (!address || !isOn(address, "instagram.com")) return undefined;
  const name = new URL(address).pathname.split("/").find(Boolean)?.replace(/^@/, "") ?? "";
  if (!/^(?=.*\w)[\w.]{1,30}$/.test(name) || notSomeone.test(name)) return undefined;
  return `https://www.instagram.com/${name.toLowerCase()}`;
}

export const isSocial = (address: string) =>
  ["instagram.com", "facebook.com", "fb.com", "fb.me"].some((site) => isOn(address, site));
