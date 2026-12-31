import { createHash, randomInt } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createGunzip } from "node:zlib";
import type { Decided } from "./answers.ts";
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

/** For each third of the scores. */
const baseline = (count: number): Size[] =>
  [0.6, 0.8, Infinity].map((below) => ({ below, score: count }));

/** Not our rules: Overture's own closures, entries that were joined, and what somebody did by hand. */
const notOurs = new Set(["overture-closed", "double", "by-hand"]);

/** Random places from the decide stage's rows: those that our rules removed, or those that are shown. */
export function pickDecided(
  rows: Iterable<Decided>,
  what: "removed" | "shown",
  seed: number,
  count: number,
) {
  const chosen = new Map<string, Tidied & { answer: string; reason: string }>();
  for (const { remember, decision } of rows) {
    if (decision?.answer !== what || (what === "removed" && notOurs.has(decision.reason))) continue;
    const { answer, reason } = decision;
    chosen.set(remember.id, { ...remember.place, answer, reason });
  }
  return sample([...chosen.values()], seed, [{ below: Infinity, score: count }]);
}

/** Line by line, because a whole stage is too long for one string. Only "\n" ends one, as in `stages.ts`. */
async function rowsOf<T>(path: string, keep: (row: T) => boolean) {
  const rows: T[] = [];
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of createReadStream(path).pipe(createGunzip())) {
    const lines = (rest + decoder.decode(chunk as Buffer, { stream: true })).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      const row = JSON.parse(line) as T;
      if (keep(row)) rows.push(row);
    }
  }
  return rows;
}

const usage =
  "usage: npm run sample -- baseline|removed|shown [--count N] [--seed N] [--from FILE]\n" +
  "  --count: 200. For baseline that many of each third of the scores.\n" +
  "  --seed: random. It says which one, and the same one gives the same places again.";

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      from: { type: "string" },
      count: { type: "string", default: "200" },
      seed: { type: "string" },
    },
    allowPositionals: true,
  });
  const [what] = positionals;
  const [count, seed] = [
    Number(values.count),
    // Never one that is in the code, or anybody could draw our samples again.
    values.seed === undefined ? randomInt(1_000_000_000) : Number(values.seed),
  ];
  const isKnown = what === "baseline" || what === "removed" || what === "shown";
  if (!isKnown || !Number.isInteger(count) || count < 1 || !Number.isInteger(seed)) {
    throw new Error(usage);
  }
  console.log(`seed ${seed}`);

  const out = fileURLToPath(new URL("../out/", import.meta.url));
  // Without --from, what the last run saved. npm runs this from the project's folder, and says where the
  // person was.
  const from = values.from
    ? resolve(process.env.INIT_CWD ?? process.cwd(), values.from)
    : join(out, "GB", what === "baseline" ? "tidy.ndjson.gz" : "decide.ndjson.gz");
  const chosen =
    what === "baseline"
      ? sample(await rowsOf<Tidied>(from, inTodaysList), seed, baseline(count))
      : pickDecided(
          await rowsOf<Decided>(from, ({ decision }) => decision?.answer === what),
          what,
          seed,
          count,
        );
  const file = join(out, "sample", `${what}-${seed}.ndjson`);
  await mkdir(join(out, "sample"), { recursive: true });
  await writeFile(file, chosen.map((place) => `${JSON.stringify(place)}\n`).join(""));
  console.log(`${chosen.length} places: ${file}`);
}

if (import.meta.main) await main();
