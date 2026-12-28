import { useMemo, useSyncExternalStore } from "react";
import { useProfile } from "./account";
import { keep, recall, type SharedList, subscribe, useLists } from "./lists";

// People who aren't at your table any more, whoever stopped. They stay in the lists you share, and the app
// offers to take them out of yours, once. Only this phone knows of it.

const path = "/sharing/left";
const noOne: string[] = [];
const read = () => recall<string[]>(path) ?? noOne;

export function noteLeft(ids: string[]) {
  const isNew = ids.filter((id) => !read().includes(id));
  if (isNew.length > 0) keep(path, [...read(), ...isNew]);
}

/** They were taken out, kept in, or are back at your table. */
export function settleLeft(ids: string[]) {
  if (read().some((id) => ids.includes(id)))
    keep(
      path,
      read().filter((id) => !ids.includes(id)),
    );
}

/** Whom to ask about, with the lists of yours that they are still in. */
export function useLeft(): { id: string; name: string; lists: SharedList[] }[] {
  const me = useProfile()?.id;
  const { lists } = useLists();
  const left = useSyncExternalStore(subscribe, read);
  return useMemo(
    () =>
      left.flatMap((id) => {
        const own = lists.filter(
          ({ ownerId, people }) =>
            ownerId === me && people.some((one) => one.id === id && one.joined),
        );
        const person = own[0]?.people.find((one) => one.id === id);
        return person ? [{ id, name: person.name, lists: own }] : [];
      }),
    [left, lists, me],
  );
}
