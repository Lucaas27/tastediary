import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { isLetIn } from "./decide.ts";
import type { Tidied } from "./types.ts";

// Random places to look up by hand, to see how good the rules are.

/** Each group starts where the one before it ended. `below` is the first score that is no longer in it. */
export type Size = { below: number; score: number };

/** The same seed gives the same places, in whatever order they come in. */
export function sample(places: Tidied[], seed: number, sizes: Size[]): Tidied[] {
  const order = new Map(places.map(({ id }) => [id, hashOf(`${seed}:${id}`)]));
  const mixed = places.toSorted((a, b) => (order.get(a.id)! < order.get(b.id)! ? -1 : 1));
  return sizes.flatMap(({ below, score }, group) => {
    const from = sizes[group - 1]?.below ?? -Infinity;
    return mixed
      .filter(({ confidence }) => confidence >= from && confidence < below)
      .slice(0, score);
  });
}

const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

/** Whether the list that phones have today holds it. */
export const inTodaysList = (place: Tidied) =>
  place.confidence >= 0.5 && place.status !== "permanently_closed" && isLetIn(place);

/** 200 for each third of the scores. */
const baseline: Size[] = [
  { below: 0.6, score: 200 },
  { below: 0.8, score: 200 },
  { below: Infinity, score: 200 },
];

/** Only "\n" ends a line, as in `stages.ts`. */
const rowsOf = async (path: string) =>
  gunzipSync(await readFile(path))
    .toString()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Tidied);

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    options: { from: { type: "string" }, seed: { type: "string", default: "20261231" } },
    allowPositionals: true,
  });
  if (positionals[0] !== "baseline" || !values.from) {
    throw new Error("usage: sample.ts baseline --from <tidied.ndjson.gz> [--seed 20261231]");
  }
  const places = (await rowsOf(values.from)).filter(inTodaysList);
  for (const place of sample(places, Number(values.seed), baseline)) {
    process.stdout.write(`${JSON.stringify(place)}\n`);
  }
}
