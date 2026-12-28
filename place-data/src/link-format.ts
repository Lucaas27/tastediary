// The links of a place, as its row holds them: written here, and read by the app. The type and what each
// value means are in app/src/squares.ts, as `PackedLinks`.
//
// It must not import code: the app can take this file as it is once it shows links. Then move it to
// app/src, and import it from there, as with squares.ts, so there is only ever one.
import type { PackedLinks } from "../../app/src/squares.ts";

/** Whole addresses, starting with https:// or http://, and a whole phone number, such as +441610000000. */
export type Links = { website?: string; menu?: string; phone?: string; social?: string };

const facebook = "https://www.facebook.com/";
const instagram = "https://www.instagram.com/";

/** Undefined when there are none. Nearly all of an address that can be guessed is left out. */
export function packLinks({ website, menu, phone, social }: Links): PackedLinks | undefined {
  const packed = [
    website ? short(website) : "",
    menu ? shortMenu(menu, website) : "",
    phone?.startsWith("+44") ? phone.slice(3) : (phone ?? ""),
    social?.startsWith(instagram) ? `@${social.slice(instagram.length)}` : "",
  ];
  if (social?.startsWith(facebook)) packed[3] = social.slice(facebook.length);
  while (packed.at(-1) === "") packed.pop();
  return packed.length > 0 ? (packed as PackedLinks) : undefined;
}

/** Copes with anything, because a newer file may hold something this version doesn't know. */
export function readLinks(packed: unknown): Links {
  if (!Array.isArray(packed)) return {};
  const [website, menu, phone, social] = packed.map((one) => (typeof one === "string" ? one : ""));
  const links: Links = {};
  if (website) links.website = long(website);
  if (menu?.startsWith("/")) {
    if (links.website) links.menu = `${originOf(links.website)}${menu}`;
  } else if (menu) links.menu = long(menu);
  if (phone) links.phone = phone.startsWith("+") ? phone : `+44${phone}`;
  if (social)
    links.social = social.startsWith("@") ? instagram + social.slice(1) : facebook + social;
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
