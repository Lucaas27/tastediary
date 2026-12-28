import { labelOf } from "./food-kinds";
import { capital, listed, toDate } from "./places";
import { distance } from "./search-area";
import type { Idea, Who } from "./where-to-eat";

// Everything that "Where should I eat?" says on screen. The owner approved most of it, word for word.
// It never says that a place is good, open, cheap, safe or right for a diet: we don't know that.

export const eatTitle = "Where should I eat?";
export const eatWords = {
  nearMe: "Near me",
  justMe: "Just me",
  party: (count: number) => `${count} of you`,
  all: "All",
  isNew: "New",
  say: "Say it instead",
  more: "Show more places",
  looking: "Looking for places…",
  empty:
    "Your diary is empty, so these come from public lists. They get more personal as you log visits.",
  opening: "We don’t know opening times. Check in Maps before you go.",
  noLocation: (town: string) => `Location is off, so these are around ${town}.`,
  notFound: (town: string) => `We couldn’t find you, so these are around ${town}.`,
  none: "Nothing to suggest here yet. Try another area or kind of place.",
  noneWithoutAccount:
    "Nothing to suggest here yet. Log visits or pick a kind of place. With an account, you also see scores from public lists.",
};
export const whoWords = {
  title: "Who’s eating?",
  about: "People at your table or in a list with you. We only use what they’ve shared with you.",
  shares: (lists: number, hasScores: boolean) => {
    const inLists = lists === 0 ? [] : [lists === 1 ? "1 list" : `${lists} lists`];
    return `Shares ${[...(hasScores ? ["scores"] : []), ...inLists].join(" and ")} with you`;
  },
  nobody: "Nobody yet. Add someone to your table or a list and you can pick them here.",
  done: "Done",
};
export const saidWords = {
  missed: (names: string[]) =>
    `We couldn’t find ${names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0]}.`,
  whichPerson: (name: string) => `You share with more than one ${name}. Pick who’s eating.`,
  whichTown: (name: string) => `There’s more than one ${name}. Pick the town.`,
  nothing: "We didn’t hear a town, a person or a kind of food.",
};

/** "Indian, 300 m", or the street in a town that they aren't in. */
export function aboutLine({ fancy, metres, place }: Idea, showsDistance: boolean) {
  const [street] = place.address?.split(",") ?? [];
  // Its number says little without a map.
  const name = street?.replace(/^(?:\d+[a-z]?(?:\s?[-–/]\s?\d+[a-z]?)?)\s+/i, "").trim();
  return [labelOf(fancy), showsDistance ? distance(metres) : name].filter(Boolean).join(", ");
}

/** Long enough ago to say so. */
const monthsAway = 2;

/** ", and haven’t been since June". Undefined if it wasn't long ago. */
function sinceWords(lastVisit: string, today: string) {
  const [last, now] = [toDate(lastVisit), toDate(today)];
  const months = (now.getFullYear() - last.getFullYear()) * 12 + now.getMonth() - last.getMonth();
  if (months < monthsAway) return undefined;
  const month = last.toLocaleDateString("en-GB", { month: "long" });
  return `haven’t been since ${months < 12 ? month : `${month} ${last.getFullYear()}`}`;
}

/** "Cardamom bun" in the middle of a sentence, and "BLT" as it is. */
const inSentence = (dish: string) =>
  /^\p{Lu}\p{Ll}/u.test(dish) ? dish.charAt(0).toLocaleLowerCase("en-GB") + dish.slice(1) : dish;

const nobodyYet = "No TasteDiary scores yet.";
/** When there may be scores that this phone hasn't heard of. */
const noneKnown = "We don’t know of a TasteDiary score yet.";
/** More names than this in one sentence are hard to follow. */
const mostNamed = 3;

/** Why a place is an idea, and whose score it has. */
export function reasonFor(idea: Idea, nameOf: (id: string) => string, today: string): string {
  const { score, newFor, wantedBy, likes } = idea;
  const named = (who: Who) => (who === "you" ? "you" : nameOf(who));
  const names = (all: Who[]) => listed(all.map(named));
  const isGroup = newFor.length > 0 || wantedBy.some((who) => who !== "you");

  if (score) {
    if (score.from === "public") {
      return `The average from ${score.people} people in public lists${wantedTail(wantedBy, names)}.`;
    }
    const gave =
      score.by.length > mostNamed
        ? score.from === "sharers"
          ? `The average from ${score.people} people you share with`
          : `The average from ${score.people} of you`
        : capital(listed(score.by.map((one) => `${named(one.who)} gave it ${one.score}`)));
    if (score.from === "sharers") return `${gave}${wantedTail(wantedBy, names)}.`;
    if (newFor.length > 0) return `${gave}. New for ${names(newFor)}.`;
    if (score.from !== "you" || isGroup) return `${gave}.`;
    const mine = (idea.visits ?? 1) > 1 ? `${gave} on average` : gave;
    const since = idea.lastVisit && sinceWords(idea.lastVisit, today);
    if (since) return `${mine}, and ${since}.`;
    return idea.lovedDish ? `${mine}, and loved the ${inSentence(idea.lovedDish)}.` : `${mine}.`;
  }
  if (wantedBy.length > 0) {
    const [only] = wantedBy;
    const verb = wantedBy.length === 1 && only !== "you" ? "wants" : "want";
    return `${capital(names(wantedBy))} ${wantedBy.length === 2 ? "both " : ""}${verb} to try it.`;
  }
  const scores = idea.knowsPublic ? nobodyYet : noneKnown;
  const who = likes?.who ?? [];
  // One that is only of the kind they picked.
  if (!likes || who.length === 0) return scores;
  const verb = `${likes.isLove ? "love" : "like"}${who.length === 1 && who[0] !== "you" ? "s" : ""}`;
  return `${likersOf(who, idea.eaters, names)} ${verb} ${likes.words}. ${scores}`;
}

const wantedTail = (wantedBy: Who[], names: (all: Who[]) => string) =>
  wantedBy.length === 0
    ? ""
    : `, and ${names(wantedBy)} ${wantedBy.length === 1 && wantedBy[0] !== "you" ? "wants" : "want"} to try it`;

/** "You all", for as many as are eating. */
function likersOf(who: Who[], eaters: number, names: (all: Who[]) => string) {
  if (who.length > 1 && who.length === eaters) return eaters === 2 ? "You both" : "You all";
  return capital(names(who));
}
