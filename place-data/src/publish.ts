import { appendFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { placesBucket, type Bucket } from "./bucket.ts";
import { build, type Build, type Version } from "./build.ts";
import { countries } from "./countries.ts";
import { folderInbox } from "./inbox.ts";
import { readWellKnown } from "./list-problems.ts";
import { linksOf } from "./links.ts";
import { latestRelease, ukFoodAndDrink } from "./overture.ts";
import { problems } from "./problems.ts";
import type { OverturePlace } from "./place.ts";
import { publishLists, wrongOptions } from "./publish-lists.ts";
import { currentVersion, pointAt, release } from "./release.ts";
import {
  emptyMemory,
  learn,
  readLooks,
  recall,
  remember,
  shown,
  whatIsWrong,
  type Memory,
} from "./websites.ts";

const { values: options } = parseArgs({
  options: {
    /** Build and check, and put the files in `out/` instead of the bucket. Needs no token. */
    "dry-run": { type: "boolean", default: false },
    /** Publish even if this Overture release is already live, after a change to this code. */
    again: { type: "boolean", default: false },
    /** Publish even if there are far fewer places than last time. */
    "accept-drop": { type: "boolean", default: false },
    /** What `check-websites.ts` found. Without it, the links stay as they were last time. */
    websites: { type: "string" },
    /** Go back to an older version instead of building one. */
    use: { type: "string" },
    /** Publish the clean lists in this folder, instead of Overture's own places. */
    lists: { type: "string" },
    /** Publish the last clean lists once more, with our corrections as they are now. */
    "same-lists": { type: "boolean", default: false },
    /** Take a new clean list for this country only, like GB. */
    only: { type: "string" },
    /** Publish even if many names or websites in a clean list are others than last time. */
    "accept-changes": { type: "boolean", default: false },
    /** Where a dry run puts its files. */
    out: { type: "string" },
  },
});

/** Set when the check of websites went wrong. Places still go out, and then the job says so. */
let unchecked: string | undefined;

async function main() {
  const bucket = options["dry-run"] ? undefined : await placesBucket();
  if (options.use) {
    if (!bucket) throw new Error("--use changes the bucket, so it can't be a dry run");
    await pointAt(options.use, bucket);
    console.log(`Phones now get version ${options.use}.`);
    return;
  }
  const wrong = wrongOptions(options);
  if (wrong) throw new Error(wrong);
  if (options.lists !== undefined || options["same-lists"]) return publishCleanLists(bucket);

  const current = bucket ? await currentVersion(bucket) : await liveVersion();
  const latest = await latestRelease();
  const isLive = current?.release === latest && !options.again;
  if (bucket && isLive && !options.websites) {
    console.log(`Overture ${latest} is already live as version ${current.version}.`);
    return;
  }

  console.log(`Reading the UK's places from Overture ${latest}`);
  const places = await ukFoodAndDrink(latest);
  const memory = await websitesOf(places, bucket);
  if (bucket && isLive) {
    // A day on which a website failed counts, although there is nothing new to publish.
    if (memory) await remember(memory, bucket);
    console.log(`Overture ${latest} is already live as version ${current.version}.`);
    return;
  }

  const built = build(places, latest, (place) =>
    memory ? shown(linksOf(place), memory) : linksOf(place),
  );
  const sizes = [...built.files.values()].map((file) => file.length);
  const { version, squares, kinds, foods, links } = built.about;
  console.log({
    version,
    places: built.about.places,
    squares,
    kinds,
    foods,
    links,
    megabytes: Number((sizes.reduce((sum, size) => sum + size, 0) / 1024 ** 2).toFixed(1)),
    largestKilobytes: Math.round(sizes.reduce((most, size) => Math.max(most, size), 0) / 1024),
  });

  const found = problems(built, current, options["accept-drop"], memory !== undefined);
  if (found.length > 0) throw new Error(`Not published:\n- ${found.join("\n- ")}`);

  if (bucket) {
    await release(built, bucket);
    // Only now: a check that emptied our links would have been stopped above.
    if (memory) await remember(memory, bucket);
    console.log(`Phones now get version ${version}. Before: ${current?.version ?? "nothing"}.`);
    return;
  }
  await writeFiles(built);
}

/** What a dry run made. */
async function writeFiles(built: Build) {
  const out = options.out
    ? pathToFileURL(`${resolve(options.out)}/`)
    : new URL("../out/", import.meta.url);
  // Everything in it goes, so a folder that someone named must be one of ours.
  const inside = options.out ? await readdir(out).catch(() => []) : [];
  if (inside.length > 0 && !inside.includes("links-index")) {
    throw new Error("--out names a folder with other things in it");
  }
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  for (const [square, file] of built.files)
    await writeFile(new URL(`${square}.json.gz`, out), file);
  await writeFile(new URL("links", out), built.links.lines);
  await writeFile(new URL("links-index", out), built.links.index);
  await writeFile(new URL("about.json", out), JSON.stringify(built.about, null, 2));
  console.log(`Dry run: the files are in ${options.out ?? "place-data/out"}.`);
}

/** The other way: from the lists that `place-cleaner/` made. */
async function publishCleanLists(bucket?: Bucket) {
  const cleaner = new URL("../../place-cleaner/", import.meta.url);
  const wellKnown = await readFile(new URL("test/well-known.json", cleaner), "utf8");
  const { built, held } = await publishLists({
    inbox: options.lists === undefined ? undefined : folderInbox(options.lists),
    bucket,
    countries: Object.values(countries),
    corrections: await readFile(new URL("corrections.json", cleaner), "utf8"),
    wellKnown: { GB: readWellKnown(wellKnown) },
    current: bucket && (await currentVersion(bucket)),
    only: options.only,
    sameLists: options["same-lists"],
    again: options.again,
    accept: { drop: options["accept-drop"], changes: options["accept-changes"] },
    now: new Date(),
    log: console.log,
  });
  if (!bucket && built) await writeFiles(built);
  if (held.length === 0) return;
  // For the issue that the job opens. Only the codes: they are ours, and the rest is in the log.
  const codes = held.map((one) => one.split(":")[0]).join(", ");
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `held=${codes}\n`);
  // Only now: the other countries went out.
  throw new Error(`Some countries kept their last list:\n- ${held.join("\n- ")}`);
}

