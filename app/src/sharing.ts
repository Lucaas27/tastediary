import { useSyncExternalStore } from "react";
import { call } from "./account";
import { ask, keep, type Member, recall, subscribe } from "./lists";
import { serverAddress } from "./server";

// The people you agreed to share scores with. The server holds who they are, and this file is the only
// one that asks. The phone keeps the last answer, to read without signal. Which names in the diary
// are the same person is yours alone: the other one never gets it.

/** Someone's account, with the name they chose. */
export type Account = Pick<Member, "id" | "name" | "photo" | "code">;
export type Sharer = Account & {
  /** What you call them in your diary. */
  names: string[];
};
export type Sharing = {
  people: Sharer[];
  /** They asked you, and wait for an answer. */
  requests: Account[];
  /** You asked them. */
  asked: { id: string; name: string }[];
  /** Invites that nobody has used. */
  links: number;
  /** The Overture IDs of places whose score you keep to yourself. */
  hidden: string[];
};

const path = "/sharing";
const nobody: Sharing = { people: [], requests: [], asked: [], links: 0, hidden: [] };

export const readSharing = () => recall<Sharing>(path) ?? nobody;
export const useSharing = () => useSyncExternalStore(subscribe, readSharing);

type Raw<T> = Omit<T, "name"> & { name: string | null };
const named = <T>(one: Raw<T>) => ({ ...one, name: one.name ?? "Someone" });

export async function refreshSharing() {
  const answer = (await ask("GET", path)) as Omit<Sharing, "people" | "requests" | "asked"> & {
    people: Raw<Sharer>[];
    requests: Raw<Account>[];
    asked: Raw<{ id: string; name: string }>[];
  };
  keep(path, {
    people: answer.people.map((one) => named<Sharer>(one)),
    requests: answer.requests.map((one) => named<Account>(one)),
    asked: answer.asked.map((one) => named<{ id: string; name: string }>(one)),
    links: answer.links,
    hidden: answer.hidden,
  } satisfies Sharing);
}

async function change(method: string, to: string, body?: object) {
  const answer = await ask(method, `${path}${to}`, body);
  await refreshSharing();
  return answer;
}

/** What to call them on this phone: as in your diary, or else as they call themselves. */
export const nameOnPhone = ({ name, names }: Pick<Sharer, "name" | "names">) => names[0] ?? name;

/** A link that lets one person say yes, once, within 14 days. */
export async function makeInvite(names: string[]) {
  const { code } = (await ask("POST", `${path}/links`, { names })) as { code: string };
  // For the number of unused invites. There is one by now, so nothing may look as if there wasn't.
  await refreshSharing().catch(() => undefined);
  // After a #, so that apps that fetch a link to show a preview never send us the code.
  return `${serverAddress}/together#${code}`;
}

/** Stops every invite and request that waits. */
export const stopInvites = () => change("DELETE", "/links");

/** Who an invite is from. Works before signing in. */
export async function lookAtInvite(code: string) {
  const { from } = (await call("POST", `${path}/look`, { code })) as { from: string | null };
  return from ?? "Someone";
}

/** Says yes to an invite, and gives the ID of whoever sent it. */
export async function joinSharing(code: string, names: string[]) {
  const { id } = (await change("POST", "/join", { code, names })) as { id: string };
  return id;
}

/** Asks someone in a list with you. */
export const askToShare = (id: string, names: string[]) =>
  change("PUT", `/requests/${id}`, { names });

/** Says yes, with what you call them, or no without. */
export const answerRequest = (id: string, names: string[] | undefined) =>
  names ? change("POST", `/requests/${id}/yes`, { names }) : change("DELETE", `/requests/${id}`);

export const setNames = (id: string, names: string[]) => change("PUT", `/people/${id}`, { names });

/** Ends it for both. */
export const stopSharing = (id: string) => change("DELETE", `/people/${id}`);

/** Keeps the score of a real place to yourself, or shares it again. */
export const hideScore = (place: string, hidden: boolean) =>
  change("PUT", "/hidden", { place, hidden });

/** Takes someone who was blocked out of what this phone keeps, as the server did with its own. */
export function forgetSharer(personId: string) {
  const sharing = readSharing();
  const others = <T extends { id: string }>(all: T[]) => all.filter(({ id }) => id !== personId);
  keep(path, {
    ...sharing,
    people: others(sharing.people),
    requests: others(sharing.requests),
    asked: others(sharing.asked),
  } satisfies Sharing);
}
