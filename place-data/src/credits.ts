import type { PublishedCountry } from "./countries.ts";

export type Credits = {
  text: string;
  changes: string;
  sources: string;
  licences: string[];
  foursquareNotice: string;
};

/** Travels with every version, because each source's licence asks for it. See docs/place-data.md. */
export const credits: Credits = {
  text: "Places from Overture Maps Foundation, overturemaps.org. Includes data from Meta, BrightQuery, Microsoft, Uberall, PinMeTo, DAC, Krick, RenderSEO, Birdeye, OpenTravel Alliance and AllThePlaces, and from Foursquare: Copyright 2024 Foursquare Labs, Inc. All rights reserved.",
  changes:
    "TasteDiary kept only UK food and drink places, shortened their addresses, sorted them into its own kinds, left out websites that no longer work and added links to menus.",
  sources: "https://docs.overturemaps.org/attribution/",
  licences: [
    "https://cdla.dev/permissive-2-0/",
    "https://www.apache.org/licenses/LICENSE-2.0",
    "https://creativecommons.org/publicdomain/zero/1.0/",
  ],
  foursquareNotice: "https://opensource.foursquare.com/places-notice-txt/",
};

/**
 * For files made from clean lists. A public register helped to check the places of some countries. The words
 * are the licence's own: see docs/place-data.md.
 */
export function creditsFor(countries: PublishedCountry[]): Credits {
  if (!countries.some(({ hasRegister }) => hasRegister)) return credits;
  return {
    ...credits,
    text: `${credits.text} Contains public sector information licensed under the Open Government Licence v3.0.`,
    licences: [
      ...credits.licences,
      "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    ],
  };
}
