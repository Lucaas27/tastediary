import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { openMemory, settle, type Remembered } from "../src/memory.ts";
import type { Answer, Decision, Reason } from "../src/types.ts";
import { tidied } from "./fixtures.ts";

const folder = await mkdtemp(join(tmpdir(), "memory-"));
after(() => rm(folder, { recursive: true, force: true }));

let files = 0;
const newFile = () => join(folder, `${++files}.sqlite`);

const [june, july, august] = ["2026-06-17.0", "2026-07-15.0", "2026-08-19.0"];

const remembered = (changes: Partial<Remembered> = {}): Remembered => {
  const place = changes.place ?? tidied();
  return {
    id: place.id,
    answer: "shown",
    reason: "fine",
    wasInRegister: false,
    missing: 0,
    firstRelease: june!,
    lastRelease: june!,
    place,
    replaces: [],
    ...changes,
  };
};

const said = (answer: Answer, reason: Reason, sure = 0.4): Decision => ({ answer, reason, sure });
const shown = remembered({ answer: "shown", reason: "good-evidence" });
const worse = said("search", "low-score");

/** What the memory holds after a run that settled so. */
const kept = (
  before: Remembered,
  { decision, waiting }: ReturnType<typeof settle>,
): Remembered => ({ ...before, answer: decision.answer, reason: decision.reason, waiting });

test("a worse answer waits for a second release", () => {
  assert.deepEqual(settle(worse, shown, july!, false), {
    decision: said("shown", "good-evidence", 0.9),
    waiting: { answer: "search", reason: "low-score", release: july },
  });
});

test("a place that waits keeps the score of its old reason", () => {
  const fine = remembered({ answer: "shown", reason: "fine" });
  assert.equal(settle(worse, fine, july!, false).decision.sure, 0.5);
  assert.equal(settle(worse, shown, july!, false).decision.sure, 0.9);
});

test("while it waits, search only stays search only", () => {
  const before = remembered({ answer: "search", reason: "maybe-closed" });
  const { decision } = settle(said("removed", "not-food", 0), before, july!, false);
  assert.deepEqual(decision, said("search", "maybe-closed", 0.4));
});

test("a place that waits keeps the score that it has now if that is higher", () => {
  const { decision } = settle(said("search", "maybe-home", 0.95), shown, july!, false);
  assert.equal(decision.sure, 0.95);
});

test("the same release twice counts once", () => {
  const first = settle(worse, shown, july!, false);
  const again = settle(worse, kept(shown, first), july!, false);
  assert.deepEqual(again, first);
  // And the run before the save gives the same too.
  assert.deepEqual(settle(worse, shown, july!, false), first);
});

test("a second release with the same reason makes it so", () => {
  const first = settle(worse, shown, july!, false);
  const second = settle(worse, kept(shown, first), august!, false);
  assert.deepEqual(second, { decision: worse });
  // Running that release again changes nothing.
  assert.deepEqual(settle(worse, kept(shown, second), august!, false), second);
});

test("another reason starts the wait again", () => {
  const first = settle(worse, shown, july!, false);
  const second = settle(said("search", "maybe-closed"), kept(shown, first), august!, false);
  assert.equal(second.decision.answer, "shown");
  assert.deepEqual(second.waiting, { answer: "search", reason: "maybe-closed", release: august });
});

test("a wait for search only never confirms removed", () => {
  const first = settle(said("search", "not-food"), shown, july!, false);
  const gone = said("removed", "not-food", 0);
  const second = settle(gone, kept(shown, first), august!, false);
  // Search only was said twice, removed only once.
  assert.deepEqual(second, {
    decision: said("search", "not-food", 0.4),
    waiting: { answer: "removed", reason: "not-food", release: august },
  });
  assert.deepEqual(settle(gone, kept(shown, second), august!, false), second);
  const third = settle(gone, kept(shown, second), "2026-09-16.0", false);
  assert.deepEqual(third, { decision: gone });
});

test("a wait for removed confirms search only", () => {
  const first = settle(said("removed", "not-food", 0), shown, july!, false);
  const search = said("search", "not-food");
  assert.deepEqual(settle(search, kept(shown, first), august!, false), { decision: search });
});

test("proof doesn't wait", () => {
  for (const reason of ["overture-closed", "website-closed", "by-hand"] as const) {
    const now = said("removed", reason, 0);
    assert.deepEqual(settle(now, shown, july!, false), { decision: now });
  }
});

test("a possible home goes at once, and a doubt about one waits", () => {
  const home = said("removed", "maybe-home", 0);
  assert.deepEqual(settle(home, shown, july!, false), { decision: home });
  const doubt = settle(said("search", "maybe-home", 0.4), shown, july!, false);
  assert.equal(doubt.decision.answer, "shown");
  assert.equal(doubt.waiting?.reason, "maybe-home");
});

test("gone from Overture doesn't wait twice", () => {
  const now = said("search", "gone-from-overture");
  assert.deepEqual(settle(now, shown, july!, false), { decision: now });
});

test("lost from the register is gone after its second release", () => {
  const now = said("removed", "left-register", 0);
  const first = settle(now, shown, july!, false);
  assert.equal(first.decision.answer, "shown");
  assert.deepEqual(settle(now, kept(shown, first), august!, false), { decision: now });
});

test("a better answer comes at once, and nothing waits any more", () => {
  const before = remembered({
    answer: "search",
    reason: "low-score",
    waiting: { answer: "removed", reason: "not-food", release: june! },
  });
  const better = said("shown", "fine", 0.7);
  assert.deepEqual(settle(better, before, july!, false), { decision: better });
  const same = said("search", "maybe-closed");
  assert.deepEqual(settle(same, before, july!, false), { decision: same });
});

