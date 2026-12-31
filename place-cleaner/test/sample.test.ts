import assert from "node:assert/strict";
import { test } from "node:test";
import { inTodaysList, sample } from "../src/sample.ts";
import { tidied } from "./fixtures.ts";

const sizes = [
  { below: 0.6, score: 3 },
  { below: 0.8, score: 2 },
  { below: Infinity, score: 1 },
];
const places = [0.5, 0.55, 0.59, 0.6, 0.65, 0.7, 0.79, 0.8, 0.9, 0.99].flatMap((confidence) =>
  [1, 2].map((n) => tidied({ id: `made-up-${confidence}-${n}`, confidence })),
);
const ids = (chosen: { id: string }[]) => chosen.map((place) => place.id);

test("a seed gives the same places whatever the order of the input", () => {
  const chosen = ids(sample(places, 7, sizes));
  assert.deepEqual(ids(sample(places.toReversed(), 7, sizes)), chosen);
  assert.notDeepEqual(ids(sample(places, 8, sizes)), chosen);
});

test("each group gives its number, up to but not including its score", () => {
  const chosen = sample(places, 7, sizes);
  const between = (from: number, below: number) =>
    chosen.filter(({ confidence }) => confidence >= from && confidence < below).length;
  assert.deepEqual([between(0, 0.6), between(0.6, 0.8), between(0.8, 2)], [3, 2, 1]);
});

test("a group with too few gives all it has", () => {
  assert.equal(sample(places, 7, [{ below: 0.55, score: 200 }]).length, 2);
});

test("today's list leaves out low scores, closed places and most of the added categories", () => {
  assert.ok(inTodaysList(tidied({ confidence: 0.5 })));
  assert.ok(!inTodaysList(tidied({ confidence: 0.49 })));
  assert.ok(!inTodaysList(tidied({ status: "permanently_closed" })));
  assert.ok(inTodaysList(tidied({ status: "temporarily_closed" })));
  assert.ok(!inTodaysList(tidied({ categories: ["shopping", "food_delivery_service"] })));
});
