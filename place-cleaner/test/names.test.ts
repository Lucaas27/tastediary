import assert from "node:assert/strict";
import { test } from "node:test";
import { coreName, doorOf, isSameName, metresBetween, plainName, unitsOf } from "../src/names.ts";
import { words } from "../src/words.ts";
import { tidied } from "./fixtures.ts";

const isSame = (a: string, b: string, address = "1 Mill Street, Leeds", other = address) =>
  isSameName(tidied({ name: a, address }), tidied({ name: b, address: other }), "en");

test("knows one name written in two ways", () => {
  for (const [a, b] of [
    ["The Café & Bar", "cafe and bar"],
    ["Example Grill Ltd", "Example Grill"],
    ["Example Grill Limited", "EXAMPLE GRILL LTD."],
    ["Example Grill (UK) Ltd", "Example Grill"],
    ["Example & Co. Ltd", "Example"],
  ] as const) {
    assert.ok(isSame(a, b), `${a} / ${b}`);
  }
  assert.ok(!isSame("Example Grill", "Example Bar"));
});

test("takes away only a company's ending", () => {
  assert.equal(coreName("The Example Grill Ltd", "en"), "example grill");
  assert.equal(coreName("Limited", "en"), "limited");
  assert.equal(coreName("Example Pizza Company", "en"), "example pizza company");
  assert.equal(coreName("Example Pizza Company Ltd", "en"), "example pizza company");
  assert.equal(coreName("Example Pizza Co. Ltd", "en"), "example pizza co");
  assert.equal(coreName("Example Grill Ltd", "a language without a list"), "example grill ltd");
});

test("knows a name with its street or town added", () => {
  assert.ok(isSame("Example Pizza", "Example Pizza Leeds"));
  assert.ok(isSame("Example Pizza - Leeds", "Example Pizza"));
  assert.ok(isSame("Example Pizza", "Example Pizza (Mill St)"));
  assert.ok(isSame("Example Pizza", "Example Pizza Mill"));
  assert.ok(isSame("Example Pizza", "Example Pizza The Parade", "1 The Parade, Leeds"));
  assert.ok(isSame("Example Pizza", "Example Pizza Leeds", "1 Mill Street", "Leeds, LS1 1AA"));
});

test("doesn't take other words for a street or town", () => {
  assert.ok(!isSame("Example Pizza", "Example Pizza Express"));
  assert.ok(!isSame("Example Pizza", "Example Pizza Lee"));
  assert.ok(!isSame("Example Pizza", "Example Pizzaleeds"));
  assert.ok(!isSame("Example Pizza", "Example Pizza Leeds Express"));
  // Only a kind of street, or the number on the door.
  assert.ok(!isSame("The Mill", "Mill Street"));
  assert.ok(!isSame("Example Pizza", "Example Pizza 1"));
  assert.ok(!isSame("Example Pizza Leeds", "Example Pizza Mill Street"));
});

test("takes only a whole street, town or building for an added one", () => {
  assert.ok(!isSame("Golden", "Golden Dragon", "5 Hatton Dragon Street, Leeds"));
  assert.ok(!isSame("The Coffee", "Coffee House", "Tower House, 1 Mill Street, Leeds"));
  assert.ok(!isSame("Example", "Example Express", "1 Express Way Lane, Leeds"));
  assert.ok(!isSame("Example Pizza", "Example Pizza Mill", "1 Old Mill Street, Leeds"));
  assert.ok(isSame("Example Pizza", "Example Pizza Old Mill", "Unit 3, 1 Old Mill Street, Leeds"));
  assert.ok(isSame("Example Pizza", "Example Pizza Tower House", "Tower House, 1 Mill Street"));
});

test("doesn't take a common word for the street that is called so", () => {
  assert.ok(!isSame("Golden", "Golden Dragon", "5 Dragon Street, Leeds"));
  assert.ok(!isSame("Example", "Example Express", "1 Express Road, Leeds"));
  assert.ok(!isSame("Example", "Example Grill", "1 Grill Lane, Leeds"));
  assert.ok(!isSame("Example", "Example Fish Bar", "Fish Bar, 1 Mill Street, Leeds"));
  assert.ok(isSame("Golden", "Golden Dragon Street", "5 Dragon Street, Leeds"));
});

test("drops accents, but no marks that make another letter", () => {
  assert.ok(isSame("Café", "Cafe"));
  assert.ok(isSame("Cafe\u0301", "Café"));
  for (const [a, b] of [
    ["パパ", "ハハ"],
    ["กา", "ก่า"],
    ["কি", "কু"],
    ["की", "के"],
  ] as const) {
    assert.ok(!isSame(a, b), `${a} / ${b}`);
    assert.ok(isSame(a, a), a);
  }
});

test("never calls two empty names the same", () => {
  assert.ok(!isSame("🍜", "🍕"));
  assert.ok(!isSame("🍜", "🍜"));
  assert.ok(!isSame("🍜", "Leeds"));
  assert.ok(isSame("寿司", "寿司"));
  assert.ok(!isSame("寿司", "拉面"));
  // The second has an invisible mark after it.
  for (const signs of ["🍜", "❤\uFE0F", "🍜 & 🍣", "&", "!?"]) assert.equal(plainName(signs), "");
  assert.ok(!isSame("🍜 & 🍣", "🍕 & 🍔"));
});

