import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import type { CleanPlace } from "../src/clean-list.ts";
import { listProblems, readWellKnown } from "../src/list-problems.ts";
import { clean } from "./fixtures.ts";

const none = { drop: false, changes: false };
const drop = { drop: true, changes: false };
const changes = { drop: false, changes: true };

const links = {
  website: "https://cafe.example/",
  menu: "https://cafe.example/menu",
  instagram: "https://www.instagram.com/cafe",
};
const before = Array.from({ length: 1000 }, () => clean(links));

/** Last time's list, with the first few places changed. */
const changed = (count: number, change: (place: CleanPlace, index: number) => CleanPlace) =>
  before.map((place, index) => (index < count ? change(place, index) : place));
const check = (list: CleanPlace[], accept = none, wellKnown: string[] = [], last = before) =>
  listProblems(list, last, wellKnown, accept);

/** One problem at this many places, none at one fewer, and none when it was accepted. */
function stopsAt(
  count: number,
  list: (count: number) => CleanPlace[],
  words: RegExp,
  { accepted, not }: { accepted: typeof none; not: typeof none },
) {
  assert.deepEqual(check(list(count - 1)), []);
  const found = check(list(count));
  assert.equal(found.length, 1);
  assert.match(found[0]!, words);
  assert.deepEqual(check(list(count), accepted), []);
  assert.deepEqual(check(list(count), not), found);
}

test("the same list again is fine", () => assert.deepEqual(check(before), []));

test("stops when more than 3% of the shown places are gone", () => {
  stopsAt(31, (count) => before.slice(count), /^31 of 1000 shown places are gone/, {
    accepted: drop,
    not: changes,
  });
});

test("counts only shown places as gone, and none that another replaced", () => {
  const hidden = { answer: "search", reason: "maybe-closed", sure: 0.4 } as const;
  const last = before.map((place, index) => (index < 500 ? { ...place, ...hidden } : place));
  assert.deepEqual(check(last.slice(500), none, [], last), []);
  // 15 is 3% of the 500 that are shown.
  assert.deepEqual(check(last.slice(0, 985), none, [], last), []);
  assert.match(check(last.slice(0, 984), none, [], last).join(), /^16 of 500 shown places/);

  const replaces = before.slice(0, 40).map(({ id, longitude, latitude }) => {
    return { id, longitude, latitude };
  });
  const joined = before.slice(40).with(0, { ...before[40]!, replaces });
  // They are joined, which has a limit of its own.
  assert.match(check(joined).join(), /^40 of 960 places were joined/);
});

test("stops when more than 5% went between shown and search only", () => {
  const list = (count: number) =>
    changed(count, (place) => ({ ...place, answer: "search", reason: "low-score", sure: 0.4 }));
  stopsAt(51, list, /^51 of 1000 places changed between shown and search only/, {
    accepted: drop,
    not: changes,
  });
  assert.match(check(before, none, [], list(51)).join(), /^51 of 1000/);
});

test("stops when more than 1% were joined since last time", () => {
  const list = (count: number) =>
    changed(count, (place) => ({
      ...place,
      replaces: [{ id: clean().id, longitude: -2.2375, latitude: 53.481 }],
    }));
  stopsAt(11, list, /^11 of 1000 places were joined/, { accepted: drop, not: changes });
  const last = list(500);
  assert.deepEqual(check(last, none, [], last), []);
});

test("stops when more than 5% have another name", () => {
  const list = (count: number) => changed(count, (place) => ({ ...place, name: "Other" }));
  stopsAt(51, list, /^51 of 1000 places have another name/, { accepted: changes, not: drop });
});

test("stops when more than 5% of the places with links lead to another site", () => {
  const other: Partial<CleanPlace>[] = [
    { website: "https://other.example/" },
    { menu: "https://other.example/menu" },
    { instagram: "https://www.instagram.com/other" },
  ];
  for (const change of other) {
    const list = (count: number) => changed(count, (place) => ({ ...place, ...change }));
    stopsAt(51, list, /^51 of 1000 places with links lead to another site/, {
      accepted: changes,
      not: drop,
    });
  }
  const mixed = changed(51, (place, index) => ({ ...place, ...other[index % 3] }));
  assert.equal(check(mixed).length, 1);
});

