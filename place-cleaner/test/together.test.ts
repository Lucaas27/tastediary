import assert from "node:assert/strict";
import { test } from "node:test";
import { together } from "../src/together.ts";
import type { Evidence, Tidied } from "../src/types.ts";
import { evidence, tidied } from "./fixtures.ts";

const pub = tidied({ id: "a", name: "Quuxo Arms", website: "https://quuxo.example/" });

/** The IDs of those that may be another's double, from the pub, which the register has, and one beside it. */
const doubles = (
  changes: Partial<Tidied>,
  known: Partial<Evidence> = {},
  first = pub,
  ofFirst: Partial<Evidence> = {},
) => {
  const other = tidied({ id: "b", name: "Corge Grill", website: undefined, ...changes });
  return together(
    [
      { place: first, evidence: evidence(ofFirst) },
      { place: other, evidence: evidence({ register: "never", ...known }) },
    ],
    new Map(),
    "en",
  )
    .filter(({ place }) => place.isMaybeDouble)
    .map(({ place }) => place.id);
};
const otherPhone = "+441610000009";
const north = (metres: number) => ({ latitude: pub.latitude + metres / 111_195 });

test("another name with the phone number of a place in the register may be its double", () => {
  assert.deepEqual(doubles({}), ["b"]);
  assert.deepEqual(doubles({ phone: otherPhone }), []);
  assert.deepEqual(doubles(north(110)), []);
  // Overture is surer of it than of the pub.
  assert.deepEqual(doubles({ confidence: 0.95 }), []);
  // The register has both, so there are two.
  assert.deepEqual(doubles({}, { register: "public" }), []);
});

test("a place that isn't shown itself keeps no other name off the map", () => {
  const marked = (first: Partial<Tidied>, known: Partial<Evidence> = {}) =>
    doubles({}, {}, { ...pub, ...first }, known);
  assert.deepEqual(marked({ status: "permanently_closed" }), []);
  assert.deepEqual(marked({ status: "temporarily_closed" }), []);
  assert.deepEqual(marked({}, { saysClosed: true }), []);
  // Once changes nothing.
  assert.deepEqual(marked({}, { missing: 1 }), ["b"]);
  assert.deepEqual(marked({}, { missing: 2 }), []);
  assert.deepEqual(marked({}, { missing: 8 }), []);
});

test("without the register, the one that was in it still counts", () => {
  const unread = { register: "unread", lastRegister: "public" } as const;
  assert.deepEqual(doubles({}, { register: "unread" }, pub, unread), ["b"]);
  assert.deepEqual(doubles({}, unread, pub, unread), []);
});

test("so may another name with its page, but not a kitchen in a pub with a website of its own", () => {
  const page = { website: "http://www.quuxo.example", phone: otherPhone };
  assert.deepEqual(doubles(page), ["b"]);
  // Its name is in the address, and still it is one page.
  assert.deepEqual(doubles({ ...page, name: "Old Quuxo" }), ["b"]);
  const own = { website: "https://corge.example/" };
  assert.deepEqual(doubles(own), []);
  assert.deepEqual(doubles(own, { website: "dead" }), ["b"]);
});
