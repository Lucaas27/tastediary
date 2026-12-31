import { useMemo, useSyncExternalStore } from "react";
import { AccountProblem, call, readAccount, type send } from "./account";
import { newId, whenOpen } from "./db";
import { type Entry, readEntries, samePlace, useEntries } from "./places";
import { isListOf, isRecord } from "./records";
import { serverAddress } from "./server";
import { forgetSetting, readSetting, saveSetting } from "./settings";
import {
  isDayAndTime,
  isSurprisePlace,
  placeOf,
  readCodes,
  saveCodes,
  startOf,
  type SurprisePlace,
} from "./surprises";
import { useArrivals, withOtherIds } from "./uk-places";
import { daysAfter, daysBetween, ukToday } from "./uk-time";

// Visits that someone plans. A plan is not a visit: it has no score, and nothing that counts visits may
// read one. They are kept on this phone and need no account. With one, `sync.ts` copies them to it.
//
// A link shows one to somebody else. Whoever adds it to their diary gets a copy of their own, with the
// same ID, which follows changes for as long as the link works.

export type Plan = {
  id: string;
  place: SurprisePlace;
  /** In UK time, like 2027-01-07 and 19:30. */
  on: string;
  at: string;
  people: string[];
  /** Who sent it, for a copy of somebody else's. Empty for someone without a name. */
  from?: string;
};
export type PlanWords = Omit<Plan, "id" | "from">;
/** What a link shows. */
export type PlanSeen = Pick<Plan, "id" | "place" | "on" | "at"> & { from: string; ends: string };

/** How far ahead a visit may be planned. The server allows a few days more. */
export const mostPlanDaysAhead = 365;
export const lastPlanDay = (now?: number) => daysAfter(ukToday(now), mostPlanDaysAhead);
/** How long the diary asks how it was. A visit there within these days answers it. */
const asksFor = 7;

type Kept = Plan & { isUnsent?: boolean };
type State = {
  /** Whose account has them. Undefined before there is one. */
  owner?: string;
  plans: Kept[];
  /** Taken away here, and not yet from the account. */
  gone: string[];
};

const isText = (value: unknown): value is string => typeof value === "string";
const isPlan = (value: unknown): value is Plan =>
  isRecord(value) &&
  isText(value.id) &&
  isSurprisePlace(value.place) &&
  isDayAndTime(value.on, value.at) &&
  isListOf(value.people, isText) &&
  (value.from === undefined || isText(value.from));
const isSeen = (value: unknown): value is PlanSeen =>
  isRecord(value) &&
  [value.id, value.from, value.ends].every(isText) &&
  isSurprisePlace(value.place) &&
  isDayAndTime(value.on, value.at);

const nothing: State = { plans: [], gone: [] };
let state = nothing;
/** Goes up with each change made here, so that an answer from before it is passed over. */
let changes = 0;

const listeners = new Set<() => void>();
/** Hears of every change to them. */
export const watchPlans = (changed: () => void) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};
const tell = () => {
  for (const changed of listeners) changed();
};

function readKept(): State {
  try {
    const saved: unknown = JSON.parse(readSetting("plans") ?? "null");
    if (!isRecord(saved) || !Array.isArray(saved.plans)) return nothing;
    return {
      owner: isText(saved.owner) ? saved.owner : undefined,
      plans: saved.plans.filter(isPlan),
      gone: isListOf(saved.gone, isText) ? saved.gone : [],
    };
  } catch (error) {
    console.error(error);
    return nothing;
  }
}

// The codes of the links that copies came from, in the keychain because each lets anyone look.
const slot = "plan-codes";
let codes: Record<string, string> = {};
function keepCodes(next: Record<string, string>) {
  codes = next;
  // Without the keychain, a copy stops following changes once the app closes.
  saveCodes(slot, codes).catch(() => undefined);
}

whenOpen(() => {
  state = readKept();
  codes = readCodes(slot);
  tell();
});

/** The database first, so that a plan that can't be saved never looks as if it was. */
function write(next: State) {
  const plans = [...next.plans].sort((a, b) => startOf(a) - startOf(b));
  saveSetting("plans", JSON.stringify({ ...next, plans }));
  state = { ...next, plans };
  tell();
}
function change(next: Partial<State>) {
  changes += 1;
  write({ ...state, ...next });
}

