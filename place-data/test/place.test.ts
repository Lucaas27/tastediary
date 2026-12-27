import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { kinds, toAddress, toFood, toKind, toRow } from "../src/place.ts";
import { place } from "./fixtures.ts";

const cases: [string, string][] = [
  ["non_alcoholic_beverage_venue coffee_shop", "Coffee"],
  ["casual_eatery cafe", "Coffee"],
  ["alcoholic_beverage_venue bar pub", "Pub or bar"],
  ["casual_eatery gastropub", "Pub or bar"],
  ["casual_eatery dessert_shop gelato_shop", "Bakery"],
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

test("uses the app's own kinds, no more and no fewer", async () => {
  const app = await readFile(new URL("../../app/src/places.ts", import.meta.url), "utf8");
  const list = /export const kinds = (\[.*?\])/s.exec(app)?.[1];
  assert.deepEqual(JSON.parse(list!).toSorted(), kinds.toSorted());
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
