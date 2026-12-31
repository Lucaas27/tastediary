import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Decided } from "../src/answers.ts";
import { inTodaysList, pickDecided, sample } from "../src/sample.ts";
import type { Answer, Reason } from "../src/types.ts";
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

const row = (id: string, answer: Answer, reason: Reason): Decided => ({
  remember: {
    ...{ id, answer, reason, wasInRegister: false, missing: 0, replaces: [] },
    ...{ firstRelease: "2026-12-16.0", lastRelease: "2026-12-16.0", place: tidied({ id }) },
  },
  decision: { answer, reason, sure: 0 },
});
const rows = [
  row("home", "removed", "maybe-home"),
  row("door", "removed", "replaced-at-door"),
  row("closed", "removed", "overture-closed"),
  row("double", "removed", "double"),
  row("by-hand", "removed", "by-hand"),
  row("fine", "shown", "fine"),
  row("good", "shown", "good-evidence"),
  row("quiet", "search", "maybe-closed"),
  // Only kept in the memory.
  { remember: row("kept", "removed", "not-food").remember },
];

test("removed means by our own rules, and shown means shown", () => {
  const picked = (what: "removed" | "shown") => ids(pickDecided(rows, what, 7, 200)).toSorted();
  assert.deepEqual(picked("removed"), ["door", "home"]);
  assert.deepEqual(picked("shown"), ["fine", "good"]);
});

test("decided places are picked by the seed, not by the order", () => {
  const chosen = ids(pickDecided(rows, "shown", 7, 1));
  assert.equal(chosen.length, 1);
  assert.deepEqual(ids(pickDecided(rows.toReversed(), "shown", 7, 1)), chosen);
});

test("the command starts from where you stand, and says its random seed", async () => {
  const command = join(import.meta.dirname, "../src/sample.ts");
  // The file isn't there, so it stops before it writes anything.
  const seedOf = async () => {
    const [said, wrong] = await new Promise<[string, string]>((done) =>
      execFile(
        process.execPath,
        [command, "shown", "--from", "not-there.gz"],
        { env: { ...process.env, INIT_CWD: tmpdir() } },
        (_, stdout, stderr) => done([stdout, stderr]),
      ),
    );
    assert.ok(wrong.includes(join(tmpdir(), "not-there.gz")), wrong);
    return /^seed (\d+)$/m.exec(said)?.[1];
  };
  const seed = await seedOf();
  assert.ok(seed);
  assert.notEqual(await seedOf(), seed);
});
