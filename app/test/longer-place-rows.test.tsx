import type { PlaceRow } from "../src/squares";
import { squareAt } from "../src/squares";
import { filesFood } from "../src/where-to-eat";

// Place files grow a row's end: the exact kind is ninth, the links tenth, and the entries that the place
// replaced eleventh. The app must lose nothing for what it doesn't read, and nothing where a row is short.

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
const longer = (end: (index: number) => unknown[]) =>
  short.map((row, index) => [...row.slice(0, 7), ...end(index)] as unknown as PlaceRow);
const long = longer((index) => ends[index]!);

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
    sweets: phone.ukPlacesWithin(box, "Sweets and desserts"),
    drinks: phone.ukPlacesWithin(box, "Drinks"),
    recent: phone.recentUkPlace("juice"),
    foods: [...filesFood((await phone.allPlacesAround(here, 1000)).rows)],
  };
}

afterEach(() => jest.restoreAllMocks());

it("reads the exact kind at the end of a longer row, and all else as in a short one", async () => {
  const [says, before] = [await whatAPhoneSays(long), await whatAPhoneSays(short)];
  const kinds = (all: { name: string; kind: string }[]) =>
    Object.fromEntries(all.map(({ name, kind }) => [name, kind]));
  expect(kinds(says.all)).toEqual({
    "Example Fudge": "Sweets and desserts",
    "Example Juice": "Drinks",
    "Example Ices": "Sweets and desserts",
    "Example Arms": "Pub or bar",
  });
  expect(kinds(before.all)).toEqual({
    "Example Fudge": "Bakery",
    "Example Juice": "Coffee",
    "Example Ices": "Bakery",
    "Example Arms": "Pub or bar",
  });
  const withoutKind = (all: { kind: string }[]) => all.map((one) => ({ ...one, kind: undefined }));
  expect(withoutKind(says.all)).toEqual(withoutKind(before.all));
  // Each button on the map shows only its own.
  expect(says.bakeries).toEqual([]);
  expect(says.coffee).toEqual([]);
  expect(says.sweets.map(({ name }) => name).sort()).toEqual(["Example Fudge", "Example Ices"]);
  expect(says.drinks.map(({ name }) => name)).toEqual(["Example Juice"]);
  expect(says.recent?.kind).toBe("Drinks");
  expect(says.foods).toEqual([["ices", "ice_cream"]]);
});

it("shows a place whose exact kind makes no sense by the kind that it can read", async () => {
  const row = (id: string, kind: string, exact: unknown) =>
    [id, id, kind, "", here.longitude, here.latitude, 0.9, null, exact] as unknown as PlaceRow;
  const { all } = await whatAPhoneSays([
    row("later", "Bakery", "Fudge"),
    row("number", "Bakery", 7),
    row("elsewhere", "Restaurant", "Drinks"),
    row("unknown", "Something later", null),
  ]);
  expect(Object.fromEntries(all.map(({ name, kind }) => [name, kind]))).toEqual({
    later: "Bakery",
    number: "Bakery",
    elsewhere: "Restaurant",
    unknown: "Restaurant",
  });
});

it("says all else of a place that replaced others as it did before", async () => {
  const replaced = [["old", here.longitude, here.latitude]];
  const joined = longer((index) => [null, null, null, ...(index === 3 ? [replaced] : [])]);
  const [says, before] = [await whatAPhoneSays(joined), await whatAPhoneSays(short)];
  const others = (all: { name: string }[]) => all.filter(({ name }) => name !== "Example Arms");
  const arms = (all: { name: string }[]) => all.find(({ name }) => name === "Example Arms");
  expect(others(says.all)).toEqual(others(before.all));
  expect(arms(before.all)).not.toHaveProperty("replaces");
  expect(arms(says.all)).toEqual({ ...arms(before.all), replaces: ["old"] });
  expect({ ...says, all: [], near: [], foods: [] }).toEqual({
    ...before,
    all: [],
    near: [],
    foods: [],
  });
});

it.each([null, "old", 7, {}, [], [7, null, [], [8], [""]]])(
  "takes no notice of %j as the entries that a place replaced",
  async (nonsense) => {
    const says = await whatAPhoneSays(longer(() => [null, null, null, nonsense]));
    expect(says.all).toEqual((await whatAPhoneSays(short)).all);
  },
);
