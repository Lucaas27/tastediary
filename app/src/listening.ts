import { requireOptionalNativeModule } from "expo";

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
 * or two words each.
 */
export function expectedWords(places: string[], people: string[]) {
  const short = (name: string) =>
    name
      .trim()
      .replace(/^the (?=.)/i, "")
      .split(/\s+/)
      .slice(0, 2)
      .join(" ");
  const all = [...places.slice(0, 40), ...people].map(short).filter(Boolean);
  return [...new Set(all)].slice(0, 100);
}
