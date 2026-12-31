import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanRow, kinds, oldKindOf, toAddress, toFood, toKind, toRow } from "../src/place.ts";
import { clean, place } from "./fixtures.ts";

const cases: [string, string][] = [
  ["non_alcoholic_beverage_venue coffee_shop", "Coffee"],
  ["casual_eatery cafe", "Coffee"],
  ["alcoholic_beverage_venue bar pub", "Pub or bar"],
  ["casual_eatery gastropub", "Pub or bar"],
  ["non_alcoholic_beverage_venue tea_room", "Coffee"],
  ["non_alcoholic_beverage_venue smoothie_juice_bar", "Drinks"],
  ["non_alcoholic_beverage_venue bubble_tea_shop", "Drinks"],
  ["casual_eatery bakery", "Bakery"],
  ["casual_eatery bagel_shop", "Bakery"],
  ["casual_eatery dessert_shop cupcake_shop", "Bakery"],
  ["casual_eatery dessert_shop pie_shop", "Bakery"],
  ["casual_eatery candy_store", "Sweets and desserts"],
  ["casual_eatery candy_store chocolatier", "Sweets and desserts"],
  ["casual_eatery dessert_shop", "Sweets and desserts"],
  ["casual_eatery dessert_shop gelato_shop", "Sweets and desserts"],
  ["casual_eatery dessert_shop donut_shop", "Sweets and desserts"],
  ["restaurant seafood_restaurant fish_and_chips_restaurant", "Takeaway"],
  ["restaurant asian_restaurant", "Restaurant"],
  ["a_category_overture_adds_later", "Restaurant"],
];
for (const [categories, kind] of cases) {
  test(`sorts "${categories}" as ${kind}`, () => {
    assert.equal(toKind(["food_and_drink", ...categories.split(" ")]), kind);
  });
}

const foodCases: [string, string | undefined][] = [
  ["restaurant asian_restaurant south_asian_restaurant indian_restaurant", "indian"],
  [
    "restaurant asian_restaurant east_asian_restaurant japanese_restaurant sushi_restaurant",
    "sushi",
  ],
  ["restaurant asian_restaurant chinese_restaurant dim_sum_restaurant", "chinese"],
  ["restaurant seafood_restaurant fish_and_chips_restaurant", "fish_and_chips"],
  ["restaurant middle_eastern_restaurant turkish_restaurant doner_kebab_restaurant", "kebabs"],
  ["casual_eatery dessert_shop gelato_shop", "ice_cream"],
  ["casual_eatery dessert_shop pie_shop", undefined],
  ["restaurant asian_restaurant", undefined],
  ["alcoholic_beverage_venue bar pub", undefined],
  ["restaurant", undefined],
  ["a_category_overture_adds_later", undefined],
];
for (const [categories, food] of foodCases) {
  test(`finds ${food ?? "no food"} in "${categories}"`, () => {
    assert.equal(toFood(["food_and_drink", ...categories.split(" ")]), food);
  });
}

test("puts the food last, after everything an older app reads", () => {
  const categories = ["food_and_drink", "restaurant", "thai_restaurant"];
  const row = toRow(place({ id: "same", categories }));
  assert.equal(row.length, 8);
  assert.deepEqual(row.slice(0, 3), ["same", "Test Café", "Restaurant"]);
  assert.equal(row[7], "thai");
});

test("puts the exact kind ninth, and only when an older app needs another one", () => {
  const sweets = toRow(place({ categories: ["food_and_drink", "casual_eatery", "candy_store"] }));
  assert.equal(sweets.length, 9);
  assert.deepEqual([sweets[2], sweets[7], sweets[8]], ["Bakery", null, "Sweets and desserts"]);
  const juice = toRow(place({ categories: ["food_and_drink", "smoothie_juice_bar"] }));
  assert.deepEqual([juice[2], juice[7], juice[8]], ["Coffee", null, "Drinks"]);
  assert.equal(toRow(place({ categories: ["food_and_drink", "bakery"] })).length, 7);
});

test("puts the links tenth, with nothing known before them as null", () => {
  const row = toRow(place(), { instagram: "https://www.instagram.com/example" });
  assert.equal(row.length, 10);
  assert.deepEqual(row.slice(7), [null, null, ["", "", "", "@example"]]);
  assert.equal(toRow(place(), {}).length, 7);
});

