import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "../src/join.ts";
import type { Answer, Old, Tidied } from "../src/types.ts";
import { tidied } from "./fixtures.ts";

/** Without anything hard to share, so that each test says what is shared. */
const bare = (changes: Partial<Tidied> & { id: string }) =>
  tidied({ street: "", address: "Manchester", website: undefined, phone: undefined, ...changes });

const start = tidied();
const metresNorth = (metres: number) => ({ latitude: start.latitude + metres / 111_195 });

type Before = Parameters<typeof join>[1];
const none: Before = new Map();
const lastMonth = (id: string, answer: Answer, replaces: Old[] = []): Before =>
  new Map([[id, { answer, replaces }]]);
const old = (id: string): Old => ({ id, longitude: -2.2, latitude: 53.4 });

/** Each place left, as "a", "a < b, c" with what it replaces, and with "?" if it may be a double. */
const outcome = (places: Tidied[], before = none) =>
  join(places, before, "en").map(
    ({ id, replaces, isMaybeDouble }) =>
      id +
      (isMaybeDouble ? "?" : "") +
      (replaces.length ? ` < ${replaces.map((one) => one.id).join(", ")}` : ""),
  );

const at = (street: string) => ({ street, address: `${street}, Manchester` });
const phone = "+441610000001";
const otherPhone = "+441610000002";

test("joins two entries with one name and one phone number within 100 m", () => {
  const a = bare({ id: "a", phone });
  assert.deepEqual(outcome([a, bare({ id: "b", phone, ...metresNorth(90) })]), ["a < b"]);
  assert.deepEqual(outcome([a, bare({ id: "b", phone, ...metresNorth(110) })]), ["a", "b"]);
  assert.deepEqual(outcome([a, bare({ id: "b", phone, name: "Test Bar" })]), ["a", "b"]);
  // Its name with the town added.
  assert.deepEqual(outcome([a, bare({ id: "b", phone, name: "Test Café Manchester" })]), ["a < b"]);
});

test("finds a neighbour in every direction, also far north", () => {
  for (const latitude of [50, 60.8]) {
    const metre = 1 / 111_195;
    const wide = metre / Math.cos((latitude * Math.PI) / 180);
    for (const [x, y] of [
      [95, 0],
      [-95, 0],
      [0, 95],
      [0, -95],
      [65, -65],
      [-65, 65],
    ] as const) {
      const a = bare({ id: "a", phone, latitude });
      const b = {
        ...a,
        id: "b",
        latitude: latitude + y * metre,
        longitude: a.longitude + x * wide,
      };
      // Another place far north makes the grid's squares wider for all.
      const far = bare({ id: "c", name: "Far Café", latitude: 60.9 });
      assert.deepEqual(outcome([a, b, far]), ["a < b", "c"]);
    }
  }
});

test("joins by the same number and street, and by the same page of a website", () => {
  assert.deepEqual(
    outcome([bare({ id: "a", ...at("1 Mill Street") }), bare({ id: "b", ...at("1 Mill St") })]),
    ["a < b"],
  );
  assert.deepEqual(
    outcome([
      bare({ id: "a", website: "https://www.cafe.example/leeds/" }),
      bare({ id: "b", website: "http://cafe.example/leeds" }),
    ]),
    ["a < b"],
  );
  assert.deepEqual(
    outcome([
      bare({ id: "a", website: "https://cafe.example/leeds" }),
      bare({ id: "b", website: "https://cafe.example/york" }),
    ]),
    ["a", "b?"],
  );
});

test("doesn't join by a page or phone number that a place more than 100 m away has too", () => {
  for (const shared of [{ website: "https://chain.example/" }, { phone }]) {
    const two = [bare({ id: "a", ...shared }), bare({ id: "b", ...shared })];
    assert.deepEqual(outcome(two), ["a < b"]);
    // It counts whatever its name is.
    const far = bare({ id: "c", name: "Example Office", ...shared, ...metresNorth(5000) });
    assert.deepEqual(outcome([...two, far]), ["a", "b?", "c"]);
    // Each is close to the one in the middle, but not to each other.
    const north = bare({ id: "c", name: "North Office", ...shared, ...metresNorth(60) });
    const south = bare({ id: "d", name: "South Office", ...shared, ...metresNorth(-60) });
    assert.deepEqual(outcome([...two, north, south]), ["a", "b?", "c", "d"]);
    const near = { ...far, ...metresNorth(50) };
    assert.deepEqual(outcome([...two, near]), ["a < b", "c"]);
  }
});