test("reads the door", () => {
  const doors: [string, ReturnType<typeof doorOf>][] = [
    ["12-14 Mill Street", { numbers: "12-14", street: "mill st" }],
    ["12 – 14 Mill Street", { numbers: "12-14", street: "mill st" }],
    ["12 & 14 Mill Street", { numbers: "12-14", street: "mill st" }],
    ["12/14 Mill Street", { numbers: "12-14", street: "mill st", mayBeFlat: true }],
    ["12A St. Mary's Road", { numbers: "12a", street: "st marys rd" }],
    ["12 Mill Street, Leeds", { numbers: "12", street: "mill st" }],
    ["12-14 Mill Street, LS1 1AA", { numbers: "12-14", street: "mill st" }],
    ["12 Mill Street LS1 1AA", { numbers: "12", street: "mill st" }],
    ["Example House, 12 Mill Street", { numbers: "12", street: "mill st" }],
    ["Unit 3, 12 Mill St", { numbers: "12", street: "mill st", unit: "3" }],
    ["Unit 3 12 Mill St", { numbers: "12", street: "mill st", unit: "3" }],
    ["12 Mill St, Shop B2", { numbers: "12", street: "mill st", unit: "b2" }],
    ["Units 3 & 4, 12 Mill St", { numbers: "12", street: "mill st", unit: "3-4" }],
    ["Flat Iron Yard, 12 Mill St", { numbers: "12", street: "mill st" }],
    ["12 Constructor Street", { numbers: "12", street: "constructor st" }],
    ["Mill Street", undefined],
    ["Unit 3, Mill Street", undefined],
    ["", undefined],
  ];
  for (const [street, door] of doors) assert.deepEqual(doorOf(street), door, street);
});

test("reads the units in an address", () => {
  const all: [string, Record<string, string[]>][] = [
    ["Unit 3, 12 Mill Street", { unit: ["3"] }],
    ["12 Mill Street Unit A", { unit: ["a"] }],
    ["Units 3 & 4, Mill Street", { unit: ["3-4"] }],
    ["Unit No. 7, Mill Street", { unit: ["7"] }],
    ["Unit SU 3, Mill Street", { unit: ["su3"] }],
    ["Unit G.12, Mill Street", { unit: ["g12"] }],
    ["Unit A 12 Mill Street", { unit: ["a"] }],
    ["Lower Ground Floor, Platform 2, Mill Station", { floor: ["lg"], platform: ["2"] }],
    ["Ground & 1st Floors, Mill Street", { floor: ["g", "1"] }],
    ["Unit 1 A, Mill Street", { unit: ["1a"] }],
    ["Halls 1-2, Mill Centre", { hall: ["1-2"] }],
    ["Kiosk, Mill Station", {}],
    // Short words for a street, not units.
    ["12 Hall Rd, Bay St", {}],
    ["The Shops at Mill Street", {}],
    ["12 Millgate, 5 Standard Street", {}],
    ["", {}],
  ];
  for (const [address, units] of all) {
    const read = [...unitsOf(address)].map(([kind, some]) => [kind, [...some]]);
    assert.deepEqual(Object.fromEntries(read), units, address);
  }
});

test("measures metres", () => {
  const here = { longitude: -2.2374, latitude: 53.4809 };
  assert.equal(metresBetween(here, here), 0);
  const north = metresBetween(here, { ...here, latitude: here.latitude + 100 / 111_195 });
  assert.ok(Math.abs(north - 100) < 0.1);
  const east = metresBetween(here, { ...here, longitude: here.longitude + 0.001 });
  assert.ok(Math.abs(east - 66.2) < 0.5);
});

const english = words.en!;
const matches = (list: "company" | "notFood" | "food" | "homeKitchen", name: string) =>
  english[list].test(plainName(name));

test("knows names that say something other than food", () => {
  for (const name of [
    "Evri ParcelShop",
    "Example Hand Car Wash",
    "Example Awards",
    "Example Post Office",
    "InPost Locker",
    "Example Dry Cleaners",
    "Example Nail Bar",
  ]) {
    assert.ok(matches("notFood", name), name);
    assert.ok(!matches("food", name), name);
  }
  for (const name of ["The Old Post Office", "The Garage", "Example Kitchen", "Steward's"]) {
    assert.ok(!matches("notFood", name), name);
  }
});

test("knows words for food, whole ones only", () => {
  for (const name of [
    "Example Café",
    "EXAMPLE PIZZA",
    "Example Fish & Chips",
    "Example Tandoori",
  ]) {
    assert.ok(matches("food", name), name);
  }
  for (const name of ["Example Barbers", "Example Kitchens", "Example Thai Massage", "Piers"]) {
    assert.ok(!matches("food", name), name);
  }
});

test("knows a company, and someone cooking at home", () => {
  assert.ok(matches("company", "Example Foods Ltd."));
  assert.ok(!matches("company", "Example Unlimited"));
  for (const name of ["Example's Home Kitchen", "Example Home Baker", "Cakes from Home"]) {
    assert.ok(matches("homeKitchen", name), name);
  }
  for (const name of ["Home from Home", "Cakes by Someone", "Homemade Pies", "Example Kitchen"]) {
    assert.ok(!matches("homeKitchen", name), name);
  }
});

test("believes only a plain sentence that a place has closed for good", () => {
  for (const text of [
    "We have closed for good.",
    "Sadly, we've now closed permanently",
    "We are permanently closed!",
    "We have closed our doors for good after ten years.",
    "The restaurant has permanently closed.",
    "This café is now permanently closed",
  ]) {
    assert.ok(english.closed.test(text), text);
  }
  for (const text of [
    "We are closed on Mondays",
    "We have closed for the winter.",
    "We have closed for good food lovers",
    "We have permanently closed our Leeds branch.",
    "Our Leeds restaurant has permanently closed.",
    "We are permanently closed on Mondays",
    "We have not closed for good.",
    "The road is permanently closed.",
  ]) {
    assert.ok(!english.closed.test(text), text);
  }
});
