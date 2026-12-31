import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { gzipSync } from "node:zlib";
import { runKey, saved, stage, type Run } from "../src/stages.ts";

let top: string;
before(async () => (top = await mkdtemp(join(tmpdir(), "stages-"))));
after(() => rm(top, { recursive: true }));

let folders = 0;
// A folder of its own, which the first stage has to make.
const newFolder = () => join(top, String(++folders), "GB");

// Each process makes its own Run for the same folder.
const newRun = (folder: string, key = "key"): Run => ({ folder, key });

/** Work that counts how often it ran. */
const counted = <T>(rows: T[]) => {
  const work = Object.assign(
    async () => {
      work.calls++;
      return rows;
    },
    { calls: 0 },
  );
  return work;
};

const rows = [{ id: "a" }, { id: "b" }];
const gz = (folder: string, name: string) => join(folder, `${name}.ndjson.gz`);
const about = async (folder: string, name: string) =>
  JSON.parse(await readFile(join(folder, `${name}.json`), "utf8")) as Record<string, unknown>;

test("uses a saved result with the same key", async () => {
  const folder = newFolder();
  const work = counted(rows);
  assert.deepEqual(await stage(newRun(folder), "collect", work), rows);
  assert.deepEqual(await stage(newRun(folder), "collect", work), rows);
  assert.equal(work.calls, 1);
  const { key, rows: count, seconds } = await about(folder, "collect");
  assert.deepEqual([key, count, typeof seconds], ["key", 2, "number"]);
});

test("does the work again when the key changed", async () => {
  const folder = newFolder();
  const work = counted(rows);
  await stage(newRun(folder), "collect", work);
  await stage(newRun(folder, "another"), "collect", work);
  assert.equal(work.calls, 2);
});

/** A whole run of three stages in one process, and how often each worked so far. */
const three = (folder: string) => {
  const works = [counted(rows), counted(rows), counted(rows)] as const;
  return async (key?: string) => {
    const run = newRun(folder, key);
    await stage(run, "collect", works[0]);
    await stage(run, "tidy", works[1]);
    await stage(run, "evidence", works[2]);
    return works.map((work) => work.calls);
  };
};

test("goes on from saved results when nothing before them changed", async () => {
  const run = three(newFolder());
  await run();
  assert.deepEqual(await run(), [1, 1, 1]);
});

test("does the work again when a stage before it did", async () => {
  const folder = newFolder();
  const run = three(folder);
  await run();
  await rm(gz(folder, "collect"));
  assert.deepEqual(await run(), [2, 2, 2]);
});

test("still does it again when the process died after the stage before", async () => {
  const folder = newFolder();
  const run = three(folder);
  await run();
  await rm(gz(folder, "collect"));
  // This process redoes the first stage and dies.
  await stage(newRun(folder), "collect", counted(rows));
  assert.equal(await saved(newRun(folder), "tidy"), undefined);
  assert.equal(await saved(newRun(folder), "evidence"), undefined);
  assert.deepEqual(await run(), [1, 2, 2]);
});

test("gives a saved stage to a run that does only the next one", async () => {
  const folder = newFolder();
  const run = newRun(folder);
  assert.equal(await saved(run, "collect"), undefined);
  await stage(run, "collect", counted(rows));
  await stage(run, "tidy", counted(rows));

  const only = newRun(folder);
  assert.deepEqual(await saved(only, "tidy"), rows);
  const work = counted(rows);
  await stage(only, "evidence", work);
  assert.equal(await saved(newRun(folder, "another"), "tidy"), undefined);

  // The whole run then takes what was made alone.
  const whole = newRun(folder);
  await stage(whole, "collect", work);
  await stage(whole, "tidy", work);
  await stage(whole, "evidence", work);
  assert.equal(work.calls, 1);
});

test("doesn't go round in circles when one Run does a stage twice", async () => {
  const folder = newFolder();
  const run = newRun(folder);
  const work = counted(rows);
  await stage(run, "collect", work);
  await stage(run, "tidy", work);
  assert.deepEqual(await stage(run, "collect", work), rows);
  assert.equal(await saved(newRun(folder), "tidy"), undefined);
  assert.equal(await saved(newRun(folder), "collect"), undefined);
});

/** Saves a result, damages it, and expects the work to run again. */
const distrusts = async (damage: (folder: string) => Promise<unknown>) => {
  const folder = newFolder();
  const work = counted(rows);
  await stage(newRun(folder), "collect", work);
  await damage(folder);
  assert.equal(await saved(newRun(folder), "collect"), undefined);
  assert.deepEqual(await stage(newRun(folder), "collect", work), rows);
  assert.equal(work.calls, 2);
};

test("doesn't trust a file that was cut off", async () => {
  await distrusts(async (folder) => {
    const whole = await readFile(gz(folder, "collect"));
    await truncate(gz(folder, "collect"), whole.length - 4);
  });
});

test("doesn't trust a file with another number of rows, or half a line", async () => {
  const write = (text: string) => (folder: string) =>
    writeFile(gz(folder, "collect"), gzipSync(text));
  await distrusts(write('{"id":"a"}\n'));
  await distrusts(write('{"id":"a"}\n{"id":"b"}\n{"id":'));
});

test("doesn't trust a result without counts that it can read", async () => {
  await distrusts((folder) => rm(join(folder, "collect.json")));
  await distrusts((folder) => writeFile(join(folder, "collect.json"), '{"key":'));
});

test("leaves nothing that counts when the work throws", async () => {
  const folder = newFolder();
  const failing = () => Promise.reject(new Error("no network"));
  await assert.rejects(stage(newRun(folder), "collect", failing), /no network/);
  assert.equal(await saved(newRun(folder), "collect"), undefined);
  const work = counted(rows);
  await stage(newRun(folder), "collect", work);
  assert.equal(work.calls, 1);
});

test("keeps text in any alphabet as it was", async () => {
  const folder = newFolder();
  // Enough to be read in many pieces, which cut letters in two, and with every kind of line break.
  const many = Array.from({ length: 5000 }, (_, id) => ({ id, name: "Café 寿司 🍜 \u2028 \n" }));
  assert.deepEqual(await stage(newRun(folder), "collect", counted(many)), many);
  assert.deepEqual(await saved(newRun(folder), "collect"), many);
});

test("gives a field without a value as missing, also the first time", async () => {
  const folder = newFolder();
  const work = counted([{ id: "a", food: undefined }]);
  assert.deepStrictEqual(await stage(newRun(folder), "collect", work), [{ id: "a" }]);
  assert.deepStrictEqual(await stage(newRun(folder), "collect", work), [{ id: "a" }]);
});

test("keeps a result with no rows", async () => {
  const folder = newFolder();
  const work = counted([]);
  await stage(newRun(folder), "collect", work);
  assert.deepEqual(await stage(newRun(folder), "collect", work), []);
  assert.equal(work.calls, 1);
});

test("makes a run's key from everything that changes a result", () => {
  const parts = {
    release: "2026-12-16.0",
    code: "abc",
    corrections: "def",
    country: "GB",
    register: "2026-12-30",
    websites: "2026-12-29",
    options: "all rules",
    memory: "empty",
  };
  assert.match(runKey(parts), /^[0-9a-f]{16}$/);
  const reversed = Object.fromEntries(Object.entries(parts).reverse()) as typeof parts;
  assert.equal(runKey(reversed), runKey(parts));
  for (const name of Object.keys(parts)) {
    assert.notEqual(runKey({ ...parts, [name]: "other" }), runKey(parts), name);
  }
});
