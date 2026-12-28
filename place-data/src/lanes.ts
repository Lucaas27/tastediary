import type { Look } from "./websites.ts";

// Shares out the websites, so that many are open at once and still few on each site or machine.

const shuffled = <T>(list: T[]) =>
  list
    .map((one) => ({ one, at: Math.random() }))
    .toSorted((a, b) => a.at - b.at)
    .map(({ one }) => one);

/**
 * How long a site takes, in requests: each waits a second for the one before, so little else counts. The
 * one more is for its robots.txt.
 */
const requestsOf = (urls: string[]) => urls.length + 1;

/** How many requests one machine gets at once. One that has hundreds of sites is a big company's. */
export const mostFor = (sites: number) => Math.min(8, 2 + Math.floor(sites / 100));

/**
 * Lanes of websites. Each is a few sites of one machine, opened one after another. The one that takes
 * longest is first, or it would keep everyone waiting at the end. The rest is in a random order, so that a
 * run that ends early leaves out different websites each month.
 */
export function lanesOf(
  sites: Iterable<[site: string, urls: string[]]>,
  machineOf: (site: string) => string,
): { lanes: string[][]; most: Map<string, number> } {
  const most = new Map<string, number>();
  const all: { urls: string[]; requests: number }[] = [];
  for (const [machine, those] of Map.groupBy(sites, ([site]) => machineOf(site))) {
    const atOnce = mostFor(those.length);
    most.set(machine, atOnce);
    const mine = Array.from({ length: Math.min(atOnce, those.length) }, () => ({
      urls: [] as string[],
      requests: 0,
    }));
    const longestFirst = shuffled(those).toSorted((a, b) => b[1].length - a[1].length);
    for (const [, urls] of longestFirst) {
      const lane = mine.reduce((least, one) => (one.requests < least.requests ? one : least));
      // Not in the order they came, where pages of one kind can follow each other.
      for (const url of shuffled(urls)) lane.urls.push(url);
      lane.requests += requestsOf(urls);
    }
    all.push(...mine);
  }
  const lanes = shuffled(all)
    .toSorted((a, b) => b.requests - a.requests)
    .map(({ urls }) => urls);
  return { lanes, most };
}

type Work = {
  lookAt: (url: string) => Promise<Look>;
  write: (look: Look) => void;
  /** How many lanes to have open at once. */
  atOnce: number;
  /** How long to leave a website that failed before trying it once more, in milliseconds. */
  patience: number;
  /** No website is opened after this. */
  deadline: number;
  /** No website is tried again after this. */
  lastDeadline: number;
};

type Failed = { url: string; /** When it may be tried again. */ from: number };

/**
 * Opens every website, and once more each one that failed, while the others go on. Writes one look for
 * each, and keeps `counts` up to date.
 */
export async function openAll(
  lanes: string[][],
  { lookAt, write, atOnce, patience, deadline, lastDeadline }: Work,
  counts = { opened: 0, again: 0, unopened: 0 },
) {
  /** The next lane that nobody has started. */
  let next = 0;
  let busy = 0;
  /** What failed in lanes that have ended, in the order in which it may be tried again. */
  const later: Failed[][] = [];

  async function tryAgain({ url }: Failed) {
    if (Date.now() > lastDeadline) return write({ url, found: "unsure", why: "no time" });
    counts.again++;
    write(await lookAt(url));
  }

  async function openLane(urls: string[]) {
    const failed: Failed[] = [];
    for (const url of urls) {
      // A long lane tries again by itself, so that its failures don't all wait for its end.
      while (failed[0] && failed[0].from <= Date.now()) await tryAgain(failed.shift()!);
      if (Date.now() > deadline) {
        counts.unopened++;
        write({ url, found: "unsure", why: "no time" });
        continue;
      }
      const look = await lookAt(url);
      counts.opened++;
      if (look.found === "failed") failed.push({ url, from: Date.now() + patience });
      else write(look);
    }
    if (failed.length > 0) later.push(failed);
  }

  async function work() {
    for (;;) {
      const isDue = later.length > 0 && later[0]!.at(-1)!.from <= Date.now();
      const failed = isDue ? later.shift() : undefined;
      if (!failed && next >= lanes.length) {
        // Another lane can still leave some to try again.
        if (busy === 0 && later.length === 0) return;
        await new Promise((resolve) => setTimeout(resolve, Math.min(1000, patience)));
        continue;
      }
      busy++;
      try {
        if (failed) for (const one of failed) await tryAgain(one);
        else await openLane(lanes[next++]!);
      } finally {
        busy--;
      }
    }
  }
  await Promise.all(Array.from({ length: atOnce }, work));
  return counts;
}
