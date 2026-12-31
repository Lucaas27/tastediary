import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AccountProblem, call, readAccount, send } from "./account";
import { ratingOf, type Rating } from "./dish-ratings";
import type { MyTaste } from "./my-taste";
import { neverFinder } from "./never";
import { noteOrderServer, useIsOrderOnServer } from "./order-choice";
import { listed, type Place } from "./places";
import { foodsKnown } from "./food-words";
import { isListOf, isRecord } from "./records";

// "What should I order?" The phone reads the menu and makes a short summary of this person's taste, our
// server has an AI choose from those, and the phone checks every part of the answer again. See "What
// should I order?" in docs/architecture.md for what the server takes and gives.

/** What it said last time stays until it says something else, so that no screen waits for it. */
async function askWhetherOn() {
  try {
    const response = await send("GET", "/what-to-order");
    const answer: unknown = response.ok ? await response.json() : undefined;
    if (isRecord(answer) && typeof answer.on === "boolean") noteOrderServer(answer.on);
  } catch {
    // No signal.
  }
}

/** Whether to show the button at all. Nobody sees it until the server has it on. */
export function useCanOrder() {
  useFocusEffect(useCallback(() => void askWhetherOn(), []));
  return useIsOrderOnServer();
}

// What is sent.

export type Line = { name: string; pence?: number };
type Rated = { name: string; rating: Rating };
export type Order = {
  menu: Line[];
  taste: MyTaste & { dishes: Rated[]; kinds: Rated[]; fancies: string | null };
};

/** The server's own limits. It turns down anything more, and any field it doesn't know. */
const most = {
  lines: 200,
  line: 100,
  menu: 12_000,
  pence: 100_000,
  words: 20,
  food: 80,
  dishes: 60,
  fancies: 120,
};

const tidy = (words: string) => words.replaceAll(/\s+/g, " ").trim();
const cut = (words: string, longest: number) => tidy(tidy(words).slice(0, longest));
/** As the server compares two names. */
const plain = (words: string) =>
  tidy(words.normalize("NFKD").replaceAll(/[^\p{L}\p{N}\s]/gu, "")).toLowerCase();
export const isSameDish = (a: string, b: string) => plain(a) === plain(b);

/**
 * A menu often starts with the name of the place, which says where someone is. A line with a price stays,
 * because it is a dish: "Pho" at Pho.
 *
 * `near` are the names of the places close by, for when nobody said where they are. One that is only a
 * food or a heading, such as "Fried Chicken", says nothing about where, and is often a dish. When the
 * phone knows no place at all, the name stays in, as any other line does.
 */
export function withoutPlace(
  menu: Line[],
  place?: string,
  near: string[] = [],
  /** What the public list calls it now, which a saved place that was joined with another may not. */
  publicName?: string,
): Line[] {
  const telling = near.filter((name) => !headings.has(plain(name)) && !foodsKnown(name));
  const names = new Set([place ?? "", publicName ?? "", ...telling].map(plain).filter(Boolean));
  const phrases = [...names].filter((name) => name.includes(" ")).map((name) => ` ${name} `);
  return menu.filter(({ name: line, pence }) => {
    if (pence !== undefined) return true;
    const words = plain(line);
    return !names.has(words) && !phrases.some((phrase) => ` ${words} `.includes(phrase));
  });
}

function linesSent(menu: Line[]) {
  const lines: Line[] = [];
  let room = most.menu;
  for (const { name, pence } of menu) {
    const words = cut(name, most.line);
    if (words === "") continue;
    room -= words.length;
    if (lines.length === most.lines || room < 0) break;
    const isPrice = pence !== undefined && Number.isInteger(pence) && pence >= 0;
    lines.push({ name: words, ...(isPrice && pence <= most.pence && { pence }) });
  }
  return lines;
}

/**
 * How someone found each dish the last time at each place. Here goes first, and then the latest. "Not
 * again" counts only here: another kitchen may make it well.
 */
