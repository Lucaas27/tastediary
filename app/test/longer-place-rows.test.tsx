import type { PlaceRow } from "../src/squares";
import { squareAt } from "../src/squares";
import { filesFood } from "../src/where-to-eat";

// Place files grow a row's end: the exact kind is ninth, and the links tenth. An app that reads neither
// must lose nothing and show nothing odd.

const here = { longitude: -2.2374, latitude: 53.4809 };
const short: PlaceRow[] = [
  ["sweets", "Example Fudge", "Bakery", "1 Example St", here.longitude, here.latitude, 0.9],
  ["juice", "Example Juice", "Coffee", "2 Example St", here.longitude, here.latitude, 0.9],
  [
    "ices",
    "Example Ices",
    "Bakery",
    "3 Example St",
    here.longitude,
    here.latitude,
    0.9,
    "ice_cream",
  ],
  ["pub", "Example Arms", "Pub or bar", "4 Example St", here.longitude, here.latitude, 0.9],
];
const ends: unknown[][] = [
  [null, "Sweets and desserts"],
  [null, "Drinks", ["example.com", "/menu"]],
  ["ice_cream", "Sweets and desserts", ["", "", "1610000000", "@example"]],
  [null, null, ["http://example.com/a"]],
];
const long = short.map(
  (row, index) => [...row.slice(0, 7), ...ends[index]!] as unknown as PlaceRow,
);

/** Everything that a phone with these places says about them. */
async function whatAPhoneSays(places: PlaceRow[]) {
  jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const isCurrent = String(url).endsWith("/current");
    const isHere = String(url).endsWith(`/${squareAt(here)}`);
    const answer = isCurrent ? { version: "v1" } : { places: isHere ? places : [] };
    return { ok: true, json: async () => JSON.parse(JSON.stringify(answer)) } as Response;
  });
  let phone!: typeof import("../src/uk-places");
  jest.isolateModules(() => {
    phone = require("../src/uk-places");
  });
  const saved = await phone.savePlacesAround(here);
  const box = [-2.24, 53.48, -2.23, 53.49] as [number, number, number, number];
  return {
    saved,
    all: phone.searchUkPlaces("", here),
    named: phone.searchUkPlaces("example fudge", here),
    near: phone.ukPlacesNear(here, 100),
    bakeries: phone.ukPlacesWithin(box, "Bakery"),
    coffee: phone.ukPlacesWithin(box, "Coffee"),
    recent: phone.recentUkPlace("juice"),
    foods: [...filesFood((await phone.allPlacesAround(here, 1000)).rows)],
  };
}

afterEach(() => jest.restoreAllMocks());

it("reads longer rows exactly as it reads short ones", async () => {
  const says = await whatAPhoneSays(long);
  expect(says).toEqual(await whatAPhoneSays(short));
  expect(says.all).toHaveLength(4);
  expect(says.bakeries.map(({ name }) => name).sort()).toEqual(["Example Fudge", "Example Ices"]);
  expect(says.coffee.map(({ name }) => name)).toEqual(["Example Juice"]);
  expect(says.foods).toEqual([["ices", "ice_cream"]]);
});
