import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { AccountProblem, call, readAccount, send, whenAccountChanges } from "./account";
import { noteCluesSent } from "./clues";
import { whenOpen } from "./db";
import { readKind, written } from "./exact-kind";
import type { PlaceInfo } from "./places";
import { isListOf, isRecord } from "./records";
import { serverAddress } from "./server";
import { forgetSetting, readSetting, saveSetting } from "./settings";
import { ukMoment } from "./uk-time";

// Surprise dinners that this person planned. The server holds them, and this phone keeps its last
// answer, to show without signal. The other side, for someone who was invited, is in `invitations.ts`.
//
// The place is the secret. Its name may be on the form and nowhere else: not in the diary's line, the
// message, an alert or a log. So nothing here writes an error down that could hold what someone typed.

export type SurprisePlace = Omit<PlaceInfo, "kind"> & { kind?: string; exactKind?: unknown };
export type Surprise = {
  guest: string;
  place: SurprisePlace;
  /** In UK time, like 2027-02-13 and 19:30. */
  on: string;
  at: string;
  meet: string;
  /** The second and third may be empty. */
  clues: [string, string, string];
  /** Opens only in the app. May be empty. */
  extra: string;
};
export type Guess = { text: string; clue: 1 | 2 | 3 };
export type Planned = Surprise & { id: string; guesses: Guess[]; ends: string };

/** The most letters in each, as the server has them. */
export const longest = { guest: 30, meet: 60, clue: 80, guess: 40 };
/** How far ahead a dinner may be. */
export const mostDaysAhead = 60;

const isText = (value: unknown): value is string => typeof value === "string";
const isPosition = (value: unknown) =>
  isRecord(value) && typeof value.longitude === "number" && typeof value.latitude === "number";
export const isSurprisePlace = (value: unknown): value is SurprisePlace =>
  isRecord(value) &&
  isText(value.name) &&
  [value.kind, value.address, value.overtureId].every((one) => one === undefined || isText(one)) &&
  (value.position === undefined || isPosition(value.position));
export const isGuess = (value: unknown): value is Guess =>
  isRecord(value) && isText(value.text) && [1, 2, 3].includes(value.clue as number);
const isPlanned = (value: unknown): value is Planned =>
  isRecord(value) &&
  [value.id, value.guest, value.meet, value.extra, value.ends].every(isText) &&
  isDayAndTime(value.on, value.at) &&
  isListOf(value.clues, isText) &&
  value.clues.length === 3 &&
  isListOf(value.guesses, isGuess) &&
  isSurprisePlace(value.place);
export const isDayAndTime = (on: unknown, at: unknown) =>
  isText(on) &&
  isText(at) &&
  /^\d{4}-\d{2}-\d{2}$/.test(on) &&
  /^\d{2}:\d{2}$/.test(at) &&
  !Number.isNaN(ukMoment(on, at));

/** A place as the rest of the app knows it. One of a kind that a newer version knows is a restaurant. */
export const placeOf = ({ kind, exactKind, ...place }: SurprisePlace): PlaceInfo => ({
  ...place,
  kind: readKind({ kind, exactKind }) ?? "Restaurant",
});
/** Only what says which place it is. A saved one also holds its visits and notes. */
export const onlyPlace = ({ name, kind, address, overtureId, position }: PlaceInfo) => ({
  name,
  ...written(kind),
  address,
  overtureId,
  position,
});

export const startOf = ({ on, at }: Pick<Surprise, "on" | "at">) => ukMoment(on, at);

const listeners = new Set<() => void>();
/** Hears of every change to what is planned. */
export const watchPlanned = (changed: () => void) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};
const tell = () => {
  for (const changed of listeners) changed();
};

let planned: Planned[] = [];
/** Goes up with each change made here, so that an answer from before it is passed over. */
let changes = 0;

/** Somebody else's surprises, or damaged ones, count as none. */
function readKept(): Planned[] {
  try {
    const saved: unknown = JSON.parse(readSetting("surprises-planned") ?? "null");
    const me = readAccount()?.profile.id;
    if (!isRecord(saved) || !me || saved.owner !== me) return [];
    return Array.isArray(saved.surprises) ? saved.surprises.filter(isPlanned) : [];
  } catch {
    return [];
  }
}
whenOpen(() => {
  planned = readKept();
  tell();
});

function keep(next: Planned[]) {
  planned = [...next].sort((a, b) => startOf(a) - startOf(b));
  const owner = readAccount()?.profile.id;
  saveSetting("surprises-planned", JSON.stringify({ owner, surprises: planned }));
  tell();
}

// The codes. Each lets anyone in, and the server gives it only once, so they live in the keychain.

const slot = "surprise-codes";
const keychain = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
let codes = readCodes(slot);
/** The codes that the keychain has. The same object as `codes`, unless saving them failed. */
let savedCodes = codes;

/** Codes by the ID of what each opens. */
export function readCodes(name: string): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(SecureStore.getItem(name) ?? "{}");
    if (!isRecord(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).filter((one): one is [string, string] => isText(one[1])),
    );
  } catch {
    return {};
  }
}
export const saveCodes = (name: string, all: Record<string, string>) =>
  Object.keys(all).length > 0
    ? SecureStore.setItemAsync(name, JSON.stringify(all), keychain)
    : SecureStore.deleteItemAsync(name);

