import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { useProfile } from "../account";
import { havingLine, readHaving, saveHaving } from "../having";
import { type MyTaste, noTaste, useMyTaste } from "../my-taste";
import {
  askWhatToOrder,
  hasTaste,
  type Line,
  type NoOrder,
  type Order,
  useCanOrder,
  whatIsSent,
  withoutDishes,
  withoutPlace,
} from "../order";
import { turnOrder, useOrderOn } from "../order-choice";
import { askDiary } from "../diary-ask";
import { scanWords } from "../order-words";
import { reasonFor, skipReason } from "../order-reasons";
import { type Place, type PlaceInfo, samePlace, usePlaces } from "../places";
import { useSeemHere } from "../seem-here";
import { readSetting, saveSetting } from "../settings";
import { EachTime, WhichPlace } from "../ui/order-each-time";
import { useMenuPhoto } from "../ui/menu-photo";
import {
  type Dish,
  Finding,
  NoDishes,
  OrderThis,
  type Result,
  TurnOnOrder,
} from "../ui/order-answer";
import { TasteSteps } from "../ui/taste-steps";

/** A menu that was read, without its photo, and where it is as far as we knew when we first asked. */
type Menu = {
  lines: Line[];
  /** Undefined when nobody said, and the phone couldn't tell. */
  place?: PlaceInfo;
};

type Step = "each-time" | "place" | "taste" | "finding" | "answer" | "problem";

/** VoiceOver drops what is said while a screen closes. In milliseconds. */
const saidAfter = 800;

/** Without the visits of a place in the diary. */
const infoOf = ({ name, kind, overtureId, address, position }: PlaceInfo): PlaceInfo => ({
  name,
  kind,
  overtureId,
  address,
  position,
});

/** Only while the server has it on, also for a link straight here. */
export default function OrderScreen() {
  // If that changes meanwhile, the screen says so itself.
  const [isOn] = useState(useCanOrder());
  return isOn ? <WhatToOrder /> : <Redirect href="/lists" />;
}

