import type { Bucket } from "./bucket.ts";
import type { Links } from "../../app/src/link-format.ts";
import { chainMenu } from "./chain-menus.ts";
import { webAddress, wishFor } from "./links.ts";
import { ownersWishes } from "./owners-wishes.ts";
import { samePage } from "./look.ts";

// What we know about websites from one month to the next, and how a new look changes it.

/** What one look at a website found. A job without any key writes these, so they are read with care. */
export type Look = {
  url: string;
  /**
   * `gone`: its name no longer exists. `failed`: no page. `refused`: it turned a program down. `unsafe`: it
   * leads into a private network. `unsure`: we couldn't tell, or had no time to open it.
   */
  found: "works" | "refused" | "gone" | "failed" | "unsafe" | "unsure";
  /** The same page with https, or with or without "www.". */
  to?: string;
  menu?: string;
  /** There is a link to a menu, but it couldn't be opened this time. */
  isMenuUnsure?: true;
  /** For the log. */
  why?: string;
};

type Known = {
  /** The first of the days in a row on which it failed, like 2026-12-28. */
  failed?: string;
  /** Not shown. */
  isDead?: true;
  to?: string;
  menu?: string;
};

/** By the address in Overture. A website that isn't here was never looked at. */
export type Memory = Record<string, Known>;

/** `Object.create(null)`, because the keys come from strangers. */
export const emptyMemory = (): Memory => Object.create(null) as Memory;

/** Beside the versions, not in one: no phone can ask for it, and it changes each month. */
const memoryFile = "websites.json";

export async function recall(bucket: Bucket) {
  const text = await bucket.read(memoryFile);
  return Object.assign(emptyMemory(), text ? (JSON.parse(text) as Memory) : {});
}

export const remember = (memory: Memory, bucket: Bucket) =>
  bucket.write(memoryFile, Buffer.from(JSON.stringify(memory)), false);

/** More than this can't be the websites: something is wrong with the check, or with its network. */
const mostTrouble = 0.45;

/** The first line of a check says on which day it started, and the last one that it came to its end. */
export const firstLine = (day: string) => JSON.stringify({ day });
export const lastLine = JSON.stringify({ done: true });

type Check =
  | { day: string; looks: Look[]; wrong?: undefined }
  | { wrong: string; day?: undefined; looks?: undefined };

/** Reads what the check wrote, one look on each line, and leaves out what isn't as it should be. */
export function readLooks(text: string, asked: Set<string>, today: string): Check {
  const lines = text.trimEnd().split("\n");
  const day = dayIn(lines[0]!);
  const weekAgo = new Date(Date.parse(today) - 7 * 86_400_000).toISOString().slice(0, 10);
  if (!day || day > today || day < weekAgo) return { wrong: "It didn't start in the last week." };
  if (lines.at(-1) !== lastLine) return { wrong: "It didn't finish." };
  const looks = new Map<string, Look>();
  for (const line of lines) {
    const look = readLook(line);
    // The last line about a website counts: failures are tried again.
    if (look && asked.has(look.url)) looks.set(look.url, look);
  }
  return { day, looks: [...looks.values()] };
}

function dayIn(line: string) {
  const day = /^\{"day":"(\d{4}-\d\d-\d\d)"\}$/.exec(line)?.[1];
  return day && !Number.isNaN(Date.parse(day)) ? day : undefined;
}

function readLook(line: string): Look | undefined {
  let said: Partial<Record<keyof Look, unknown>> | null;
  try {
    said = JSON.parse(line) as typeof said;
  } catch {
    return undefined;
  }
  const { url, found, to, menu, isMenuUnsure } = said ?? {};
  if (typeof url !== "string" || !isFound(found)) return undefined;
  const better = typeof to === "string" ? webAddress(to) : undefined;
  const food = typeof menu === "string" ? webAddress(menu) : undefined;
  return {
    url,
    found,
    ...(better && samePage(url, better) && { to: better }),
    ...(food && { menu: food }),
    ...(isMenuUnsure === true && { isMenuUnsure }),
  };
}

const isFound = (found: unknown): found is Look["found"] =>
  ["works", "refused", "gone", "failed", "unsafe", "unsure"].includes(found as string);

/** Nothing when the check seems to have gone wrong itself. Then the last good links stay. */
export function whatIsWrong(looks: Look[]) {
  if (looks.length === 0) return "It found nothing.";
  const trouble = looks.filter(({ found }) => found === "gone" || found === "failed").length;
  const share = trouble / looks.length;
  return share > mostTrouble ? `${Math.round(share * 100)}% of websites failed.` : undefined;
}

/** What we know after these looks, on a day like 2026-12-28. Websites no longer in Overture are forgotten. */
export function learn(memory: Memory, looks: Look[], day: string, asked: Set<string>): Memory {
  const next = emptyMemory();
  for (const [url, known] of Object.entries(memory)) if (asked.has(url)) next[url] = known;
  for (const look of looks) next[look.url] = after(next[look.url] ?? {}, look, day);
  return next;
}

function after(known: Known, { found, to, menu, isMenuUnsure }: Look, day: string): Known {
  const { failed, isDead, ...good } = known;
  switch (found) {
    case "works":
      menu ??= isMenuUnsure && known.menu;
      return { ...(to && { to }), ...(menu && { menu }) };
    case "refused":
      return good;
    case "unsure":
      return known;
    case "gone":
    case "unsafe":
      return { ...known, isDead: true };
    case "failed":
      // One bad day isn't enough, and the same check can be published twice. A website that was dead stays
      // dead until it works.
      return isDead || (failed && day > failed)
        ? { ...known, isDead: true }
        : { ...good, failed: failed ?? day };
  }
}

/** The links to publish: only a website that somebody looked at and that isn't dead. */
export function shown({ website, ...others }: Links, memory: Memory, wishes = ownersWishes): Links {
  const known = website ? memory[website] : undefined;
  if (!website || !known || known.isDead) return others;
  const wish = wishFor(website, wishes);
  const menu = (typeof wish === "object" && wish.menu) || (known.menu ?? chainMenu(website));
  return { ...others, website: known.to ?? website, ...(menu && { menu }) };
}