test("a new place and the first run don't wait", () => {
  assert.deepEqual(settle(worse, undefined, july!, false), { decision: worse });
  assert.deepEqual(settle(worse, shown, july!, true), { decision: worse });
});

test("reads back what it saved, after closing", () => {
  const file = newFile();
  const full = remembered({
    waiting: { answer: "search", reason: "low-score", release: june! },
    wasInRegister: true,
    wasHome: true,
    wasPremises: true,
    registerId: "made-up-entry",
    registerSaid: "public",
    wasReplaced: true,
    council: "Manchester",
    replaces: [{ id: "old", longitude: -2, latitude: 53 }],
  });
  const memory = openMemory(file);
  assert.equal(memory.lastRelease("gb"), undefined);
  memory.save("gb", june!, [full]);
  memory.close();

  const reopened = openMemory(file);
  assert.deepEqual(reopened.all("gb"), new Map([[full.id, full]]));
  assert.equal(reopened.lastRelease("gb"), june);
  reopened.close();
});

test("a place that Overture left out once stays as it was", () => {
  const memory = openMemory(newFile());
  const before = remembered({ reason: "good-evidence" });
  memory.save("gb", june!, [before]);

  const found = memory.all("gb").get(before.id)!;
  memory.save("gb", july!, [{ ...found, missing: found.missing + 1, lastRelease: july! }]);

  const now = memory.all("gb").get(before.id)!;
  assert.equal(now.missing, 1);
  assert.deepEqual(now.place, before.place);
  const same = said("shown", "good-evidence", 0.9);
  assert.deepEqual(settle(same, now, august!, false), { decision: same });
  memory.close();
});

test("saving one country leaves the other as it was", () => {
  const memory = openMemory(newFile());
  const british = remembered();
  const swedish = remembered();
  memory.save("gb", june!, [british]);
  memory.save("se", june!, [swedish]);
  const next = remembered();
  memory.save("gb", july!, [next]);

  assert.deepEqual([...memory.all("gb").keys()], [next.id]);
  assert.deepEqual(memory.all("se"), new Map([[swedish.id, swedish]]));
  assert.equal(memory.lastRelease("gb"), july);
  assert.equal(memory.lastRelease("se"), june);
  memory.close();
});

test("a save that fails halfway changes nothing", () => {
  const memory = openMemory(newFile());
  const before = remembered();
  memory.save("gb", june!, [before]);
  const twice = remembered();

  assert.throws(() => memory.save("gb", july!, [twice, twice]));

  assert.deepEqual(memory.all("gb"), new Map([[before.id, before]]));
  assert.equal(memory.lastRelease("gb"), june);
  // And the next save works.
  memory.save("gb", july!, [twice]);
  assert.deepEqual([...memory.all("gb").keys()], [twice.id]);
  memory.close();
});

test("gives the IDs alone, and a fingerprint that changes with what is saved", () => {
  const memory = openMemory(newFile());
  const [a, b] = [tidied({ id: "a" }), tidied({ id: "b" })].map((place) => remembered({ place }));
  const states = [memory.fingerprint("GB")];
  memory.save("GB", june!, [a!, b!]);
  states.push(memory.fingerprint("GB"));
  memory.save("GB", july!, [b!]);
  states.push(memory.fingerprint("GB"));
  memory.save("GB", july!, [a!, { ...b!, missing: 1 }]);
  states.push(memory.fingerprint("GB"));
  assert.equal(new Set(states).size, 4);
  // Another country's month is none of its business.
  memory.save("SE", july!, [a!]);
  assert.equal(memory.fingerprint("GB"), states.at(-1));
  assert.deepEqual(memory.ids("GB"), new Set(["a", "b"]));
  memory.close();
});

test("gives what it knew before a release, however often that is saved", () => {
  const memory = openMemory(newFile());
  const [a, b, c] = ["a", "b", "c"].map((id) => remembered({ place: tidied({ id }) }));
  const known = (release?: string) => [...memory.all("GB", release).keys()];

  // Nothing came before the first one.
  const empty = memory.fingerprint("GB", june);
  for (const places of [[a!], [a!, b!]]) {
    memory.save("GB", june!, places);
    assert.deepEqual(known(june), []);
    assert.equal(memory.ids("GB", june).size, 0);
    assert.equal(memory.fingerprint("GB", june), empty);
  }

  const before = memory.fingerprint("GB", july);
  assert.deepEqual(known(july), ["a", "b"]);
  for (const places of [[b!, c!], [c!]]) {
    memory.save("GB", july!, places);
    assert.deepEqual(known(july), ["a", "b"]);
    assert.deepEqual(memory.ids("GB", july), new Set(["a", "b"]));
    assert.equal(memory.fingerprint("GB", july), before);
  }
  assert.deepEqual(known(), ["c"]);
  assert.deepEqual(known(august), ["c"]);
  // Another country has its own.
  memory.save("SE", july!, [a!]);
  assert.deepEqual([...memory.all("SE", july).keys()], []);
  assert.deepEqual(known(july), ["a", "b"]);
  memory.close();
});

test("a save that fails leaves what it knew before a release as it was too", () => {
  const memory = openMemory(newFile());
  const [a, b, twice] = ["a", "b", "c"].map((id) => remembered({ place: tidied({ id }) }));
  memory.save("GB", june!, [a!]);
  memory.save("GB", july!, [b!]);
  assert.throws(() => memory.save("GB", august!, [twice!, twice!]));
  assert.deepEqual([...memory.all("GB", july).keys()], ["a"]);
  assert.deepEqual([...memory.all("GB").keys()], ["b"]);
  memory.close();
});
