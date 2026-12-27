import type { WhyStopped } from "./listening";
import type { NoAnswer } from "./voice";

// Everything that logging by voice says on screen, so that a change of words is a change in one place.
// The iPhone's own question about the microphone is in `app.json`.

/** The owner approved these word for word on 26 December 2026. */
export const turnOnWords = {
  title: "Log a visit by voice",
  text: [
    "Say where you went, what you had and how it was. Check the form, then save.",
    "We send your words and nearby place names, which show roughly where you are, to AI on our server. We never get a recording or keep what we’re sent.",
  ],
  yes: "Turn on",
  no: "Not now",
  privacy: "Privacy policy",
};

export const buttonWords = {
  say: "Say it instead",
  /** The form's button is only a microphone, so only a screen reader says this. */
  more: "Add or change by voice",
  needsAccount: "Needs an account",
};

export const accountWords = {
  title: "Logging by voice needs an account",
  yes: "Sign in or create an account",
  no: "Not now",
};

export const downloadWords = {
  title: "Download UK English?",
  text: "Your iPhone needs it from Apple, once, to turn speech into words.",
  yes: "Download",
  no: "Not now",
  waiting: "Downloading…",
  failed: "That didn’t download. Try again.",
};

export const microphoneOffWords = {
  title: "The microphone is off",
  text: "Turn it on for TasteDiary in Settings.",
  yes: "Open Settings",
  no: "Not now",
};

export const panelWords = {
  starting: "Getting ready…",
  listening: "Listening",
  stopped: "Stopped listening",
  thinking: "Filling in the form…",
  nothing: "Didn’t catch that",
  tryAgain: "Try again",
  cancel: "Cancel",
  done: "Done",
  cannotStart: "The microphone couldn’t start.",
};
/** For the reasons that need more than "Stopped listening". */
export const stoppedWords: Partial<Record<WhyStopped, string>> = {
  time: "Stopped after a minute",
};

const inNote = "Your words are in the note.";
/** Why the form isn't filled in. */
export const problemWords: Record<NoAnswer, string> = {
  offline: `No connection. ${inNote}`,
  you: `You’ve reached today’s limit. ${inNote}`,
  everyone: `Voice is at its limit for now. ${inNote}`,
  "too-fast": `Too many in a minute. ${inNote}`,
  failed: `That didn’t work this time. ${inNote}`,
};

export const placeWords = {
  title: "Which place was it?",
  other: "Another place",
  /** While what was said waits for a place. */
  choose: "Choose the place to carry on.",
  /** After "Places", when the search has moved to a town that was said. */
  near: (town: string) => `near ${town}`,
};

export const personWords = {
  title: "Who was it?",
  about: (heard: string) => `It sounded like “${heard}”.`,
  neither: "Someone else",
};

export const checkWords = {
  tag: "Check",
  place: "Check the place",
  score: "Check the score",
  price: "Check the price",
  /** Only for a screen reader, once the form is filled in. */
  filled: "The form is filled in",
  some: "The form is filled in, with some of it marked to check",
};

export const noteTooLong = "Shorten the note to save";
