import { type DishRating, ratingOf, withRating } from "./dish-ratings";
import { sameName } from "./names";
import { dishMeant } from "./phone-match";
import { today, toPounds } from "./places";
import type { CheckedField, Said } from "./voice";

/** The parts of the form that someone can say. */
export type OnForm = {
  score?: number;
  price: string;
  /** Undefined for today. */
  visitedOn?: string;
  people: string[];
  note: string;
  dishes: string[];
  dishRatings: DishRating[];
};

/** What the form asks someone to look at again. */
export type Checks = { fields: CheckedField[]; people: string[]; dishes: string[] };
export const noChecks: Checks = { fields: [], people: [], dishes: [] };

export const mostDishes = 20;
export const longestNote = 1000;

/** Below what is there already, and only once. */
export function addToNote(note: string, more: string | undefined) {
  if (!more?.trim() || note.includes(more.trim())) return note;
  return note.trim() === "" ? more.trim() : `${note.trimEnd()}\n${more.trim()}`;
}

const has = (names: string[], name: string) => names.some((other) => sameName(other, name));

/**
 * Puts what someone said on the form. It only adds, or changes what they mentioned. What they changed
 * by hand after speaking, since `before`, is newer than what they said, so that stays.
 */
export function fillIn(now: OnForm, before: OnForm, said: Said): { form: OnForm; checks: Checks } {
  const form = { ...now };
  const checks: Checks = { fields: [], people: [], dishes: [] };
  const check = (field: CheckedField) => {
    if (said.check.fields.includes(field)) checks.fields.push(field);
  };

  if (said.score !== undefined && now.score === before.score) {
    form.score = said.score;
    check("score");
  }
  if (said.pricePence !== undefined && now.price === before.price) {
    form.price = toPounds(said.pricePence);
    check("price");
  }
  if (said.day !== undefined && now.visitedOn === before.visitedOn) {
    form.visitedOn = said.day === today() && !now.visitedOn ? undefined : said.day;
    check("day");
  }

  for (const name of said.people) {
    // Someone taken off since is in `before`, and stays off.
    if (has(form.people, name) || has(before.people, name)) continue;
    form.people = [...form.people, name];
    if (said.check.people.includes(name)) checks.people.push(name);
  }

  const noRoom: string[] = [];
  for (const dish of said.dishes) {
    const there = dishMeant(dish.name, form.dishes);
    if (there) {
      const rating = ratingOf(form.dishRatings, there);
      if (dish.rating && rating === ratingOf(before.dishRatings, there)) {
        form.dishRatings = withRating(form.dishRatings, there, dish.rating);
        if (dish.check) checks.dishes.push(there);
      }
      continue;
    }
    if (dishMeant(dish.name, before.dishes)) continue;
    if (form.dishes.length >= mostDishes) {
      noRoom.push(dish.name);
      continue;
    }
    form.dishes = [...form.dishes, dish.name];
    if (dish.rating) form.dishRatings = withRating(form.dishRatings, dish.name, dish.rating);
    if (dish.check) checks.dishes.push(dish.name);
  }

  form.note = addToNote(addToNote(now.note, said.note), noRoom.join(", "));
  if (form.note !== now.note) check("note");
  return { form, checks };
}

/** Swaps the person that was guessed for the one someone chose. */
export const swapPerson = (people: string[], guessed: string, chosen?: string) =>
  people.flatMap((name) => {
    if (!sameName(name, guessed)) return [name];
    return chosen &&
      !has(
        people.filter((one) => !sameName(one, guessed)),
        chosen,
      )
      ? [chosen]
      : [];
  });
