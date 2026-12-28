import type { Answer, Close } from "./diary-answer";
import { type Filter, type Question, withCuisines } from "./diary-question";
import { ratingWords } from "./dish-ratings";
import { isDishKind } from "./food-kinds";
import { countOf, dateName, type Entry, listed, toPounds } from "./places";

// Everything that a question about the diary gets as an answer. The phone writes it from the diary.

export const askWords = {
  placeholder: "Search or ask a question",
  about: "Find a visit by where it was, what you had, who was there or what you wrote.",
  orAsk: "Or ask:",
  /** While a question is typed that no visit has word for word. */
  tapSearch: "To ask this as a question, tap Search.",
  noPrice: "No price",
  showAll: (count: number) => `Show all ${count}`,
  /** For a screen reader, on a filter. */
  remove: (label: string) => `Remove ${label}`,
};

const quoted = (missed: string[]) => {
  const all = missed.map((one) => `“${one}”`);
  return all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} or ${all.at(-1)}`;
};
/** "ramen" in a sentence, but "Tom" and "Indian" as they are. */
const inSentence = (filter: Filter) => {
  if (filter.type !== "food" && filter.type !== "kind") return filter.label;
  const isCuisine = filter.type === "food" && filter.food && !isDishKind(filter.food);
  // "Indian food", but "curry or Indian food" too.
  return `${withCuisines(filter.label.toLowerCase())}${isCuisine ? " food" : ""}`;
};
const onDay = (day: string) => {
  const name = dateName(day);
  return /^\d/.test(name) ? `on ${name}` : name;
};
const mostDishes = 5;
const dishList = (dishes: string[]) =>
  dishes.length <= mostDishes + 1
    ? listed(dishes)
    : `${dishes.slice(0, mostDishes).join(", ")} and ${dishes.length - mostDishes} more`;

const isHad = ({ type }: Filter) => type === "food" || type === "person";

/** The answer in one line. */
export function answerLine({ asks, first, filters }: Question, answer: Answer): string {
  const { entries, places, spent, score, rated } = answer;
  const [top] = entries;
  if (!top) {
    const [one, two] = filters;
    if (filters.length === 1 && isHad(one!)) return `No visit has ${inSentence(one!)}.`;
    if (filters.length === 2 && filters.every(isHad)) {
      return `No visit has both ${inSentence(one!)} and ${inSentence(two!)}.`;
    }
    return filters.length > 1 ? "No visit fits all of this." : "No visit fits this.";
  }
  if (asks === "spent" || asks === "spent on average") {
    if (spent.visits === 0) {
      return entries.length === 1
        ? "That visit has no price."
        : "None of these visits has a price.";
    }
    const over = `over ${countOf(spent.visits, "visit")}`;
    return asks === "spent"
      ? `${toPounds(spent.pence)} ${over}`
      : `${toPounds(Math.round(spent.pence / spent.visits))} on average, ${over}`;
  }
  if (asks === "scored on average")
    return `${score} on average, over ${countOf(entries.length, "visit")}`;
  if (asks === "places")
    return `${countOf(places, "place")}, over ${countOf(entries.length, "visit")}`;
  if (asks === "count") return visitsLine(answer);
  const rating = filters.find((one) => one.type === "rating");
  if (rating) return `${ratingWords[rating.rating]}: ${dishList(rated)}`;
  const { place, visit } = top;
  if (first === "best" || entries.length === 1) {
    return `${place.name}, ${onDay(visit.visitedOn)}. You gave it ${visit.score}.`;
  }
  return `Most recently ${place.name}, ${onDay(visit.visitedOn)}`;
}

const visitsLine = ({ entries, places }: Answer) =>
  `${countOf(entries.length, "visit")}${places > 1 ? ` to ${places} places` : ""}`;

/** What the answer leaves out, or how many visits it comes from. */
export function moreLines({ asks }: Question, answer: Answer): string[] {
  const { entries, spent, unplaced } = answer;
  const lines: string[] = [];
  if (entries.length > 0 && (asks === "spent" || asks === "spent on average")) {
    if (spent.unpriced > 0 && spent.visits > 0) {
      const isOne = spent.unpriced === 1;
      lines.push(
        `${spent.unpriced} more ${isOne ? "visit has no price, so it isn’t" : "visits have no price, so they aren’t"} counted.`,
      );
    }
  } else if (entries.length > 0 && asks === "visits") lines.push(visitsLine(answer));
  if (unplaced > 0) {
    lines.push(
      `${countOf(unplaced, "visit")} ${unplaced === 1 ? "has no location, so it isn’t" : "have no location, so they aren’t"} counted.`,
    );
  }
  return lines;
}

/** The line on top, and what is below it. A part that wasn't understood always comes first. */
export function answerWords(question: Question, answer: Answer) {
  const line = answerLine(question, answer);
  const more = moreLines(question, answer);
  return question.missed.length === 0
    ? { title: line, more }
    : {
        title: `We didn’t understand ${quoted(question.missed)}.`,
        more: [`Without that: ${line}`, ...more],
      };
}

const anyOther: Partial<Record<Filter["type"], string>> = {
  dates: "on any date",
  score: "with any score",
  town: "in any town",
  place: "at any place",
  kind: "at any kind of place",
};
/** "Sushi without Tom: 1 visit". */
export function closeLine({ left, rest, entries }: Close) {
  const labels = rest.map(({ label }) => label).join(", ");
  const other = anyOther[left.type] ?? `without ${inSentence(left)}`;
  return `${labels} ${other}: ${countOf(entries.length, "visit")}`;
}
export const notesLine = (entries: Entry[]) =>
  `Mentioned in a note: ${countOf(entries.length, "visit")}`;

/** What the answer is about, as a filter of its own. */
export const askLabel = ({ asks }: Question) =>
  ({
    visits: undefined,
    count: undefined,
    places: undefined,
    spent: "Price",
    "spent on average": "Average price",
    "scored on average": "Average score",
  })[asks];
