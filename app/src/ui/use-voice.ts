import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Alert, Keyboard, Linking } from "react-native";
import { useProfile } from "../account";
import { loadSmallAreas } from "../areas";
import {
  expectedWords,
  likelyDishes,
  listener,
  stopListening,
  type WhyStopped,
} from "../listening";
import { dishesHad, learnedNames, readLearned, withLearned } from "../learned-dishes";
import { type Candidate, lookElsewhere, otherTown } from "../other-town";
import {
  checkPlace,
  closestPlaces,
  findPlace,
  plainWords,
  shortName,
  type WhoWasThere,
} from "../phone-match";
import { type Place, today, usePeople, type Want } from "../places";
import { isTownName, readyTowns, type SaidArea } from "../spoken-town";
import type { Position } from "../squares";
import { useTheme } from "../theme";
import { askAboutVisit, type NoAnswer, understand, useCanSpeak } from "../voice";
import { isVoiceOn, turnVoice } from "../voice-choice";
import {
  checkWords,
  microphoneOffWords,
  panelWords,
  placeWords,
  problemWords,
  stoppedWords,
} from "../voice-words";
import type { VisitDraft } from "./visit-form";

export type { Candidate };

type Step =
  | { at: "closed" }
  | { at: "account" | "turn-on" | "download" }
  | { at: "starting" | "listening" | "thinking" | "nothing" | "cannot-start" }
  | { at: "stopped"; why: WhyStopped }
  | { at: "which-place"; could: Candidate[] };
const closed: Step = { at: "closed" };

/** What the panel at the foot of the screen says it is doing. */
export const panelTitle = (step: { at: string; why?: WhyStopped }) =>
  step.at === "stopped"
    ? ((step.why && stoppedWords[step.why]) ?? panelWords.stopped)
    : step.at === "starting"
      ? panelWords.starting
      : step.at === "thinking"
        ? panelWords.thinking
        : step.at === "nothing"
          ? panelWords.nothing
          : step.at === "cannot-start"
            ? panelWords.cannotStart
            : panelWords.listening;

export const sayMicrophoneIsOff = (isDark: boolean) =>
  Alert.alert(
    microphoneOffWords.title,
    microphoneOffWords.text,
    [
      { text: microphoneOffWords.no, style: "cancel" },
      { text: microphoneOffWords.yes, onPress: () => void Linking.openSettings() },
    ],
    { userInterfaceStyle: isDark ? "dark" : "light" },
  );

/** The steps where the panel at the foot of the screen is up. */
const onPanel = ["starting", "listening", "thinking", "nothing", "cannot-start", "stopped"];
/** How many places to offer when it isn't clear which one was said. */
const fewPlaces = 5;

/** One of your own can go by two names, and is still one place to choose. */
const isSameOne = (a: Candidate, b: Candidate) =>
  a === b || (a.saved !== undefined && a.saved === b.saved);
const eachOnce = (candidates: Candidate[]) =>
  candidates.filter((one, at) => candidates.findIndex((other) => isSameOne(other, one)) === at);

const names = (candidates: Candidate[]) => [...new Set(candidates.map(({ place }) => place.name))];

/**
 * Saying a visit instead of typing it, for the place screen and the form. `place` is the name of the
 * chosen one, and until then `candidates` gives those that someone could mean.
 */