function dishesRated(places: Place[], here: Place | undefined) {
  const last = places.flatMap((place) => {
    const isHere = place.id === here?.id;
    const rated = new Map<string, Rated & { isHere: boolean; day: string }>();
    // The latest visit is first.
    for (const { visitedOn: day, dishRatings } of place.visits) {
      for (const { dish, rating } of dishRatings) {
        const name = cut(dish, most.line);
        if (name && !rated.has(plain(name))) rated.set(plain(name), { name, rating, isHere, day });
      }
    }
    return [...rated.values()].filter(({ rating }) => isHere || rating !== "not-again");
  });
  last.sort((a, b) => Number(b.isHere) - Number(a.isHere) || b.day.localeCompare(a.day));
  const found = new Map<string, Rated>();
  for (const { name, rating } of last) {
    if (!found.has(plain(name))) found.set(plain(name), { name, rating });
  }
  const all = [...found.values()];
  // An OK says the least.
  return [
    ...all.filter(({ rating }) => rating !== "ok"),
    ...all.filter((one) => one.rating === "ok"),
  ].slice(0, most.dishes);
}

/** Kinds of food that a dish's own name says. */
const kindsOfFood =
  "biryani,burger,curry,dumpling,kebab,laksa,lasagne,noodle,omelette,pancake,pasta,pie,pizza,ramen,risotto,salad,sandwich,soup,steak,stew,sushi,taco,wrap".split(
    ",",
  );
/** A kind of food counts once two different dishes of it say the same, and none says the opposite. */
function kindsRated(dishes: Rated[]): Rated[] {
  return kindsOfFood.flatMap((kind): Rated[] => {
    const word = new RegExp(`\\b${kind.replace(/y$/, "(?:y|ies)")}(?:e?s)?\\b`, "i");
    const all = dishes.filter(({ name }) => word.test(name)).map(({ rating }) => rating);
    const count = (rating: Rating) => all.filter((one) => one === rating).length;
    if (count("loved") > 1 && count("not-again") === 0) return [{ name: kind, rating: "loved" }];
    if (count("not-again") > 1 && count("loved") === 0) {
      return [{ name: kind, rating: "not-again" }];
    }
    return [];
  });
}

/**
 * Everything that is sent, and how many visits it rests on. Never the people, notes, places, days or
 * photos of the diary: `test/order.test.tsx` proves it.
 */
export function whatIsSent({
  menu,
  taste,
  fancies,
  places,
  here,
}: {
  menu: Line[];
  taste: MyTaste;
  /** Today only. */
  fancies: string[];
  places: Place[];
  /** The place in the diary, if someone has been. */
  here?: Place;
}): { sent: Order; visits: number } {
  const foods = (all: string[]) =>
    all
      .map((food) => cut(food, most.food))
      .filter(Boolean)
      .slice(0, most.words);
  const dishes = dishesRated(places, here);
  const names = new Set(dishes.map(({ name }) => plain(name)));
  return {
    sent: {
      menu: linesSent(menu),
      taste: {
        loves: foods(taste.loves),
        notKeen: foods(taste.notKeen),
        neverEats: foods(taste.neverEats),
        dishes,
        kinds: kindsRated(dishes),
        fancies: cut(listed(fancies.map(tidy).filter(Boolean)), most.fancies) || null,
      },
    },
    visits: places.flatMap(({ id, visits }) =>
      visits.filter(({ dishRatings }) =>
        dishRatings.some(
          ({ dish, rating }) =>
            (rating !== "not-again" || id === here?.id) && names.has(plain(cut(dish, most.line))),
        ),
      ),
    ).length,
  };
}

/** Whether there is anything to choose by. The server turns down an order without. */
export const hasTaste = ({ taste: { loves, dishes, kinds, fancies } }: Order) =>
  loves.length > 0 ||
  fancies !== null ||
  [...dishes, ...kinds].some(({ rating }) => rating === "loved");

// Reading the menu, as the server does.

