import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join as pathOf, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  count,
  problems,
  toListed,
  writeAbout,
  writeList,
  type About,
  type Listed,
} from "./clean-list.ts";
import { collect, latestRelease, takeaways } from "./collect.ts";
import { correct, readCorrections, type Correction } from "./corrections.ts";
import { countries, type Country } from "./countries.ts";
import { decide, isLetIn } from "./decide.ts";
import { chainsIn, evidenceFor, placesIn, type WebsiteMemory } from "./evidence.ts";
import { join, type Joined } from "./join.ts";
import { openMemory, settle, type Memory, type Remembered } from "./memory.ts";
import { coreName, metresBetween, plainName } from "./names.ts";
import { download, matcher } from "./register.ts";
import { runKey, saved, stage, type Run } from "./stages.ts";
import { tidy } from "./tidy.ts";
import type { Cleaned, Decision, Reason, Tidied } from "./types.ts";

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
  /** The text of `websites.json`. Without it the websites are as Overture has them. */
  websites?: string;
  /** The text of `corrections.json`. */
  corrections: string;
  commit?: string;
  now?: Date;
  /** For the tests: a Parquet file in the place of Overture, and where the register comes from. */
  source?: string;
  register?: Parameters<typeof download>[1];
  log?: (line: string) => void;
};

type Seen = ReturnType<typeof evidenceFor>;

/** One entry of Overture, or one that it left out and that we remembered. */
type Known = {
  place: Tidied;
  evidence: Seen;
  /** The website to show, if somebody looked at it and it isn't dead. */
  link?: string;
};

type Together = Omit<Known, "place"> & {
  place: Joined;
  /** By itself, not through an entry that it replaces, which may be gone next month. */
  isInRegister: boolean;
  /** Another place replaces it. */
  isDouble?: true;
};

type Decided = {
  remember: Remembered;
  /** With the corrections. A place that is only kept in the memory has none. */
  decision?: Decision;
  listed?: Listed;
};

/** After this many releases without it, a removed place is forgotten. Otherwise the memory never stops growing. */
const forgottenAfter = 12;

const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

/** One hash for all files of ours in a folder, by their names and contents. */
async function hashFiles(folder: string, names: string[]) {
  const hash = createHash("sha256");
  for (const name of names.toSorted()) {
    const file = await readFile(pathOf(folder, name));
    hash.update(`${name} ${file.length}\n`).update(file);
  }
  return hash.digest("hex");
}

/** Of what is really there, because the container has no git, and what isn't committed counts too. */
async function codeHash() {
  const top = fileURLToPath(new URL("../", import.meta.url));
  const src = await readdir(pathOf(top, "src"), { recursive: true });
  const code = src.filter((name) => name.endsWith(".ts")).map((name) => pathOf("src", name));
  return hashFiles(top, [...code, "package-lock.json"]);
}

/**
 * Keeps a second run out of the folder. SQLite holds the lock and lets go of it when the process ends,
 * however that happens. A file with a process number wouldn't: each container starts counting at 1.
 */
function lock(folder: string) {
  const database = new DatabaseSync(pathOf(folder, "lock.db"), { timeout: 0 });
  try {
    database.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    database.close();
    throw new Error(`Another run is busy in ${folder}`, { cause: error });
  }
  return () => database.close();
}

/** Cleans one country and hands over its list. It throws, and changes nothing, if the list isn't safe. */
export async function clean(options: Options): Promise<About> {
  const { country, out, rules } = options;
  // Beside the clean list and not in its place.
  const folder = pathOf(out, country.code, ...(rules === "today" ? ["today"] : []));
  await mkdir(folder, { recursive: true });
  const unlock = lock(folder);
  const memory = rules === "today" ? undefined : openMemory(pathOf(out, "memory.db"));
  try {
    return await cleanInto(folder, memory, options);
  } finally {
    memory?.close();
    unlock();
  }
}

