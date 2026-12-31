import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { squareAt } from "../../app/src/squares.ts";
import { build, type Version } from "../src/build.ts";
import type { PublishedCountry } from "../src/countries.ts";
import { foodCategories, toRow } from "../src/place.ts";
import { problems } from "../src/problems.ts";
import { towns } from "../src/uk.ts";
import { place } from "./fixtures.ts";

const categories = [
  "restaurant",
  "cafe",
  "bar",
  "bakery",
  "alcoholic_beverage_venue",
  "food_court",
  "bubble_tea_shop",
  ...foodCategories,
];

/** Big enough to look like the real thing: every town, every kind. */
const wholeUk = Array.from({ length: 300_000 }, (_, index) => {
  const all = Object.values(towns);
  return place({
    ...all[index % all.length]!,
    categories: ["food_and_drink", categories[index % categories.length]!],
  });
});
const allLinks = {
  website: "https://example.com/",
  menu: "https://example.com/menu",
  instagram: "https://www.instagram.com/example",
};
const good = build(wholeUk, "2026-12-16.0", () => allLinks);

test("puts each place in the file for its own square", () => {
  const { files, about } = build([place({ id: "one" }), place({ id: "far", latitude: 55 })], "r");
  assert.equal(about.squares, 2);
  const file = files.get(squareAt(towns.Manchester))!;
  const { places } = JSON.parse(gunzipSync(file).toString());
  assert.deepEqual(
    places.map(([id]: [string]) => id),
    ["one"],
  );
});

test("lets a sound build through", () => {
  assert.deepEqual(problems(good), []);
  assert.deepEqual(problems(good, good.about), []);
});

test("stops a build that is far too small, or missing part of the country", () => {
  const found = problems(build([place()], "r")).join("\n");
  assert.match(found, /Only 1 places/);
  assert.match(found, /in and around Belfast/);
});

test("stops a place outside the UK or listed twice", () => {
  const twice = toRow(place());
  const paris = toRow(place({ longitude: 2.35, latitude: 48.85 }));
  const bad = { ...good, rows: new Map(good.rows).set("0-0", [twice, twice, paris]) };
  const found = problems(bad).join("\n");
  assert.match(found, /1 places are outside the UK/);
  assert.match(found, /appear twice/);
});

test("stops a build whose links for the server differ from those in the squares", () => {
  const lines = Buffer.from(good.links.lines);
  lines.write("X", lines.length - 5);
  const found = problems({ ...good, links: { ...good.links, lines } });
  assert.deepEqual(found, ["The links for the server differ from those in the squares."]);
});

test("stops a sudden drop unless it is accepted", () => {
  const before: Version = { ...good.about, places: 400_000 };
  assert.match(problems(good, before).join("\n"), /fell from 400000 to 300000/);
  assert.deepEqual(problems(good, before, true), []);
});

test("notices one kind emptying while the total holds", () => {
  const before: Version = { ...good.about, kinds: { ...good.about.kinds, Bakery: 200_000 } };
  assert.match(problems(good, before).join("\n"), /"Bakery" fell/);
});

test("lets through the first version with foods, after one without any", () => {
  const { foods: _, ...before } = good.about;
  assert.deepEqual(problems(good, before), []);
});

test("stops a build whose foods have vanished, whatever came before", () => {
  const plain = wholeUk.map((one, index) => ({
    ...one,
    categories: ["food_and_drink", categories[index % 7]!],
  }));
  const found = problems(build(plain, "r", () => allLinks)).join("\n");
  assert.match(found, /Only 0 places say what food/);
  assert.match(found, /No places with the food "indian"/);
});

test("notices one food emptying, but not an ordinary change", () => {
  const thai = good.about.foods!.thai!;
  const before = (count: number): Version => ({
    ...good.about,
    foods: { ...good.about.foods, thai: count },
  });
  assert.match(problems(good, before(thai * 3)).join("\n"), /The food "thai" fell/);
  assert.deepEqual(problems(good, before(thai * 3), true), []);
  assert.deepEqual(problems(good, before(Math.round(thai * 1.5))), []);
});

test("counts a sweet shop as what it is, not as what an older app sees", () => {
  const sweets = place({ categories: ["food_and_drink", "casual_eatery", "candy_store"] });
  assert.deepEqual(build([sweets], "r").about.kinds, { "Sweets and desserts": 1 });
});

test("stops a build that has lost its links, whatever came before", () => {
  const { website: _, ...others } = allLinks;
  const found = problems(build(wholeUk, "r", () => others));
  assert.deepEqual(found, ["No places with a website."]);

  let made = 0;
  const few = build(wholeUk, "r", () => (++made % 5 === 0 ? allLinks : others));
  assert.match(problems(few).join("\n"), /Only 60000 places have a website/);
});

test("notices one kind of link falling, but not from a version without any", () => {
  const { links, ...older } = good.about;
  const before: Version = { ...older, links: { ...links!, menu: 900_000 } };
  assert.match(problems(good, before).join("\n"), /Places with a menu fell from 900000 to 300000/);
  assert.deepEqual(problems(good, before, true), []);
  assert.deepEqual(problems(good, older), []);
});

test("lets through the first version without phone numbers and Facebook pages", () => {
  const { website, menu } = good.about.links!;
  const before = { ...good.about, links: { website, menu, phone: 300_000, social: 300_000 } };
  assert.deepEqual(problems(good, before as unknown as Version), []);
});

test("asks for no menus in a dry run whose websites nobody checked", () => {
  const { menu: _, ...others } = allLinks;
  const built = build(wholeUk, "r", () => others);
  assert.deepEqual(problems(built), ["No places with a menu."]);
  assert.deepEqual(problems(built, good.about, false, false), []);
});

test("says for the UK what it always said", () => {
  const found = problems(build([place({ longitude: 2.35, latitude: 48.85 })], "r"));
  assert.equal(found[0], "Only 1 places. Expected about 390,000.");
  assert.equal(found[1], "1 places are outside the UK.");
  assert.equal(found[2], "Only 0 places in and around London.");
});

test("checks another country by its own box, towns and number of places", () => {
  const middle = { longitude: 20.5, latitude: 40.5 };
  const country: PublishedCountry = {
    code: "ZZ",
    name: "Exampleland",
    box: { west: 20, east: 21, south: 40, north: 41 },
    towns: { Exampleton: middle },
    fewest: 500,
    expected: "about 600",
    hasRegister: false,
  };
  const some = (count: number, position: object) =>
    build(
      Array.from({ length: count }, (_, index) =>
        place({
          ...position,
          categories: ["food_and_drink", categories[index % categories.length]!],
        }),
      ),
      "r",
      () => allLinks,
    );
  const check = (built: ReturnType<typeof build>) =>
    problems(built, undefined, false, true, country);
  assert.deepEqual(check(some(500, middle)), []);
  assert.deepEqual(check(some(499, middle)), ["Only 499 places. Expected about 600."]);
  assert.deepEqual(check(some(500, {})), [
    "500 places are outside Exampleland.",
    "Only 0 places in and around Exampleton.",
  ]);
  assert.ok(problems(some(500, middle)).includes("500 places are outside the UK."));
});