test("writes only kinds that every version of the app knows, in the app's own pairs", async () => {
  // By its address, so that checking the types here doesn't read the whole app.
  const address = new URL("../../app/src/exact-kind.ts", import.meta.url).href;
  const { written } = (await import(address)) as {
    written: (kind: string) => { kind?: string; exactKind: string };
  };
  const first = ["Coffee", "Restaurant", "Pub or bar", "Bakery", "Takeaway"];
  const inRows = kinds.map((kind) => oldKindOf[kind] ?? kind);
  assert.deepEqual([...new Set(inRows)].toSorted(), first.toSorted());
  assert.deepEqual(
    kinds.map((kind) => written(kind).kind),
    inRows,
  );
});

test("writes a short address that reads well", () => {
  assert.equal(toAddress(place()), "1 Example Street, Manchester");
  assert.equal(
    toAddress(place({ street: "13a EXAMPLE STREET", town: "STOKE-ON-TRENT" })),
    "13a Example Street, Stoke-On-Trent",
  );
  assert.equal(toAddress(place({ street: "2A ST JOHN'S RD" })), "2a St John's Rd, Manchester");
  assert.equal(
    toAddress(place({ street: "1 Example Street,\nManchester" })),
    "1 Example Street, Manchester",
  );
});

test("leaves out the town only when the street already says it", () => {
  const at = (street: string, town: string) => toAddress(place({ street, town }));
  assert.equal(at("5 Canterbury Road", "Bury"), "5 Canterbury Road, Bury");
  assert.equal(at("12 Bath Road", "Bath"), "12 Bath Road, Bath");
  assert.equal(at("Unit 3, Bath Road", "Bath"), "Unit 3, Bath Road, Bath");
  assert.equal(at("1 Example Street Bath", "Bath"), "1 Example Street Bath");
  assert.equal(at("1 Example Street, Bath, Somerset", "Bath"), "1 Example Street, Bath, Somerset");
  assert.equal(at("1 Example Street, Bath BA1 1AA", "Bath"), "1 Example Street, Bath BA1 1AA");
});

test("drops quote marks around a street", () => {
  const street = '"Basement, 1 Example Street"';
  assert.equal(toAddress(place({ street })), "Basement, 1 Example Street, Manchester");
});

test("copes with missing parts of an address", () => {
  assert.equal(toAddress(place({ street: null })), "Manchester, M1 1AA");
  assert.equal(toAddress(place({ street: "", postcode: "" })), "Manchester");
  assert.equal(toAddress(place({ town: null })), "1 Example Street");
  assert.equal(toAddress(place({ street: null, town: null, postcode: null })), "");
});

test("keeps the ID and shortens the numbers", () => {
  const row = toRow(place({ id: "same", longitude: -2.23741234567, confidence: 0.98765 }));
  assert.deepEqual(row, [
    "same",
    "Test Café",
    "Coffee",
    "1 Example Street, Manchester",
    -2.23741,
    53.4809,
    0.99,
  ]);
});

const oldId = "00000000-0000-4000-9000-000000000001";

test("a joined place has its old entries last, longitude first, with null for what is missing", () => {
  const replaces = [{ id: oldId, longitude: -2.2374444, latitude: 53.4809999 }];
  const row = cleanRow(clean({ replaces }), {});
  assert.deepEqual(row.slice(7), [null, null, null, [[oldId, -2.23744, 53.481]]]);
  const full = cleanRow(clean({ replaces, food: "breakfast" }), { website: "https://a.example/" });
  assert.deepEqual(full.slice(7), ["breakfast", null, ["a.example"], [[oldId, -2.23744, 53.481]]]);
});

test("a clean place without anything extra has seven values", () => {
  const cafe = clean({ longitude: -2.23741234567 });
  const address = "1 Example Street, Manchester";
  assert.deepEqual(cleanRow(cafe, {}), [
    cafe.id,
    "Test Café",
    "Coffee",
    address,
    -2.23741,
    53.4809,
    0.9,
  ]);
});

test("search only is 0.4, and shown is what the list says, to two places", () => {
  assert.equal(cleanRow(clean({ answer: "search", sure: 0.4 }), {})[6], 0.4);
  assert.equal(cleanRow(clean({ sure: 0.98765 }), {})[6], 0.99);
  assert.equal(cleanRow(clean({ sure: 0.5 }), {})[6], 0.5);
});

test("a clean sweet shop is a Bakery with its exact kind, as from Overture", () => {
  const sweets = clean({ kind: "Sweets and desserts", food: "ice_cream" });
  const categories = ["food_and_drink", "casual_eatery", "dessert_shop", "gelato_shop"];
  const row = cleanRow(sweets, {});
  assert.deepEqual(row, toRow(place({ id: sweets.id, categories })));
  assert.deepEqual([row[2], row[8]], ["Bakery", "Sweets and desserts"]);
});
