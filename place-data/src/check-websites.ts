import { createWriteStream } from "node:fs";
import { finished } from "node:stream/promises";
import { parseArgs } from "node:util";
import type { Whose } from "./deeper.ts";
import { lanesOf, openAll } from "./lanes.ts";
import { hostOf, linksOf, siteOf } from "./links.ts";
import { looker, patience, realWeb } from "./look.ts";
import { latestRelease, ukFoodAndDrink } from "./overture.ts";
import { NoPage } from "./safe-get.ts";
import { firstLine, lastLine, type Look } from "./websites.ts";

// Opens the website of every place and writes what it found, one look on each line. It reads pages that
// strangers wrote, so it must never run where there is a key. `publish.ts` reads the file later.

const { values: options } = parseArgs({
  options: {
    /** Where to write. */
    to: { type: "string", default: "looks.ndjson" },
    /** Stop opening websites after this long. The rest are only looked up by name. */
    minutes: { type: "string", default: "240" },
    /**
     * How many websites to have open at once. More only helps while the log says that the program is less
     * than about 70% busy: after that, answers wait to be read, and good websites look too slow.
     */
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
const whose = new Map<string, Whose[]>();
for (const place of places) {
  const { website } = linksOf(place);
  if (!website) continue;
  const { name, town, street, postcode } = place;
  const those = whose.get(website);
  if (those) those.push({ name, town, street, postcode });
  else whose.set(website, [{ name, town, street, postcode }]);
}
const websites = [...whose.keys()];
const bySite = Map.groupBy(websites, siteOf);
console.log(`${places.length} places, ${websites.length} websites on ${bySite.size} sites`);

const file = createWriteStream(options.to);
file.write(`${firstLine(new Date(started).toISOString().slice(0, 10))}\n`);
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
const { addressOf, lookAt, machineOf } = looker(realWeb);
const exists = (host: string) =>
  addressOf(host).then(
    () => true,
    () => false,
  );
const machines = new Map<string, string>();
/** Finds the machine of each site. Returns the sites with a name that got no answer, unless it's the last try. */
async function lookUpNames(sites: [string, string[]][], most: number, isLast: boolean) {
  const unanswered: [string, string[]][] = [];
  await each(sites, most, async ([site, urls]) => {
    let machine: string | undefined;
    for (const [host, those] of Map.groupBy(urls, hostOf)) {
      try {
        const address = await addressOf(host);
        // One lane for each site, also when "www." is on another machine, or it would be opened twice.
        machine ??= address;
      } catch (error) {
        if (!(error instanceof NoPage)) throw error;
        if (error.trouble === "failed" && !isLast) {
          unanswered.push([site, bySite.get(site)!]);
          return;
        }
        // "www.example.com" can be missing by mistake while "example.com" is still there.
        const other = host.startsWith("www.") ? host.slice(4) : `www.${host}`;
        const isMistake = error.trouble === "gone" && (await exists(other));
        const found = isMistake ? "failed" : error.trouble;
        for (const url of those) write({ url, found, why: error.message });
        const left = (bySite.get(site) ?? []).filter((url) => hostOf(url) !== host);
        bySite.set(site, left);
      }
    }
    if (machine) machines.set(site, machine);
  });
  return unanswered;
}
// On GitHub's machines about one name in fifteen got no answer in time, and on a Mac one in a thousand. Each
// is a website that nobody would open, so ask again, more slowly.
const unanswered = await lookUpNames([...bySite], 100, false);
console.log(`${since(started)}: asking for ${unanswered.length} names again`);
await lookUpNames(unanswered, 50, true);
console.log(`Looked up every name in ${since(started)}`, counts);

// Then the pages.
const { lanes, most } = lanesOf(
  [...machines.keys()].map((site) => [site, bySite.get(site)!]),
  (site) => machines.get(site)!,
);
for (const [machine, atMost] of most) machineOf(machine).most = atMost;
const longest = lanes.slice(0, 5).map((lane) => `${lane.length} from ${siteOf(lane[0]!)}`);
console.log(`${since(started)}: opening them in ${lanes.length} lanes`, longest);

const progress = { opened: 0, again: 0, unopened: 0 };
let measured = performance.eventLoopUtilization();
const reporting = setInterval(() => {
  const now = performance.eventLoopUtilization();
  const busy = Math.round(100 * performance.eventLoopUtilization(now, measured).utilization);
  measured = now;
  const megabytes = Math.round(process.memoryUsage.rss() / 1024 ** 2);
  const about = { ...counts, menus, ...progress, busy: `${busy}%`, megabytes };
  console.log(`${since(started)}: ${JSON.stringify(about)}`);
}, minute);
await openAll(
  lanes,
  {
    lookAt: (url) => lookAt(url, whose.get(url)),
    write,
    atOnce,
    patience,
    deadline,
    lastDeadline: deadline + 15 * minute,
  },
  progress,
);
clearInterval(reporting);
file.end(`${lastLine}\n`);
await finished(file);

const often = Object.entries(reasons)
  .toSorted((a, b) => b[1] - a[1])
  .slice(0, 25);
console.log(
  `Done in ${since(started)}`,
  { ...counts, menus, ...progress },
  Object.fromEntries(often),
);

function since(start: number) {
  return `${((Date.now() - start) / minute).toFixed(1)} min`;
}
// A connection that never ends must not keep the job waiting.
process.exit(0);
