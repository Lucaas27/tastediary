import { useEffect, useMemo, useSyncExternalStore } from "react";
import { keep, recall, subscribe } from "./lists";
import { sameName } from "./names";
import { sharerCalled } from "./people";
import { listed, readEntries } from "./places";
import { readSharing, type Sharer, sharesMeals, stopInvites, useSharing } from "./sharing";
import { isSharedWith, shareEarlier } from "./tagging";

// Whom you invited by a name in your diary, and from which visit. Only this phone knows: the server never
// says whether a code was right, or that someone said no, so neither can this. A visit that an invite was
// sent from is shared once they say yes. Nothing else is.

type Invited = {
  name: string;
  /** A link works for 14 days. A request may be answered later, but shares no visit by itself then. */
  by: "link" | "request";
  at: number;
  /** The visits it was sent from. */
  visits: string[];
  /** Who was at your table already, so that giving one of them this name shares nothing. */
  before: string[];
};

const path = "/sharing/invited";
const none: Invited[] = [];
const read = () => recall<Invited[]>(path) ?? none;
const save = (next: Invited[]) => keep(path, next satisfies Invited[]);

const day = 24 * 60 * 60 * 1000;
const lasts = { link: 14 * day, request: 30 * day };
/** How long their page then says that the invite has ended. */
const endedFor = 30 * day;

const isWaiting = ({ by, at }: Invited) => Math.abs(Date.now() - at) < lasts[by];
const isKept = (one: Invited) => Math.abs(Date.now() - one.at) < lasts[one.by] + endedFor;
const atTable = () => readSharing().people.filter(sharesMeals);

/** What to say of an invite to someone by this name. The same whether a code was right or a no came. */
export type InviteState = "waiting" | "ended" | undefined;

export function useInvited() {
  const all = useSyncExternalStore(subscribe, read);
  return useMemo(
    () =>
      (name: string): InviteState => {
        const one = all.find((other) => sameName(other.name, name));
        return !one || !isKept(one) ? undefined : isWaiting(one) ? "waiting" : "ended";
      },
    [all],
  );
}

export function noteInvited(name: string, by: Invited["by"]) {
  const [same, others] = [
    read().find((one) => sameName(one.name, name)),
    read().filter((one) => !sameName(one.name, name) && isKept(one)),
  ];
  const visits = same && isWaiting(same) ? same.visits : [];
  save([...others, { name, by, at: Date.now(), visits, before: atTable().map(({ id }) => id) }]);
}

/** Says that these people were invited from this visit. It is theirs to see once they say yes. */
export function inviteToVisit(visitId: string, names: string[]) {
  const isNew = (one: Invited) =>
    isWaiting(one) &&
    !one.visits.includes(visitId) &&
    names.some((name) => sameName(name, one.name));
  if (!read().some(isNew)) return;
  save(read().map((one) => (isNew(one) ? { ...one, visits: [...one.visits, visitId] } : one)));
}

/** Takes back every invite and request, as the server can only do all at once. */
export async function takeBackInvites() {
  await stopInvites();
  save([]);
}

/**
 * Says yes to someone who asked, with what you call them. An invite you sent them under that name is over
 * then: it shares nothing, because this wasn't their yes to it.
 */
export async function answerThem<T>(names: string[], yes: () => Promise<T>) {
  const isTheirs = (one: Invited) => names.some((name) => sameName(name, one.name));
  const held = read().filter(isTheirs);
  if (held.length > 0) save(read().filter((one) => !isTheirs(one)));
  try {
    return await yes();
  } catch (error) {
    if (held.length > 0) save([...read(), ...held]);
    throw error;
  }
}

/** Shares the visits of those who said yes since they were invited, once, and lets go of old invites. */
function shareInvited(table: Sharer[]) {
  const left: Invited[] = [];
  for (const one of read()) {
    const sharer = sharerCalled(one.name, table);
    if (!sharer) {
      if (isKept(one)) left.push(isWaiting(one) ? one : { ...one, visits: [] });
      continue;
    }
    if (one.before.includes(sharer.id) || !isWaiting(one)) continue;
    const ids = readEntries()
      .filter(({ visit }) => one.visits.includes(visit.id) && !isSharedWith(visit, sharer))
      .map(({ visit }) => visit.id);
    if (ids.length > 0) shareEarlier(ids, sharer);
  }
  if (JSON.stringify(left) !== JSON.stringify(read())) save(left);
}

/** Does that whenever the phone hears who is at your table. */
export function useInvitedVisits() {
  const { people } = useSharing();
  const all = useSyncExternalStore(subscribe, read);
  useEffect(() => {
    if (all.length > 0) shareInvited(people.filter(sharesMeals));
  }, [people, all]);
}

/** Says what a yes from those who were invited from a visit would share. */
export function invitedWords(names: string[], seen: string | undefined, isPrivate: boolean) {
  if (names.length === 0) return seen;
  const [first] = names;
  if (seen)
    return names.length === 1
      ? `${seen} If ${first} says yes, ${first} will too, and you see each other’s average scores.`
      : `${seen} If ${listed(names)} say yes, they will too, and you see each other’s average scores.`;
  const until = isPrivate ? "Until then, only you can." : "Until then, they can’t see it here.";
  return names.length === 1
    ? `If ${first} says yes, you both see this visit, and each other’s average scores. ${until}`
    : `If ${listed(names)} say yes, you all see this visit, and you and they see each other’s average scores. ${until}`;
}
