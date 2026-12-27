import type { NoOrder } from "./order";
import type { TasteList } from "./my-taste";
import { listed } from "./places";

// Everything that "What should I order?" says on screen, so that a change of words is a change in one place.
// The reasons beside each dish are in `order-reasons.ts`.

export const orderTitle = "What should I order?";

/** Agreed by the owner, word for word. */
export const firstWords = {
  menu: "Your iPhone reads the menu. AI reads its words and a short summary of your taste. We don’t keep either.",
  never: "What you never eat is optional. It’s sent too, only to leave those dishes out.",
  yes: "Turn on",
  no: "Not now",
  privacy: "Privacy policy",
};

export const tasteWords = {
  title: "What do you like?",
  about: "Tell us in your own words, all in one go.",
  skip: "Skip",
  say: "Say it",
  tap: "I’d rather tap",
  /** What to talk about, with examples. */
  prompts: [
    {
      list: "loves",
      title: "What you love",
      example: "Curry, crispy things, your nan’s lasagne",
    },
    { list: "notKeen", title: "What you’re not keen on", example: "Mushrooms, anything too spicy" },
    { list: "neverEats", title: "What you never eat", example: "Pork, meat, dairy" },
  ] satisfies { list: TasteList; title: string; example: string }[],
  /** When it listened, and nothing could be sorted. */
  unsorted: "We couldn’t sort that. Tap what fits.",
};

export const checkWords = {
  title: "Is this right?",
  lists: [
    { list: "loves", title: "I love", about: undefined },
    { list: "notKeen", title: "I’m not keen on", about: "We’ll suggest these less." },
    { list: "neverEats", title: "I never eat", about: "We’ll leave these out." },
  ] satisfies { list: TasteList; title: string; about: string | undefined }[],
  more: "More",
  full: "That’s the most you can choose.",
  search: "Search or type your own",
  add: (food: string) => `Add “${food}”`,
  done: "Done",
  private: "Only you can see this. Change or delete it any time in Settings.",
  allergy: "This isn’t allergy advice. Always ask the staff.",
  yes: "Continue",
  sayMore: "Say more",
  remove: "Delete my taste",
  removeTitle: "Delete your taste?",
  removeText: "Your diary and its ratings stay.",
  removeYes: "Delete",
};

export const eachTimeWords = {
  here: "You seem to be here",
  noPlace: "Where are you?",
  choosePlace: "Choose a place",
  choose: "Choose",
  change: "Change",
  next: "Next",
  /** After signing in. */
  carryOn: "Continue",
  taste: "Your taste",
  noTaste: "Not added yet",
  add: "Add",
  fancy: "Today I fancy",
  fancyAbout: "Optional, and not kept.",
  fancyExample: "Something light",
  sayFancy: "Say what you fancy",
  fancies: ["something light", "comfort food", "something new"],
  scan: "Scan the menu",
  library: "Choose a photo",
};

export const scanWords = {
  reading: "Reading the menu…",
  finding: "Finding dishes for you…",
  suggest: "Suggest dishes",
  about: "Your iPhone reads the menu. The picture isn’t kept or sent.",
};

export const answerWords = {
  title: "Order this",
  skip: "Maybe skip",
  having: "I’m having these",
  else: "Suggest something else",
};

type Way = "again" | "taste" | "scan" | "sign-in";
/** What went wrong, and the way on from there. */
export const problemWords: Record<NoOrder, { title: string; text: string; way: Way }> = {
  "no-taste": {
    title: "What do you like?",
    text: "Tell us what you love, or what you fancy today.",
    way: "taste",
  },
  "no-match": {
    title: "Nothing here fits",
    text: "Change your taste, or scan another menu.",
    way: "taste",
  },
  "no-more": {
    title: "No more suggestions",
    text: "Nothing else on this menu fits.",
    way: "scan",
  },
  you: {
    title: "That’s today’s limit",
    text: "You can ask again tomorrow.",
    way: "scan",
  },
  everyone: {
    title: "Suggestions are at their limit",
    text: "Try again later.",
    way: "again",
  },
  "too-fast": {
    title: "Too many in a minute",
    text: "Wait a moment, then try again.",
    way: "again",
  },
  offline: {
    title: "No connection",
    text: "Try again when you have signal.",
    way: "again",
  },
  failed: { title: "That didn’t work", text: "Try again in a moment.", way: "again" },
  off: { title: "Suggestions are off for now", text: "Try again later.", way: "scan" },
  "signed-out": {
    title: "Sign in to get suggestions",
    text: "They need an account.",
    way: "sign-in",
  },
};
export const wayWords: Record<Way, string> = {
  again: "Try again",
  taste: "Change my taste",
  scan: "Scan another menu",
  "sign-in": "Sign in or create an account",
};
export const problemBack = "Back";

export const havingWords = {
  /** On the day itself. The place is left out when we don't know it. */
  now: (dishes: string[], place?: string) => {
    const named = dishes.length > 2 ? [...dishes.slice(0, 2), `${dishes.length - 2} more`] : dishes;
    return `Having ${listed(named)}${place ? ` at ${place}` : ""}. Tap to log it when you’re done.`;
  },
  ask: (place?: string) => `How was ${place ?? "your meal"}? Tap to log your visit`,
  hide: "Don’t ask again",
};