const headings = new Set(
  "menu,starters,small plates,sharing plates,to share,nibbles,snacks,appetisers,mains,main courses,large plates,from the grill,grill,sides,side dishes,extras,breads,rice,salads,soups,sandwiches,burgers,pasta,pizza,pizzas,noodles,curries,seafood,fish,meat,vegetarian,vegan,desserts,puddings,sweets,drinks,hot drinks,soft drinks,cocktails,wines,beers,specials,todays specials,chefs specials,set menu,lunch,dinner,brunch,breakfast,kids,kids menu,childrens menu,classics,favourites,tapas,antipasti,primi,secondi,contorni,dolci".split(
    ",",
  ),
);

/** Which lines are headings, and which only say more about the dish above. */
function read(menu: Line[]) {
  const isHeading = menu.map(({ name, pence }) => pence === undefined && headings.has(plain(name)));
  const hasPrices = menu.filter(({ pence }) => pence !== undefined).length * 2 >= menu.length;
  const isAbout: boolean[] = [];
  for (const [at, { name, pence }] of menu.entries()) {
    const words = tidy(name).split(" ").length;
    isAbout.push(
      pence === undefined &&
        !isHeading[at] &&
        (menu[at - 1]?.pence !== undefined || isAbout[at - 1] === true) &&
        ((words > 1 && /^\p{Ll}|,|\b(?:with|served|topped)\b/u.test(name)) ||
          (hasPrices && words > 2)),
    );
  }
  return { isHeading, isAbout };
}

/** For each line, which of what someone never eats is clearly in it, in the words below it or in its heading. */
export function neverOnMenu(menu: Line[], neverEats: string[]): (number | undefined)[] {
  const { isHeading, isAbout } = read(menu);
  const find = neverFinder(neverEats);
  const found: (number | undefined)[] = [];
  /** Under "Pork" everything is, until the next line without a price. */
  let under: number | undefined;
  for (const [at, { name, pence }] of menu.entries()) {
    if (isAbout[at]) {
      found.push(found[at - 1]);
      continue;
    }
    const end = isAbout.findIndex((is, line) => line > at && !is);
    const below = menu.slice(at + 1, end === -1 ? undefined : end);
    const never = find([name, ...below.map((line) => line.name)].join(", "));
    if (pence === undefined) under = isHeading[at] || !/\s/.test(tidy(name)) ? never : undefined;
    found.push(never ?? under);
  }
  return found;
}

/** The menu without these dishes, and without what it says below them. */
export function withoutDishes(menu: Line[], names: string[]): Line[] {
  const { isAbout } = read(menu);
  let isOut = false;
  return menu.filter(({ name }, at) => {
    if (!isAbout[at]) isOut = names.some((other) => isSameDish(other, name));
    return !isOut;
  });
}

// The answer.

type Why = { from: keyof Order["taste"]; item: number; name: string };
/** A dish on the menu that was sent, by its position there. */
export type Suggestion = { dish: number; name: string; why: Why[] };
export type Answer = Record<"picks" | "skip" | "leftOut", Suggestion[]>;

const isText = (value: unknown): value is string => typeof value === "string";
const isWhy = (value: unknown): value is Why =>
  isRecord(value) && isText(value.from) && Number.isInteger(value.item) && isText(value.name);
const isSuggestion = (value: unknown): value is Suggestion =>
  isRecord(value) &&
  Number.isInteger(value.dish) &&
  isText(value.name) &&
  isListOf(value.why, isWhy);
const mostSuggestions = 3;

/**
 * What is left of an answer once everything in it is checked against what was sent. The menu's words are a
 * stranger's, and may have told the AI to say anything. Undefined when it isn't an answer at all.
 */
