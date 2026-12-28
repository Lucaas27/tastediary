import { hostOf, siteOf } from "./links.ts";
import { isFrontPage, menuLinks } from "./menu-link.ts";
import { readPage } from "./page.ts";
import { everything, nothing, readRobots, type Robots } from "./robots.ts";
import {
  getOnce,
  NoPage,
  publicAddressOf,
  redirectOf,
  type Answer,
  type Lookup,
} from "./safe-get.ts";
import type { Look } from "./websites.ts";

/** What looking at websites needs from the world. Tests bring their own. */
export type Web = {
  lookUp?: Lookup;
  get: (url: string, address: string) => Promise<Answer>;
  /** How long to leave a site alone between two pages, in milliseconds. */
  gap: number;
};

export const realWeb: Web = { get: getOnce, gap: 1000 };

/** Answers of sites that work, but turn down programs. */
const refusals = new Set([202, 401, 403, 405, 406, 418, 429, 451, 999]);
const mostRedirects = 5;
const longestGap = 30;

/** Opens websites politely: one page at a time from each site, and few at once from each machine. */
export function looker(web: Web) {
  const robots = new Map<string, Promise<Robots>>();
  const addresses = new Map<string, Promise<string>>();
  const sites = new Map<string, Promise<unknown>>();
  const machines = new Map<string, { busy: number; waiting: (() => void)[]; most: number }>();

  function addressOf(host: string) {
    let address = addresses.get(host);
    if (!address) addresses.set(host, (address = publicAddressOf(host, web.lookUp)));
    return address;
  }

  /** A machine that has thousands of sites is a big company's, so it gets a few more at once. */
  function machineOf(address: string) {
    let machine = machines.get(address);
    if (!machine) machines.set(address, (machine = { busy: 0, waiting: [], most: 2 }));
    return machine;
  }

  async function onMachine<T>(address: string, work: () => Promise<T>) {
    const machine = machineOf(address);
    while (machine.busy >= machine.most) {
      await new Promise<void>((resolve) => machine.waiting.push(resolve));
    }
    machine.busy++;
    try {
      return await work();
    } finally {
      machine.busy--;
      machine.waiting.shift()?.();
    }
  }

  /** After the last request to this site has ended, and a pause. */
  function inTurn<T>(site: string, delay: number, work: () => Promise<T>) {
    const before = sites.get(site);
    const mine = (async () => {
      if (before) {
        await before.catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      return work();
    })();
    sites.set(site, mine);
    return mine;
  }

  async function ask(url: string, delay = web.gap) {
    const address = await addressOf(hostOf(url));
    return inTurn(siteOf(url), delay, () => onMachine(address, () => web.get(url, address)));
  }

  function robotsOf(url: string) {
    const { origin } = new URL(url);
    let found = robots.get(origin);
    if (!found) robots.set(origin, (found = askRobots(origin)));
    return found;
  }

  async function askRobots(origin: string): Promise<Robots> {
    let url = `${origin}/robots.txt`;
    for (let step = 0; step <= mostRedirects; step++) {
      const answer = await ask(url);
      const next = redirectOf(answer, url);
      if (next) {
        url = next;
        continue;
      }
      // No rules means that everything is allowed. A server in trouble hasn't said, so we stay out.
      if (answer.status >= 500 || answer.status === 429) return nothing;
      return answer.status === 200 ? readRobots(answer.body) : everything;
    }
    return everything;
  }

  /** Follows redirects, asking each site first. `undefined` when one doesn't want to be opened. */
  async function open(first: string) {
    let url = first;
    for (let step = 0; step <= mostRedirects; step++) {
      const rules = await robotsOf(url);
      const { pathname, search } = new URL(url);
      if (!rules.allows(pathname + search)) return undefined;
      const gap = Math.max(web.gap, Math.min(rules.delay, longestGap) * 1000);
      const answer = await ask(url, gap);
      const next = redirectOf(answer, url);
      if (!next) {
        if (answer.status >= 300 && answer.status < 400)
          throw new NoPage("failed", "leads nowhere");
        return { url, answer };
      }
      url = next;
    }
    throw new NoPage("failed", "too many redirects");
  }

  async function menuOf(html: string, url: string) {
    for (const address of menuLinks(readPage(html, url), url)) {
      const opened = await open(address).catch(() => undefined);
      if (!opened || opened.answer.status !== 200) continue;
      const type = String(opened.answer.headers["content-type"] ?? "text/html");
      if (!/^\s*(text\/html|application\/(xhtml|pdf)|image\/)/i.test(type)) continue;
      // Sites often send an old link to their front page.
      if (isFrontPage(opened.url) || opened.url === url) continue;
      return address;
    }
    return undefined;
  }

  async function lookAt(url: string): Promise<Look> {
    try {
      const opened = await open(url);
      if (!opened) return { url, found: "refused" };
      const { status, headers, body } = opened.answer;
      if (refusals.has(status) || headers["cf-mitigated"]) return { url, found: "refused" };
      if (status !== 200) return { url, found: "failed", why: String(status) };
      const menu = isSameName(url, opened.url) ? await menuOf(body, opened.url) : undefined;
      const to = samePage(url, opened.url) ? opened.url : undefined;
      return { url, found: "works", ...(to && to !== url && { to }), ...(menu && { menu }) };
    } catch (error) {
      if (!(error instanceof NoPage)) throw error;
      const { trouble, message } = error;
      return { url, found: trouble, why: message };
    }
  }

  return { lookAt, addressOf, machineOf };
}

/** Whether only "http" or "www." changed, so that the newer address is safe to show instead. */
export function samePage(a: string, b: string) {
  const [one, other] = [new URL(a), new URL(b)];
  return (
    siteOf(a) === siteOf(b) &&
    one.pathname === other.pathname &&
    one.search === other.search &&
    other.protocol === "https:"
  );
}

/**
 * Whether a site moved from "example.co.uk" to "example.com" at most. A place that has closed often sends
 * people to another one, whose menu isn't its own.
 */
function isSameName(a: string, b: string) {
  const [one, other] = [siteOf(a), siteOf(b)];
  return (
    one === other ||
    other.endsWith(`.${one}`) ||
    one.endsWith(`.${other}`) ||
    named(one) === named(other)
  );
}
const named = (site: string) => site.split(".")[0];