async function keepCodes(next: Record<string, string>) {
  codes = next;
  try {
    await saveCodes(slot, next);
    savedCodes = next;
  } catch {
    // It can be shared until the app closes. The surprise's page says so, and this is tried again
    // whenever we ask what is planned.
  }
}

/** After a #, so that apps that fetch a link to show a preview never send us the code. */
const linkTo = (code: string) => `${serverAddress}/surprise#${code}`;
/** Undefined on another phone than the one it was planned on. */
export const linkOf = (id: string) => (codes[id] ? linkTo(codes[id]) : undefined);
/** Whether its link will still be here after the app closes. */
export const isLinkSaved = (id: string) => savedCodes[id] === codes[id];
export const isMyCode = (code: string) => Object.values(codes).includes(code);

export const readPlanned = () => planned;
export const usePlanned = () => useSyncExternalStore(watchPlanned, readPlanned);

// Whether the server has surprises switched on, as it said last time.
const isOn = () => readSetting("surprise-server") === "on";
function noteServer(on: boolean) {
  hasAsked = true;
  if (isOn() === on) return;
  saveSetting("surprise-server", on ? "on" : "off");
  tell();
}
/** Since the app opened. */
let hasAsked = false;
export const useIsSurpriseOn = () => useSyncExternalStore(watchPlanned, isOn);

/** Asks again what is planned, and whether anyone may plan. Without signal, what's here stays. */
export async function refreshPlanned() {
  const key = readAccount()?.key;
  const before = changes;
  try {
    const response = await send("GET", "/surprises");
    const answer: unknown = response.ok ? await response.json() : undefined;
    if (readAccount()?.key !== key) return;
    // An older server has no such address either. Without an account, it can only say who may ask.
    if (response.status === 404) return noteServer(false);
    if (response.status === 401 && !key) return noteServer(true);
    if (!isRecord(answer) || !Array.isArray(answer.surprises)) return;
    noteServer(true);
    if (changes !== before) return;
    keep(answer.surprises.filter(isPlanned));
    const left = Object.entries(codes).filter(([id]) => planned.some((one) => one.id === id));
    if (left.length < Object.keys(codes).length || savedCodes !== codes) {
      await keepCodes(Object.fromEntries(left));
      tell();
    }
  } catch {
    // No signal.
  }
}

/** Each start asks once, and after that only someone who has something planned needs to again. */
export function refreshPlannedIfNeeded() {
  // Two parts of one screen may need it at once.
  if (!asking && (!hasAsked || planned.length > 0)) {
    asking = refreshPlanned().finally(() => {
      asking = undefined;
    });
  }
  return asking ?? Promise.resolve();
}
let asking: Promise<void> | undefined;

async function ask(method: string, path: string, body?: object) {
  const key = readAccount()?.key;
  if (!key) throw new AccountProblem("Sign in to plan a surprise.");
  const answer = await call(method, path, body);
  if (readAccount()?.key !== key) throw new AccountProblem("You’ve been signed out.");
  changes += 1;
  return answer;
}

/** The dinner is over a week after it, as on the server, which says so exactly when asked again. */
const endOf = (surprise: Surprise) =>
  new Date(startOf(surprise) + 7 * 24 * 3_600_000).toISOString();

/** Gives its ID here. The link is then ready to share. */
export async function planSurprise(surprise: Surprise) {
  const answer = await ask("POST", "/surprises", surprise);
  if (!isRecord(answer) || !isText(answer.id) || !isText(answer.code)) {
    throw new AccountProblem("That didn’t work. Please try again.");
  }
  const { id, code } = answer;
  await keepCodes({ ...codes, [id]: code });
  keep([...planned, { ...surprise, id, guesses: [], ends: endOf(surprise) }]);
  noteCluesSent([...surprise.clues, surprise.extra]);
  forgetPlanDraft();
  return id;
}

export async function changeSurprise(id: string, surprise: Surprise) {
  await ask("PUT", `/surprises/${encodeURIComponent(id)}`, surprise);
  keep(
    planned.map((one) => (one.id === id ? { ...one, ...surprise, ends: endOf(surprise) } : one)),
  );
}

export async function deleteSurprise(id: string) {
  await ask("DELETE", `/surprises/${encodeURIComponent(id)}`);
  keep(planned.filter((one) => one.id !== id));
  const { [id]: _, ...left } = codes;
  await keepCodes(left);
}

// What someone is filling in, so that it is still there if there is no signal or iOS ends the app.

export const forgetPlanDraft = () => forgetSetting("surprise-draft");
export const savePlanDraft = (draft: object) =>
  saveSetting("surprise-draft", JSON.stringify(draft));
export function readPlanDraft(): Record<string, unknown> | undefined {
  try {
    const saved: unknown = JSON.parse(readSetting("surprise-draft") ?? "null");
    return isRecord(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

/** Leaves nothing of what was planned on this phone. */
export async function forgetPlanned() {
  changes += 1;
  planned = [];
  for (const name of ["surprises-planned", "surprise-draft", "surprise-clues"] as const) {
    forgetSetting(name);
  }
  tell();
  await keepCodes({});
}

let owner = readAccount()?.profile.id;
whenAccountChanges(() => {
  const now = readAccount()?.profile.id;
  if (now === owner) return;
  // Whoever just signed in keeps what they were filling in.
  const isLeaving = owner !== undefined;
  owner = now;
  hasAsked = false;
  if (isLeaving) void forgetPlanned();
});
