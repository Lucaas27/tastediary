import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { applyCorrections, readCorrections } from "../src/corrections.ts";
import { clean } from "./fixtures.ts";

// Made-up IDs, shaped as Overture's are.
const id = "00000000-0000-4000-9000-000000000001";
const old = { id, longitude: -2.2375, latitude: 53.481 };
const older = { ...old, id: "00000000-0000-4000-9000-000000000002" };

const corrections = (file: Record<string, unknown>) => readCorrections(JSON.stringify(file));
const file = (correction: unknown, key = id) => JSON.stringify({ [key]: correction });

test("removed takes the place away, and leaves the others", () => {
  const [one, two] = [clean(), clean()];
  const changed = applyCorrections(
    [one, two],
    corrections({ [one.id]: { answer: "removed", why: "asked" } }),
  );
  assert.deepEqual(changed, { places: [two], unused: 0 });
});

test("removed on a replaced ID removes the place that replaced it", () => {
  const place = clean({ replaces: [older, old] });
  const removed = { [id]: { answer: "removed", why: "asked" } };
  assert.deepEqual(applyCorrections([place], corrections(removed)).places, []);
  // Also when we said something else of another old ID, or of the place itself.
  for (const other of [older.id, place.id]) {
    const both = { ...removed, [other]: { name: "Other Café", why: "renamed" } };
    assert.deepEqual(applyCorrections([place], corrections(both)), { places: [], unused: 0 });
  }
  const shown = { ...removed, [older.id]: { answer: "shown", why: "open" } };
  assert.deepEqual(applyCorrections([place], corrections(shown)).places, []);
});

test("what we say of the place's own ID goes first", () => {
  const place = clean({ replaces: [old] });
  const { places } = applyCorrections(
    [place],
    corrections({
      [place.id]: { answer: "shown", name: "Own Name", why: "open again" },
      [id]: { answer: "removed", name: "Old Name", website: null, why: "shut" },
    }),
  );
  assert.deepEqual(places, [{ ...place, name: "Own Name", reason: "by-hand" }]);
});

test("shown is at least 0.5, search only is 0.4, and both get the reason by-hand", () => {
  const unsure = clean({ answer: "search", reason: "maybe-closed", sure: 0.4 });
  const sure = clean({ sure: 0.93 });
  const hidden = clean({ sure: 0.93 });
  const { places } = applyCorrections(
    [unsure, sure, hidden],
    corrections({
      [unsure.id]: { answer: "shown", why: "seen open" },
      [sure.id]: { answer: "shown", why: "seen open" },
      [hidden.id]: { answer: "search", why: "unsure" },
    }),
  );
  assert.deepEqual(
    places.map(({ answer, reason, sure: how }) => [answer, reason, how]),
    [
      ["shown", "by-hand", 0.5],
      ["shown", "by-hand", 0.93],
      ["search", "by-hand", 0.4],
    ],
  );
});

test("a name or website given for an old ID counts for the new place, and null takes a link away", () => {
  const place = clean({
    website: "https://cafe.example/",
    menu: "https://cafe.example/menu",
    replaces: [old],
  });
  const before = structuredClone(place);
  const { places } = applyCorrections(
    [place],
    corrections({
      [id]: { name: " New Name ", website: "https://new.example", menu: null, why: "moved" },
    }),
  );
  const { menu: _, ...rest } = place;
  assert.deepEqual(places, [{ ...rest, name: "New Name", website: "https://new.example/" }]);
  // The list itself stays as it was, because checks compare it without our corrections.
  assert.deepEqual(place, before);
});

test("a correction of a place that isn't in the list changes nothing and is counted", () => {
  const place = clean({ replaces: [old] });
  const changed = applyCorrections(
    [place],
    corrections({
      [older.id]: { answer: "shown", why: "seen open" },
      [id]: { name: "Test Café", why: "checked" },
    }),
  );
  assert.deepEqual(changed, { places: [place], unused: 1 });
});

test("reads corrections, with links tidied", () => {
  const text = file({ website: "https://cafe.example?utm_source=x", menu: null, why: "moved" });
  const read = { website: "https://cafe.example/", menu: null, why: "moved" };
  assert.deepEqual(readCorrections(text), new Map([[id, read]]));
});

test("refuses an unknown field or answer, a missing why, and a website that isn't one", () => {
  const wrong: [correction: unknown, error: RegExp][] = [
    [{ answer: "shown" }, /"why"/],
    [{ answer: "shown", why: " " }, /"why"/],
    [{ answer: "shown", why: "x", who: "y" }, /"who"/],
    [{ constructor: "y", why: "x" }, /"constructor"/],
    [{ answer: "hidden", why: "x" }, /"answer"/],
    [{ name: "", why: "x" }, /"name"/],
    [{ name: null, why: "x" }, /"name"/],
    [{ website: "javascript:alert(1)", why: "x" }, /"website"/],
    [{ website: "https://m.facebook.com/cafe", why: "x" }, /"website"/],
    [{ website: "https://www.instagram.com/cafe", why: "x" }, /"website"/],
    [{ menu: 5, why: "x" }, /"menu"/],
    [{ name: "\u200b", why: "x" }, /"name"/],
    // Node itself stops at these, inside `webAddress`, and nothing can catch that.
    [{ website: "https://a.example.\u00e9xn--caf-dma/", why: "x" }, /"website"/],
    [{ menu: "https://a.example.%C3%A9xn--caf-dma/", why: "x" }, /"menu"/],
    ["remove", /an object/],
    [null, /an object/],
    [[], /an object/],
  ];
  for (const [correction, error] of wrong) {
    assert.throws(() => readCorrections(file(correction)), error, JSON.stringify(correction));
    assert.throws(() => readCorrections(file(correction)), new RegExp(id));
  }
});

test("refuses a wrong ID, and a file that isn't an object", () => {
  assert.throws(() => readCorrections(file({ why: "x" }, "cafe-1")), /cafe-1/);
  assert.throws(
    () => readCorrections(file({ why: "x" }, id.replace("4000", "4ABC"))),
    /isn't an ID/,
  );
  for (const text of ["[]", "null", "not JSON"]) assert.throws(() => readCorrections(text));
});

test("refuses an ID twice", () => {
  const one = `"${id}": { "why": "x" }`;
  assert.throws(() => readCorrections(`{ ${one}, ${one} }`), new RegExp(`${id}.*twice`));
  // The same ID written another way.
  const escaped = one.replace("0", "\\u0030");
  assert.throws(() => readCorrections(`{ ${one}, ${escaped} }`), /twice/);
  // What only looks like it, inside a text, is fine.
  readCorrections(JSON.stringify({ [id]: { why: `{"${older.id}": 1}` }, [older.id]: { why: id } }));
});

test("the real file can be read", async () => {
  const address = new URL("../../place-cleaner/corrections.json", import.meta.url);
  readCorrections(await readFile(address, "utf8"));
});