test("doesn't join by the same page on Instagram", () => {
  const instagram = "https://www.instagram.com/testcafe";
  assert.deepEqual(outcome([bare({ id: "a", instagram }), bare({ id: "b", instagram })]), [
    "a",
    "b?",
  ]);
});

test("doesn't join across different numbers or units, whatever else they share", () => {
  const website = "https://cafe.example/";
  for (const [one, other] of [
    ["1 Mill Street", "3 Mill Street"],
    ["12 Mill Street", "12a Mill Street"],
    ["12-14 Mill Street", "16 Mill Street"],
    // The other side of the street.
    ["12-14 Mill Street", "13 Mill Street"],
    // The town without a comma.
    ["1 Mill Street Leeds", "3 Mill Street"],
    ["Unit 3, 1 Mill Street", "Unit 4, 1 Mill Street"],
    ["Unit 3, Mill Street", "Unit 4, Mill Street"],
    ["Unit 3, Mill Centre", "Unit 4, 1 Mill Street"],
    // Two flats at one door.
    ["3/12 Mill Street", "5/12 Mill Street"],
  ] as const) {
    const shared = { phone, website };
    const places = [
      bare({ id: "a", ...shared, ...at(one) }),
      bare({ id: "b", ...shared, ...at(other) }),
    ];
    // They are two places, so neither is a doubt.
    assert.deepEqual(outcome(places), ["a", "b"], `${one} / ${other}`);
  }
});

