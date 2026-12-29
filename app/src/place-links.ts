import { readLinks } from "./link-format";
import type { PlaceInfo } from "./places";
import { heardLinks } from "./shared-links";
import { rowOnPhone } from "./uk-places";
import { isWebLink } from "./web-link";

export type PlaceLink = {
  name: "Menu" | "Website" | "Instagram";
  /** A web address. */
  to: string;
};

/** What a place's page can open, in the order of its buttons. Empty when the phone knows of nothing. */
export function placeLinks(place: Pick<PlaceInfo, "overtureId" | "position">): PlaceLink[] {
  const { website, menu, instagram } = readLinks(
    rowOnPhone(place)?.[9] ?? heardLinks(place.overtureId),
  );
  const links: PlaceLink[] = [];
  if (isOrdinary(menu)) links.push({ name: "Menu", to: menu });
  if (isOrdinary(website)) links.push({ name: "Website", to: website });
  if (isOrdinary(instagram) && /^https:\/\/www\.instagram\.com\/./.test(instagram)) {
    links.push({ name: "Instagram", to: instagram });
  }
  return links;
}

/**
 * The files hold only ordinary addresses, but strangers wrote them, so the phone looks again. In
 * "https://bank.com@other.com", what is before the "@" only pretends to be the site.
 */
const isOrdinary = (address?: string): address is string =>
  isWebLink(address) && !/^https?:\/\/[^/?#]*[@\\]/i.test(address);