export function useVoice({
  draft,
  place,
  candidates,
  saved,
  area,
  onPlace,
  onTown,
}: {
  draft: VisitDraft;
  place?: string;
  candidates: () => Candidate[];
  /** Your own places, wherever they are. */
  saved: (Place | Want)[];
  /** Where the search is looking, unless someone only said it. */
  area: () => Position | undefined;
  onPlace: (candidate: Candidate) => void;
  /** Hears which other town was said, when the place in it has to be chosen. */
  onTown: (area: SaidArea) => void;
}) {
  const canSpeak = useCanSpeak();
  const isSignedIn = useProfile() !== undefined;
  const people = usePeople();
  const router = useRouter();
  const { isDark } = useTheme();
  const [step, setStep] = useState<Step>(closed);
  const [words, setWords] = useState("");
  const [problem, setProblem] = useState<string>();
  const [asks, setAsks] = useState<WhoWasThere["asks"]>([]);
  /** What was said while no place's name could be sent. */
  const [waiting, setWaiting] = useState<string[]>();

  // What happens later must see the form and the place as they are by then.
  const now = useRef({ draft, place, candidates, saved, area, onPlace, onTown, step, words });
  useEffect(() => {
    now.current = { draft, place, candidates, saved, area, onPlace, onTown, step, words };
  });
  /** Goes up when someone cancels, starts again or leaves, so that a late answer is dropped. */
  const turn = useRef(0);
  /** What was heard, once it stops, because the phone gives it only once. */
  const last = useRef<Promise<string[]>>(undefined);

  useEffect(() => {
    const listening = [
      listener?.addListener("words", (event) => setWords(event.words)),
      listener?.addListener("stopped", ({ why }) => {
        setStep((one) =>
          one.at === "listening" || one.at === "starting" ? { at: "stopped", why } : one,
        );
        now.current.draft.hold(now.current.words);
      }),
    ];
    return () => {
      for (const one of listening) one?.remove();
      turn.current += 1;
      void listener?.cancelAsync().catch(() => undefined);
    };
  }, []);

  /** Ends listening, and keeps the words on the panel. */
  const pause = useCallback(async () => {
    if (now.current.step.at !== "listening" && now.current.step.at !== "starting") return;
    const mine = turn.current;
    setStep({ at: "stopped", why: "interrupted" });
    last.current = stopListening(now.current.words);
    const [heard] = await last.current;
    if (mine !== turn.current || !heard) return;
    setWords(heard);
    // iOS may end the app before they come back to it.
    now.current.draft.hold(heard);
  }, []);

  // Another screen came over this one.
  useFocusEffect(useCallback(() => () => void pause(), [pause]));

  const listen = async () => {
    const mine = ++turn.current;
    setWords("");
    last.current = undefined;
    setProblem(undefined);
    setStep({ at: "starting" });
    // Ready by the time they have said where it was.
    if (!place) void loadSmallAreas().then(readyTowns, (error) => console.error(error));
    const near = place ? [place] : names(candidates());
    let answer;
    try {
      answer = await listener?.startAsync(
        expectedWords(
          near,
          people.map(({ name }) => name),
          likelyDishes(saved, place, today()),
          learnedNames(),
        ),
      );
    } catch (error) {
      console.error(error);
    }
    if (mine !== turn.current) return;
    if (answer === "listening") {
      // It may have been stopped already.
      setStep((one) => (one.at === "starting" ? { at: "listening" } : one));
    } else if (answer === "denied") {
      setStep(closed);
      sayMicrophoneIsOff(isDark);
    } else setStep({ at: "cannot-start" });
  };

  const start = async () => {
    const state = await listener?.stateAsync().catch(() => undefined);
    if (state?.needsDownload) setStep({ at: "download" });
    else await listen();
  };

  const tap = () => {
    Keyboard.dismiss();
    if (!isSignedIn) setStep({ at: "account" });
    else if (!isVoiceOn()) setStep({ at: "turn-on" });
    else void start();
  };

  const cancel = () => {
    turn.current += 1;
    void listener?.cancelAsync().catch(() => undefined);
    draft.hold("");
    setStep(closed);
  };

  const done = async () => {
    const mine = turn.current;
    last.current ??= stopListening(now.current.words);
    const heard = await last.current;
    if (mine !== turn.current) return;
    if (heard.length === 0) return setStep({ at: "nothing" });
    await fill(heard);
  };

  const think = () => {
    if (now.current.step.at === "thinking") return;
    setStep({ at: "thinking" });
    AccessibilityInfo.announceForAccessibility(panelWords.thinking);
  };

  /** The place in the town that they said, when that is somewhere else than the search. */
  const lookInTown = async (heard: string[], mine: number) => {
    try {
      const near = now.current.candidates();
      const at = now.current.area();
      const diary = people.map(({ name }) => name);
      const town = await otherTown(heard, names(near), diary, at);
      if (!town || mine !== turn.current) return undefined;
      think();
      return await lookElsewhere(town, near, now.current.saved);
    } catch (error) {
      // The places nearby are still there.
      console.error(error);
      return undefined;
    }
  };

  const fill = async (heard: string[]) => {
    const mine = ++turn.current;
    const { draft: asked } = now.current;
    const before = asked.onForm;
    asked.hold(heard[0]!);
    const elsewhere = now.current.place ? undefined : await lookInTown(heard, mine);
    if (mine !== turn.current) return;
    // They may have picked the place themselves meanwhile.
    const chosen = now.current.place;
    const there = chosen ? undefined : elsewhere;
    if (there && !there.found) {
      // No name from another town is sent until one is chosen.
      setWaiting(heard);
      now.current.onTown(there.area);
      if (there.could) {
        return setStep({ at: "which-place", could: there.could.slice(0, fewPlaces) });
      }
      setProblem(placeWords.choose);
      AccessibilityInfo.announceForAccessibility(placeWords.choose);
      return setStep(closed);
    }
    const could = there ? [there.found] : chosen ? [] : now.current.candidates();
    const found = there ? there.found.place.name : findPlace(heard, names(could), isTownName);
    const known = chosen ?? found;
    const sent = known ? [known] : names(could.filter(({ isPrivate }) => !isPrivate));
    if (sent.length === 0) {
      // The server needs the name of a place, so that comes first.
      setWaiting(heard);
      setProblem(placeWords.choose);
      return setStep(closed);
    }

    setWaiting(undefined);
    think();
    const answer = await askAboutVisit(heard, sent, today());
    if (mine !== turn.current) return;

    const isAnswer = typeof answer !== "string";
    let spoken: string;
    let isPlaceUnsure = false;
    if (isAnswer) {
      const diary = [...people.map(({ name }) => name), ...now.current.draft.onForm.people];
      const said = understand(answer, heard, { diary: [...new Set(diary)], today: today() });
      // Only now, so that what is sent never holds what was learned.
      // What is on the form already is what they had.
      const had = [...dishesHad(now.current.saved), ...now.current.draft.onForm.dishes];
      said.dishes = withLearned(said.dishes, readLearned(), had);
      // The place that was chosen before speaking isn't in doubt.
      isPlaceUnsure = said.check.fields.includes("place") && !chosen;
      said.check.fields = said.check.fields.filter((field) => field !== "place");
      setAsks(
        said.asks.filter(
          ({ could: two }) => !two.some((name) => now.current.draft.onForm.people.includes(name)),
        ),
      );
      const isUnsure = now.current.draft.fill(said, before);
      spoken = isUnsure || isPlaceUnsure ? checkWords.some : checkWords.filled;
    } else {
      now.current.draft.addToNote(heard[0]!);
      spoken = problemWords[answer as NoAnswer];
      setProblem(spoken);
    }
    setStep(closed);
    AccessibilityInfo.announceForAccessibility(spoken);

    // They may have picked the place themselves meanwhile.
    if (now.current.place) return;
    const name = (isAnswer && checkPlace(answer.place, heard, names(could), isTownName)) || found;
    const fits = could.filter((one) => one.place.name === name);
    if (name && fits.length === 1) {
      const short = shortName(name, there?.town);
      // "Rosa's" says which one only when there is no other.
      const isClear = could.every(
        (one) => isSameOne(one, fits[0]!) || shortName(one.place.name) !== short,
      );
      const spelled = there ? [short] : [plainWords(name), ...(isClear ? [short] : [])];
      const isHeard = heard.some((version) =>
        spelled.some((one) => ` ${plainWords(version)} `.includes(` ${one} `)),
      );
      if (isPlaceUnsure || !isHeard) now.current.draft.checkPlace();
      now.current.onPlace(fits[0]!);
      return;
    }
    const closest = closestPlaces(heard, names(could), isTownName);
    // Two branches of a chain share a name.
    const few = eachOnce(name ? fits : closest.flatMap((one) => could.filter(isNamed(one.name))));
    if (!isAnswer || few.length === 0) setProblem((one) => one ?? placeWords.choose);
    if (few.length > 0) setStep({ at: "which-place", could: few.slice(0, fewPlaces) });
  };

  // The place they chose is all that was missing.
  const fillWaiting = useRef(fill);
  useEffect(() => {
    fillWaiting.current = fill;
  });
  useEffect(() => {
    if (!place || !waiting) return;
    void fillWaiting.current(waiting);
  }, [place, waiting]);

  const [ask] = place && step.at === "closed" ? asks : [];
  return {
    isShown: canSpeak,
    needsAccount: !isSignedIn,
    step,
    words,
    // Once there is a place, it isn't asked for.
    problem: place && problem === placeWords.choose ? undefined : problem,
    isOpen: onPanel.includes(step.at),
    title: panelTitle(step),
    tap,
    pause: () => void pause(),
    done: () => void done(),
    tryAgain: () => void listen(),
    cancel,
    close: () => setStep(closed),
    signIn: () => {
      setStep(closed);
      router.push({ pathname: "/sign-in", params: { then: "back" } });
    },
    turnOn: () => {
      turnVoice(true);
      setStep(closed);
      void start();
    },
    listen: () => void listen(),
    pickPlace: (candidate: Candidate) => {
      setStep(closed);
      onPlace(candidate);
    },
    lookFurther: () => {
      setStep(closed);
      setProblem((one) => one ?? placeWords.choose);
    },
    ask,
    answer: (chosen?: string) => {
      if (ask) draft.swapPerson(ask.could[0]!, chosen);
      setAsks((all) => all.slice(1));
    },
    /** Without an answer the guess stays, marked to check. */
    skip: () => setAsks((all) => all.slice(1)),
  };
}
export type Voice = ReturnType<typeof useVoice>;

const isNamed =
  (name: string) =>
  ({ place }: Candidate) =>
    place.name === name;