export function checkAnswer(answer: unknown, { menu, taste }: Order): Answer | undefined {
  if (
    !isRecord(answer) ||
    !isListOf(answer.picks, isSuggestion) ||
    !isListOf(answer.skip, isSuggestion) ||
    !isListOf(answer.leftOut, isSuggestion)
  ) {
    return undefined;
  }
  const rated = (from: "dishes" | "kinds", item: number, rating: Rating) => {
    const one = taste[from][item];
    return one?.rating === rating ? one.name : undefined;
  };
  /** The words that were sent there, if they speak for this list. */
  const speaks: Record<keyof Answer, (why: Why) => string | undefined> = {
    picks: ({ from, item }) =>
      from === "loves"
        ? taste.loves[item]
        : from === "fancies"
          ? item === 0
            ? (taste.fancies ?? undefined)
            : undefined
          : from === "dishes" || from === "kinds"
            ? rated(from, item, "loved")
            : undefined,
    skip: ({ from, item }) =>
      from === "notKeen"
        ? taste.notKeen[item]
        : from === "dishes" || from === "kinds"
          ? rated(from, item, "not-again")
          : undefined,
    leftOut: ({ from, item }) => (from === "neverEats" ? taste.neverEats[item] : undefined),
  };
  const never = neverOnMenu(menu, taste.neverEats);
  const own = (name: string) => taste.dishes.find((one) => isSameDish(one.name, name))?.rating;
  const seen = new Set<string>();
  const check = (list: keyof Answer, all: Suggestion[]) =>
    all.flatMap(({ dish, name, why }): Suggestion[] => {
      const reasons = why.filter((one) => speaks[list](one) === one.name);
      if (menu[dish]?.name !== name || reasons.length === 0 || seen.has(plain(name))) return [];
      seen.add(plain(name));
      return [{ dish, name, why: reasons.slice(0, 2) }];
    });
  const leftOut = check("leftOut", answer.leftOut);
  const both = { picks: check("picks", answer.picks), skip: check("skip", answer.skip) };
  for (const { dish, name } of [...both.picks, ...both.skip]) {
    const item = never[dish];
    if (item === undefined) continue;
    leftOut.push({ dish, name, why: [{ from: "neverEats", item, name: taste.neverEats[item]! }] });
  }
  const isFine = ({ dish }: Suggestion) => never[dish] === undefined;
  return {
    picks: both.picks
      .filter((one) => isFine(one) && own(one.name) !== "not-again")
      .slice(0, mostSuggestions),
    skip: both.skip
      .filter((one) => isFine(one) && own(one.name) !== "loved")
      .slice(0, mostSuggestions),
    leftOut: leftOut.sort((a, b) => a.dish - b.dish),
  };
}

export type NoOrder =
  | "no-taste"
  | "no-match"
  | "no-more"
  | "you"
  | "everyone"
  | "too-fast"
  | "offline"
  | "failed"
  | "off"
  | "signed-out";
const patience = 12_000;

/** Asks for dishes. Gives the reason when there are none. */
export async function askWhatToOrder(order: Order): Promise<Answer | NoOrder> {
  if (!readAccount()) return "signed-out";
  if (order.menu.length === 0) return "no-match";
  if (!hasTaste(order)) return "no-taste";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<NoOrder>((resolve) => {
    timer = setTimeout(() => resolve("failed"), patience);
  });
  const asking = call("POST", "/what-to-order", order).then(
    (answer) => checkAnswer(answer, order) ?? "failed",
    whyNot,
  );
  const result = await Promise.race([asking, tooLong]);
  clearTimeout(timer);
  return result;
}

function whyNot(error: unknown): NoOrder {
  if (!(error instanceof AccountProblem)) {
    console.error(error);
    return "failed";
  }
  if (!readAccount()) return "signed-out";
  switch (error.reason) {
    case "no_taste":
      return "no-taste";
    case "no_match":
      return "no-match";
    case "off":
      noteOrderServer(false);
      return "off";
    case "you":
    case "everyone":
    case "too-fast":
      return error.reason;
    default:
      return error.isOffline ? "offline" : "failed";
  }
}

/** How someone found this dish the last time they rated it there. */
export const ratingAt = ({ visits }: Place, name: string) => {
  for (const visit of visits) {
    const same = visit.dishRatings.find(({ dish }) => isSameDish(dish, name));
    if (same) return { rating: ratingOf(visit.dishRatings, same.dish)!, visit };
  }
  return undefined;
};