export const readPlans = (): Plan[] => state.plans;
export const findPlan = (id?: string): Plan | undefined =>
  state.plans.find((plan) => plan.id === id);
/** How many the account doesn't know about yet. */
export const plansUnsent = () =>
  state.plans.filter(({ isUnsent }) => isUnsent).length + state.gone.length;

/** Whether the diary has the visit that this was a plan for. */
export const isDone = ({ place, on }: Plan, entries: Entry[]) => {
  const last = daysAfter(on, asksFor);
  const since = entries.filter(({ visit }) => visit.visitedOn >= on && visit.visitedOn <= last);
  if (since.length === 0) return false;
  const planned = withOtherIds(placeOf(place));
  return since.some(({ place: other }) => samePlace(planned, other));
};

/** Every plan that has no visit yet, the soonest first. */
export function useOpenPlans(): Plan[] {
  const plans = useSyncExternalStore(watchPlans, readPlans);
  const entries = useEntries();
  // More squares can tell that a visit was to the place of a plan, under another ID.
  const arrived = useArrivals();
  return useMemo(
    () => (arrived >= 0 ? plans.filter((plan) => !isDone(plan, entries)) : []),
    [plans, entries, arrived],
  );
}

/** Still to come, asked about in the diary, or only in the calendar. */
export function stageOf({ on }: Plan, now?: number): "ahead" | "asking" | "past" {
  const days = daysBetween(on, ukToday(now));
  return days <= 0 ? "ahead" : days <= asksFor ? "asking" : "past";
}

const put = (plan: Plan) =>
  change({
    plans: [...state.plans.filter(({ id }) => id !== plan.id), { ...plan, isUnsent: true }],
    gone: state.gone.filter((id) => id !== plan.id),
  });

/** Saves a new one, or a change to the one with this ID. Gives its ID. */
export function savePlan({ place, on, at, people }: PlanWords, id?: string) {
  // Somebody else's plan, with another day, is a plan of their own.
  const isTheirs = findPlan(id)?.from !== undefined;
  const plan: Plan = { id: id && !isTheirs ? id : newId(), place, on, at, people };
  put(plan);
  if (id && isTheirs) removePlan(id);
  return plan.id;
}

export function removePlan(id: string) {
  if (!findPlan(id)) return;
  change({
    plans: state.plans.filter((plan) => plan.id !== id),
    // An account that never had it answers the same.
    gone: state.owner ? [...state.gone, id] : [],
  });
  forgetCode(id);
}
function forgetCode(id: string) {
  if (!codes[id]) return;
  const { [id]: _, ...left } = codes;
  keepCodes(left);
}

/** Takes away those that became visits. Nothing shows them any more. */
export function clearDonePlans() {
  const entries = readEntries();
  for (const plan of readPlans()) if (isDone(plan, entries)) removePlan(plan.id);
}

/** Leaves none of them on this phone. */
export function forgetPlans() {
  changes += 1;
  state = nothing;
  forgetSetting("plans");
  keepCodes({});
  tell();
}

// The copy in the account.

const pathOf = (id: string) => `/plans/${encodeURIComponent(id)}`;
const bodyOf = ({ place, on, at, people, from }: Plan) => ({ place, on, at, people, from });
/** What the account can't take, until the app is opened again or it is changed. */
const refused = new Set<Kept>();

/** Notes that the account has it as it was sent. One that changed meanwhile still has to go. */
const noteSent = (sent: Kept) =>
  change({
    plans: state.plans.map((plan) => {
      if (plan !== sent) return plan;
      const { isUnsent: _, ...rest } = plan;
      return rest;
    }),
  });

/**
 * Makes the account and this phone the same. `ask` sends a request, `check` throws if someone signed
 * out meanwhile, and `failed` gives up for now.
 */
