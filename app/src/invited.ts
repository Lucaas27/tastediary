import { useEffect, useMemo, useSyncExternalStore } from "react";
import { newId } from "./db";
import { keep, recall, subscribe } from "./lists";
import { sameName } from "./names";
import { listed } from "./places";
import { type Sharer, sharesMeals, stopInvites, useSharing } from "./sharing";
import { shareWhereNamed } from "./tagging";

// Whom you invited by a name in your diary, and from which visit. Only this phone knows: the server never
// says whether a code was right, or that someone said no, so neither can this. A visit that an invite was
// sent from is shared with the account that said yes to that very invite, and nothing else is. The invite's
// ID tells which account that is. A name can't: two people can have one, and it can change.

type Invited = {
  /** A random ID, which the server gives back with whoever says yes. */
  id: string;
  name: string;
  /** A link works for 14 days. A request may be answered later, but shares no visit by itself then. */
  by: "link" | "request";
  /** The account that a request went to, by its code. A link is for anyone. */
  to?: string;
  at: number;
  /** The visits it was sent from. */
  visits: string[];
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

/** What to say of an invite to someone by this name. The same whether a code was right or a no came. */
export type InviteState = "waiting" | "ended" | undefined;

/** Of all invites to that name, or only of the one with that ID. */
export function useInvited() {
  const all = useSyncExternalStore(subscribe, read);
  return useMemo(
    () =>
      (name: string, id?: string): InviteState => {
        const theirs = all.filter(
          (one) => sameName(one.name, name) && (id === undefined || one.id === id) && isKept(one),
        );
        return theirs.some(isWaiting) ? "waiting" : theirs.length > 0 ? "ended" : undefined;
      },
    [all],
  );
}

/**
 * An ID for a new invite. The server keeps one request to each person, with its first ID, so asking the same
 * account again has the ID of the one that waits.
 */
export const inviteId = (to?: string) =>
  (to && read().find((one) => one.to === to && isWaiting(one))?.id) || newId();

/** Call this once it is sent. */
export function noteInvited({ id, name, by, to }: Pick<Invited, "id" | "name" | "by" | "to">) {
  const isSame = (one: Invited) => one.id === id && sameName(one.name, name);
  const visits = read().find(isSame)?.visits ?? [];
  const others = read().filter((one) => !isSame(one) && isKept(one));
  save([...others, { id, name, by, ...(to && { to }), at: Date.now(), visits }]);
}

/** Says that these invites were sent from this visit. It is for whoever says yes to one of them. */
export function inviteToVisit(visitId: string, ids: string[]) {
  const isNew = (one: Invited) =>
    ids.includes(one.id) && isWaiting(one) && !one.visits.includes(visitId);
  if (!read().some(isNew)) return;
  save(read().map((one) => (isNew(one) ? { ...one, visits: [...one.visits, visitId] } : one)));
}

/** Takes back every invite and request, as the server can only do all at once. */
export async function takeBackInvites() {
  await stopInvites();
  save([]);
}

/** Shares the visits of each invite that got a yes, once, and lets go of old ones. */
function shareInvited(table: Sharer[]) {
  const left: Invited[] = [];
  for (const one of read()) {
    const sharer = table.find(({ invite }) => invite !== undefined && invite === one.id);
    if (!sharer) {
      if (isKept(one)) left.push(isWaiting(one) ? one : { ...one, visits: [] });
      continue;
    }
    if (!isWaiting(one)) continue;
    if (one.visits.length > 0) shareWhereNamed(one.visits, sharer, one.name);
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
