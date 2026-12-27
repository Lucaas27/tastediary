import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AccountProblem, call, send } from "./account";
import type { Rating } from "./dish-ratings";
import { ratings } from "./dish-ratings";
import { listener } from "./listening";
import {
  checkNumbers,
  dishNeedsCheck,
  findDay,
  matchPeople,
  plainWords,
  type WhoWasThere,
} from "./phone-match";
import { isListOf, isRecord } from "./records";
import { noteServer, useIsOnServer } from "./voice-choice";

// Logging a visit by voice. The phone turns speech into words (`listening.ts`), our server has an AI
// turn the words into fields, and the phone finds the place, the people and the day (`phone-match.ts`).

/** What it said last time stays until it says something else, so that no screen waits for it. */
async function askWhetherOn() {
  try {
    const response = await send("GET", "/voice");
    const answer: unknown = response.ok ? await response.json() : undefined;
    if (isRecord(answer) && typeof answer.on === "boolean") noteServer(answer.on);
  } catch {
    // No signal.
  }
}

let canListen = false;

/** Whether to show a microphone at all: this iPhone can do it, and the server has it on. */
export function useCanSpeak() {
  const [can, setCan] = useState(canListen);
  const isOnServer = useIsOnServer();
  const ask = useCallback(() => {
    let open = true;
    const look = async () => {
      canListen ||= (await listener?.stateAsync())?.canListen ?? false;
      if (open) setCan(canListen);
      // An iPhone that can't has nothing to ask.
      if (canListen) await askWhetherOn();
    };
    look().catch((error: unknown) => console.error(error));
    return () => {
      open = false;
    };
  }, []);
  // Again each time, because someone may have signed in meanwhile.
  useFocusEffect(ask);
  return can && isOnServer;
}

type Answer = {
  place: string | null;
  day: string | null;
  score: number | null;
  /** In pounds. */
  price: number | null;
  people: string[];
  dishes: { name: string; rating: Rating | null }[];
  note: string | null;
  /** The names of fields, or of dishes. */
  unsure: string[];
};

const isText = (value: unknown): value is string => typeof value === "string";
const isTextOrNone = (value: unknown) => value === null || isText(value);
const isNumberOrNone = (value: unknown) => value === null || Number.isFinite(value);

function isAnswer(value: unknown): value is Answer {
  return (
    isRecord(value) &&
    [value.place, value.day, value.note].every(isTextOrNone) &&
    [value.score, value.price].every(isNumberOrNone) &&
    isListOf(value.people, isText) &&
    isListOf(value.unsure, isText) &&
    isListOf(
      value.dishes,
      (dish): dish is Answer["dishes"][number] =>
        isRecord(dish) &&
        isText(dish.name) &&
        (dish.rating === null || ratings.some((rating) => rating === dish.rating)),
    )
  );
}

export type NoAnswer = "offline" | "you" | "everyone" | "too-fast" | "failed";

/** The server's own limits. It would turn down anything longer. */
const longestHeard = 1500;
const longestName = 100;
const mostPlaces = 40;
/** The server waits 15 seconds for the AI, because a full minute of talking takes it a while. */
const patience = 18_000;

/**
 * Everything that is sent. Never the people in the diary, what is on the form, or where the phone is:
 * the privacy page says so, and `test/voice.test.tsx` proves it.
 */
export const whatIsSent = (heard: string[], places: string[], today: string) => ({
  heard: heard.slice(0, 2).map((version) => version.slice(0, longestHeard)),
  places: places.filter((name) => name.length <= longestName).slice(0, mostPlaces),
  today,
});

/** Has the words turned into fields. Gives the reason when that doesn't work. */
export async function askAboutVisit(
  heard: string[],
  places: string[],
  today: string,
): Promise<Answer | NoAnswer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<NoAnswer>((resolve) => {
    timer = setTimeout(() => resolve("failed"), patience);
  });
  const asking = call("POST", "/voice", whatIsSent(heard, places, today)).then(
    (answer) => (isAnswer(answer) ? answer : "failed"),
    whyNot,
  );
  const result = await Promise.race([asking, tooLong]);
  clearTimeout(timer);
  return result;
}

function whyNot(error: unknown): NoAnswer {
  if (!(error instanceof AccountProblem)) {
    console.error(error);
    return "failed";
  }
  const { reason } = error;
  if (reason === "you" || reason === "everyone" || reason === "too-fast") return reason;
  return error.isOffline ? "offline" : "failed";
}

/** What someone said about a visit, ready for the form. Undefined for what they didn't say. */
export type Said = {
  score?: number;
  pricePence?: number;
  day?: string;
  people: string[];
  /** `heard` is what the AI called a dish that goes by a name learned on this phone. */
  dishes: { name: string; rating?: Rating; check: boolean; heard?: string }[];
  note?: string;
  /** What to look at again. */
  check: { fields: CheckedField[]; people: string[] };
  asks: WhoWasThere["asks"];
};
export type CheckedField = "place" | "score" | "price" | "day" | "note";

const capital = (text: string) => text.charAt(0).toLocaleUpperCase("en-GB") + text.slice(1);

/** Puts the AI's answer right with what only the phone knows. */
export function understand(
  answer: Answer,
  heard: string[],
  { diary, today }: { diary: string[]; today: string },
): Said {
  const unsure = answer.unsure.map(plainWords);
  const { score, price } = checkNumbers(answer.score, answer.price);
  const names = answer.people.map((name) => name.trim().slice(0, 50));
  const { people, check, asks } = matchPeople(names, heard, diary);
  const fields = (["place", "score", "price", "day", "note"] as const).filter((field) =>
    unsure.includes(field),
  );
  // Worked out from the price.
  if (score !== null && answer.score === null) fields.push("score", "price");
  return {
    score: score ?? undefined,
    pricePence: price === null ? undefined : Math.min(Math.round(price * 100), 999_999),
    day: findDay(answer.day, heard, today) ?? undefined,
    people,
    dishes: answer.dishes
      .filter(({ name }) => name.trim() !== "")
      .map(({ name, rating }) => ({
        name: capital(name.trim()).slice(0, longestName),
        rating: rating ?? undefined,
        check: dishNeedsCheck(name, answer.unsure, heard),
      })),
    note: answer.note?.trim() ? capital(answer.note.trim()) : undefined,
    check: { fields, people: unsure.includes("people") ? people : check },
    asks,
  };
}
