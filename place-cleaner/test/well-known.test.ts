import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { clean } from "../src/clean.ts";
import { countries } from "../src/countries.ts";
import { found, writeParquet } from "./fixtures.ts";

const top = await mkdtemp(join(tmpdir(), "well-known-"));
after(() => rm(top, { recursive: true }));

test("a changed list of well-known places is checked, also after a finished run", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const source = join(top, "places.parquet");
  await writeParquet(source, [found({ id })]);
  const run = (wellKnown: Record<string, string>) =>
    clean({
      country: { ...countries.GB!, fewest: 1, hasRegister: false },
      release: "2026-12-16.0",
      out: top,
      isFirst: true,
      corrections: "{}",
      wellKnown: JSON.stringify(wellKnown),
      source,
      log: () => {},
    });
  assert.equal((await run({ [id]: "Test Café" }))?.places, 1);
  // The same release again, with everything saved. The hand over still has to happen anew.
  await assert.rejects(run({ gone: "Gone Grill" }), /Gone Grill \(gone\)/);
});
