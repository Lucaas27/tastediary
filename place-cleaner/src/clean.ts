import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { decideOne, keptOnly, withAnswers, type Decided } from "./answers.ts";
import { count, problems, writeAbout, writeList, type About } from "./clean-list.ts";
import { collect, latestRelease } from "./collect.ts";
import { readCorrections } from "./corrections.ts";
import { countries, type Country } from "./countries.ts";
import { countEvidence, gather, leftOut, missingIn } from "./gather.ts";
import {
  fetchRegister,
  forgetOldRegisters,
  hashFiles,
  offline,
  readRegister,
  readWebsites,
  type RegisterOptions,
} from "./inputs.ts";
import { openMemory, type Memory, type Remembered } from "./memory.ts";
import { runKey, saved, stage, type Run } from "./stages.ts";
import { tidyAll } from "./tidy.ts";
import { asToday } from "./today.ts";
import { alone, together } from "./together.ts";

// The command. Each stage reads only the one before it and things that stay the same during a run: the
// memory, the register's files, what we know about websites and the corrections. All of those are in the
// run's key, so a run that was cut off goes on exactly where it was. docs/place-cleaner.md explains it.

export const stages = ["collect", "tidy", "evidence", "join", "decide", "hand_over"] as const;
export type Stage = (typeof stages)[number];

export type Options = {
  country: Country;
  release: string;
  /** Everything that a run makes, and the memory, goes below this folder. */
  out: string;
  /** `today`: only what place-data lets through, to compare with. It leaves the memory alone. */
  rules?: "today";
  /** The first clean list has nothing to compare with, and its answers don't wait for a second release. */
  isFirst?: boolean;
  /** Hand over although a lot changed. */
  accept?: boolean;
  againFrom?: Stage;
  /** Do this stage alone, on the saved result of the one before it. Dagster starts each one like this. */
  only?: Stage;
  /** The text of `websites.json`. Without it the websites are as Overture has them. */
  websites?: string;
  /** The text of `corrections.json`. */
  corrections: string;
  /** The text of the country's file of well-known places. Without it none is looked for. */
  wellKnown?: string;
  commit?: string;
  now?: Date;
  /** For the tests: a Parquet file in the place of Overture, and where the register comes from. */
  source?: string;
  register?: RegisterOptions;
  log?: (line: string) => void;
};

const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

/** Of what is really there, because the container has no git, and what isn't committed counts too. */
async function codeHash() {
  const top = fileURLToPath(new URL("../", import.meta.url));
  const src = await readdir(join(top, "src"), { recursive: true });
  const code = src.filter((name) => name.endsWith(".ts")).map((name) => join("src", name));
  return hashFiles(top, [...code, "package-lock.json"]);
}

/**
 * Keeps a second run out of the folder. SQLite holds the lock and lets go of it when the process ends,
 * however that happens. A file with a process number wouldn't: each container starts counting at 1.
 */
function lock(folder: string) {
  const database = new DatabaseSync(join(folder, "lock.db"), { timeout: 0 });
  try {
    database.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    database.close();
    throw new Error(`Another run is busy in ${folder}`, { cause: error });
  }
  return () => database.close();
}

/**
 * Cleans one country and hands over its list. It throws, and changes nothing, if the list isn't safe.
 * With `only` a stage before the last one, there is no list yet, and it returns nothing.
 */
export async function clean(options: Options): Promise<About | undefined> {
  const { country, out, rules } = options;
  // Beside the clean list and not in its place.
  const folder = join(out, country.code, ...(rules === "today" ? ["today"] : []));
  await mkdir(folder, { recursive: true });
  const unlock = lock(folder);
  let memory: Memory | undefined;
  try {
    if (rules !== "today") memory = openMemory(join(out, "memory.db"));
    return await cleanInto(folder, memory, options);
  } finally {
    memory?.close();
    unlock();
  }
}

/** Stops a run that would spoil the memory, or that forgot to say that it is the first. */
function checkMemory(memory: Memory, { country, release, isFirst }: Options) {
  const { code } = country;
  const last = memory.lastRelease(code);
  if (last && release < last) {
    throw new Error(`Overture ${release} is older than ${last}, which the memory already has`);
  }
  // Before this release, so that the first run can be done again in the same way.
  const isEmpty = memory.ids(code, release).size === 0;
  if (!isFirst && isEmpty) {
    throw new Error(
      `The memory knows nothing yet of ${country.name} from before ${release}. Use --first.`,
    );
  }
  if (isFirst && !isEmpty) {
    throw new Error(`The memory already knows ${country.name}. Run it without --first.`);
  }
}

