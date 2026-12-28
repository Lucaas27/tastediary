import { Parser } from "htmlparser2";
import { webAddress } from "./links.ts";

/** What we look at on a page. All of it was written by a stranger. */
export type Page = {
  title: string;
  /** In the order they come. `says` is the text, or what a screen reader would say. */
  links: { address: string; says: string }[];
  /** Addresses that the page itself tells search engines are its menu. */
  toldMenus: string[];
  /** How often something that looks like a price is there. */
  prices: number;
  /** Whether nearly nothing is written on it, and no price. */
  isBare: boolean;
  /** Whether a program can add to it. */
  hasCode: boolean;
  /** What the program that made it calls this page, such as "Menu/Index", when it says so. */
  madeBy: string;
};

const mostLinks = 1500;
const mostToldMenus = 20;
// A page can be made to take forever. These are far beyond what an honest one needs.
const mostOpenTags = 500;
const mostTime = 500;
const fewestLetters = 20;
const pieceLength = 16 * 1024;

export function readPage(html: string, from: string): Page {
  const page: Page = {
    title: "",
    links: [],
    toldMenus: [],
    prices: 0,
    isBare: true,
    hasCode: false,
    madeBy: "",
  };
  let letters = 0;
  let base = from;
  let link: { address: string; texts: string[]; label: string } | undefined;
  let inside: "title" | "data" | "code" | undefined;
  let data = "";
  let openTags = 0;
  const close = () => {
    if (link && page.links.length < mostLinks) {
      const says = tidy(link.texts.join(" ")) || tidy(link.label);
      page.links.push({ address: link.address, says: says.slice(0, 200) });
    }
    link = undefined;
  };
  const parser = new Parser({
    onopentag(name, attributes) {
      openTags++;
      if (attributes["data-page"]) page.madeBy ||= nameIn(attributes["data-page"]);
      if (name === "a") {
        close();
        const address = webAddress(attributes.href, base);
        const label = attributes["aria-label"] ?? attributes.title ?? "";
        if (address && attributes.href?.trim().startsWith("#") !== true) {
          link = { address, texts: [], label };
        }
      } else if (name === "base" && attributes.href)
        base = webAddress(attributes.href, from) ?? base;
      else if (name === "img" && link && attributes.alt) link.texts.push(attributes.alt);
      else if (name === "title") inside = "title";
      else if (name === "script") {
        inside = attributes.type === "application/ld+json" ? "data" : "code";
        data = "";
        page.hasCode = true;
      } else if (name === "style" || name === "svg") inside = "code";
    },
    ontext(text) {
      if (inside === "title") page.title = (page.title + text).slice(0, 300);
      else if (inside === "data") data += text;
      else if (inside !== "code") {
        if (letters < fewestLetters) letters += tidy(text).length;
        page.prices += text.match(/£\s?\d|\b\d{1,2}\.\d[05]\b/g)?.length ?? 0;
        if (link && link.texts.length < 50) link.texts.push(text);
      }
    },
    onclosetag(name) {
      openTags--;
      if (name === "a") close();
      else if (name === "script" && inside === "data") {
        for (const text of menusIn(data)) {
          const address = webAddress(text, base);
          if (address && page.toldMenus.length < mostToldMenus) page.toldMenus.push(address);
        }
      }
      if (["title", "script", "style", "svg"].includes(name)) inside = undefined;
    },
  });
  const started = Date.now();
  for (const piece of pieces(html)) {
    parser.write(piece);
    if (openTags > mostOpenTags || Date.now() - started > mostTime) break;
  }
  parser.end();
  close();
  page.title = tidy(page.title);
  page.isBare = letters < fewestLetters && page.prices === 0;
  return page;
}

/** Cut before a tag, so that no word is cut in two. */
function* pieces(html: string) {
  for (let from = 0; from < html.length;) {
    const next = html.indexOf("<", from + pieceLength);
    const to = next === -1 ? html.length : next;
    yield html.slice(from, to);
    from = to;
  }
}

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** Inertia, which Laravel sites use, starts its data with the name of the page that the server chose. */
const nameIn = (data: string) => /^\s*\{"component":"([^"]{1,100})"/.exec(data)?.[1] ?? "";

/** "hasMenu" or "menu" in a page's data for search engines, as https://schema.org/Restaurant has it. */
function menusIn(json: string) {
  const found: string[] = [];
  const look = (value: unknown, depth: number) => {
    if (typeof value !== "object" || value === null || depth > 8) return;
    for (const [key, inner] of Object.entries(value)) {
      if (found.length >= mostToldMenus) return;
      if (key === "hasMenu" || key === "menu") {
        for (const one of Array.isArray(inner) ? inner.slice(0, mostToldMenus) : [inner]) {
          if (typeof one === "string") found.push(one);
          else if (typeof one?.url === "string") found.push(one.url);
        }
      } else look(inner, depth + 1);
    }
  };
  try {
    look(JSON.parse(json), 0);
  } catch {
    // Often broken. The links on the page are still there.
  }
  return found;
}
