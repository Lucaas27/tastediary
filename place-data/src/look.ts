import { hostOf, siteOf } from "./links.ts";
import {
  isFile,
  isFrontPage,
  isTriedMenu,
  looksLikeMenu,
  menuLinks,
  menuToTry,
  type MenuLink,
} from "./menu-link.ts";
import { readPage, type Page } from "./page.ts";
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
    if (!address) {
      addresses.set(host, (address = publicAddressOf(host, web.lookUp)));
      // No answer isn't an answer to keep: the next one who asks may get one.
      address.catch((error: unknown) => {
        if (error instanceof NoPage && error.trouble === "failed") addresses.delete(host);
      });
    }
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
        await before;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      return work();
    })();
    // Only that it ended. Keeping each answer would fill the memory with a page of every site.
    sites.set(
      site,
      mine.then(
        () => {},
        () => {},
      ),
    );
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
      if (answer.status === 429) return nothing;
      if (answer.status >= 500) {
        if (answer.headers["cf-mitigated"]) return nothing;
        throw new NoPage("failed", `${answer.status} for robots.txt`);
      }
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

  /** On a group's site, only what is below the place's own page or is a file: the rest is the group's. */
  async function menuOf(
    html: string,
    url: string,
    isGroups: boolean,
  ): Promise<Pick<Look, "menu" | "isMenuUnsure">> {
    const front = readPage(html, url);
    if (isGroups) {
      const below = `${url.replace(/[?#].*|\/$/g, "")}/`;
      const isPlaces = (address: string) => address.startsWith(below) || isFile(address);
      front.links = front.links.filter(({ address }) => isPlaces(address));
      front.toldMenus = front.toldMenus.filter(isPlaces);
    }
    const links = menuLinks(front, url);
    if (links.length === 0) {
      const address = menuToTry(front, url);
      const menu = address ? await tryMenu(address, front, url) : false;
      return menu ? { menu } : menu === undefined ? { isMenuUnsure: true } : {};
    }
    let isMenuUnsure = false;
    for (const link of links) {
      const isMenu = await opensMenu(link, url, front);
      if (isMenu) return { menu: link.address };
      if (isMenu === undefined) isMenuUnsure = true;
    }
    return isMenuUnsure ? { isMenuUnsure } : {};
  }

  /** The page at an address, `false` when it isn't there, or `undefined` when we couldn't tell this time. */
  async function openPage(address: string) {
    const opened = await open(address).catch((error: unknown) => {
      if (error instanceof NoPage) return error.trouble;
      throw error;
    });
    // Turned down or in trouble today. A name that doesn't exist has no menu tomorrow either.
    if (typeof opened !== "object")
      return opened === "gone" || opened === "unsafe" ? false : undefined;
    const { status } = opened.answer;
    if (status === 200) return opened;
    return status >= 500 || refusals.has(status) ? undefined : false;
  }

  /** `undefined` when we couldn't tell this time. */
  async function opensMenu(link: MenuLink, from: string, front: Page) {
    const opened = await openPage(link.address);
    if (!opened) return opened;
    const { url, answer } = opened;
    const type = String(answer.headers["content-type"] ?? "text/html");
    if (!/^\s*(text\/html|application\/(xhtml|pdf)|image\/)/i.test(type)) return false;
    // Sites often send an old link to their front page.
    if (url === from || (isFrontPage(url) && !isFrontPage(link.address))) return false;
    if (!/html/i.test(type)) return true;
    const page = readPage(answer.body, url);
    // "Error", and nothing else. A long page may only have been cut before its words.
    if (page.isBare && !page.hasCode && answer.body.length < 10_000) return false;
    return !link.isGuess || looksLikeMenu(page, link, front);
  }

  async function tryMenu(address: string, front: Page, from: string) {
    const opened = await openPage(address);
    if (!opened) return opened;
    const page = readPage(opened.answer.body, opened.url);
    const isHere = siteOf(opened.url) === siteOf(from);
    return isHere && isTriedMenu(page, opened.url, front) && opened.url;
  }

  async function lookAt(url: string): Promise<Look> {
    try {
      const opened = await open(url);
      if (!opened) return { url, found: "refused" };
      const { status, headers, body } = opened.answer;
      if (refusals.has(status) || headers["cf-mitigated"]) return { url, found: "refused" };
      if (status !== 200) return { url, found: "failed", why: String(status) };
      const isOwn = isSameName(url, opened.url);
      const isMine = isOwn || isItsPageOn(url, opened.url);
      const menu = isMine ? await menuOf(body, opened.url, !isOwn) : {};
      const to = samePage(url, opened.url) ? opened.url : undefined;
      return { url, found: "works", ...(to && to !== url && { to }), ...menu };
    } catch (error) {
      // A page that breaks our own code must not end the look at all the others.
      if (!(error instanceof NoPage)) return { url, found: "unsure", why: `our mistake: ${error}` };
      const { trouble, message } = error;
      if (trouble !== "gone" && trouble !== "unsafe") return { url, found: trouble, why: message };
      // Only a website's own name can end it at once, not one that it leads to.
      const found = await addressOf(hostOf(url)).then(
        () => "failed" as const,
        () => trouble,
      );
      return { url, found, why: message };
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
    named(one) === named(other) ||
    startsAlike(named(one), named(other))
  );
}
const named = (site: string) => site.split(".")[0]!;

/** "oldbellpub.example" that moved to "oldbell-london.example". */
function startsAlike(one: string, other: string) {
  const [a, b] = [one, other].map((name) => name.replace(/^the|-/g, "")) as [string, string];
  return a.slice(0, 7) === b.slice(0, 7) && Math.min(a.length, b.length) >= 7;
}

/** "theoldbell.example" that leads to "pubgroup.example/pubs/the-old-bell" is still the same pub. */
function isItsPageOn(website: string, address: string) {
  const name = named(siteOf(website)).replace(/-/g, "");
  const folders = new URL(address).pathname.toLowerCase().split("/");
  return name.length >= 6 && folders.some((one) => one.replace(/[^a-z0-9]/g, "").includes(name));
}
