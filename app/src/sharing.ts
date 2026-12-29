import { useMemo, useSyncExternalStore } from "react";
import { AccountProblem, call } from "./account";
import { noteLeft, settleLeft } from "./left-table";
import { linkedNames, linkNames, listenForLinks } from "./linked";
import {
  ask,
  askToJoin,
  type Audience,
  keep,
  type Member,
  recall,
  refreshLists,
  subscribe,
} from "./lists";
import { eachName, plainName, sameName } from "./names";
import { serverAddress } from "./server";
import type { PlaceInfo } from "./places";
import { isPlace, isRecord, sharedPlace } from "./records";
import type { Average } from "./where-to-eat";

// The people you agreed to share scores with, and meals if you both said yes to those too. The server holds who they are, and this file is the only
// one that asks. The phone keeps the last answer, to read without signal. Which names in the diary
// are the same person is yours alone: the other one never gets it.

/** Someone's account, with the name they chose. */
export type Account = Pick<Member, "id" | "name" | "photo" | "code">;
export type Sharer = Account & {
  /** What you call them in your diary. */
  names: string[];
  /** Who said yes to sharing meals. Missing while the server knows nothing of meals. */
  meals?: { mine: boolean; theirs: boolean };
  /** The key that a tag needs, once both said yes. See `SharedWith` in places.ts. */
  agreement?: string | null;
  /** The ID of your own invite that they said yes to. Missing if it was you who said yes, or from an older server. */
  invite?: string;
  /** Only you said that the names are theirs, and you share neither a table nor scores. See `linked.ts`. */
  isLinked?: boolean;
};
/** A list that an invite or request is for too. */
export type ForList = { name: string; audience: Audience };
/** Someone who asks to share scores with you, and meals too unless their app is from before those. */
export type Request = Account & { meals?: boolean; list?: ForList };
export type Sharing = {
  people: Sharer[];
  /** They asked you, and wait for an answer. */
  requests: Request[];
  /** You asked them. */
  asked: { id: string; name: string; list?: string }[];
  /** Invites that nobody has used. */
  links: number;
  /** The Overture IDs of places whose score you keep to yourself. */
  hidden: string[];
};

const path = "/sharing";
const nobody: Sharing = { people: [], requests: [], asked: [], links: 0, hidden: [] };

export const readSharing = () => recall<Sharing>(path) ?? nobody;
export const useSharing = () => useSyncExternalStore(subscribe, readSharing);

export const sharesMeals = ({ meals, agreement }: Sharer) =>
  Boolean(meals?.mine && meals.theirs && agreement);

const laterPath = "/sharing/not-now";
const noOne: string[] = [];
const readLater = () => recall<string[]>(laterPath) ?? noOne;

/** Hides that someone asks to share meals, on this phone. Their page still has it. */
export const answerLater = (id: string) => keep(laterPath, [...readLater(), id]);

/** Everyone who waits for a yes: those who share nothing with you yet, and those who share scores. */
export function useRequests() {
  const { people, requests } = useSharing();
  const later = useSyncExternalStore(subscribe, readLater);
  return useMemo(
    () => ({
      requests,
      forMeals: people.filter(
        ({ id, meals }) => meals?.theirs && !meals.mine && !later.includes(id),
      ),
    }),
    [people, requests, later],
  );
}

type Raw<T> = Omit<T, "name"> & { name: string | null };
const named = <T>(one: Raw<T>) => ({ ...one, name: one.name ?? "Someone" });

const scoresPath = "/sharing/scores";
/** Scores leave this phone after so long, even without signal. The privacy page promises it. */
const scoresLast = 7 * 24 * 60 * 60 * 1000;
/** Of so many towns, the ones asked about last. */
const mostTowns = 5;
/** What each person gave the places around a town, by the town. */
type Kept = Record<
  string,
  { at: number; people: { id: string; places: Omit<Average, "personId">[] }[] }
>;
type Around = { latitude: number; longitude: number; km: number };
const townKey = ({ latitude, longitude, km }: Around) => [latitude, longitude, km].join(" ");
const noScores: Kept = {};
const readScores = () => recall<Kept>(scoresPath) ?? noScores;

/** Lets go of scores that are too old, or whose owner no longer shares them. */
function tidyScores(scores = readScores()) {
  tidyTableScores();
  const ids = new Set(readSharing().people.map(({ id }) => id));
  const next = Object.fromEntries(
    Object.entries(scores)
      .filter(([, one]) => isFresh(one))
      .sort(([, a], [, b]) => b.at - a.at)
      .slice(0, mostTowns)
      .map(([town, { at, people }]) => [
        town,
        { at, people: people.filter(({ id }) => ids.has(id)) },
      ]),
  );
  if (JSON.stringify(next) !== JSON.stringify(readScores())) keep(scoresPath, next);
}