async function cleanInto(folder: string, memory: Memory | undefined, options: Options) {
  const { country, release, rules, isFirst = false, accept = false, source } = options;
  const { log = console.log, now = new Date(), websites: websitesText } = options;
  const { code, language } = country;
  const corrections = rules === "today" ? new Map() : readCorrections(options.corrections);
  // Read anew for each stage that needs it, so that the others have the room.
  const remembered = () => memory?.all(code) ?? new Map<string, Remembered>();

  // A new folder for each month, because `download` keeps what it has.
  const registerFolder = pathOf(options.out, "register", now.toISOString().slice(0, 7));
  const register =
    country.hasRegister && memory
      ? await fetchRegister(registerFolder, options.register, log)
      : undefined;

  const run: Run = {
    folder,
    key: runKey({
      release,
      code: await codeHash(),
      corrections: hashOf(options.corrections),
      country: JSON.stringify([country, source]),
      register: register ?? "unread",
      websites: websitesText === undefined ? "none" : hashOf(websitesText),
      options: JSON.stringify([rules, isFirst]),
      memory: memory?.fingerprint(code) ?? "none",
    }),
  };
  if (options.againFrom) {
    for (const name of stages.slice(stages.indexOf(options.againFrom))) {
      await rm(pathOf(folder, `${name}.json`), { force: true });
      await rm(pathOf(folder, `${name}.ndjson.gz`), { force: true });
    }
  }

  /** The stage's saved result, or its work on the result of the stage before it. */
  async function step<From, To>(
    name: Stage,
    before: () => Promise<From>,
    work: (rows: From) => To[] | Promise<To[]>,
    counts: (rows: To[]) => string,
  ): Promise<To[]> {
    const old = await saved<To>(run, name);
    if (old) {
      log(`${name}: ${counts(old)} (saved before)`);
      return old;
    }
    const from = await before();
    const start = performance.now();
    const rows = await stage(run, name, async () => work(from));
    const seconds = (performance.now() - start) / 1000;
    log(`${name}: ${counts(rows)} (${seconds.toFixed(1)} s)`);
    return rows;
  }

  const collected = () =>
    step(
      "collect",
      async () => memory?.ids(code) ?? new Set<string>(),
      (known) => collect(country, release, known, source),
      (rows) => `${rows.length} entries in Overture ${release}`,
    );

  const tidied = () =>
    step(
      "tidy",
      collected,
      (rows) => rows.map(tidy),
      (rows) =>
        `${rows.length} entries, ${rows.filter(({ website }) => website).length} with a website`,
    );

  const known = () =>
    step(
      "evidence",
      tidied,
      async (places) => {
        const before = remembered();
        const isNewRelease = memory?.lastRelease(code) !== release;
        return gather([...places, ...leftOut(places, before, corrections)], {
          language,
          before,
          missing: missingIn(places, isNewRelease),
          websites: websitesText === undefined ? undefined : readWebsites(websitesText),
          register: register
            ? await readRegister(registerFolder, options.register, before)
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

  const decided = await step(
    "decide",
    joined,
    (rows) => {
      if (rules === "today") return asToday(rows, release);
      const before = remembered();
      const isNewRelease = memory?.lastRelease(code) !== release;
      return [
        ...rows.map((row) =>
          decideOne(row, before.get(row.place.id), corrections.get(row.place.id), {
            language,
            release,
            isFirst,
          }),
        ),
        ...keptOnly(rows, before, isNewRelease),
      ];
    },
    (rows) => {
      const { answers } = count(rows.flatMap(({ decision }) => decision ?? []));
      return `${answers.shown} shown, ${answers.search} search only, ${answers.removed} removed`;
    },
  );
  // Also when it went into another entry, which may then need the correction.
  const corrected = new Set(
    decided.flatMap(({ remember, decision }) =>
      decision && decision.reason !== "double" ? remember.id : [],
    ),
  );
  for (const id of corrections.keys()) {
    if (!corrected.has(id)) log(`corrections: ${id} changed nothing, because it is no place now`);
  }

  const list = await step(
    "hand_over",
    async () => decided,
    async (rows) => {
      const made = rows.flatMap(({ listed }) => listed ?? []);
      const found = problems(made, withAnswers(remembered(), corrections), country, {
        // Today's rules have no memory to compare with.
        isFirst: isFirst || rules === "today",
        accept,
      });
      if (found.length > 0) {
        await writeList(pathOf(folder, "list.refused.ndjson.gz"), made);
        throw new Error(`Nothing was handed over:\n- ${found.join("\n- ")}`);
      }
      return made;
    },
    (rows) => `${rows.length} places are in the list`,
  );
  const decisions = decided.flatMap(({ decision }) => decision ?? []);
  const { answers, reasons } = count(decisions);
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
  await writeList(pathOf(folder, "list.ndjson.gz"), list);
  await writeAbout(folder, about);
  await rm(pathOf(folder, "list.refused.ndjson.gz"), { force: true });
  log(`list: ${pathOf(folder, "list.ndjson.gz")}`);

  // Last of all, so that a run that failed never counts as a month.
  if (memory) {
    const all = decided.map(({ remember }) => remember);
    memory.save(code, release, all);
    log(`memory: ${all.length} places`);
  }
  return about;
}

/** Downloads what is missing of the register. Returns a hash of its files, or nothing if it can't be read. */
async function fetchRegister(
  folder: string,
  options: Options["register"],
  log: (line: string) => void,
) {
  try {
    const { entries, councils, failed, names, reasons } = await download(folder, options);
    log(`register: ${entries.length} businesses of ${councils.length} councils`);
    for (const council of failed) {
      log(`register: ${names.get(council)} can't be read: ${reasons.get(council)}`);
    }
  } catch (error) {
    log(`${error instanceof Error ? error.message : String(error)}. Going on without it.`);
    return undefined;
  }
  const files = (await readdir(folder)).filter((name) => /^(\d+\.xml|open-data\.html)$/.test(name));
  return hashFiles(folder, files);
}

/** The register as `fetchRegister` left it. It never asks the site, or it could differ from the run's key. */
async function readRegister(
  folder: string,
  options: Options["register"],
  before: Map<string, Remembered>,
) {
  const { entries, councils, failed } = await download(folder, {
    ...options,
    get: () => Promise.reject(new Error("It isn't in the folder")),
    wait: async () => {},
  });
  return { entries, councils, failed: [...failed, ...vanished(councils, failed, before)] };
}

/** Councils that had places of ours and that the agency no longer lists. They count as failed. */
function vanished(councils: string[], failed: string[], before: Map<string, Remembered>) {
  const listed = new Set([...councils, ...failed]);
  const ours = new Set([...before.values()].flatMap(({ council }) => council ?? []));
  return [...ours].filter((council) => !listed.has(council));
}

function readWebsites(text: string) {
  const websites: unknown = JSON.parse(text);
  if (typeof websites !== "object" || websites === null || Array.isArray(websites)) {
    throw new Error("Websites: the file must be an object of addresses");
  }
  return websites as WebsiteMemory;
}

/** What we changed by hand is no surprise, so the answers from before get it too. */
function withAnswers(before: Map<string, Remembered>, corrections: Map<string, Correction>) {
  for (const [id, { answer }] of corrections) {
    const old = before.get(id);
    if (old && answer) before.set(id, { ...old, answer });
  }
  return before;
}

/**
 * The places that Overture has no more, as they were. Not what was removed, unless a correction wants it.
 */
function leftOut(
  places: Tidied[],
  before: Map<string, Remembered>,
  corrections: Map<string, Correction>,
) {
  const here = new Set(places.map(({ id }) => id));
  return [...before.values()]
    .filter(({ id, answer }) => {
      const wanted = corrections.get(id)?.answer ?? answer;
      return !here.has(id) && (answer !== "removed" || wanted !== "removed");
    })
    .map(({ place }) => place);
}

/** Overture's releases in a row without a place, this one included. The same release counts once. */
function missingIn(places: Tidied[], isNewRelease: boolean) {
  const here = new Set(places.map(({ id }) => id));
  return ({ id, missing }: Remembered) => (here.has(id) ? 0 : missing + Number(isNewRelease));
}

type Sources = {
  language: string;
  before: Map<string, Remembered>;
  missing: (place: Remembered) => number;
  websites?: WebsiteMemory;
  register?: { entries: Parameters<typeof matcher>[0]; failed: string[]; councils: string[] };
};

/** What we know about each entry by itself. */
function gather(places: Tidied[], { language, before, missing, websites, register }: Sources) {
  const matched =
    register && matcher(register.entries, language, register.failed, register.councils);
  const has = matched ? placesIn(places, matched) : () => false;
  return places.map((place): Known => {
    const old = before.get(place.id);
    const evidence = evidenceFor(
      { ...place, replaces: [], isMaybeDouble: false },
      {
        language,
        register: matched,
        websites,
        before: old && { ...old, missing: missing(old) },
        // Only known after joining, because double entries would make a chain of one shop.
        chains: new Set(),
        places: has,
      },
    );
    const link = websites ? shownLink(place.website, websites) : place.website;
    return { place, evidence, ...(link && { link }) };
  });
}

/** As place-data does: only a website that somebody looked at and that isn't dead. */
function shownLink(website: string | undefined, websites: WebsiteMemory) {
  if (!website || !Object.hasOwn(websites, website)) return undefined;
  const site = websites[website]!;
  return site.isDead ? undefined : (site.to ?? website);
}

function countEvidence(rows: Known[]) {
  const counts = new Map<string, number>();
  const add = (what: string) => counts.set(what, (counts.get(what) ?? 0) + 1);
  for (const { place, evidence, link } of rows) {
    add(`register ${evidence.register}`);
    add(`website ${evidence.website}`);
    if (evidence.missing > 0) add("left out by Overture");
    if (place.website && !link && evidence.website === "unknown")
      add("with a website that nobody opened");
  }
  const each = [...counts].toSorted(([a], [b]) => (a < b ? -1 : 1));
  return [`${rows.length} entries`, ...each.map(([what, many]) => `${many} ${what}`)].join(", ");
}

const isIn = ({ register }: Seen) => register === "public" || register === "home";

const alone = ({ place, ...rest }: Known): Together => ({
  ...rest,
  place: { ...place, replaces: [], isMaybeDouble: false },
  isInRegister: isIn(rest.evidence),
});

/** The places after joining, and behind them the entries that went into another. */
function together(rows: Known[], before: Map<string, Remembered>, language: string): Together[] {
  const byId = new Map(rows.map((row) => [row.place.id, row]));
  const old = new Map(
    [...before].map(([id, { answer, replaces }]) => [
      id,
      { answer, replaces, missing: byId.get(id)?.evidence.missing },
    ]),
  );
  const places = join(
    rows.map(({ place }) => place),
    old,
    language,
  );
  const chains = chainsIn(places, language);
  const kept = new Set(places.map(({ id }) => id));
  return [
    ...places.map((place): Together => {
      const own = byId.get(place.id)!;
      // The other IDs in `replaces` are from earlier months and no longer here.
      const doubles = place.replaces.flatMap(({ id }) => byId.get(id) ?? []);
      const { evidence, link } = combined(own, doubles);
      const isChain = chains.has(coreName(place.name, language));
      return {
        place,
        evidence: { ...evidence, isChain },
        ...(link && { link }),
        isInRegister: isIn(own.evidence),
      };
    }),
    ...rows
      .filter(({ place }) => !kept.has(place.id))
      .map((row): Together => ({ ...alone(row), isDouble: true })),
  ];
}

/** What we know about a place and its doubles together. `join` took its website and address in the same way. */
function combined(own: Known, doubles: Known[]): Omit<Known, "place"> {
  const all = [own, ...doubles];
  const site = all.find(({ place }) => place.website) ?? own;
  const door = all.find(({ place }) => place.street) ?? own;
  const match =
    all.find(({ evidence }) => evidence.register === "public") ??
    all.find(({ evidence }) => evidence.register === "home") ??
    own;
  const { website, saysClosed, saysShop, isAboutPlace, menu } = site.evidence;
  return {
    link: site.link,
    evidence: {
      ...own.evidence,
      register: match.evidence.register,
      isReplacedAtDoor: !isIn(match.evidence) && door.evidence.isReplacedAtDoor,
      website,
      saysClosed,
      saysShop,
      isAboutPlace,
      menu,
    },
  };
}

const removed = (reason: Reason): Decision => ({ answer: "removed", reason, sure: 0 });

/** The rules, then what last month allows, then what we changed by hand. The memory doesn't keep the last. */
function decideOne(
  { place: joined, evidence, link, isInRegister, isDouble }: Together,
  before: Remembered | undefined,
  correction: Correction | undefined,
  { language, release, isFirst }: { language: string; release: string; isFirst: boolean },
): Decided {
  const { isMaybeDouble: _, replaces, ...place } = joined;
  const now = isDouble ? removed("double") : decide(joined, evidence, language);
  const { decision, waiting } = isDouble
    ? { decision: now, waiting: undefined }
    : before && evidence.missing === 1
      ? asItWas(before, now)
      : settle(now, before, release, isFirst);

  const remember: Remembered = {
    id: place.id,
    answer: decision.answer,
    reason: decision.reason,
    ...(waiting && { waiting }),
    // Also after the register lost it, or a second release couldn't say so again.
    wasInRegister: isInRegister || (before?.wasInRegister ?? false),
    ...(evidence.register === "home" && { wasHome: true }),
    ...(evidence.council && { council: evidence.council }),
    missing: evidence.missing,
    firstRelease: before?.firstRelease ?? release,
    lastRelease: before && evidence.missing > 0 ? before.lastRelease : release,
    place,
    replaces,
  };
  if (isDouble) return { remember, decision };

  const { website: _website, ...rest } = place;
  const { menu } = evidence;
  const cleaned: Cleaned = {
    ...rest,
    ...(link && { website: link }),
    ...(menu && { menu }),
    replaces,
    ...decision,
  };
  const corrected = correct(cleaned, correction);
  const { answer, reason, sure } = corrected;
  return {
    remember,
    decision: { answer, reason, sure },
    ...(answer !== "removed" && { listed: toListed(corrected) }),
  };
}

/**
 * Missing from one release changes nothing. An answer that waits goes on waiting: a release without the
 * place can't say it again.
 */
function asItWas({ answer, reason, waiting }: Remembered, now: Decision) {
  const least = reason === "good-evidence" ? 0.9 : 0.5;
  const sure = { shown: Math.max(least, now.sure), search: 0.4, removed: 0 }[answer];
  return { decision: { answer, reason, sure }, waiting };
}

/** Removed places that Overture left out. They stay in the memory for a while, in case they come back. */
function keptOnly(rows: Together[], before: Map<string, Remembered>, isNewRelease: boolean) {
  const here = new Set(rows.map(({ place }) => place.id));
  return [...before.values()]
    .filter(({ id }) => !here.has(id))
    .map((old): Decided => ({
      remember: { ...old, missing: old.missing + Number(isNewRelease) },
    }))
    .filter(({ remember }) => remember.missing <= forgottenAfter);
}

/** What place-data's `withoutJunk` lets through, all of it "fine". The others say why they aren't in. */
function asToday(rows: Together[], release: string): Decided[] {
  const isAdded = ({ categories }: Tidied) => takeaways.includes(categories.at(-1) ?? "");
  const sameName = new Map<string, Tidied[]>();
  const note = (place: Tidied) => {
    const name = plainName(place.name);
    const others = sameName.get(name);
    if (others) others.push(place);
    else sameName.set(name, [place]);
  };
  const whyNot = (place: Tidied): Reason | undefined => {
    if (place.status === "permanently_closed") return "overture-closed";
    if (place.confidence < 0.5) return "low-score";
    return isLetIn(place) ? undefined : "not-food";
  };
  // Takeaways that were added give way to all others with their name, wherever those are in the list.
  for (const { place } of rows) if (!whyNot(place) && !isAdded(place)) note(place);
  return rows.map(({ place: joined, evidence, link }) => {
    const { isMaybeDouble: _, ...place } = joined;
    let reason = whyNot(place);
    if (!reason && isAdded(place)) {
      const others = sameName.get(plainName(place.name)) ?? [];
      if (others.some((other) => metresBetween(place, other) <= 100)) reason = "double";
      else note(place);
    }
    const decision: Decision = reason
      ? removed(reason)
      : { answer: "shown", reason: "fine", sure: place.confidence };
    const { menu } = evidence;
    const cleaned = { ...place, ...decision, website: link, ...(menu && { menu }) };
    return {
      // Nobody saves this one.
      remember: {
        id: place.id,
        answer: decision.answer,
        reason: decision.reason,
        wasInRegister: false,
        missing: 0,
        firstRelease: release,
        lastRelease: release,
        place,
        replaces: [],
      },
      decision,
      ...(!reason && { listed: toListed(cleaned) }),
    };
  });
}

const usage = `usage: npm run clean -- COUNTRY [--again-from STAGE] [--rules today] [--websites FILE] [--first] [--accept]
  COUNTRY: ${Object.keys(countries).join(", ")}
  STAGE: ${stages.join(", ")}`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "again-from": { type: "string" },
      rules: { type: "string" },
      websites: { type: "string" },
      first: { type: "boolean", default: false },
      accept: { type: "boolean", default: false },
    },
  });
  const [code = "", ...more] = positionals;
  const againFrom = stages.find((name) => name === values["again-from"]);
  const isWrong =
    !Object.hasOwn(countries, code) ||
    more.length > 0 ||
    (values["again-from"] !== undefined && !againFrom) ||
    (values.rules !== undefined && values.rules !== "today");
  if (isWrong) throw new Error(usage);

  const top = fileURLToPath(new URL("../", import.meta.url));
  // npm runs this from the project's folder, and says where the person was.
  const from = process.env.INIT_CWD ?? process.cwd();
  await clean({
    country: countries[code]!,
    release: await latestRelease(),
    out: pathOf(top, "out"),
    ...(values.rules === "today" && { rules: "today" as const }),
    isFirst: values.first,
    accept: values.accept,
    againFrom,
    ...(values.websites && { websites: await readFile(resolve(from, values.websites), "utf8") }),
    corrections: await readFile(pathOf(top, "corrections.json"), "utf8"),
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
