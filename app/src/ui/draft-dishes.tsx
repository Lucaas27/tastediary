import { useState } from "react";
import { type DishRating, type Rating, ratingOf, withRating } from "../dish-ratings";
import { mostDishes } from "../fill-in";
import { sameName } from "../names";
import { RatingSheet } from "./rating-sheet";

export const maxDishes = mostDishes;

type OnDraft = { names: string[]; ratings: DishRating[]; again?: string };

const untouched = ({ names, ratings, again }: OnDraft) =>
  again && names.some((name) => sameName(name, again)) && !ratingOf(ratings, again)
    ? again
    : undefined;

/** Without the one that was only filled in from the last visit. */
export function ownDishes(draft: OnDraft) {
  const again = untouched(draft);
  const at = again ? draft.names.findIndex((name) => sameName(name, again)) : -1;
  return draft.names.filter((_, index) => index !== at);
}

/** What someone had and how it was, on a visit that isn't saved yet. */
export function useDraftDishes(before: string[], rated: DishRating[], wasAgain?: string) {
  const [{ names, ratings, again }, set] = useState<OnDraft>({
    names: before,
    ratings: rated,
    again: wasAgain,
  });
  return {
    names,
    ratings,
    /** What was filled in from the last visit to the place, while nobody has said more about it. */
    again: untouched({ names, ratings, again }),
    startAgain: (name: string) => set({ names: [name], ratings: [], again: name }),
    /** For another place, where they didn't have it. */
    dropAgain: () => set((now) => ({ names: ownDishes(now), ratings: now.ratings })),
    /** They said that they had it. */
    keepAgain: () => set((now) => ({ ...now, again: undefined })),
    isFull: names.length >= maxDishes,
    add: (name: string, rating?: Rating) =>
      set((now) => ({
        ...now,
        names: [...now.names, name],
        // Two of the same dish share a rating, so adding the second without one leaves it.
        ratings: rating ? withRating(now.ratings, name, rating) : now.ratings,
      })),
    /** What voice made of all of it. */
    replace: (all: string[], allRated: DishRating[]) =>
      set((now) => ({ ...now, names: all, ratings: allRated })),
    /** Several at once, and none of them is asked about. */
    addAll: (more: string[]) => set((now) => ({ ...now, names: [...now.names, ...more] })),
    rate: (name: string, rating?: Rating) =>
      set((now) => ({ ...now, ratings: withRating(now.ratings, name, rating) })),
    removeAt: (index: number) =>
      set((now) => {
        const left = now.names.filter((_, other) => other !== index);
        const isLeft = ({ dish }: DishRating) => left.some((name) => sameName(name, dish));
        return { ...now, names: left, ratings: now.ratings.filter(isLeft) };
      }),
  };
}
export type DraftDishes = ReturnType<typeof useDraftDishes>;

/** A dish that is being asked about. `isNew` for one that an answer adds. */
export type Asked = { name: string; isNew: boolean };

export function AskAboutDish({
  asked: { name, isNew },
  dishes,
  onDone,
  onClose,
}: {
  asked: Asked;
  dishes: DraftDishes;
  /** After an answer. */
  onDone: () => void;
  /** Without one. */
  onClose: () => void;
}) {
  return (
    <RatingSheet
      dish={name}
      rating={ratingOf(dishes.ratings, name)}
      isNew={isNew}
      onRate={(rating) => {
        if (isNew) dishes.add(name, rating);
        else dishes.rate(name, rating);
        onDone();
      }}
      onClose={onClose}
    />
  );
}
