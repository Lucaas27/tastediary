import { requireOptionalNativeModule } from "expo";
import type { Visit } from "./places";

// Turning speech into words, on the phone. The native part is in `modules/visit-listener/`.

/** Why it stopped without being asked to. */
export type WhyStopped = "interrupted" | "background" | "time" | "failed";

type Events = {
  /** What was heard so far, all of it each time. */
  words: { words: string };
  stopped: { why: WhyStopped };
  download: { part: number };
};
export type VisitListener = {
  stateAsync(): Promise<{ canListen: boolean; needsDownload: boolean }>;
  downloadAsync(): Promise<void>;
  /** Asks for the microphone if it has to. */
  startAsync(expected: string[]): Promise<"listening" | "denied" | "cancelled">;
  /** One version from each recogniser, dictation first. */
  stopAsync(): Promise<string[]>;
  cancelAsync(): Promise<void>;
  addListener<Name extends keyof Events>(
    name: Name,
    listener: (event: Events[Name]) => void,
  ): { remove(): void };
};

/**
 * Undefined where there is none, such as on Android. A build for people never has the pretend one:
 * `__DEV__` is false there, so it isn't even packed.
 */
export const listener: VisitListener | undefined =
  __DEV__ && process.env.EXPO_PUBLIC_PRETEND_SPEECH
    ? (require("./pretend-listening") as typeof import("./pretend-listening")).pretendListener(
        process.env.EXPO_PUBLIC_PRETEND_SPEECH,
      )
    : (requireOptionalNativeModule<VisitListener>("VisitListener") ?? undefined);

/** How long the last words may take, once it stops. */
const lastWords = 4000;

/** Stops and gives what was heard. If the phone doesn't answer, what was on screen will do. */
export async function stopListening(shown: string): Promise<string[]> {
  if (!listener) return [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const nothing = (error: unknown) => {
    console.error(error);
    return [];
  };
  const heard = await Promise.race([
    listener.stopAsync().catch(nothing),
    new Promise<string[]>((resolve) => {
      timer = setTimeout(() => resolve([]), lastWords);
    }),
  ]);
  clearTimeout(timer);
  return heard.length > 0 ? heard : [shown].filter(Boolean);
}

/**
 * The names that dictation should expect. They stay on the phone. Apple asks for at most 100, of one
 * or two words each, so places and people come before dishes, which get what is left.
 */
export function expectedWords(
  places: string[],
  people: string[],
  dishes: string[] = [],
  /** The few that it got wrong before, which come first. */
  learned: string[] = [],
) {
  const short = (name: string) =>
    name
      .trim()
      .replace(/^the (?=.)/i, "")
      .split(/\s+/)
      .slice(0, 2)
      .join(" ");
  const all = [...learned, ...places.slice(0, 40), ...people, ...dishes].map(short).filter(Boolean);
  const byWords = new Map<string, string>();
  for (const one of all) {
    const key = one.toLocaleLowerCase("en-GB");
    if (!byWords.has(key)) byWords.set(key, one);
  }
  return [...byWords.values()].slice(0, 100);
}

/** A dish had this many days ago counts half as much as one had today. */
const halfAsMuch = 60;

/**
 * The dishes that someone is likely to say: those of the chosen place first, and then the ones they have
 * most often and had lately.
 */
export function likelyDishes(
  saved: { name: string; visits?: Pick<Visit, "visitedOn" | "dishes">[] }[],
  chosen: string | undefined,
  today: string,
) {
  const worth = new Map<string, { name: string; sum: number }>();
  for (const { name: place, visits = [] } of saved) {
    for (const { visitedOn, dishes } of visits) {
      const days = Math.max(0, (Date.parse(today) - Date.parse(visitedOn)) / 86_400_000);
      for (const name of dishes) {
        const key = name.trim().toLocaleLowerCase("en-GB");
        const one = worth.get(key) ?? { name: name.trim(), sum: 0 };
        one.sum += halfAsMuch / (halfAsMuch + days) + (place === chosen ? 1e6 : 0);
        worth.set(key, one);
      }
    }
  }
  return [...worth.values()].sort((a, b) => b.sum - a.sum).map(({ name }) => name);
}