const isFresh = ({ at }: { at: number }) => Math.abs(Date.now() - at) < scoresLast;

/**
 * Asks who still shares, and then for their averages around a town. The server isn't told who is eating.
 * Someone may have agreed or stopped since this phone last heard.
 */
export async function refreshAverages({ latitude, longitude, km }: Around) {
  await refreshSharing();
  if (readSharing().people.length === 0) return;
  const { people } = (await ask("POST", scoresPath, { latitude, longitude, km })) as Pick<
    Kept[string],
    "people"
  >;
  const town = townKey({ latitude, longitude, km });
  tidyScores({ ...readScores(), [town]: { at: Date.now(), people } });
}

/** When the averages around a town last came, or 0. */
export const scoresHeardAt = (town: Around) => readScores()[townKey(town)]?.at ?? 0;

/** The averages around a town that this phone has. */
export function useAverages(town: Around | undefined): Average[] {
  const scores = useSyncExternalStore(subscribe, readScores);
  const { people } = useSharing();
  const key = town && townKey(town);
  return useMemo(() => {
    const ids = new Set(people.map(({ id }) => id));
    const kept = key ? scores[key] : undefined;
    return (kept && isFresh(kept) ? kept.people : [])
      .filter(({ id }) => ids.has(id))
      .flatMap(({ id, places }) => places.map((place) => ({ ...place, personId: id })));
  }, [scores, people, key]);
}

const tablePath = "/sharing/table-scores";
/** What each person at your table gave every place, for `twin.ts`. */
export type TableScores = {
  at: number;
  people: { id: string; places: { overtureId: string; score: number }[] }[];
};
const noTable: TableScores = { at: 0, people: [] };
const readKeptTable = () => recall<TableScores>(tablePath) ?? noTable;
/** Nothing once it is too old. */
export function readTableScores() {
  const kept = readKeptTable();
  return isFresh(kept) ? kept : noTable;
}
export const useTableScores = () => useSyncExternalStore(subscribe, readTableScores);

/** Lets go of them in the same way as those around a town, and also once someone is no longer at your table. */
function tidyTableScores(table = readKeptTable()) {
  const ids = new Set(
    readSharing()
      .people.filter(sharesMeals)
      .map(({ id }) => id),
  );
  const next = isFresh(table)
    ? { ...table, people: table.people.filter(({ id }) => ids.has(id)) }
    : noTable;
  if (JSON.stringify(next) !== JSON.stringify(readKeptTable())) keep(tablePath, next);
}

/**
 * Asks for the averages of everyone at your table at once. It says nothing about whom or which places it is
 * for, so the server can't know whose taste is compared. Gives the names of the places that each of them
 * loved, which aren't kept: they show someone's best places, and those are never saved either.
 */
export async function refreshTableScores(): Promise<{ id: string; loved: PlaceInfo[] }[]> {
  await refreshSharing();
  if (!readSharing().people.some(sharesMeals)) return [];
  const { people } = (await ask("GET", tablePath)) as {
    people: (TableScores["people"][number] & { loved: unknown[] })[];
  };
  tidyTableScores({ at: Date.now(), people: people.map(({ id, places }) => ({ id, places })) });
  return people.map(({ id, loved }) => ({ id, loved: loved.flatMap(readLoved) }));
}

/** Leaves out what this version can't show, such as a new kind of place. */
function readLoved(one: unknown): PlaceInfo[] {
  // The checks for a diary expect these two.
  const place = isRecord(one) && { ...one, id: "shared", createdAt: "shared" };
  return isPlace(place) ? [sharedPlace(place)] : [];
}

export const mealsPath = "/meals";
/** What `meals.ts` keeps, with when the server last answered. */
type OfAuthor = {
  personId: string;
  /** The key that you both had when the server gave it. */
  agreement?: string | null;
};
export type KeptMeals<Meal extends OfAuthor = OfAuthor, Mine extends OfGuests = OfGuests> = {
  meals: Meal[];
  /** Who was at your own. Missing from an answer kept by an older app. */
  mine?: Mine[];
  asOf?: number;
};

type OfGuests = { guests: { id: string }[]; others: number; parts: { personId: string }[] };

/** Takes someone out of a meal. They were still there, so they count without a name. */
export function withoutGuests<T extends OfGuests>(meal: T, isOut: (id: string) => boolean): T {
  const guests = meal.guests.filter(({ id }) => !isOut(id));
  return {
    ...meal,
    guests,
    others: meal.others + meal.guests.length - guests.length,
    // One kept by an older app has none.
    parts: (meal.parts ?? []).filter(({ personId }) => !isOut(personId)),
  };
}

/** Whether its author still shares it. Agreeing again after a stop doesn't bring old meals back. */
export const isStillShared = ({ personId, agreement }: OfAuthor, people: Sharer[]) =>
  people.some((one) => one.id === personId && sharesMeals(one) && one.agreement === agreement);