async function cleanInto(folder: string, memory: Memory | undefined, options: Options) {
  const { country, release, rules, isFirst = false, accept = false, source, only } = options;
  const wellKnownText = options.wellKnown ?? "{}";
  const wellKnown = JSON.parse(wellKnownText) as Record<string, string>;
  const { log = console.log, now = new Date(), websites: websitesText } = options;
  const { code, language } = country;
  const corrections = rules === "today" ? new Map() : readCorrections(options.corrections);
  // As it was before this release, also when this isn't its first run. So the same run always gives the same.
  // Read anew for each stage that needs it, so that the others have the room.
  const remembered = () => memory?.all(code, release) ?? new Map<string, Remembered>();

  if (memory) checkMemory(memory, options);

  // A new folder for each month, because `download` keeps what it has.
  const registers = join(options.out, "register");
  const registerFolder = join(registers, now.toISOString().slice(0, 7));
  // A later stage alone never asks the site: a file that comes in only now would change the run's key.
  const site = only && only !== "collect" ? { ...options.register, ...offline } : options.register;
  const register =
    country.hasRegister && memory ? await fetchRegister(registerFolder, site, log) : undefined;

  const run: Run = {
    folder,
    key: runKey({
      release,
      code: await codeHash(),
      corrections: hashOf(options.corrections),
      country: JSON.stringify([country, source]),
      register: register ?? "unread",
      websites: websitesText === undefined ? "none" : hashOf(websitesText),
      // The list of well-known places too, so that a change to it is checked against a list made before.
      options: JSON.stringify([rules, isFirst, hashOf(wellKnownText)]),
      memory: memory?.fingerprint(code, release) ?? "none",
    }),
  };
  if (options.againFrom) {
    for (const name of stages.slice(stages.indexOf(options.againFrom))) {
      await rm(join(folder, `${name}.json`), { force: true });
      await rm(join(folder, `${name}.ndjson.gz`), { force: true });
    }
  }

  /** The stage's saved result, or its work on the result of the stage before it. */
  async function step<From, To>(
    name: Stage,
    before: () => Promise<From>,
    work: (rows: From) => To[] | Promise<To[]>,
    counts: (rows: To[]) => string,
    numbers?: (rows: To[]) => Record<string, number>,
  ): Promise<To[]> {
    const old = await saved<To>(run, name);
    if (old) {
      log(`${name}: ${counts(old)} (saved before)`);
      return old;
    }
    if (only && name !== only) {
      throw new Error(
        `${only} can't start: ${name} has no saved result of the same release, code, options and memory. ` +
          "Start again from collect.",
      );
    }
    const from = await before();
    const start = performance.now();
    const rows = await stage(run, name, async () => work(from), numbers);
    const seconds = (performance.now() - start) / 1000;
    log(`${name}: ${counts(rows)} (${seconds.toFixed(1)} s)`);
    return rows;
  }

  const collected = () =>
    step(
      "collect",
      async () => memory?.ids(code, release) ?? new Set<string>(),
      (known) => collect(country, release, known, join(folder, "duckdb"), source),
      (rows) => `${rows.length} entries in Overture ${release}`,
    );

  const tidied = () =>
    step(
      "tidy",
      collected,
      tidyAll,
      (rows) =>
        `${rows.length} entries, ${rows.filter(({ website }) => website).length} with a website`,
    );

  const known = () =>
    step(
      "evidence",
      tidied,
      async (places) => {
        const before = remembered();
        return gather([...places, ...leftOut(places, before, corrections)], {
          language,
          before,
          missing: missingIn(places),
          websites: websitesText === undefined ? undefined : readWebsites(websitesText),
          register: register
            ? await readRegister(registerFolder, options.register, before, log)
            : undefined,
        });
      },
      countEvidence,
    );

  const joined = () =>
    step(
      "join",
      known,
      (rows) => (rules === "today" ? rows.map(alone) : together(rows, remembered(), language)),
      (rows) => {
        const doubles = rows.filter(({ isDouble }) => isDouble).length;
        const maybe = rows.filter(({ place }) => place.isMaybeDouble).length;
        return `${rows.length - doubles} places, ${doubles} joined to them, ${maybe} may be double`;
      },
    );

  const countAnswers = (rows: Decided[]) => count(rows.flatMap(({ decision }) => decision ?? []));
  const answered = () =>
    step(
      "decide",
      joined,
      (rows) => {
        if (rules === "today") return asToday(rows, release);
        const before = remembered();
        return [
          ...rows.map((row) => decideOne(row, before, corrections, { language, release, isFirst })),
          ...keptOnly(rows, before),
        ];
      },
      (rows) => {
        const { answers } = countAnswers(rows);
        return `${answers.shown} shown, ${answers.search} search only, ${answers.removed} removed`;
      },
      (rows) => {
        const { answers, reasons } = countAnswers(rows);
        return { ...answers, ...reasons };
      },
    );

  const early = { collect: collected, tidy: tidied, evidence: known, join: joined };
  if (only && only !== "decide" && only !== "hand_over") {
    await early[only]();
    return;
  }
  const decided = await answered();
  const corrected = new Set(
    decided.flatMap(({ remember: { id, replaces }, decision }) =>
      decision ? [id, ...replaces.map((old) => old.id)] : [],
    ),
  );
  for (const id of corrections.keys()) {
    if (!corrected.has(id)) log(`corrections: ${id} changed nothing, because it is no place now`);
  }

  if (only === "decide") return;

  const list = await step(
    "hand_over",
    async () => decided,
    async (rows) => {
      const made = rows.flatMap(({ listed }) => listed ?? []);
      const found = problems(made, withAnswers(remembered(), rows, corrections), country, {
        // Today's rules have no memory to compare with.
        isFirst: isFirst || rules === "today",
        accept,
        wellKnown,
      });
      if (found.length > 0) {
        await writeList(join(folder, "list.refused.ndjson.gz"), made);
        throw new Error(`Nothing was handed over:\n- ${found.join("\n- ")}`);
      }
      return made;
    },
    (rows) => `${rows.length} places are in the list`,
  );
  const { answers, reasons } = countAnswers(decided);
  const about: About = {
    format: 1,
    country: code,
    release,
    made: now.toISOString(),
    commit: options.commit ?? "unknown",
    places: list.length,
    answers,
    reasons,
    joined: reasons.double,
  };
  await writeList(join(folder, "list.ndjson.gz"), list);
  await writeAbout(folder, about);
  await rm(join(folder, "list.refused.ndjson.gz"), { force: true });
  log(`list: ${join(folder, "list.ndjson.gz")}`);

  // Last of all, so that a run that failed never counts as a month.
  if (memory) {
    const all = decided.map(({ remember }) => remember);
    memory.save(code, release, all);
    log(`memory: ${all.length} places`);
    await forgetOldRegisters(registers, now);
  }
  return about;
}

