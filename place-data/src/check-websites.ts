import { createWriteStream } from "node:fs";
import { finished } from "node:stream/promises";
import { parseArgs } from "node:util";
import { hostOf, linksOf, siteOf } from "./links.ts";
import { looker, realWeb } from "./look.ts";
import { latestRelease, ukFoodAndDrink } from "./overture.ts";
import { NoPage } from "./safe-get.ts";
import type { Look } from "./websites.ts";

// Opens the website of every place and writes what it found, one look on each line. It reads pages that
// strangers wrote, so it must never run where there is a key. `publish.ts` reads the file later.

const { values: options } = parseArgs({
  options: {
    /** Where to write. */
    to: { type: "string", default: "looks.ndjson" },
    /** Stop opening websites after this long. The rest are only looked up by name. */
    minutes: { type: "string", default: "240" },
    /** How many websites to have open at once. */
    "at-once": { type: "string", default: "200" },
    /** Only places in this box: west, south, east and north. For a trial. */
    within: { type: "string" },
  },
});

/** Runs through the list with so many at once. */
async function each<T>(list: T[], atOnce: number, work: (one: T) => Promise<void>) {
  const waiting = list.values();
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (const one of waiting) await work(one);
    }),
  );
}

const minute = 60_000;
const started = Date.now();
const deadline = started + Number(options.minutes) * minute;
const atOnce = Number(options["at-once"]);

const [west, south, east, north] = (options.within ?? "-90,0,90,90").split(",").map(Number) as [
  number,
  number,
  number,
  number,
];
const places = (await ukFoodAndDrink(await latestRelease())).filter(
  ({ longitude, latitude }) =>
    longitude >= west && longitude <= east && latitude >= south && latitude <= north,
);
// Branches that share a page are here once.
const websites = [...new Set(places.flatMap((place) => linksOf(place).website ?? []))];
const bySite = Map.groupBy(websites, siteOf);
console.log(`${places.length} places, ${websites.length} websites on ${bySite.size} sites`);

const file = createWriteStream(options.to);
const counts: Record<string, number> = {};
const reasons: Record<string, number> = {};
let menus = 0;
function write(look: Look) {
  file.write(`${JSON.stringify(look)}\n`);
  counts[look.found] = (counts[look.found] ?? 0) + 1;
  if (look.why) reasons[look.why] = (reasons[look.why] ?? 0) + 1;
  if (look.menu) menus++;
}

// First the names, all of them, which is quick. A website that we have no time to open is at least known
// to exist.
const { lookAt, addressOf, machineOf } = looker(realWeb);
const exists = (host: string) =>
  addressOf(host).then(
    () => true,
    () => false,
  );
const byMachine = new Map<string, string[]>();
await each([...bySite], 100, async ([site, urls]) => {
  let machine: string | undefined;
  for (const [host, those] of Map.groupBy(urls, hostOf)) {
    try {
      const address = await addressOf(host);
      // One lane for each site, also when "www." is on another machine, or it would be opened twice.
      machine ??= address;
    } catch (error) {
      if (!(error instanceof NoPage)) throw error;
      // "www.example.com" can be missing by mistake while "example.com" is still there.
      const other = host.startsWith("www.") ? host.slice(4) : `www.${host}`;
      const isMistake = error.trouble === "gone" && (await exists(other));
      const found = isMistake ? "failed" : error.trouble;
      for (const url of those) write({ url, found, why: error.message });
      const left = (bySite.get(site) ?? []).filter((url) => hostOf(url) !== host);
      bySite.set(site, left);
    }
  }
  if (!machine) return;
  const others = byMachine.get(machine);
  if (others) others.push(site);
  else byMachine.set(machine, [site]);
});
console.log(`Looked up every name in ${since(started)}`, counts);

// Then the pages. Each lane is a few sites of one machine, one after another, so that no machine gets many
// requests at once. In a random order, so that a run that ends early leaves out different ones each month.
const shuffled = <T>(list: T[]) =>
  list
    .map((one) => ({ one, at: Math.random() }))
    .toSorted((a, b) => a.at - b.at)
    .map(({ one }) => one);
const lanes: string[][] = [];
for (const [address, sites] of byMachine) {
  const most = Math.min(8, 2 + Math.floor(sites.length / 100));
  machineOf(address).most = most;
  const mine: string[][] = Array.from({ length: Math.min(most, sites.length) }, () => []);
  for (const [index, site] of shuffled(sites).entries()) mine[index % mine.length]!.push(site);
  lanes.push(...mine);
}
// The longest first, or the last ones would keep everyone waiting.
const work = ([...lane]: string[]) => lane.reduce((sum, site) => sum + bySite.get(site)!.length, 0);
const inOrder = shuffled(lanes).toSorted((a, b) => Number(work(b) > 50) - Number(work(a) > 50));

const again: string[] = [];
let unopened = 0;
let done = 0;
const reporting = setInterval(() => {
  console.log(`${since(started)}: opened ${done}`, counts, { menus });
}, minute);
await each(inOrder, atOnce, async (lane) => {
  for (const site of lane) {
    for (const url of bySite.get(site)!) {
      if (Date.now() > deadline) {
        unopened++;
        write({ url, found: "unsure", why: "no time" });
        continue;
      }
      const look = await lookAt(url);
      done++;
      if (look.found === "failed") again.push(url);
      else write(look);
    }
  }
});

// Once more for each failure, now that some time has passed.
console.log(`${since(started)}: trying ${again.length} failures again`);
const second = looker(realWeb);
await each([...Map.groupBy(shuffled(again), siteOf).values()], atOnce, async (urls) => {
  for (const url of urls) {
    write(
      Date.now() > deadline + 15 * minute
        ? { url, found: "unsure", why: "no time" }
        : await second.lookAt(url),
    );
  }
});
clearInterval(reporting);
file.end();
await finished(file);

const often = Object.entries(reasons)
  .toSorted((a, b) => b[1] - a[1])
  .slice(0, 25);
console.log(`Done in ${since(started)}`, { ...counts, menus, unopened }, Object.fromEntries(often));

function since(start: number) {
  return `${((Date.now() - start) / minute).toFixed(1)} min`;
}
// A connection that never ends must not keep the job waiting.
process.exit(0);
