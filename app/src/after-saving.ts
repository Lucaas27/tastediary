import { useSyncExternalStore } from "react";
import {
  afterSavingBest,
  type Answer,
  answered,
  type Asking,
  type BestStep,
  declineBest,
  dishesOf,
  rankWords,
  rivalOf,
  savePlaced,
  startBest,
} from "./best-dishes";
import { closeEnough } from "./compare-tastes";
import { type DishGroup, groupName, groupNames } from "./dish-groups";
import { type Cups, type Group, nameOf, rounded } from "./list-places";
import { eachPerson, namesOf, readNamed, visitsWith } from "./people";
import { countOf, dateName, type Entry, type Kind, readEntries, today } from "./places";
import type { Sharer } from "./sharing";
import { enoughVisits } from "./taste";
import type { Town } from "./towns";
import { checkTwin, type TwinCheck } from "./twin";
import { whereIs } from "./towns-been";
import { metresBetween } from "./uk-places";
import { aroundNow, cupsAt, openedBy, type WholeMeal } from "./whole-meal";

// The card after a new visit is saved. It has one fact from the diary, and that is worked out on the phone,
// sent nowhere and not kept. When someone tagged you in it, what they gave it takes the place of the fact. So
// does what your taste twin gave the place, when nobody did.

export type Saved = {
  /** The visit's. */
  id: string;
  /** The one line about the visit. */
  words: string;
  score: number;
  kind: Kind;
  /** Its name. */
  place: string;
  dish?: string;
  photo?: string;
  /** What the others gave it, which was hidden until now, or what your taste twin gave the place. */
  theirs?: Theirs;
  /** What it says of your best of a dish, in place of the fact. */
  best?: BestShown;
  /** The same, but only once someone has seen what the others gave it. */
  next?: BestShown;
  /** The line below, when it isn't the place and the dish. */
  about?: string;
};
export type BestShown = { words: string; about: string } & (
  | BestStep
  | { step: "done"; group: DishGroup; count: number }
);
export type Theirs = {
  group: Group;
  /** One person's score, or everyone's average. */
  other: Exclude<NonNullable<Cups["other"]>, { hidden: string[] }>;
  /** Everyone else, when there are several, with their score once they have one. */
  people: { personId: string; score?: number }[];
};

/** Below this there is nothing to cheer about. */
const good = 5;

/** Few enough that each one is rare. All of them end in "th". */
const isRound = (count: number) => count === 10 || count === 25 || (count > 0 && count % 50 === 0);

/** What the card says about a visit that was just saved. `entries` must have the latest first. */
export function afterSaving(
  entries: Entry[],
  id: string,
  day: string,
  sharers: Sharer[] = [],
  opened?: WholeMeal,
  twin?: TwinCheck,
): Saved | undefined {
  const entry = entries.find(({ visit }) => visit.id === id);
  if (!entry) return undefined;
  const { visit, place } = entry;
  const fromMeal = opened && theirsAt(opened);
  const theirs = fromMeal ?? twin?.theirs;
  return {
    id,
    words: fromMeal
      ? besideTheirs(visit.score, fromMeal)
      : twin
        ? twin.words
        : visit.score < good
          ? "Saved to your diary"
          : (roundVisit(entries, entry) ??
            highestThisYear(entries, entry, day) ??
            roundMeal(entries, entry, sharers) ??
            firstInTown(entries, entry) ??
            `Visit ${entries.length} in your diary`),
    score: visit.score,
    kind: place.kind,
    place: place.name,
    dish: visit.dishes[0],
    photo: visit.photos[0],
    ...(theirs && { theirs }),
    ...(!fromMeal && twin && { about: twin.about }),
  };
}

function theirsAt(whole: WholeMeal): Theirs | undefined {
  const { group, parts } = whole;
  const { other } = cupsAt(whole);
  if (!other || "hidden" in other) return undefined;
  const others = group.people.filter(({ id }) => id !== group.me);
  return {
    group,
    other,
    people:
      others.length > 1
        ? others.map(({ id }) => ({
            personId: id,
            score: parts.find(({ personId }) => personId === id)?.visit.score,
          }))
        : [],
  };
}

/** How your score compares with theirs. */
function besideTheirs(mine: number, { group, other, people }: Theirs) {
  // From the scores as they are shown, so that anyone can check it.
  const isClose = (score: number) => rounded(Math.abs(mine - score)) <= closeEnough;
  if ("personId" in other) {
    const name = nameOf(group, other.personId);
    if (isClose(other.score)) return "You two agree";
    return mine > other.score ? `You liked it more than ${name}` : `${name} liked it more than you`;
  }
  const scores = people.flatMap(({ score }) => score ?? []);
  if (scores.every(isClose)) return "You all agree";
  if (scores.every((score) => mine > score)) return "You liked it the most";
  if (scores.every((score) => mine < score)) return "Everyone liked it more than you";
  return "Here’s what everyone thought";
}

/** The hundredth is the one with 99 before it, so one written down after later visits isn't. */
const isLatest = ([latest]: Entry[], { visit }: Entry) => latest?.visit.id === visit.id;

const roundVisit = (entries: Entry[], entry: Entry) =>
  isRound(entries.length) && isLatest(entries, entry)
    ? `Your ${entries.length}th visit`
    : undefined;