/** Lets go of meals whose author no longer shares them, and of what people added to yours. */
export function tidyMeals() {
  const kept = recall<KeptMeals>(mealsPath);
  if (!kept) return;
  const { people } = readSharing();
  const meals = kept.meals.filter((meal) => isStillShared(meal, people));
  const isOut = (id: string) => !people.some((one) => one.id === id && sharesMeals(one));
  const hasLeft = kept.mine?.some(({ guests }) => guests.some(({ id }) => isOut(id)));
  if (meals.length === kept.meals.length && !hasLeft) return;
  keep(mealsPath, {
    ...kept,
    meals,
    mine: kept.mine?.map((meal) => withoutGuests(meal, isOut)),
  });
}

// Counts every question and every change, in order. An answer to an older question than the last thing that
// counted comes too late: it would bring back someone who stopped or was blocked.
let asked = 0;
let settled = 0;

export async function refreshSharing() {
  const mine = ++asked;
  tidyScores();
  const hearLinks = listenForLinks();
  const answer = (await ask("GET", path)) as Omit<Sharing, "people" | "requests" | "asked"> & {
    people: Raw<Sharer>[];
    requests: Raw<Request>[];
    asked: Raw<Sharing["asked"][number]>[];
    linked?: { id: string; names: string[] }[];
  };
  if (mine < settled) return;
  settled = mine;
  const before = readSharing();
  const next: Sharing = {
    people: eachNameOnce(
      answer.people.map((one) => named<Sharer>(one)),
      before.people,
    ),
    requests: answer.requests.map((one) => named<Request>(one)),
    asked: answer.asked.map((one) => named<Sharing["asked"][number]>(one)),
    links: answer.links,
    hidden: answer.hidden,
  };
  // The same answer stays the same object, so that nothing is worked out again for it.
  if (JSON.stringify(next) !== JSON.stringify(before)) keep(path, next);
  tidyScores();
  tidyMeals();
  hearLinks(answer.linked);
  noteWhoLeft(before.people);
  await nameNewSharers(before.people);
}

/** For offering to take them out of your lists. */
function noteWhoLeft(before: Sharer[]) {
  const now = readSharing()
    .people.filter(sharesMeals)
    .map(({ id }) => id);
  settleLeft(now);
  noteLeft(
    before
      .filter(sharesMeals)
      .map(({ id }) => id)
      .filter((id) => !now.includes(id)),
  );
}

/** Whoever says yes is known by the names that you already said are theirs, on the server too. */
async function nameNewSharers(before: Sharer[]) {
  for (const { id, names } of readSharing().people) {
    if (before.some((one) => one.id === id)) continue;
    const all = eachName([...names, ...linkedNames(id)]).slice(0, mostNames);
    // The next page to open asks again, and their page can change it.
    if (all.length > names.length) await setNames(id, all).catch(() => undefined);
  }
}
/** The server keeps no more names for one person. */
const mostNames = 20;

/**
 * Two people can't both be Ana in one diary. Whoever had the name on this phone keeps it, or else the
 * first of them. The other is shown by their own name until you pick one for them.
 */
function eachNameOnce(people: Sharer[], before: Sharer[]): Sharer[] {
  const owner = new Map<string, string>();
  for (const { id, names } of [
    ...before.map((had) => ({
      id: had.id,
      names: had.names.filter((name) =>
        people.find((one) => one.id === had.id)?.names.some((other) => sameName(other, name)),
      ),
    })),
    ...people,
  ])
    for (const name of names) if (!owner.has(plainName(name))) owner.set(plainName(name), id);
  return people.map((one) => ({
    ...one,
    names: one.names.filter((name) => owner.get(plainName(name)) === one.id),
  }));
}

async function change(method: string, to: string, body?: object) {
  const answer = await ask(method, `${path}${to}`, body);
  settled = ++asked;
  // It worked by now, so nothing may look as if it hadn't. The next page to open asks again.
  await refreshSharing().catch(() => undefined);
  return answer;
}

/** What to call them on this phone: as in your diary, or else as they call themselves. */
export const nameOnPhone = ({ name, names }: Pick<Sharer, "name" | "names">) => names[0] ?? name;

/**
 * A link that lets one person say yes, once, within 14 days. With the ID of a `list` of yours, that yes is
 * for both, unless `isForList` is false: an older server knows only the table. `invite` is an ID from
 * `invited.ts`, here and below.
 */
export async function makeInvite(names: string[], list?: string, invite?: string) {
  const { code, list: isForList = false } = (await ask("POST", `${path}/links`, {
    names,
    meals: true,
    ...(list && { list }),
    ...(invite && { invite }),
  })) as { code: string; list?: boolean };
  // For the number of unused invites. There is one by now, so nothing may look as if there wasn't.
  await refreshSharing().catch(() => undefined);
  // After a #, so that apps that fetch a link to show a preview never send us the code.
  return { link: `${serverAddress}/together#${code}`, isForList };
}

