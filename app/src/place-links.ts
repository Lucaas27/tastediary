import { readLinks } from "./link-format";
import type { PlaceInfo } from "./places";
import { heardLinks } from "./shared-links";
import { rowOnPhone } from "./uk-places";
import { isWebLink } from "./web-link";

export type PlaceLink = {
  name: "Menu" | "Website" | "Call" | "Instagram" | "Facebook";
  /** A web address, or a phone number for "Call". */
  to: string;
};

/** What a place's page can open, in the order of its buttons. Empty when the phone knows of nothing. */
export function placeLinks(place: Pick<PlaceInfo, "overtureId" | "position">): PlaceLink[] {
  const { website, menu, phone, social } = readLinks(
    rowOnPhone(place)?.[9] ?? heardLinks(place.overtureId),
  );
  const links: PlaceLink[] = [];
  if (isOrdinary(menu)) links.push({ name: "Menu", to: menu });
  if (isOrdinary(website)) links.push({ name: "Website", to: website });
  if (phone && /^\+\d{8,15}$/.test(phone)) links.push({ name: "Call", to: phone });
  if (isOrdinary(social)) {
    const [, site, page] = /^https:\/\/www\.(instagram|facebook)\.com\/(.+)/.exec(social) ?? [];
    if (page) links.push({ name: site === "instagram" ? "Instagram" : "Facebook", to: social });
  }
  return links;
}

/**
 * The files hold only ordinary addresses, but strangers wrote them, so the phone looks again. In
 * "https://bank.com@other.com", what is before the "@" only pretends to be the site.
 */
const isOrdinary = (address?: string): address is string =>
  isWebLink(address) && !/^https?:\/\/[^/?#]*[@\\]/i.test(address);
