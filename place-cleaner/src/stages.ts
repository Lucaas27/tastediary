import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";

/**
 * One country's run. Make a new one for each country in each process: `last` is the stage that it went
 * through last, which the next one is built on.
 */
export type Run = { folder: string; key: string; last?: Stamp };

/** Which saved result it is. It gets a new ID each time it is made. */
type Stamp = { name: string; id: string };

/** What `<name>.json` says. `after` is the result that this one was made from. */
type About = {
  key: string;
  rows: number;
  seconds: number;
  id: string;
  after?: Stamp;
  /** More numbers about the rows, for whoever shows them, such as Dagster. */
  counts?: Record<string, number>;
};

type Parts = {
  release: string;
  code: string;
  corrections: string;
  country: string;
  register: string;
  websites: string;
  /** What else changes the results, such as today's rules only. */
  options: string;
  /** What the memory held before the run. */
  memory: string;
};

/** A saved result is used again only while none of these changed. */
export function runKey(parts: Parts) {
  const { release, code, corrections, country, register, websites, options, memory } = parts;
  const all = JSON.stringify([
    ...[release, code, corrections, country],
    ...[register, websites, options, memory],
  ]);
  return createHash("sha256").update(all).digest("hex").slice(0, 16);
}

const rowsFile = (run: Run, name: string) => join(run.folder, `${name}.ndjson.gz`);
const aboutFile = (run: Run, name: string) => join(run.folder, `${name}.json`);

/**
 * What a stage's saved result says of itself, if it has this run's key and so does everything that it was
 * made from, unchanged. So a result stays out of date although the process that redid an earlier one died.
 */
async function aboutSaved(
  run: Run,
  name: string,
  seen = new Set<string>(),
): Promise<About | undefined> {
  // One Run that did a stage twice can leave results made from each other, which don't count.
  if (seen.has(name)) return;
  seen.add(name);
  try {
    const about = JSON.parse(await readFile(aboutFile(run, name), "utf8")) as About;
    if (about.key !== run.key) return;
    if (about.after && (await aboutSaved(run, about.after.name, seen))?.id !== about.after.id)
      return;
    return about;
  } catch {
    return;
  }
}

/** The saved rows, unless the file was cut off or damaged. */
async function read<T>(path: string, count: number): Promise<T[] | undefined> {
  const rows: T[] = [];
  let rest = "";
  try {
    await pipeline(createReadStream(path), createGunzip(), async (chunks) => {
      const decoder = new TextDecoder();
      for await (const chunk of chunks) {
        // Only "\n" ends a line. A name may hold other line breaks, which JSON leaves as they are.
        const lines = (rest + decoder.decode(chunk as Buffer, { stream: true })).split("\n");
        rest = lines.pop()!;
        for (const line of lines) rows.push(JSON.parse(line) as T);
      }
    });
  } catch {
    return;
  }
  return rest === "" && rows.length === count ? rows : undefined;
}

/**
 * A stage's saved result, or nothing if it has none that counts. The run then goes on from it, so this is
 * also how to run the next stage alone.
 */
export async function saved<T>(run: Run, name: string): Promise<T[] | undefined> {
  const about = await aboutSaved(run, name);
  if (!about) return;
  const rows = await read<T>(rowsFile(run, name), about.rows);
  if (rows) run.last = { name, id: about.id };
  return rows;
}

/** Writes beside the file and then renames, so that half a file never has its name. */
async function replace(path: string, write: (temporary: string) => Promise<void>) {
  await write(`${path}.new`);
  await rename(`${path}.new`, path);
}

function* asLines(rows: unknown[]) {
  for (const row of rows) yield `${JSON.stringify(row)}\n`;
}

/**
 * Uses the stage's saved result, or does the work and saves it. It is used again only if it was made from
 * the stage that the run went through before this one. The rows come back as they were saved.
 */
export async function stage<T>(
  run: Run,
  name: string,
  work: () => Promise<T[]>,
  counts?: (rows: T[]) => Record<string, number>,
): Promise<T[]> {
  const after = run.last;
  if ((await aboutSaved(run, name))?.after?.id === after?.id) {
    const rows = await saved<T>(run, name);
    if (rows) return rows;
  }

  const start = performance.now();
  const made = await work();
  await mkdir(run.folder, { recursive: true });
  // Its counts go first and come back last, so that they never stand beside another result's rows.
  await rm(aboutFile(run, name), { force: true });
  await replace(rowsFile(run, name), (temporary) =>
    pipeline(Readable.from(asLines(made)), createGzip(), createWriteStream(temporary)),
  );
  const seconds = Math.round(performance.now() - start) / 1000;
  const about: About = {
    ...{ key: run.key, rows: made.length, seconds, id: randomUUID(), after },
    ...(counts && { counts: counts(made) }),
  };
  await replace(aboutFile(run, name), (temporary) => writeFile(temporary, JSON.stringify(about)));

  const rows = await read<T>(rowsFile(run, name), about.rows);
  if (!rows) throw new Error(`Couldn't read back the saved result of ${name}`);
  run.last = { name, id: about.id };
  return rows;
}