/** What we know about the websites of these places, or undefined in a dry run that hasn't been told. */
async function websitesOf(places: OverturePlace[], bucket?: Bucket): Promise<Memory | undefined> {
  if (!bucket && !options.websites) {
    console.log("Websites are as Overture has them. To leave out dead ones, use --websites.");
    return undefined;
  }
  const before = bucket ? await recall(bucket) : emptyMemory();
  const asked = new Set(places.flatMap((place) => linksOf(place).website ?? []));
  // The check can fail or be skipped. Places still go out, with the last good links.
  const text = options.websites ? await readFile(options.websites, "utf8").catch(() => "") : "";
  const today = new Date().toISOString().slice(0, 10);
  const { day = today, looks = [], wrong = whatIsWrong(looks) } = readLooks(text, asked, today);
  if (wrong && options.websites) unchecked = `The check of websites went wrong: ${wrong}`;
  return learn(before, wrong ? [] : looks, day, asked);
}

/** The version that phones have now, asked as a phone does. A dry run compares with it. */
async function liveVersion() {
  const response = await fetch("https://tastediary.lucasggomees.workers.dev/places/current", {
    signal: AbortSignal.timeout(20_000),
  }).catch(() => undefined);
  if (response?.ok) return (await response.json()) as Version;
  console.log("Couldn't ask which version is live, so nothing is compared with it.");
  return undefined;
}

try {
  await main();
  if (unchecked) throw new Error(`${unchecked} The last good links stay. Everything else worked.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
