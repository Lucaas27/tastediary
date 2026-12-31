import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { gunzipSync } from "node:zlib";
import { count, problems, toListed, writeList, type Listed } from "../src/clean-list.ts";
import { countries } from "../src/countries.ts";
import type { Remembered } from "../src/memory.ts";
import type { Answer, Cleaned } from "../src/types.ts";
import { tidied } from "./fixtures.ts";

const country = { ...countries.GB!, fewest: 100 };
const later = { isFirst: false, accept: false };

const cleaned = (
  id: string,
  answer: Answer = "shown",
  changes: Partial<Cleaned> = {},
): Cleaned => ({
  ...tidied({ id }),
  answer,
  reason: answer === "shown" ? "fine" : "low-score",
  sure: answer === "shown" ? 0.9 : 0.4,
  replaces: [],
  ...changes,
});

/** 1,000 places: 900 shown and 100 search only. */
const month = () =>
  Array.from({ length: 1000 }, (_, n) =>
    toListed(cleaned(`place-${n}`, n < 900 ? "shown" : "search")),
  );

const rememberedOf = (list: Listed[]) =>
  new Map(
    list.map(({ id, answer, reason, replaces = [] }): [string, Remembered] => [
      id,
      {
        ...{ id, answer, reason, replaces, wasInRegister: false, missing: 0 },
        ...{ firstRelease: "2026-11-18.0", lastRelease: "2026-11-18.0", place: tidied({ id }) },
      },
    ]),
  );
const before = rememberedOf(month());

const old = (id: string) => ({ id, longitude: -2.2374, latitude: 53.4809 });
/** The first `many` places each replace a place of their own. */
const joining = (many: number) =>
  month().map((place, n) => (n < many ? { ...place, replaces: [old(`old-${n}`)] } : place));

/** It stops the run, but not the first one, nor one that somebody accepted. */
function stopsUnlessAccepted(list: Listed[], says: RegExp) {
  const found = problems(list, before, country, later);
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0]!, says);
  assert.deepEqual(problems(list, before, country, { isFirst: true, accept: false }), []);
  assert.deepEqual(problems(list, before, country, { isFirst: false, accept: true }), []);
}

/** It stops every run. */
function alwaysStops(list: Listed[], says: RegExp) {
  for (const options of [later, { isFirst: true, accept: true }]) {
    const found = problems(list, before, country, options);
    assert.equal(found.length, 1, found.join("\n"));
    assert.match(found[0]!, says);
  }
}

test("a month like the last one is fine", () => {
  assert.deepEqual(problems(month(), before, country, later), []);
});

test("stops when more than 3% of the shown places are gone", () => {
  assert.deepEqual(problems(month().slice(27), before, country, later), []);
  stopsUnlessAccepted(month().slice(28), /^28 of 900 shown places are gone \(3\.1%\)/);
});

test("a shown place that became part of another isn't gone", () => {
  const list = month().slice(28);
  // Known joins, so that only the first check could speak.
  const joined = new Map(before);
  joined.set("place-999", {
    ...before.get("place-999")!,
    replaces: Array.from({ length: 28 }, (_, n) => old(`place-${n}`)),
  });
  list[0] = { ...list[0]!, replaces: joined.get("place-999")!.replaces };
  assert.deepEqual(problems(list, joined, country, later), []);
});

test("stops when more than 5% changed between shown and search only", () => {
  const changed = (many: number) =>
    month().map((place, n): Listed => (n < many ? { ...place, answer: "search" } : place));
  assert.deepEqual(problems(changed(50), before, country, later), []);
  stopsUnlessAccepted(changed(51), /^51 of 1000 places changed between shown and search only/);
});

test("stops when more than 1% were joined", () => {
  assert.deepEqual(problems(joining(10), before, country, later), []);
  stopsUnlessAccepted(joining(11), /^11 of 1000 places were joined/);
});

test("doubles that were joined in an earlier month don't count again", () => {
  const list = joining(500);
  assert.deepEqual(problems(list, rememberedOf(list), country, later), []);
});

test("stops when a replaced place is still a place", () => {
  const list = month();
  list[0] = { ...list[0]!, replaces: [old("place-1")] };
  alwaysStops(list, /^1 replaced places are still places, such as place-1/);
});

test("stops when a place is replaced twice", () => {
  const list = month();
  list[0] = { ...list[0]!, replaces: [old("old")] };
  list[1] = { ...list[1]!, replaces: [old("old")] };
  alwaysStops(list, /^1 places are replaced twice/);
});

test("stops when a place is there twice", () => {
  alwaysStops([...month(), month()[0]!], /^1 places appear twice/);
});

test("stops with fewer places than the country should have", () => {
  const found = problems(month(), before, { ...country, fewest: 1001 }, later);
  assert.deepEqual(found, ["Only 1000 places. Expected at least 1001."]);
});

test("stops for a place outside the country", () => {
  const list = month();
  list[0] = { ...list[0]!, longitude: 2.35 };
  alwaysStops(list, /^1 places are outside United Kingdom, such as place-0/);
  list[0] = { ...list[0]!, longitude: Number.NaN };
  alwaysStops(list, /^1 places are outside/);
});

test("stops when a well-known place is missing, also in a first or accepted run", () => {
  const wellKnown = { "place-1": "Test Bakery", old: "Test Diner" };
  const list = month();
  list[0] = { ...list[0]!, replaces: [old("old")] };
  for (const options of [later, { isFirst: true, accept: true }]) {
    // Shown, search only and replaced all count as there.
    assert.deepEqual(problems(list, before, country, { ...options, wellKnown }), []);
    assert.deepEqual(
      problems(list, before, country, {
        ...options,
        wellKnown: { ...wellKnown, "place-950": "Test Café", gone: "Gone Grill" },
      }),
      [
        "1 well-known places are missing: Gone Grill (gone). Look each one up. If it has closed, " +
          "which may be why Overture or the rules took it away, swap it for another in well-known.json.",
      ],
    );
  }
});

test("a line has only what the publisher needs", () => {
  const place = cleaned("a", "shown", { food: "pizza", menu: "https://cafe.example/menu" });
  assert.deepEqual(toListed(place), {
    ...{ id: "a", name: "Test Café", kind: "Coffee", food: "pizza" },
    ...{ address: "1 Example Street, Manchester M1 1AA", longitude: -2.2374, latitude: 53.4809 },
    ...{ website: "https://cafe.example", menu: "https://cafe.example/menu" },
    ...{ answer: "shown", reason: "fine", sure: 0.9 },
  });
});

test("counts every answer and reason, also those of nobody", () => {
  const { answers, reasons } = count([cleaned("a"), cleaned("b"), cleaned("c", "search")]);
  assert.deepEqual(answers, { shown: 2, search: 1, removed: 0 });
  assert.deepEqual([reasons.fine, reasons["low-score"], reasons["by-hand"]], [2, 1, 0]);
});

const folder = await mkdtemp(join(tmpdir(), "clean-list-"));
after(() => rm(folder, { recursive: true }));

test("writes one line for each place", async () => {
  const path = join(folder, "list.ndjson.gz");
  const list = month().slice(0, 2);
  await writeList(path, list);
  const text = gunzipSync(await readFile(path)).toString();
  assert.equal(text, list.map((place) => `${JSON.stringify(place)}\n`).join(""));
  assert.deepEqual(await readdir(folder), ["list.ndjson.gz"]);
});
