import assert from "node:assert/strict";
import { test } from "node:test";
import type { PlaceRow } from "../../app/src/squares.ts";
import type { CleanPlace } from "../src/clean-list.ts";
import { compareRows } from "../src/compare-builds.ts";
import { cleanLinks } from "../src/links.ts";
import { cleanRow } from "../src/place.ts";
import { clean } from "./fixtures.ts";

const rowOf = (place: CleanPlace): PlaceRow => cleanRow(place, cleanLinks(place));
const same = { gone: [], added: [], changed: {}, chainMenus: 0 };

test("the same rows in another order are no difference", () => {
  const rows = [clean(), clean({ website: "https://cafe.example/" }), clean()].map(rowOf);
  assert.deepEqual(compareRows(rows, rows.toReversed()), same);
});

test("names a place that is only in one of the two", () => {
  const [one, two, three] = [clean(), clean(), clean()];
  assert.deepEqual(compareRows([one, two].map(rowOf), [two, three].map(rowOf)), {
    ...same,
    gone: [one.id],
    added: [three.id],
  });
});

test("names each field that changed", () => {
  const links = { website: "https://cafe.example/", menu: "https://cafe.example/menu" };
  const place = clean({ ...links, food: "thai" });
  const changes: [field: string, change: Partial<CleanPlace>][] = [
    ["name", { name: "Other Café" }],
    ["kind", { kind: "Bakery" }],
    // The old kind in its row stays "Coffee".
    ["kind", { kind: "Drinks" }],
    ["food", { food: "sushi" }],
    ["food", { food: undefined }],
    ["address", { address: "2 Example Street, Manchester" }],
    ["position", { longitude: -2.2375 }],
    ["position", { latitude: 53.481 }],
    ["score", { sure: 0.8 }],
    ["website", { website: "https://cafe.example/leeds" }],
    ["menu", { menu: "https://cafe.example/food" }],
    ["menu", { menu: undefined }],
    ["instagram", { instagram: "https://www.instagram.com/cafe" }],
    ["replaces", { replaces: [{ id: clean().id, longitude: -2.2375, latitude: 53.481 }] }],
  ];
  for (const [field, change] of changes) {
    assert.deepEqual(
      compareRows([rowOf(place)], [rowOf({ ...place, ...change })]),
      { ...same, changed: { [field]: [place.id] } },
      field,
    );
  }
});

test("a menu that only comes from our list of chains is counted apart", () => {
  const website = "https://www.zizzi.co.uk/leeds";
  const place = clean({ website });
  const without = cleanRow(place, { website });
  assert.deepEqual(compareRows([without], [rowOf(place)]), { ...same, chainMenus: 1 });
  // One that the chain's page doesn't explain, and one that went, are changes.
  const own = rowOf({ ...place, menu: "https://www.zizzi.co.uk/leeds/menu" });
  for (const [before, after] of [
    [without, own],
    [own, rowOf(place)],
    [rowOf(place), without],
  ] as const) {
    assert.deepEqual(compareRows([before], [after]), { ...same, changed: { menu: [place.id] } });
  }
});
