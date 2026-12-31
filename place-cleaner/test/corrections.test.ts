import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { correct, readCorrections } from "../src/corrections.ts";
import type { Cleaned } from "../src/types.ts";
import { tidied } from "./fixtures.ts";

// A made-up ID, shaped as Overture's are.
const id = "00000000-0000-4000-8000-000000000001";

const cleaned = (changes: Partial<Cleaned> = {}): Cleaned => ({
  ...tidied(),
  answer: "removed",
  reason: "not-food",
  sure: 0,
  menu: "https://cafe.example/menu",
  replaces: [],
  ...changes,
});

const file = (correction: unknown, key = id) => JSON.stringify({ [key]: correction });

test("a correction wins over every rule, and says by-hand", () => {
  const show = correct(cleaned(), { answer: "shown", why: "Seen open" });
  assert.deepEqual([show.answer, show.reason, show.sure], ["shown", "by-hand", 0.5]);
  const sure = correct(cleaned({ answer: "shown", sure: 0.9 }), { answer: "shown", why: "Open" });
  assert.equal(sure.sure, 0.9);
  const search = correct(cleaned(), { answer: "search", why: "Unsure" });
  assert.deepEqual([search.answer, search.reason, search.sure], ["search", "by-hand", 0.4]);
  const gone = correct(cleaned({ answer: "shown", sure: 0.9 }), { answer: "removed", why: "Shut" });
  assert.deepEqual([gone.answer, gone.reason, gone.sure], ["removed", "by-hand", 0]);
});

test("a new name or link leaves the answer and its reason", () => {
  const place = cleaned();
  const changed = correct(place, {
    name: "Other Café",
    website: "https://other.example/",
    menu: "https://other.example/menu",
    why: "Moved",
  });
  assert.deepEqual(changed, {
    ...place,
    name: "Other Café",
    website: "https://other.example/",
    menu: "https://other.example/menu",
  });
});

test("null takes a link away", () => {
  const changed = correct(cleaned(), { website: null, menu: null, why: "Asked" });
  assert.ok(!("website" in changed));
  assert.ok(!("menu" in changed));
});

test("no correction leaves the place as it is", () => {
  const place = cleaned();
  assert.equal(correct(place), place);
});

test("reads corrections, with links tidied", () => {
  const read = readCorrections(
    file({ website: "https://other.example/?utm_source=x", menu: null, why: "Moved" }),
  );
  assert.deepEqual(
    read,
    new Map([[id, { website: "https://other.example/", menu: null, why: "Moved" }]]),
  );
});

test("refuses a correction without why, with an unknown field or with an unknown answer", () => {
  const wrong: unknown[] = [
    { answer: "shown" },
    { answer: "shown", why: " " },
    { answer: "shown", why: "x", who: "y" },
    { answer: "hidden", why: "x" },
    { name: "", why: "x" },
    { name: null, why: "x" },
    { website: "javascript:alert(1)", why: "x" },
    { menu: 5, why: "x" },
    "remove",
    null,
    [],
  ];
  for (const correction of wrong) {
    assert.throws(() => readCorrections(file(correction)), new RegExp(id), `${correction}`);
  }
});

test("refuses an ID that isn't Overture's, and a file that isn't an object", () => {
  assert.throws(() => readCorrections(file({ why: "x" }, "cafe-1")), /cafe-1/);
  for (const text of ["[]", "null", "not JSON"]) assert.throws(() => readCorrections(text));
});

test("refuses an ID that is there twice", () => {
  const one = `"${id}": { "why": "x" }`;
  assert.throws(() => readCorrections(`{ ${one}, ${one} }`), new RegExp(`${id}.*twice`));
  // The same ID written another way.
  const escaped = one.replace("0", "\\u0030");
  assert.throws(() => readCorrections(`{ ${one}, ${escaped} }`), /twice/);
  // What only looks like it, inside a text, is fine.
  const other = id.replace(/1$/, "2");
  readCorrections(JSON.stringify({ [id]: { why: `{"${other}": 1}` }, [other]: { why: id } }));
});

test("refuses Instagram and Facebook as a website", () => {
  for (const website of [
    "https://www.instagram.com/cafe",
    "https://facebook.com/cafe",
    "https://m.facebook.com/cafe",
    "https://fb.me/cafe",
  ]) {
    assert.throws(
      () => readCorrections(file({ website, why: "x" })),
      new RegExp(`${id}.*Instagram or Facebook`),
    );
  }
});

test("the file of corrections reads", async () => {
  readCorrections(await readFile(new URL("../corrections.json", import.meta.url), "utf8"));
});

test("refuses a name that nobody would see, and an address that isn't plain", () => {
  const read = (fields: object) =>
    readCorrections(
      JSON.stringify({ "00000000-0000-4000-8000-000000000001": { ...fields, why: "A test" } }),
    );
  for (const name of ["\u200b\u200d", "Test\u0007Caf\u00e9", "a".repeat(501)]) {
    assert.throws(() => read({ name }), /"name" can't be/);
  }
  for (const website of [
    "https://caf\u00e9.example/",
    "https://a.example.%C3%A9xn--caf-dma/",
    "https://cafe.example/a page",
  ]) {
    assert.throws(() => read({ website }), /"website" can't be/);
    assert.throws(() => read({ menu: website }), /"menu" can't be/);
  }
});