const usage = `usage: npm run clean -- COUNTRY [--again-from STAGE | --only STAGE] [--rules today] [--websites FILE] [--first] [--accept]
  COUNTRY: ${Object.keys(countries).join(", ")}
  STAGE: ${stages.join(", ")}`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "again-from": { type: "string" },
      only: { type: "string" },
      rules: { type: "string" },
      websites: { type: "string" },
      first: { type: "boolean", default: false },
      accept: { type: "boolean", default: false },
    },
  });
  const [code = "", ...more] = positionals;
  const againFrom = stages.find((name) => name === values["again-from"]);
  const only = stages.find((name) => name === values.only);
  const isWrong =
    !Object.hasOwn(countries, code) ||
    more.length > 0 ||
    (values["again-from"] !== undefined && !againFrom) ||
    (values.only !== undefined && (!only || againFrom !== undefined)) ||
    (values.rules !== undefined && values.rules !== "today");
  if (isWrong) throw new Error(usage);

  const top = fileURLToPath(new URL("../", import.meta.url));
  // npm runs this from the project's folder, and says where the person was.
  const from = process.env.INIT_CWD ?? process.cwd();
  await clean({
    country: countries[code]!,
    release: await latestRelease(),
    out: join(top, "out"),
    ...(values.rules === "today" && { rules: "today" as const }),
    isFirst: values.first,
    accept: values.accept,
    againFrom,
    only,
    ...(values.websites && { websites: await readFile(resolve(from, values.websites), "utf8") }),
    corrections: await readFile(join(top, "corrections.json"), "utf8"),
    ...(countries[code]!.wellKnown && {
      wellKnown: await readFile(join(top, countries[code]!.wellKnown!), "utf8"),
    }),
    ...(process.env.PLACES_COMMIT && { commit: process.env.PLACES_COMMIT }),
  });
}

if (import.meta.main) {
  const start = performance.now();
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
  const seconds = Math.round((performance.now() - start) / 1000);
  const gigabytes = (process.resourceUsage().maxRSS / 1024 ** 2).toFixed(1);
  console.log(`${seconds} s, and at most ${gigabytes} GB of memory`);
}
