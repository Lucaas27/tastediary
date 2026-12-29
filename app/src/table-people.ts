import { useCallback, useMemo } from "react";
import { hasAllWords } from "./diary-search";
import { linkedNames } from "./linked";
import { type Member, peopleYouKnow, useLists } from "./lists";
import { sameName } from "./names";
import { type Known, namesOf, togetherWords, useEveryone, useNamed } from "./people";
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
  /** Those in a list with you whom you said a name in your diary is. */
  const linked = (id: string) =>
    everyone.find(({ sharer }) => sharer?.isLinked && sharer.id === id);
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
        .map(({ member, lists }) => ({ member, lists, known: linked(member.id) }))
        .sort((a, b) => (b.known?.visits ?? 0) - (a.known?.visits ?? 0))
        .map(({ member, lists, known }) => ({
          key: member.id,
          name: known?.name ?? member.name,
          otherNames: known ? [...namesOf(known), member.name] : [],
          account: member,
          sharer: known?.sharer,
          about: [known && togetherWords(known.visits), inLists(lists)].filter(Boolean).join(". "),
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

export const inLists = ([first, ...more]: string[]) =>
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

/** Someone whose account this phone knows, for saying who was at a visit. */
export type AccountHere = {
  account: Account;
  /** Set once you share a table or scores. Before that, `linkNames` says what you call them. */
  isSharer: boolean;
  /** What you call them in your diary by now. */
  names: string[];
  /** How you know them, such as "In Sunday lunches". */
  about: string;
};

/** Everyone at your table, who shares scores or is in a list with you. */
export function useAccounts(): AccountHere[] {
  const { lists } = useLists();
  const { people } = useSharing();
  const named = useNamed();
  return useMemo(() => {
    const listsOf = (id: string) =>
      lists
        .filter((list) => list.people.some((one) => one.id === id && one.joined))
        .map(({ name }) => name);
    const from = (account: Account, isSharer: boolean, first?: string): AccountHere => {
      const all = listsOf(account.id);
      return {
        account,
        isSharer,
        names: named.find(({ id }) => id === account.id)?.names ?? [],
        about: [first, all.length > 0 && inLists(all)].filter(Boolean).join(". "),
      };
    };
    return [
      ...people.map((one) =>
        from(one, true, sharesMeals(one) ? "At your table" : "You share scores"),
      ),
      ...peopleYouKnow("", { lists })
        .filter(({ id }) => !people.some((one) => one.id === id))
        .map((one) => from(one, false)),
    ];
  }, [lists, people, named]);
}

/** What to call someone at your table: your name for them, or their own. */
export function useTableName() {
  const accounts = useAccounts();
  return useCallback(
    (id: string) => {
      const known = accounts.find(({ account }) => account.id === id);
      return known?.names[0] ?? known?.account.name ?? "Someone";
    },
    [accounts],
  );
}

/** A name for someone in your diary that isn't somebody else's: their own, or that with part of their code. */
export function nameFor({ name, code }: Account, isTaken: (name: string) => boolean) {
  if (!isTaken(name)) return name;
  const told = code ? `${name} (${code.slice(0, 4)})` : undefined;
  if (told && !isTaken(told)) return told;
  for (let number = 2; ; number += 1) if (!isTaken(`${name} ${number}`)) return `${name} ${number}`;
}

/**
 * What to call someone in your diary once they say yes: as you said before, or their own name, unless it is
 * somebody's already.
 */
export function namesToAskWith({ id, name }: Pick<Account, "id" | "name">, everyone: Known[]) {
  const linked = linkedNames(id);
  if (linked.length > 0) return linked;
  return everyone.some((one) => namesOf(one).some((other) => sameName(other, name))) ? [] : [name];
}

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
