import { useSyncExternalStore } from "react";
import { AccountProblem, call } from "./account";
import { newId, whenOpen } from "./db";
import { isListOf, isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";
import {
  type Guess,
  isDayAndTime,
  isGuess,
  isMyCode,
  isSurprisePlace,
  readCodes,
  saveCodes,
  type SurprisePlace,
} from "./surprises";

// Surprise dinners that someone was invited to. It takes no account: the code in the link is what lets
// them in. The server doesn't say where the dinner is before it starts, so neither can this phone.

export type Clue = { text: string } | { opensAt: string };
export type Invitation = {
  guest: string;
  /** Who planned it. Empty for someone without a name. */
  from: string;
  on: string;
  at: string;
  meet: string;
  startsAt: string;
  ends: string;
  clues: Clue[];
  hasExtra: boolean;
  extra?: string;
  guesses: Guess[];
  mayGuess: boolean;
  /** Only from dinner time on. */
  place?: SurprisePlace;
};
/** One that this phone remembers. Its code is in the keychain, under the same ID. */
export type Invited = { id: string; invitation: Invitation };

const isText = (value: unknown): value is string => typeof value === "string";
const isMoment = (value: unknown) => isText(value) && !Number.isNaN(Date.parse(value));
const isClue = (value: unknown): value is Clue =>
  isRecord(value) && (isText(value.text) || isMoment(value.opensAt));
const isInvitation = (value: unknown): value is Invitation =>
  isRecord(value) &&
  [value.guest, value.from, value.meet].every(isText) &&
  isDayAndTime(value.on, value.at) &&
  isMoment(value.startsAt) &&
  isMoment(value.ends) &&
  isListOf(value.clues, isClue) &&
  isListOf(value.guesses, isGuess) &&
  (value.extra === undefined || isText(value.extra)) &&
  (value.place === undefined || isSurprisePlace(value.place));
const isInvited = (value: unknown): value is Invited =>
  isRecord(value) && isText(value.id) && isInvitation(value.invitation);

/** More than anyone needs. The oldest go first. */
const most = 20;
const slot = "surprise-invitations";

let invited: Invited[] = [];
let codes: Record<string, string> = {};
const listeners = new Set<() => void>();
const tell = () => {
  for (const changed of listeners) changed();
};

whenOpen(() => {
  codes = readCodes(slot);
  try {
    const saved: unknown = JSON.parse(readSetting("surprise-invitations") ?? "[]");
    // The keychain outlives the app, and without its code one can't be opened again.
    invited = Array.isArray(saved) ? saved.filter(isInvited).filter(({ id }) => codes[id]) : [];
  } catch {
    invited = [];
  }
  tell();
});

export const readInvited = () => invited;
/** Hears of every change to them. */
export const watchInvited = (changed: () => void) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};
export const useInvited = () => useSyncExternalStore(watchInvited, readInvited);

export const codeOf = (id: string) => codes[id];
export const invitedBy = (code: string) => invited.find(({ id }) => codes[id] === code);

function keep(next: Invited[]) {
  invited = next.slice(-most);
  saveSetting("surprise-invitations", JSON.stringify(invited));
  const kept = Object.entries(codes).filter(([id]) => invited.some((one) => one.id === id));
  if (kept.length < Object.keys(codes).length) keepCodes(Object.fromEntries(kept));
  tell();
}
function keepCodes(next: Record<string, string>) {
  codes = next;
  // Without the keychain, it is remembered until the app closes.
  saveCodes(slot, codes).catch(() => undefined);
}

/** Remembers what the server said, except to someone who is looking at their own surprise. */
function note(code: string, invitation: Invitation) {
  if (isMyCode(code)) return;
  const known = invitedBy(code);
  if (known) {
    keep(invited.map((one) => (one === known ? { ...one, invitation } : one)));
  } else {
    const id = newId();
    keepCodes({ ...codes, [id]: code });
    keep([...invited, { id, invitation }]);
  }
}

const forget = (code: string) => {
  const known = invitedBy(code);
  if (known) keep(invited.filter((one) => one !== known));
};

/** Over, deleted, or never there. The server gives the same answer to all three. */
export const isGone = (error: unknown) =>
  error instanceof AccountProblem && error.reason === "gone";

/** While one is asked for again, a sign-out must not bring it back. */
let turn = 0;

async function answerTo(path: string, code: string, more: object, extra?: string) {
  const mine = turn;
  try {
    const answer = await call("POST", path, { code, ...more });
    if (!isInvitation(answer)) throw new AccountProblem("That didn’t work. Please try again.");
    const invitation = extra ? { extra, ...answer } : answer;
    if (mine === turn) note(code, invitation);
    return invitation;
  } catch (error) {
    if (isGone(error) && mine === turn) forget(code);
    throw error;
  }
}

/** Opens a link, and remembers it until it ends. */
export const lookAt = (code: string) => answerTo("/surprises/look", code, { inApp: true });

/** Gives the invitation with the guess in it. */
export async function makeGuess(code: string, text: string) {
  try {
    // The answer to a guess leaves out the extra clue, which only looking gives.
    const extra = invitedBy(code)?.invitation.extra;
    return await answerTo("/surprises/guess", code, { text }, extra);
  } catch (error) {
    // Guessed in the browser meanwhile, or the lid has come off. Looking again shows which.
    if (error instanceof AccountProblem && error.reason === "guessed") return lookAt(code);
    throw error;
  }
}

/** Looks at each again, so that a new time or a deleted dinner is known here too. */
export async function refreshInvited() {
  await Promise.all(
    invited.map(async ({ id, invitation }) => {
      const code = codes[id];
      if (!code) return;
      if (Date.parse(invitation.ends) <= Date.now()) return forget(code);
      // One that fails leaves the others alone.
      await lookAt(code).catch(() => undefined);
    }),
  );
}

/** Leaves none of them on this phone. The link still opens it again. */
export function forgetInvited() {
  turn += 1;
  invited = [];
  forgetSetting("surprise-invitations");
  keepCodes({});
  tell();
}