/** Stops every invite and request that waits. */
export const stopInvites = () => change("DELETE", "/links");

/** Who an invite is from, and whether it is about meals and a list too. Works before signing in. */
export async function lookAtInvite(code: string) {
  const {
    from,
    meals = false,
    list,
  } = (await call("POST", `${path}/look`, { code })) as {
    from: string | null;
    meals?: boolean;
    list?: ForList;
  };
  return { from: from ?? "Someone", meals, list };
}

/**
 * Says yes to an invite, and gives the ID of whoever sent it. `before` is who you shared with when it
 * was opened. An invite works once, so if the answer to a yes was lost, whoever is new since then is them.
 * With `meals`, someone you shared only scores with is new too, once you share those.
 */
export async function joinSharing(
  code: string,
  names: string[],
  meals: boolean,
  before: Sharer[],
  list?: ForList,
) {
  try {
    const { id } = (await change("POST", "/join", {
      code,
      names,
      ...(meals && { meals }),
      ...yesToList(list),
    })) as { id: string };
    if (list) await refreshLists().catch(() => undefined);
    return id;
  } catch (error) {
    if (!(error instanceof AccountProblem && error.reason === "no_invitation")) throw error;
    await refreshSharing();
    const isNew = readSharing().people.find((one) => {
      const had = before.find(({ id }) => id === one.id);
      return !had || (meals && sharesMeals(one) && !sharesMeals(had));
    });
    if (!isNew) throw error;
    return isNew.id;
  }
}

/** A yes for the list too, from someone who has just read its name and whether everyone can see it. */
const yesToList = (list?: ForList) => list && { list: true, shown: list.audience === "public" };

/**
 * Asks someone in a list with you. `list` is one of yours that a yes lets them into too. If they had asked
 * you, they are at your table by now, and only the list is left to ask for.
 */
export async function askToShare(id: string, names: string[], list?: string, invite?: string) {
  await change("PUT", `/requests/${id}`, {
    names,
    meals: true,
    ...(list && { list }),
    ...(invite && { invite }),
  });
  if (list && readSharing().people.some((one) => one.id === id && sharesMeals(one)))
    await askToJoin(list, id);
}

/**
 * Asks whoever has this account code. The server never says whether anyone does. Someone this phone knows to
 * be at your table is asked to the list itself, and nobody is told that either.
 */
export async function askByCode(code: string, names: string[], list?: string, invite?: string) {
  await change("POST", "/codes", {
    code,
    names,
    meals: true,
    ...(list && { list }),
    ...(invite && { invite }),
  });
  const known = readSharing().people.find((one) => one.code === code && sharesMeals(one));
  // Asking someone who is in it, or was asked, changes nothing.
  if (list && known) await askToJoin(list, known.id).catch(() => undefined);
}

/** Says yes, with what you call them and whether it is about meals and a list too, or no without. */
export async function answerRequest(
  id: string,
  yes?: { names: string[]; meals: boolean; list?: ForList },
) {
  if (!yes) return change("DELETE", `/requests/${id}`);
  const answer = await change("POST", `/requests/${id}/yes`, {
    names: yes.names,
    ...(yes.meals && { meals: true }),
    ...yesToList(yes.list),
  });
  if (yes.list) await refreshLists().catch(() => undefined);
  return answer;
}

/** Says yes to meals with someone you share scores with. It starts once both have. */
export const agreeToMeals = (id: string, invite?: string) =>
  change("PUT", `/people/${id}/meals`, invite ? { invite } : undefined);

export async function setNames(id: string, names: string[]) {
  await change("PUT", `/people/${id}`, { names });
  // For when they no longer share. Otherwise a name that you took off would come back then.
  if (linkedNames(id).length > 0) linkNames(id, names);
}

/** Ends it for both. */
export async function stopSharing(id: string) {
  await change("DELETE", `/people/${id}`);
  // Also when the server couldn't be asked again.
  forgetSharer(id);
}

/** Keeps the score of a real place to yourself, or shares it again. */
export const hideScore = (place: string, hidden: boolean) =>
  change("PUT", "/hidden", { place, hidden });

/** Takes someone who was blocked, or stopped, out of what this phone keeps, as the server did with its own. */
export function forgetSharer(personId: string) {
  settled = ++asked;
  const sharing = readSharing();
  const others = <T extends { id: string }>(all: T[]) => all.filter(({ id }) => id !== personId);
  keep(path, {
    ...sharing,
    people: others(sharing.people),
    requests: others(sharing.requests),
    asked: others(sharing.asked),
  } satisfies Sharing);
  noteWhoLeft(sharing.people);
  tidyScores();
  tidyMeals();
}
