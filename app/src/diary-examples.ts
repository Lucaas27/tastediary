import { answerTo } from "./diary-answer";
import { readQuestion } from "./diary-question";
import { latestRating } from "./dish-ratings";
import { foodsOf, isDishKind } from "./food-kinds";
import { plainName } from "./names";
import { type Entry, toDate } from "./places";

// Up to four questions to try, made from the diary itself and shown only when they have an answer.

const month = (day: string) => toDate(day).toLocaleDateString("en-GB", { month: "long" });
/** How many that could do are tried before it goes without. */
const mostTried = 5;

/** The names that come up most often, among the first few hundred visits. */
function mostOften(names: string[]) {
  const found = new Map<string, { name: string; times: number }>();
  for (const name of names) {
    const one = found.get(plainName(name));
    if (one) one.times += 1;
    else found.set(plainName(name), { name: name.trim(), times: 1 });
  }
  return [...found.values()].sort((a, b) => b.times - a.times).map(({ name }) => name);
}

/** "Where did I have that great ramen in April?", for the latest great ones. */
function meals(recent: Entry[]) {
  return recent
    .filter(({ visit }) => visit.score >= 8)
    .flatMap(({ visit }) =>
      visit.dishes
        .filter((dish) => foodsOf(dish).some(isDishKind))
        .map((dish) => {
          const kind = foodsOf(dish).find(isDishKind)!;
          const [said = dish] = new RegExp(kind.replace(/s$/, ""), "i").exec(dish) ?? [];
          return `Where did I have that great ${said.toLowerCase()} in ${month(visit.visitedOn)}?`;
        }),
    );
}

// A big diary is only looked at again when it changes.
const ready = new WeakMap<Entry[], { today: string; all: string[] }>();

export function examplesFrom(entries: Entry[], today: string): string[] {
  const known = ready.get(entries);
  if (known?.today === today) return known.all;
  const now = toDate(today);
  // A month's name means the latest one, so nothing older can be asked about by it.
  const yearAgo = `${now.getFullYear() - 1}-${today.slice(5, 7)}-31`;
  const recent = entries.filter(
    ({ visit }) => visit.visitedOn > yearAgo && visit.visitedOn <= today,
  );
  const priced = recent.filter(({ visit }) => visit.pricePence !== undefined);
  // A month that is over says more than one that has just begun.
  const over = priced.filter(({ visit }) => visit.visitedOn.slice(0, 7) < today.slice(0, 7));
  const bad = entries.filter(({ place, visit }) =>
    visit.dishRatings.some(
      ({ dish, rating }) => rating === "not-again" && latestRating(place, dish) === rating,
    ),
  );
  const kinds = [
    meals(recent),
    [...over, ...priced].map(
      ({ visit }) => `What did I spend eating out in ${month(visit.visitedOn)}?`,
    ),
    mostOften(entries.slice(0, 300).flatMap(({ visit }) => visit.people)).map(
      (name) => `Where have I been with ${name}?`,
    ),
    bad.map(({ place }) => `What should I not order again at ${place.name}?`),
  ];
  const all = kinds.flatMap((could, at) => {
    const isAnswered = (text: string) => {
      const question = readQuestion(text, entries, today);
      if (!question || question.missed.length > 0) return false;
      const answer = answerTo(question, entries);
      const isPriced = at !== 1 || answer.spent.visits > 0;
      // A name can also be a word that the question needs, and then it reads as something else.
      return answer.entries.length > 0 && isPriced && question.filters.length === [3, 1, 1, 2][at];
    };
    return [...new Set(could)].slice(0, mostTried).find(isAnswered) ?? [];
  });
  ready.set(entries, { today, all });
  return all;
}