test("a link where there was none counts, and one that went away or moved within its site doesn't", () => {
  const last = before.map(({ id }) => clean({ id }));
  const some = (count: number) =>
    last.map((place, index) => (index < count ? { ...place, website: links.website } : place));
  // Of those with a link now, not of all.
  assert.match(check(some(1), none, [], last).join(), /^1 of 1 places with links/);
  assert.deepEqual(check(last), []);
  const moved = changed(1000, (place) => ({
    ...place,
    website: "http://www.cafe.example/leeds",
    menu: "https://cafe.example/food.pdf",
  }));
  assert.deepEqual(check(moved), []);
});

test("stops when more than 5% are places that weren't there before", () => {
  const list = (count: number) => [
    ...before.slice(count),
    ...before.slice(0, count).map(() => clean()),
  ];
  // Those that went are a problem of their own.
  assert.deepEqual(check(list(50), drop), []);
  assert.match(check(list(51), drop).join(), /^51 of 1000 places weren't in the last list/);
  assert.deepEqual(check(list(51), { drop: true, changes: true }), []);
});

test("another site under a new ID isn't let through by accepting a drop", () => {
  const website = "https://other.example/";
  const renumbered = changed(995, (place) => ({ ...place, id: clean().id, website }));
  assert.match(check(renumbered, drop).join(), /^995 of 1000 places weren't in the last list/);
  const more = [...before, ...Array.from({ length: 3000 }, () => clean({ website }))];
  const found = check(more);
  assert.equal(found.length, 1);
  assert.match(found[0]!, /^3000 of 4000 places weren't in the last list/);
  assert.deepEqual(check(more, drop), found);
  assert.deepEqual(check(more, changes), []);
});

test("an entry that was replaced last time and is back is compared with its place", () => {
  const old = before.map(() => ({ id: clean().id, longitude: -2.2375, latitude: 53.481 }));
  const last = before.map((place, index) => ({ ...place, replaces: [old[index]!] }));
  const back = before.map((place, index) => ({ ...place, id: old[index]!.id }));
  assert.deepEqual(check(back, drop, [], last), []);
  const moved = back.map((place) => ({ ...place, website: "https://other.example/" }));
  assert.match(check(moved, drop, [], last).join(), /^1000 of 1000 places with links lead/);
});

test("a well-known place must be there or be replaced, whatever was accepted", () => {
  const [gone, joined, there] = [clean(), clean(), before[0]!];
  const list = before.with(1, {
    ...before[1]!,
    replaces: [{ id: joined.id, longitude: -2.2375, latitude: 53.481 }],
  });
  const wellKnown = [gone.id, joined.id, there.id];
  const all = { drop: true, changes: true };
  const found = check(list, all, wellKnown);
  assert.deepEqual(found, [`1 of 3 well-known places are missing, such as ${gone.id}.`]);
  assert.deepEqual(listProblems(list, undefined, wellKnown, all), found);
  assert.deepEqual(check(list, all, [joined.id, there.id]), []);
});

test("the first list always needs a yes", () => {
  const first = ["This is the first clean list of the UK."];
  assert.deepEqual(listProblems(before, undefined, [], none), first);
  assert.deepEqual(listProblems(before, undefined, [], changes), first);
  assert.deepEqual(listProblems(before, undefined, [], drop), []);
});

test("reads the IDs of well-known places, and refuses what isn't one", async () => {
  const { id } = clean();
  assert.deepEqual(readWellKnown(JSON.stringify({ [id]: "Test Café" })), [id]);
  for (const text of ["not JSON", "[]", "{}", '{"cafe-1":"Test Café"}', "null"]) {
    assert.throws(() => readWellKnown(text), /well-known/, text);
  }
  const address = new URL("../../place-cleaner/test/well-known.json", import.meta.url);
  assert.ok(readWellKnown(await readFile(address, "utf8")).length > 100);
});
