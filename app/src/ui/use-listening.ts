import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard } from "react-native";
import { listener, stopListening } from "../listening";
import { useTheme } from "../theme";
import { panelTitle, sayMicrophoneIsOff, type Voice } from "./use-voice";

const closed: Voice["step"] = { at: "closed" };

/**
 * The listening panel, for words that stay on the phone. `useVoice` is the one for a visit, which sends
 * them. Nothing here does.
 */
export function useListening(expected: string[], onHeard: (versions: string[]) => void) {
  const { isDark } = useTheme();
  /** Undefined until the phone has said whether it can. */
  const [canListen, setCanListen] = useState<boolean | undefined>(listener ? undefined : false);
  const [step, setStep] = useState(closed);
  const [words, setWords] = useState("");
  const now = useRef({ step, words });
  useEffect(() => {
    now.current = { step, words };
  });
  /** Goes up when someone cancels, starts again or leaves, so that a late answer is dropped. */
  const turn = useRef(0);
  /** What was heard, once it stops, because the phone gives it only once. */
  const last = useRef<Promise<string[]>>(undefined);

  useEffect(() => {
    listener?.stateAsync().then(
      (state) => setCanListen(state.canListen),
      () => setCanListen(false),
    );
    const listening = [
      listener?.addListener("words", (event) => setWords(event.words)),
      listener?.addListener("stopped", ({ why }) =>
        setStep((one) =>
          one.at === "listening" || one.at === "starting" ? { at: "stopped", why } : one,
        ),
      ),
    ];
    return () => {
      for (const one of listening) one?.remove();
      turn.current += 1;
      void listener?.cancelAsync().catch(() => undefined);
    };
  }, []);

  /** Ends listening, and keeps the words on the panel. */
  const pause = useCallback(async () => {
    const { at } = now.current.step;
    if (at !== "listening" && at !== "starting") return;
    const mine = turn.current;
    setStep({ at: "stopped", why: "interrupted" });
    last.current = stopListening(now.current.words);
    const [heard] = await last.current;
    if (mine === turn.current && heard) setWords(heard);
  }, []);
  useFocusEffect(useCallback(() => () => void pause(), [pause]));

  const listen = async () => {
    const mine = ++turn.current;
    setWords("");
    last.current = undefined;
    setStep({ at: "starting" });
    const answer = await listener?.startAsync(expected).catch((error: unknown) => {
      console.error(error);
      return undefined;
    });
    if (mine !== turn.current) return;
    if (answer === "listening") {
      setStep((one) => (one.at === "starting" ? { at: "listening" } : one));
    } else if (answer === "denied") {
      setStep(closed);
      sayMicrophoneIsOff(isDark);
    } else setStep({ at: "cannot-start" });
  };
  const start = async () => {
    Keyboard.dismiss();
    const state = await listener?.stateAsync().catch(() => undefined);
    if (state?.needsDownload) setStep({ at: "download" });
    else await listen();
  };
  const cancel = () => {
    turn.current += 1;
    void listener?.cancelAsync().catch(() => undefined);
    setWords("");
    setStep(closed);
  };
  const done = async () => {
    const mine = turn.current;
    last.current ??= stopListening(now.current.words);
    const heard = await last.current;
    if (mine !== turn.current) return;
    if (heard.length === 0) return setStep({ at: "nothing" });
    turn.current += 1;
    setWords("");
    setStep(closed);
    onHeard(heard);
  };
  return {
    canListen,
    step,
    words,
    title: panelTitle(step),
    isOpen: step.at !== "closed" && step.at !== "download",
    needsDownload: step.at === "download",
    start: () => void start(),
    listen: () => void listen(),
    pause: () => void pause(),
    done: () => void done(),
    tryAgain: () => void listen(),
    cancel,
  };
}
