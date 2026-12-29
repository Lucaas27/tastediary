import { chainMenu } from "./chain-menus.ts";
import { deeperLink, deeperMenu, isAbout, type Whose } from "./deeper.ts";
import { hostOf, siteOf } from "./links.ts";
import {
  isFile,
  isFrontPage,
  isTriedMenu,
  looksLikeMenu,
  menuLinks,
  menuToTry,
  showsMenu,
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
  /** How long a website in trouble is left alone before it is tried again, in milliseconds. */
  patience?: number;
};

export const patience = 5 * 60_000;
export const realWeb: Web = { get: getOnce, gap: 1000 };

/** Answers of sites that work, but turn down programs. */
const isRefusal = (status: number) =>
  [202, 401, 403, 405, 406, 418, 429, 451, 999].includes(status);
/** What we saw at a link that says "menu", or in `guess` at one that doesn't. Never the page itself. */
type Seen = { url: string; isPage: boolean; guess?: boolean };

/** A page shorter than this is all there is. A longer one may only have been cut before its words. */
const shortPage = 10_000;
const mostRedirects = 5;
const longestGap = 30;
/** After this many of a site's pages in a row turned us down, and none ever worked, the others would too. */
const enoughRefusals = 20;

/** Opens websites politely: one page at a time from each site, and few at once from each machine. */
export function looker(web: Web) {
  const robots = new Map<string, { rules: Promise<Robots>; failed?: number }>();
  const addresses = new Map<string, Promise<string>>();
  const sites = new Map<string, Promise<unknown>>();
  const machines = new Map<string, { busy: number; waiting: (() => void)[]; most: number }>();
  /** How many pages in a row each site refused, or `works` once one worked. */
  const refused = new Map<string, number | "works">();
  /** What we saw at the menus that we opened: all the branches of a chain often link to the same one. */
  const menus = new Map<string, Seen>();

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
    // One that failed holds for all the pages that come soon after it, and is asked for again later.
    if (!found || (found.failed && Date.now() - found.failed >= (web.patience ?? patience))) {
      const asked = { rules: askRobots(origin), failed: undefined as number | undefined };
      asked.rules.catch(() => (asked.failed = Date.now()));
      robots.set(origin, (found = asked));
    }
    return found.rules;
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

  type Found = Pick<Look, "menu" | "isMenuUnsure">;

  /** On a group's site, only what is below the place's own page or is a file: the rest is the group's. */
  async function menuOf(
    html: string,
    url: string,
    isGroups: boolean,
    whose: Whose[],
  ): Promise<Found> {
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
      if (menu) return { menu };
      if (menu === undefined) return { isMenuUnsure: true };
    }
    let isMenuUnsure = false;
    /** The first page that we only guessed at and that isn't a menu. It may still lead to one. */
    let near: { page: Page; url: string } | undefined;
    for (const link of links) {
      const isMenu = await opensMenu(link, url, front, (page, at) => (near ??= { page, url: at }));
      if (isMenu) return { menu: link.address };
      if (isMenu === undefined) isMenuUnsure = true;
    }
    if (isMenuUnsure) return { isMenuUnsure };
    // Never more than five pages for one website: this one, the menus tried, one deeper and its menu. The
    // chains whose menu we looked up ourselves need none.
    const isEnough = isGroups || (!near && links.length > 2) || chainMenu(url) !== undefined;
    return isEnough ? {} : lookDeeper(html, url, front, whose, near);
  }

  /** Looks for a menu on one more page of the site: the one we have just seen, or else the likeliest. */
  async function lookDeeper(
    frontHtml: string,
    from: string,
    front: Page,
    whose: Whose[],
    near?: { page: Page; url: string },
  ): Promise<Found> {
    if (near && siteOf(near.url) !== siteOf(from)) return {};
    if (!near) {
      const deeper = deeperLink(front, from, whose);
      const opened = deeper && (await openPage(deeper.address));
      if (deeper && opened === undefined) return { isMenuUnsure: true };
      if (!opened || siteOf(opened.url) !== siteOf(from) || isFrontPage(opened.url)) return {};
      const { url, answer } = opened;
      if (!/html/i.test(String(answer.headers["content-type"] ?? "text/html"))) return {};
      if (deeper.isBranch && !isAbout(answer.body, frontHtml, whose)) return {};
      near = { page: readPage(answer.body, url), url };
      if (deeper.canBeMenu && showsMenu(near.page)) return { menu: url };
    }
    const link = deeperMenu(near.page, near.url, front, whose);
    if (!link) return {};
    const isMenu = await opensMenu(link, from, front);
    return isMenu ? { menu: link.address } : isMenu === undefined ? { isMenuUnsure: true } : {};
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
    return status >= 500 || isRefusal(status) ? undefined : false;
  }

  /** `undefined` when we couldn't tell this time. `noMenu` gets the page of a guess that was wrong. */
  async function opensMenu(
    link: MenuLink,
    from: string,
    front: Page,
    noMenu?: (page: Page, url: string) => void,
  ) {
    let seen = menus.get(link.address);
    if (!seen || (link.isGuess && seen.isPage && seen.guess === undefined)) {
      const opened = await openPage(link.address);
      // Gone is an answer to keep too, but not trouble that may be over at the next branch.
      if (opened === undefined) return undefined;
      seen = opened ? see(link, opened, front, noMenu) : { url: "", isPage: false };
      menus.set(link.address, seen);
    }
    // Sites often send an old link to their front page.
    return seen.url !== from && seen.isPage && (!link.isGuess || seen.guess === true);
  }

  function see(
    link: MenuLink,
    { url, answer }: { url: string; answer: Answer },
    front: Page,
    noMenu?: (page: Page, url: string) => void,
  ): Seen {
    const type = String(answer.headers["content-type"] ?? "text/html");
    if (!/^\s*(text\/html|application\/(xhtml|pdf)|image\/)/i.test(type))
      return { url, isPage: false };
    if (isFrontPage(url) && !isFrontPage(link.address)) return { url, isPage: false };
    if (!/html/i.test(type)) return { url, isPage: true, guess: true };
    // Reading pages is most of the work, and a long one needs it only for a guess.
    const isShort = answer.body.length < shortPage;
    if (!isShort && !link.isGuess) return { url, isPage: true };
    const page = readPage(answer.body, url);
    // "Error", and nothing else.
    if (page.isBare && !page.hasCode && isShort) return { url, isPage: false };
    if (!link.isGuess) return { url, isPage: true };
    const guess = looksLikeMenu(page, link, front);
    if (!guess) noMenu?.(page, url);
    return { url, isPage: true, guess };
  }

  async function tryMenu(address: string, front: Page, from: string) {
    const opened = await openPage(address);
    if (!opened) return opened;
    const page = readPage(opened.answer.body, opened.url);
    const isHere = siteOf(opened.url) === siteOf(from);
    return isHere && isTriedMenu(page, opened.url, front) && opened.url;
  }

  /** Remembers whether a site turns us down. Only its own answers count, not those of a site it leads to. */
  function noteAnswer(url: string, from: string, found: Look["found"]) {
    const site = siteOf(url);
    const before = refused.get(site) ?? 0;
    if (before === "works") return;
    if (found === "works") refused.set(site, "works");
    else refused.set(site, found === "refused" && siteOf(from) === site ? before + 1 : 0);
  }

  /** `whose` are the places that have this website. Without them, no branch's page is trusted. */
  async function lookAt(url: string, whose: Whose[] = []): Promise<Look> {
    const refusals = refused.get(siteOf(url)) ?? 0;
    if (refusals !== "works" && refusals >= enoughRefusals) {
      return { url, found: "refused", why: "like the rest of its site" };
    }
    try {
      const opened = await open(url);
      // Its robots.txt can say no to some pages only, and we have asked for none of them.
      if (!opened) return { url, found: "refused" };
      const { status, headers, body } = opened.answer;
      const isRefused = isRefusal(status) || Boolean(headers["cf-mitigated"]);
      noteAnswer(url, opened.url, isRefused ? "refused" : status === 200 ? "works" : "failed");
      if (isRefused) return { url, found: "refused" };
      if (status !== 200) return { url, found: "failed", why: String(status) };
      const isOwn = isSameName(url, opened.url);
      const isMine = isOwn || isItsPageOn(url, opened.url);
      const menu = isMine ? await menuOf(body, opened.url, !isOwn, whose) : {};
      const to = samePage(url, opened.url) ? opened.url : undefined;
      return { url, found: "works", ...(to && to !== url && { to }), ...menu };
    } catch (error) {
      noteAnswer(url, url, "failed");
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