/** "What should I order?": what someone likes, the place and the menu, and then what to have. */
function WhatToOrder() {
  const router = useRouter();
  const isTurnedOn = useOrderOn();
  const taste = useMyTaste();
  const places = usePlaces();
  const isSignedIn = useProfile() !== undefined;
  // Asked once. Whoever skips it finds it on the next page.
  const [isFirst, setIsFirst] = useState(() => !taste && !readSetting("taste-asked"));
  const [step, setStep] = useState<Step>(isFirst ? "taste" : "each-time");
  const seem = useSeemHere(isTurnedOn && step === "each-time");
  const [chosen, setChosen] = useState<PlaceInfo>();
  const place = chosen ?? seem.place;
  /** As it is once the menu is read. For a place that they chose, no other names are needed. */
  const latest = useRef<{ place?: PlaceInfo; near: string[] }>({ near: [] });
  useEffect(() => {
    latest.current = { place, near: chosen ? [] : seem.near };
  });
  const [fancies, setFancies] = useState<string[]>([]);
  const photo = useMenuPhoto();
  /** The last one, to ask again. A guess that comes later doesn't change its place. */
  const [menu, setMenu] = useState<Menu>();
  const [shown, setShown] = useState<string[]>([]);
  const [result, setResult] = useState<Result>();
  const [ticked, setTicked] = useState<string[]>([]);
  const [problem, setProblem] = useState<NoOrder>("failed");
  const [isBusy, setIsBusy] = useState(false);
  /** Goes up when someone leaves or starts again, so that a late answer is dropped. */
  const turn = useRef(0);
  useEffect(
    () => () => {
      turn.current += 1;
    },
    [],
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace("/lists"));
  const inDiary = (at?: PlaceInfo) => at && places.find((other) => samePlace(other, at));
  const summary = ({ lines, place: at }: Menu, myTaste: MyTaste = taste ?? noTaste) =>
    whatIsSent({ menu: lines, taste: myTaste, fancies, places, here: inDiary(at) });

  /** Asks about this menu. `before` is what it suggested already, and isn't asked about again. */
  const ask = async (asked: Menu, before: string[], myTaste?: MyTaste) => {
    const mine = ++turn.current;
    const { sent, visits } = summary(
      { ...asked, lines: withoutDishes(asked.lines, before) },
      myTaste,
    );
    setIsBusy(true);
    const answer = await askWhatToOrder(sent);
    if (mine !== turn.current) return;
    setIsBusy(false);
    photo.close();
    const no = (why: NoOrder) => {
      // The first dishes were all there is.
      setProblem(before.length > 0 && why === "no-match" ? "no-more" : why);
      setStep("problem");
    };
    if (typeof answer === "string") return no(answer);
    const next = resultFrom(answer, sent, visits, inDiary(asked.place));
    if (next.picks.length === 0) return no("no-match");
    const kept =
      before.length > 0 ? (result?.picks ?? []).filter(({ name }) => ticked.includes(name)) : [];
    if (before.length === 0) setTicked([]);
    setResult({ ...next, picks: [...kept, ...next.picks] });
    setShown([...before, ...[...next.picks, ...next.skip].map(({ name }) => name)]);
    setStep("answer");
    AccessibilityInfo.announceForAccessibility(next.picks.map(({ name }) => name).join(", "));
  };

  const resultFrom = (
    answer: Exclude<Awaited<ReturnType<typeof askWhatToOrder>>, string>,
    sent: Order,
    visits: number,
    here?: Place,
  ): Result => {
    const priced = (at: number, name: string): Pick<Dish, "name" | "pence"> => ({
      name,
      pence: sent.menu[at]?.pence,
    });
    return {
      visits,
      picks: answer.picks
        .map((one) => ({
          ...priced(one.dish, one.name),
          ...reasonFor(one, { places, here, fancies }),
        }))
        .filter(({ text }) => text !== ""),
      skip: answer.skip
        .map((one) => ({ name: one.name, text: skipReason(one, here) }))
        .filter(({ text }) => text !== ""),
      leftOut: answer.leftOut.map(({ why }) => why[0]!.name),
    };
  };

  const scan = async (from: "camera" | "library") => {
    const why = !isSignedIn
      ? "signed-out"
      : // The menu can't change this, so there is no need to read it first.
        !hasTaste(summary({ lines: [] }).sent)
        ? "no-taste"
        : undefined;
    if (why) {
      setMenu(undefined);
      setProblem(why);
      return setStep("problem");
    }
    const read = await photo.read(from);
    if (!read) return;
    const { place: at, near } = latest.current;
    const lines = read.dishes.map(({ name, pence }) => ({ name, pence }));
    const next = { lines: withoutPlace(lines, at?.name, near), place: at };
    setMenu(next);
    setStep("finding");
    AccessibilityInfo.announceForAccessibility(scanWords.finding);
    await ask(next, []);
  };
  const again = (myTaste?: MyTaste) => {
    if (!menu) return setStep("each-time");
    void ask(menu, result ? shown : [], myTaste);
  };
  const toEachTime = () => {
    turn.current += 1;
    setIsBusy(false);
    photo.close();
    setMenu(undefined);
    setResult(undefined);
    setStep("each-time");
  };

  if (!isTurnedOn) {
    return <TurnOnOrder onYes={() => turnOrder(true)} onClose={close} />;
  }
  if (step === "taste") {
    const leave = () => {
      saveSetting("taste-asked", "yes");
      setIsFirst(false);
    };
    return (
      <TasteSteps
        taste={taste}
        start={taste ? "check" : "say"}
        isFirst={isFirst}
        onClose={() => {
          leave();
          // They start again from there, maybe at another place.
          toEachTime();
        }}
        onDone={(next) => {
          leave();
          setStep(menu ? "problem" : "each-time");
          // Another taste may fit the same menu.
          if (menu) again(next);
        }}
      />
    );
  }
  if (step === "place") {
    return (
      <WhichPlace
        onClose={() => setStep("each-time")}
        onPlace={(next) => {
          setChosen(next);
          setStep("each-time");
        }}
      />
    );
  }
  if (step === "finding" && photo.scan) {
    return <Finding scan={photo.scan} onClose={toEachTime} />;
  }
  if (step === "answer" && result) {
    return (
      <OrderThis
        place={menu?.place?.name}
        result={result}
        ticked={ticked}
        isBusy={isBusy}
        onTick={(name) =>
          setTicked((all) =>
            all.includes(name) ? all.filter((one) => one !== name) : [...all, name],
          )
        }
        onHaving={() => {
          saveHaving({ place: menu?.place && infoOf(menu.place), dishes: ticked });
          // Seeing the meal there is how they know that it worked.
          askDiary();
          router.dismissTo("/");
          const meal = readHaving();
          if (!meal) return;
          setTimeout(
            () =>
              AccessibilityInfo.announceForAccessibilityWithOptions(havingLine(meal), {
                queue: true,
              }),
            saidAfter,
          );
        }}
        onElse={() => menu && void ask(menu, shown)}
        onClose={close}
      />
    );
  }
  if (step === "problem") {
    return (
      <NoDishes
        problem={problem === "signed-out" && isSignedIn ? undefined : problem}
        isBusy={isBusy}
        onAgain={() => again()}
        onTaste={() => setStep("taste")}
        onScan={toEachTime}
        onSignIn={() => router.push({ pathname: "/sign-in", params: { then: "back" } })}
        onBack={result ? () => setStep("answer") : toEachTime}
        onClose={close}
      />
    );
  }
  return (
    <EachTime
      place={place}
      isLooking={!chosen && seem.isLooking}
      isGuess={!chosen && place !== undefined}
      taste={taste}
      fancies={fancies}
      onFancies={setFancies}
      reading={photo.reading}
      problem={photo.problem}
      onPlace={() => setStep("place")}
      onTaste={() => setStep("taste")}
      onScan={(from) => void scan(from)}
      onClose={close}
    />
  );
}
