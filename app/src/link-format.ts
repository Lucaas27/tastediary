// The links of a place, as its row in a place file holds them. The job that builds the files
// (`place-data/`) writes them here, and the app reads them, so the two can't disagree. The type and
// what each value means are in squares.ts, as `PackedLinks`.
//
// It must import nothing but types: Node runs it as it is.
import type { PackedLinks } from "./squares.ts";

/** Whole addresses, starting with https:// or http://. */
export type Links = { website?: string; menu?: string; instagram?: string };

const onInstagram = "https://www.instagram.com/";

/** Undefined when there are none. Nearly all of an address that can be guessed is left out. */
export function packLinks({ website, menu, instagram }: Links): PackedLinks | undefined {
  const packed = [
    website ? short(website) : "",
    menu ? shortMenu(menu, website) : "",
    "",
    instagram?.startsWith(onInstagram) ? `@${instagram.slice(onInstagram.length)}` : "",
  ];
  while (packed.at(-1) === "") packed.pop();
  return packed.length > 0 ? (packed as PackedLinks) : undefined;
}

/** Copes with anything, because a newer file may hold something this version doesn't know. */
export function readLinks(packed: unknown): Links {
  if (!Array.isArray(packed)) return {};
  const [website, menu, , social] = packed.map((one) => (typeof one === "string" ? one : ""));
  const links: Links = {};
  if (website) links.website = long(website);
  if (menu?.startsWith("/")) {
    if (links.website) links.menu = `${originOf(links.website)}${menu}`;
  } else if (menu) links.menu = long(menu);
  if (social?.startsWith("@")) links.instagram = onInstagram + social.slice(1);
  return links;
}

function long(text: string) {
  const address = text.startsWith("http://") ? text : `https://${text}`;
  return address === originOf(address) ? `${address}/` : address;
}

/** "https://" goes, and so does a last "/" with nothing before it but the name of the site. */
const short = (address: string) => address.replace(/^https:\/\//, "").replace(/^([^/]+)\/$/, "$1");

function shortMenu(menu: string, website?: string) {
  const origin = website && originOf(website);
  return origin && menu.startsWith(`${origin}/`) ? menu.slice(origin.length) : short(menu);
}

/** Not `new URL`, which React Native only has in part. */
const originOf = (address: string) => /^https?:\/\/[^/?#]+/.exec(address)?.[0] ?? "";