test("knows a unit wherever and however it is written", () => {
  const website = "https://cafe.example/";
  for (const [one, other] of [
    ["Platform 1, 1 Station Road", "Platform 8, 1 Station Road"],
    ["Ground Floor, 1 Mill Street", "First Floor, 1 Mill Street"],
    ["Level 1, 1 Mill Street", "2nd Floor, 1 Mill Street"],
    ["Basement, 1 Mill Street", "Ground Floor, 1 Mill Street"],
    ["Stand 4, 1 Mill Street", "Stand 9, 1 Mill Street"],
    ["Arch 4, 1 Mill Street", "Arches 5-6, 1 Mill Street"],
    ["Pod 1, 1 Mill Street", "Pod 2, 1 Mill Street"],
    ["Unit 3, Block A, 1 Mill Street", "Unit 3, Block B, 1 Mill Street"],
    ["Unit3, 1 Mill Street", "Unit4, 1 Mill Street"],
    ["Unit #3, 1 Mill Street", "Unit #4, 1 Mill Street"],
    ["Unit 1-A, 1 Mill Street", "Unit 1-B, 1 Mill Street"],
    ["Unit 1 A, 1 Mill Street", "Unit 1 B, 1 Mill Street"],
    ["Unit 12AB, 1 Mill Street", "Unit 12AC, 1 Mill Street"],
    ["Unit AB, 1 Mill Street", "Unit AC, 1 Mill Street"],
    ["Unit N 7, 1 Mill Street", "Unit N 8, 1 Mill Street"],
    ["Stalls 4-5, 1 Mill Street", "Stalls 6-7, 1 Mill Street"],
    ["Platforms 1-2, 1 Station Road", "Platforms 3-4, 1 Station Road"],
    ["Building 1, 1 Mill Street", "Building 2, 1 Mill Street"],
    ["Hall 1, 1 Mill Street", "Hall 2, 1 Mill Street"],
    ["Zone A, 1 Mill Street", "Zone B, 1 Mill Street"],
    ["Room 1, 1 Mill Street", "Room 2, 1 Mill Street"],
    ["Upper Mall, 1 Mill Street", "Lower Mall, 1 Mill Street"],
    ["Terminal 2, 1 Airport Way", "Terminal 3, 1 Airport Way"],
    ["Gate 5, 1 Airport Way", "Gate 12, 1 Airport Way"],
    ["Unit SU3, 1 Mill Street", "Unit SU4, 1 Mill Street"],
    ["Unit G.12, 1 Mill Street", "Unit G.14, 1 Mill Street"],
    ["Unit 1A Mill Ln", "Mill Lane Unit 2"],
    ["1 Mill Street Unit A", "Unit 1 1 Mill Street"],
    ["Unit 3, Level 1, 1 Mill Street", "Unit 3, Level 2, 1 Mill Street"],
    ["Unit 3, Stall 4, 1 Mill Street", "Unit 3, Stall 5, 1 Mill Street"],
  ] as const) {
    // Whatever they share. Also when they share only the door.
    for (const shared of [{ phone, website }, {}]) {
      const places = [
        bare({ id: "a", ...shared, ...at(one) }),
        bare({ id: "b", ...shared, ...at(other) }),
      ];
      assert.deepEqual(outcome(places), ["a", "b"], `${one} / ${other}`);
    }
  }
  for (const [one, other] of [
    ["Unit G.12, 1 Mill Street", "Shop G12, 1 Mill St"],
    ["First Floor, 1 Mill Street", "Level 1, 1 Mill Street"],
    ["Unit 03, 1 Mill Street", "Unit 3, 1 Mill Street"],
    ["Unit 1-A, 1 Mill Street", "Unit 1a, 1 Mill Street"],
    ["Unit #3, 1 Mill Street", "Unit3, 1 Mill Street"],
  ] as const) {
    const places = [bare({ id: "a", ...at(one) }), bare({ id: "b", ...at(other) })];
    assert.deepEqual(outcome(places), ["a < b"], `${one} / ${other}`);
  }
  // One says more than the other, so the door alone is no proof.
  for (const [one, other] of [
    ["Ground Floor, 1 Mill Street", "Ground and First Floor, 1 Mill Street"],
    ["Unit 3, 1 Mill Street", "Unit 3, Level 2, 1 Mill Street"],
  ] as const) {
    const pair = [bare({ id: "a", ...at(one) }), bare({ id: "b", ...at(other) })];
    assert.deepEqual(outcome(pair), ["a", "b?"], `${one} / ${other}`);
    assert.deepEqual(outcome(pair.map((place) => ({ ...place, phone }))), ["a < b"]);
  }
});

test("doesn't take the door for proof when both the phone number and page differ", () => {
  const a = tidied({ id: "a", phone, website: "https://a.example/" });
  const b = tidied({ id: "b", phone: otherPhone, website: "https://b.example/" });
  assert.deepEqual(outcome([a, b]), ["a", "b?"]);
  assert.deepEqual(outcome([a, { ...b, website: undefined }]), ["a < b"]);
  assert.deepEqual(outcome([a, { ...b, phone }]), ["a < b"]);
});

test("doesn't join two that differ in both phone number and door", () => {
  const website = "https://cafe.example/";
  const a = bare({ id: "a", website, phone, ...at("1 Mill Street") });
  const b = bare({ id: "b", website, phone: otherPhone, ...at("1 High Street") });
  assert.deepEqual(outcome([a, b]), ["a", "b"]);
  assert.deepEqual(outcome([a, { ...b, phone }]), ["a < b"]);
  // A business can have two numbers.
  assert.deepEqual(outcome([a, { ...b, ...at("1 Mill Street") }]), ["a < b"]);
});

