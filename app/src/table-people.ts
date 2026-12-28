import { useMemo } from "react";
import { hasAllWords } from "./diary-search";
import { type Member, peopleYouKnow, useLists } from "./lists";
import { sameName } from "./names";
import { type Known, namesOf, togetherWords, useEveryone } from "./people";
import { countOf } from "./places";
import {
  type Account,
  nameOnPhone,
  type Sharer,
  sharesMeals,
  useRequests,
  useSharing,
} from "./sharing";

// Everyone you eat with or share something with, in the groups of the page "Your table". Someone is at
// your table once you both said yes to sharing visits, so nobody else is ever called that.

/** Someone on the page. Those who are only a name in your diary have no `account`. */
export type TablePerson = {
  key: string;
  name: string;
  /** What else they can be found by. */
  otherNames: string[];
  account?: Account;
  sharer?: Sharer;
  /** What you have together, such as "3 visits together". */
  about: string;
  /** How to bring them to your table. `answer` is for someone you share scores with already. */
  ask?: "add" | "answer" | "invite" | "asked";
};

export type TableGroups = {
  atTable: TablePerson[];
  inList: TablePerson[];
  notYet: TablePerson[];
};

const byVisits = (a: Known, b: Known) => b.visits - a.visits || a.name.localeCompare(b.name);

/** Everyone once. The people most often with you come first in each group. */
export function groupPeople(
  sharing: { people: Sharer[]; asked: { id: string }[] },
  members: { member: Member; lists: string[] }[],
  everyone: Known[],
): TableGroups {
  const sharers = sharing.people
    .map((sharer) => ({
      name: nameOnPhone(sharer),
      visits: everyone.find((one) => one.sharer?.id === sharer.id)?.visits ?? 0,
      sharer,
    }))
    .sort(byVisits);
  const listsOf = (id: string) => members.find(({ member }) => member.id === id)?.lists;
  const fromSharer = ({ name, visits, sharer }: (typeof sharers)[number]): TablePerson => {
    const lists = listsOf(sharer.id);
    const isAtTable = sharesMeals(sharer);
    return {
      key: sharer.id,
      name,
      otherNames: [...sharer.names, sharer.name].filter((one) => one !== name),
      account: sharer,
      sharer,
      about: [
        visits > 0 && togetherWords(visits),
        !isAtTable && "You share scores",
        !isAtTable && lists && inLists(lists),
        isAtTable && visits === 0 && "No visits together yet",
      ]
        .filter(Boolean)
        .join(". "),
      // A server from before visits were shared can't be asked.
      ask: isAtTable || !sharer.meals ? undefined : sharer.meals.mine ? "asked" : "answer",
    };
  };
  const others = sharers.filter(({ sharer }) => !sharesMeals(sharer));
  return {
    atTable: sharers.filter(({ sharer }) => sharesMeals(sharer)).map(fromSharer),
    inList: [
      ...others.filter(({ sharer }) => listsOf(sharer.id)).map(fromSharer),
      ...members
        .filter(({ member }) => !sharing.people.some(({ id }) => id === member.id))
        .map(({ member, lists }) => ({
          key: member.id,
          name: member.name,
          otherNames: [],
          account: member,
          about: inLists(lists),
          ask: sharing.asked.some(({ id }) => id === member.id)
            ? ("asked" as const)
            : ("add" as const),
        })),
    ],
    notYet: [
      ...others.filter(({ sharer }) => !listsOf(sharer.id)).map(fromSharer),
      ...everyone
        .filter(({ sharer }) => !sharer)
        .sort(byVisits)
        .map(({ name, visits }) => ({
          key: `name ${name}`,
          name,
          otherNames: [],
          about: togetherWords(visits),
          ask: "invite" as const,
        })),
    ],
  };
}

const inLists = ([first, ...more]: string[]) =>
  `In ${first}${more.length > 0 ? ` and ${countOf(more.length, "more list", "more lists")}` : ""}`;

export function useTable() {
  const { lists } = useLists();
  const sharing = useSharing();
  const { requests, forMeals } = useRequests();
  const everyone = useEveryone();
  return useMemo(() => {
    const members = peopleYouKnow("", { lists }).map((member) => ({
      member,
      lists: lists
        .filter(({ people }) => people.some(({ id, joined }) => id === member.id && joined))
        .map(({ name }) => name),
    }));
    const groups = groupPeople(sharing, members, everyone);
    // Someone who waits for your answer has a card of their own.
    const waiting = new Set([...requests, ...forMeals].map(({ id }) => id));
    const isNotWaiting = ({ account }: TablePerson) => !account || !waiting.has(account.id);
    return {
      ...groups,
      inList: groups.inList.filter(isNotWaiting),
      notYet: groups.notYet.filter(isNotWaiting),
    };
  }, [lists, sharing, everyone, requests, forMeals]);
}

/** What to call someone in your diary once they say yes: their own name, unless it is somebody's already. */
export const namesToAskWith = (name: string, everyone: Known[]) =>
  everyone.some((one) => namesOf(one).some((other) => sameName(other, name))) ? [] : [name];

/** A code as people may type it: with or without the dash, in any case. */
const plainCode = (text: string) => text.replace(/[\s-]/g, "").toUpperCase();
/** A code has digits. Fewer letters than this would find someone by chance, instead of by name. */
const fewestOfCode = 3;

/** Whether what was typed is in one of someone's names, or in their account code. */
export function isFoundBy(
  typed: string,
  { name, otherNames = [], code }: { name: string; otherNames?: string[]; code?: string | null },
) {
  if (typed.trim() === "") return true;
  return (
    [name, ...otherNames].some((one) => hasAllWords(typed, one)) || isInCode(typed, code) === true
  );
}

export function isInCode(typed: string, code?: string | null) {
  const wanted = plainCode(typed);
  return wanted.length >= fewestOfCode && Boolean(code && plainCode(code).includes(wanted));
}