function highestThisYear(entries: Entry[], { visit }: Entry, day: string) {
  const year = day.slice(0, 4);
  if (!visit.visitedOn.startsWith(year)) return undefined;
  const others = entries.filter(
    (other) => other.visit.id !== visit.id && other.visit.visitedOn.startsWith(year),
  );
  return others.length >= enoughVisits && others.every((other) => other.visit.score < visit.score)
    ? "Your highest score this year"
    : undefined;
}

function roundMeal(entries: Entry[], entry: Entry, sharers: Sharer[]) {
  const [most] = eachPerson([entry], sharers)
    .map((person) => ({ name: person.name, meals: visitsWith(entries, namesOf(person)) }))
    .filter(({ meals }) => isRound(meals.length) && isLatest(meals, entry))
    .sort((a, b) => b.meals.length - a.meals.length);
  return most && `Your ${most.meals.length}th meal with ${most.name}`;
}

/** No place reaches further than this from the middle of the town it is in, in metres. */
const farthest = 50_000;

function firstInTown(entries: Entry[], { place }: Entry) {
  const others = entries.filter((other) => other.place !== place);
  // Of the very first visit it would say little: most people start where they live.
  if (others.length === 0 || place.visits.length > 1 || !place.position) return undefined;
  const { city } = whereIs(place.position);
  // The nearest town is named far out in the hills too, but nobody would say that they were in it.
  if (!city || metresBetween(place.position, city) > city.km * 1000) return undefined;
  const mayBeThere = ({ place: { position } }: Entry) =>
    !position || (metresBetween(position, city) < farthest && isSame(whereIs(position).city, city));
  return others.some(mayBeThere) ? undefined : `Your first visit in ${city.name}`;
}
const isSame = (a: Town | undefined, b: Town) => a?.name === b.name && a.county === b.county;

let saved: Saved | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function show(next: Saved | undefined) {
  saved = next;
  for (const listener of listeners) listener();
}

/** Call this once the form of a new visit has closed. */
export function showSaved(id: string) {
  const around = aroundNow();
  const entry = around.entries.find(({ visit }) => visit.id === id);
  const opened = entry && openedBy(entry, around);
  const best = entry && bestAfter(around.entries, id);
  // The card says one thing. A question goes before the twin, because it can only be asked now.
  const twin = entry && !best ? checkTwin(entry, around) : undefined;
  const card = afterSaving(around.entries, id, today(), readNamed(), opened, twin);
  show(card && { ...card, ...(best && { [card.theirs ? "next" : "best"]: best }) });
}

function bestAfter(entries: Entry[], id: string) {
  const step = afterSavingBest(entries, id);
  // The first of them has nothing to be compared with.
  if (step?.step === "ask" && !rivalOf(step.asking)) savePlaced(step.asking);
  else return step && shownAs(step, entries);
  return undefined;
}

function shownAs(step: BestStep, entries: Entry[]): BestShown {
  const dishes = dishesOf(entries);
  if (step.step === "ask")
    return {
      ...step,
      words: `Which ${groupName(step.asking.group, dishes)} was better?`,
      about: "Tap the one you liked more",
    };
  const { group, places, times } = step;
  return {
    ...step,
    words:
      times === 3
        ? `That’s your third ${groupName(group, dishes)}`
        : `You’ve had ${groupNames(group, dishes)} at ${countOf(places, "place")}`,
    about: `Want to find your best one? Each time you have ${groupNames(group, dishes)}, we’ll ask which was better.`,
  };
}

/** From what the others gave it to what the card asks about the dish. */
export const showNext = () =>
  saved?.next && show({ ...saved, theirs: undefined, best: saved.next, next: undefined });

/** Says which was better. It may ask once more, and then says where the new one came. */
export function answerBest(answer: Answer) {
  if (saved?.best?.step !== "ask") return;
  const asking = answered(saved.best.asking, answer);
  const best = rivalOf(asking) ? { ...saved.best, asking } : placed(asking);
  show({ ...saved, best });
}

function placed(asking: Asking): BestShown {
  const index = savePlaced(asking);
  const { group, mine, others, last } = asking;
  const count = others.length + 1;
  const name = groupName(group, dishesOf(readEntries()));
  const [one, other] = [mine.place.name, last!.other.place.name];
  return {
    step: "done",
    group,
    count,
    words: index === 0 ? `Your new best ${name}` : `Your ${rankWords(index)} of ${count}`,
    about:
      last!.answer === "mine"
        ? `${one} beat ${other}`
        : last!.answer === "other"
          ? `${other} beat ${one}`
          : `Just behind ${other}`,
  };
}

/** "Find my best". */
export function acceptBest() {
  if (saved?.best?.step === "offer") startBest(saved.best.group);
}
/** "No thanks", for good. */
export function refuseBest() {
  if (saved?.best?.step === "offer") declineBest(saved.best.group, saved.id);
}

/** When it was, beside the dish that was just saved. */
export const justNow = (day: string, now = new Date()) =>
  day === today(now) && now.getHours() >= 18 ? "tonight" : dateName(day, "short");

export function closeSaved() {
  const best = saved?.best;
  show(undefined);
  // Someone who closes the question isn't asked again, so what is left of it is guessed.
  if (best?.step === "ask") savePlaced(best.asking);
}
export const readSaved = () => saved;
export const useSaved = () => useSyncExternalStore(subscribe, readSaved);