test("knows a number in a longer row of numbers", () => {
  const pair = (one: string, other: string, shared = {}) =>
    outcome([bare({ id: "a", ...shared, ...at(one) }), bare({ id: "b", ...shared, ...at(other) })]);
  assert.deepEqual(pair("12-14 Mill Street", "12 Mill Street"), ["a < b"]);
  assert.deepEqual(pair("12-16 Mill Street", "14 Mill Street"), ["a < b"]);
  assert.deepEqual(pair("12 & 14 Mill Street", "12-14 Mill Street"), ["a < b"]);
  // They overlap, which is neither proof nor against it.
  assert.deepEqual(pair("12-14 Mill Street", "14-16 Mill Street"), ["a", "b?"]);
  assert.deepEqual(pair("12-14 Mill Street", "14-16 Mill Street", { phone }), ["a < b"]);
  // A postcode has nothing to do with it.
  assert.deepEqual(pair("46-52 Mill Road", "46-52 Mill Road, TQ4 6AL"), ["a < b"]);
  assert.deepEqual(pair("46-52 Mill Road", "46-52 Mill Road, TQ4 6AL", { phone }), ["a < b"]);
  // The short way to write 114-116.
  assert.deepEqual(pair("114-16 Mill Street", "16 Mill Street", { phone }), ["a", "b"]);
  assert.deepEqual(pair("114-16 Mill Street", "116 Mill Street"), ["a < b"]);
  // This can be 10-12, or flat 10 at number 2.
  for (const other of ["10 Mill Street", "12 Mill Street", "2 Mill Street"]) {
    assert.deepEqual(pair("10-2 Mill Street", other), ["a", "b?"]);
    assert.deepEqual(pair("10-2 Mill Street", other, { phone }), ["a < b"]);
  }
  // Another row that runs backwards says too little.
  assert.deepEqual(pair("16-12 Mill Street", "12 Mill Street"), ["a", "b?"]);
  // This can be flat 3 at number 12.
  assert.deepEqual(pair("3/12 Mill Street", "12 Mill Street"), ["a", "b?"]);
});

test("doesn't take the door of a whole building for proof when only one has a unit", () => {
  const a = bare({ id: "a", ...at("Unit 3, 1 Mill Street") });
  const b = bare({ id: "b", ...at("1 Mill Street") });
  assert.deepEqual(outcome([a, b]), ["a", "b?"]);
  assert.deepEqual(
    outcome([
      { ...a, phone },
      { ...b, phone },
    ]),
    ["a < b"],
  );
});

test("doesn't guess which of two places an entry belongs to", () => {
  const a = bare({ id: "a", phone, ...at("Unit 3, Mill Centre") });
  const b = bare({ id: "b", phone, ...at("Unit 4, Mill Centre") });
  const unclear = bare({ id: "c", phone });
  assert.deepEqual(outcome([a, b, unclear]), ["a", "b", "c?"]);
  // Nor when the unclear one would win.
  assert.deepEqual(outcome([a, b, unclear], lastMonth("c", "shown")), ["a?", "b?", "c"]);
});

test("doesn't guess by the door which of two businesses there an entry belongs to", () => {
  const a = tidied({ id: "a", phone, website: "https://a.example/" });
  const b = tidied({ id: "b", phone: otherPhone, website: "https://b.example/" });
  const c = tidied({ id: "c", phone: undefined, website: undefined, confidence: 0.6 });
  // It goes to the one whose phone number or page it has, though the other is surer.
  assert.deepEqual(outcome([a, b, { ...c, phone: otherPhone }]), ["a", "b? < c"]);
  assert.deepEqual(outcome([a, b, { ...c, website: b.website }]), ["a", "b? < c"]);
  assert.deepEqual(outcome([a, b, { ...c, phone }]), ["a < c", "b?"]);
  // It has nothing of either, or something of both.
  assert.deepEqual(outcome([a, b, c]), ["a", "b?", "c?"]);
  assert.deepEqual(outcome([a, b, { ...c, phone, website: b.website }]), ["a", "b?", "c?"]);
});

test("keeps both when nothing hard is shared, and marks the less sure one", () => {
  const a = bare({ id: "a", confidence: 0.7 });
  const b = bare({ id: "b", confidence: 0.8 });
  assert.deepEqual(outcome([a, b]), ["a?", "b"]);
  // More evidence goes before the score.
  assert.deepEqual(outcome([{ ...a, phone }, b]), ["a", "b?"]);
  assert.deepEqual(outcome([{ ...a, food: "Ramen" }, b]), ["a", "b?"]);
});

test("marks none whose only double is marked itself", () => {
  const places = ["a", "b", "c"].map((id, index) => bare({ id, ...metresNorth(index * 90) }));
  assert.deepEqual(outcome(places), ["a", "b?", "c"]);
});

