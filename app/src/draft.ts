import type { DishRating } from "./dish-ratings";
import type { Filled } from "./learned-dishes";
import type { Kind } from "./places";
import { isDishRatings, isListOf, isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";
import type { PlaceChoice } from "./ui/place-picker";

// The new visit someone is writing, kept on this phone until they save it or throw it away. iOS can
// end the app while they answer a message, and a photo taken here is nowhere else.

/** Where the form was opened from, so that only the same one picks the visit up again. */
export type Start = {
  /** A place on this phone. */
  placeId?: string;
  /** A real place that was just on the map. */
  overtureId?: string;
  /** Ticks this list. */
  listId?: string;
  /** With `listId`, starts at the place of something in it: who put it there, and its ID. */
  from?: string;
  entry?: string;
  /** Starts with what someone said they were having: see `having.ts`. */
  having?: "yes";
  /** Starts with a surprise dinner whose lid is off, by its ID here: see `surprise-alerts.ts`. */
  surprise?: string;
  /** Starts with a planned visit whose day has come, by its ID: see `plans.ts`. */
  plan?: string;
  /** Says how a meal was that someone else logged: whose visit it is, a slash and its ID. */
  meal?: string;
};

export type WrittenVisit = {
  score?: number;
  dishes: string[];
  /** Missing from one that an older version kept. */
  dishRatings?: DishRating[];
  /** The one of them that only came from the last visit there: see `same-again.ts`. */
  again?: string;
  /** What voice filled in, to learn from. Missing from one that an older version kept. */
  filled?: Filled[];
  price: string;
  visitedOn: string;
  people: string[];
  /** Those of them that voice or a surprise dinner only guessed, and nobody has looked at. */
  guessed?: string[];
  /** Those of them who were invited from this visit. See `invited.ts`. */
  invited?: { name: string; id: string }[];
  note: string;
  shareNote?: boolean;
  /** Lists. */
  ticked: string[];
  /** The names of the new photos, because iOS moves their folder when the app updates. */
  photos: string[];
};

export type Draft = {
  start: Start;
  choice: PlaceChoice;
  /** What to call the place when asking about it. */
  placeName?: string;
  newKind?: { id: string; kind: Kind };
  visit: WrittenVisit;
};

/** Goes up when a draft from before can't be read any more. That one is then forgotten. */
const layout = 1;

export const saveDraft = (draft: Draft) =>
  saveSetting("draft", JSON.stringify({ ...draft, layout }));

export const forgetDraft = () => forgetSetting("draft");

export function readDraft(): Draft | undefined {
  try {
    const saved: unknown = JSON.parse(readSetting("draft") ?? "null");
    return isDraft(saved) ? saved : undefined;
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

const isText = (value: unknown): value is string => typeof value === "string";
const isInvited = (value: unknown): value is { name: string; id: string } =>
  isRecord(value) && isText(value.name) && isText(value.id);

const isFilled = (value: unknown): value is Filled =>
  isRecord(value) && isText(value.heard) && isText(value.name) && isListOf(value.before, isText);

function isDraft(value: unknown): value is Draft & { layout: number } {
  if (!isRecord(value) || value.layout !== layout) return false;
  const { start, choice, visit } = value;
  return (
    isRecord(start) &&
    isRecord(choice) &&
    isRecord(visit) &&
    [visit.price, visit.visitedOn, visit.note].every(isText) &&
    [visit.dishes, visit.people, visit.ticked, visit.photos].every((list) =>
      isListOf(list, isText),
    ) &&
    (visit.invited === undefined || isListOf(visit.invited, isInvited)) &&
    (visit.guessed === undefined || isListOf(visit.guessed, isText)) &&
    (visit.again === undefined || isText(visit.again)) &&
    (visit.dishRatings === undefined || isDishRatings(visit.dishRatings)) &&
    (visit.filled === undefined || isListOf(visit.filled, isFilled))
  );
}

/** Only what says where it started, in one order, so that two can be compared. */
export const startOf = ({
  placeId,
  overtureId,
  listId,
  from,
  entry,
  having,
  surprise,
  plan,
  meal,
}: Start): Start => ({
  placeId,
  overtureId,
  listId,
  from,
  entry,
  having,
  surprise,
  plan,
  meal,
});

/** The draft that was started from the same place, if there is one. */
export function draftFrom(start: Start) {
  const draft = readDraft();
  const isSame = draft && JSON.stringify(startOf(draft.start)) === JSON.stringify(startOf(start));
  return isSame ? draft : undefined;
}