export async function movePlans(ask: typeof send, check: () => void, failed: () => Promise<never>) {
  const owner = readAccount()?.profile.id;
  if (!owner) return;
  if (state.owner !== owner) {
    // All of it is new to this account.
    write({ owner, plans: state.plans.map((plan) => ({ ...plan, isUnsent: true })), gone: [] });
  }
  clearDonePlans();
  for (const id of state.gone) {
    const response = await ask("DELETE", pathOf(id));
    check();
    // An older server has no plans. They wait here for a newer one.
    if (response.status === 404) return;
    if (!response.ok) await failed();
    change({ gone: state.gone.filter((one) => one !== id) });
  }
  for (const plan of state.plans) {
    if (!plan.isUnsent || refused.has(plan)) continue;
    const response = await ask("PUT", pathOf(plan.id), bodyOf(plan));
    check();
    if (response.status === 404) return;
    if (response.status === 400 || response.status === 409) {
      // It stays on this phone, and mustn't hold up the rest.
      refused.add(plan);
      console.error("The account refused a plan");
      continue;
    }
    if (!response.ok) await failed();
    noteSent(plan);
  }
  const before = changes;
  const response = await ask("GET", "/plans");
  check();
  if (response.status === 404) return;
  if (!response.ok) await failed();
  const answer: unknown = await response.json();
  check();
  if (changes !== before || !isRecord(answer) || !Array.isArray(answer.plans)) return;
  const mine = state.plans.filter(({ isUnsent }) => isUnsent);
  const theirs = answer.plans
    .filter(isPlan)
    .filter(({ id }) => !mine.some((plan) => plan.id === id));
  const next = [...theirs, ...mine].sort((a, b) => startOf(a) - startOf(b));
  if (JSON.stringify(next) !== JSON.stringify(state.plans)) write({ ...state, plans: next });
}

// Links.

/** Makes a link that shows this plan. After a #, so that apps that preview a link never send us the code. */
export async function makePlanLink(id: string) {
  const key = readAccount()?.key;
  if (!key) throw new AccountProblem("Sign in to send a link.");
  const plan = state.plans.find((one) => one.id === id);
  if (!plan) throw new AccountProblem("This plan isn’t in your diary any more.");
  if (plan.isUnsent || state.owner !== readAccount()?.profile.id) {
    await call("PUT", pathOf(id), bodyOf(plan));
    if (readAccount()?.key === key) noteSent(plan);
  }
  const answer = await call("POST", `${pathOf(id)}/links`);
  if (!isRecord(answer) || !isText(answer.code)) {
    throw new AccountProblem("That didn’t work. Please try again.");
  }
  return `${serverAddress}/plan#${answer.code}`;
}

/** Over, cancelled, or never there. The server gives the same answer to all three. */
export const isPlanGone = (error: unknown) =>
  error instanceof AccountProblem && error.reason === "gone";

/** Opens a link. It takes no account. */
export async function lookAtPlan(code: string): Promise<PlanSeen> {
  const answer = await call("POST", "/plans/look", { code });
  if (!isSeen(answer)) throw new AccountProblem("That didn’t work. Please try again.");
  return answer;
}

/** Puts a copy of somebody else's in this diary. */
export function addSeenPlan({ id, place, on, at, from }: PlanSeen, code: string) {
  put({ id, place, on, at, people: from ? [from] : [], from });
  keepCodes({ ...codes, [id]: code });
}

/** Corrects each copy, or takes away one that was cancelled before its day. */
export async function refreshSeenPlans() {
  await Promise.all(
    state.plans.map(async (plan) => {
      const code = codes[plan.id];
      if (!code || plan.from === undefined || stageOf(plan) === "past") return;
      const seen = await lookAtPlan(code).catch((error: unknown) =>
        isPlanGone(error) ? ("gone" as const) : undefined,
      );
      const now = state.plans.find(({ id }) => id === plan.id);
      if (!seen || !now || codes[plan.id] !== code) return;
      if (seen === "gone") {
        // On the day itself they may already be there.
        if (ukToday() < now.on) removePlan(now.id);
        return;
      }
      const next = { place: seen.place, on: seen.on, at: seen.at };
      const { place, on, at } = now;
      if (JSON.stringify(next) !== JSON.stringify({ place, on, at })) {
        const { isUnsent: _, ...rest } = now;
        put({ ...rest, ...next });
      }
    }),
  );
}

/** The visit that a plan becomes, once its day has come. */
export function planToLog(id: string) {
  const plan = findPlan(id);
  if (!plan || plan.on > ukToday()) return undefined;
  return { place: placeOf(plan.place), day: plan.on, people: plan.people };
}