test("doesn't join names of only signs", () => {
  const places = ["a", "b"].map((id) => bare({ id, name: "🍜", phone }));
  assert.deepEqual(outcome(places), ["a", "b"]);
});

test("keeps the entry that was shown last month, though another is surer", () => {
  const a = bare({ id: "a", phone, confidence: 0.6 });
  const b = tidied({ id: "b", phone, confidence: 0.99 });
  assert.deepEqual(outcome([a, b]), ["b < a"]);
  assert.deepEqual(outcome([a, b], lastMonth("a", "shown")), ["a < b"]);
  assert.deepEqual(outcome([a, b], lastMonth("a", "search")), ["b < a"]);
});

test("lets a new entry replace one that Overture hasn't had for two releases", () => {
  const a = tidied({ id: "a", phone });
  const b = bare({ id: "b", phone, confidence: 0.6 });
  const missing = (releases: number): Before =>
    new Map([["a", { answer: "shown", replaces: [], missing: releases }]]);
  assert.deepEqual(outcome([a, b], missing(1)), ["a < b"]);
  assert.deepEqual(outcome([a, b], missing(2)), ["b < a"]);
  // Without another it stays, and an open one still goes before one that is closed for good.
  assert.deepEqual(outcome([a], missing(2)), ["a"]);
  assert.deepEqual(outcome([a, { ...b, status: "permanently_closed" }], missing(2)), ["a < b"]);
});

test("a place that Overture left out once goes before a new entry, but not before one that was shown", () => {
  const a = bare({ id: "a", phone });
  const b = tidied({ id: "b", phone });
  const missing = { answer: "search", replaces: [], missing: 1 } as const;
  assert.deepEqual(outcome([a, b], new Map([["a", { ...missing, replaces: [] }]])), ["a < b"]);
  const both: Before = new Map([
    ["a", { ...missing, replaces: [] }],
    ["b", { answer: "shown", replaces: [], missing: 0 }],
  ]);
  assert.deepEqual(outcome([a, b], both), ["b < a"]);
  // What was removed has nothing to keep.
  const gone: Before = new Map([["a", { answer: "removed", replaces: [], missing: 1 }]]);
  assert.deepEqual(outcome([a, b], gone), ["b < a"]);
});

test("never lets an entry that is closed for good replace one that isn't", () => {
  const a = tidied({ id: "a", status: "permanently_closed" });
  const b = tidied({ id: "b", confidence: 0.6 });
  assert.deepEqual(outcome([a, b], lastMonth("a", "shown")), ["b < a"]);
});

test("takes a website, phone or address that the winner lacks, never replaces one", () => {
  const full = tidied({ id: "b", phone, website: "https://b.example/", postcode: "M1 1AB" });
  const a = bare({ id: "a", phone, postcode: "", ...metresNorth(20) });
  const [taken] = join([a, full], lastMonth("a", "shown"), "en");
  assert.deepEqual(taken, {
    ...a,
    website: full.website,
    street: full.street,
    address: full.address,
    postcode: full.postcode,
    replaces: [{ id: "b", longitude: full.longitude, latitude: full.latitude }],
    isMaybeDouble: false,
  });

  const own = tidied({ id: "a", website: "https://a.example/", phone: otherPhone });
  const [kept] = join([own, full], lastMonth("a", "shown"), "en");
  assert.deepEqual({ ...own, replaces: kept!.replaces, isMaybeDouble: false }, kept);

  // A postcode belongs to its street.
  const other = (street: string) =>
    join(
      [bare({ id: "a", phone, postcode: "", ...at(street) }), full],
      lastMonth("a", "shown"),
      "en",
    );
  assert.equal(other("1 Example St")[0]!.postcode, full.postcode);
  assert.equal(other("Mill Street")[0]!.postcode, "");

  const byPage = bare({ id: "a", website: "https://b.example/" });
  assert.equal(join([byPage, full], lastMonth("a", "shown"), "en")[0]!.phone, phone);
});

test("keeps the IDs that were replaced in earlier months", () => {
  const before: Before = new Map([
    ["a", { answer: "shown", replaces: [old("x"), old("y")] }],
    ["b", { answer: "shown", replaces: [old("y"), old("z")] }],
  ]);
  const a = bare({ id: "a", phone });
  assert.deepEqual(join([a], before, "en")[0]!.replaces, [old("x"), old("y")]);
  // It also takes over what the other had replaced, each once.
  const both = outcome([a, bare({ id: "b", phone })], before);
  assert.deepEqual(both, ["a < b, x, y, z"]);
  assert.deepEqual(outcome([a, bare({ id: "b", name: "Test Bar" })], before), [
    "a < x, y",
    "b < z",
  ]);
});

test("lets a replaced entry be a place again once nothing joins it", () => {
  const before = lastMonth("a", "shown", [old("b"), old("x")]);
  const a = bare({ id: "a", phone });
  const b = bare({ id: "b", phone, ...metresNorth(10) });
  const [joined] = join([a, b], before, "en");
  // Where it is now, not where it was.
  assert.deepEqual(joined!.replaces, [
    { id: "b", longitude: b.longitude, latitude: b.latitude },
    old("x"),
  ]);
  assert.deepEqual(outcome([a, { ...b, name: "Test Bar" }], before), ["a < x", "b"]);
  // Now it belongs to another.
  const c = bare({ id: "c", name: "Test Bar", phone: otherPhone });
  const moved = { ...b, name: "Test Bar", phone: otherPhone, confidence: 0.5 };
  assert.deepEqual(outcome([a, moved, c], before), ["a < x", "c < b"]);
});

test("doesn't chain: a is like b, b is like c, but c is 180 m from a", () => {
  const a = bare({ id: "a", phone, website: "https://cafe.example/", ...at("1 Mill Street") });
  const b = bare({ id: "b", phone, ...at("1 Mill Street"), ...metresNorth(90) });
  const c = bare({ id: "c", ...at("1 Mill Street"), ...metresNorth(180) });
  assert.deepEqual(outcome([a, b, c]), ["a < b", "c"]);
  // The one in the middle can replace both.
  assert.deepEqual(outcome([a, b, c], lastMonth("b", "shown")), ["b < a, c"]);
});

/** A crowd of entries that are alike in many ways, the same each time. */
function crowd() {
  let state = 7;
  const pick = <T>(...any: T[]) => {
    state = (state * 48_271) % 2_147_483_647;
    return any[state % any.length]!;
  };
  return Array.from({ length: 300 }, (_, index) =>
    bare({
      id: `p${index}`,
      name: pick("Test Café", "The Test Cafe", "Test Bar", "Test Café Manchester"),
      phone: pick(undefined, phone, otherPhone, `+44161${1_000_000 + (index >> 2)}`),
      website: pick(undefined, undefined, `https://cafe.example/${index >> 2}`),
      confidence: pick(0.6, 0.8),
      ...at(pick("", "Unit 1, Mill Street", "1 Mill Street", "1-3 Mill Street", "3 Mill Street")),
      ...metresNorth((index >> 2) * 30 + pick(0, 20, 40)),
    }),
  );
}

test("gives the same result whatever the order of the places", () => {
  const places = crowd();
  const before = lastMonth("p7", "shown", [old("p9"), old("x")]);
  const result = join(places, before, "en");
  assert.ok(result.length < places.length);
  assert.deepEqual(join(places.toReversed(), before, "en"), result);
  const mixed = places.map((_, index) => places[(index * 77) % places.length]!);
  assert.deepEqual(join(mixed, before, "en"), result);
});

test("never lists an ID in replaces that is still a place", () => {
  const places = crowd();
  const before: Before = new Map(
    places.map(({ id }, index) => [
      id,
      { answer: "shown", replaces: [old(`p${(index * 7) % 300}`), old(`x${index % 40}`)] },
    ]),
  );
  const result = join(places, before, "en");
  const left = new Set(result.map(({ id }) => id));
  const replaced = result.flatMap(({ replaces }) => replaces.map(({ id }) => id));
  assert.ok(replaced.every((id) => !left.has(id)));
  assert.equal(new Set(replaced).size, replaced.length);
  // Nothing is lost: each is a place or replaced by one.
  assert.ok(places.every(({ id }) => left.has(id) || replaced.includes(id)));
});
