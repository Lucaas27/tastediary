import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useProfile } from "./account";
import { lovedFrom } from "./compare-tastes";
import { useHidden, useShownAverages } from "./hidden-scores";
import { rounded } from "./list-places";
import { readListContent, refreshListContent, subscribe, useLists } from "./lists";
import { countOf, type PlaceInfo, samePlace } from "./places";
import { nameOnPhone, refreshAverages, scoresHeardAt, useSharing } from "./sharing";
import { useAccounts } from "./table-people";
import { townNear } from "./towns";
import { twinScoreAt, useTwin } from "./twin";
import { sharedIn, sharersIn } from "./where-to-eat";

// The one score on a place you want to try. It comes only from people you share something with, and never
// from strangers: see docs/spec.md.

/** A town is asked about once in this time at most, in milliseconds. The privacy page says when we ask. */
const askAgainAfter = 60 * 60 * 1000;
/** With more people than this, their names would say less than how many they are. */
const mostNamed = 3;

type Given = { name: string; score: number; isFromList: boolean };
export type KnownScore = { score: number; words: string; about: string };

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** One score from what each person gave a place, each counted once. Nothing without any. */
export function knownScore(given: Given[]): KnownScore | undefined {
  if (given.length === 0) return undefined;
  const score = rounded(mean(given.map((one) => one.score)));
  if (given.length > mostNamed)
    return {
      score,
      words: `People you know gave it ${score}`,
      about: `Average of ${countOf(given.length, "person", "people")} you share scores or a list with`,
    };
  const [first, ...more] = [...given].sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name),
  );
  const rest = more.map((one) => `${one.name} ${rounded(one.score)}`);
  const last = rest.pop();
  const isFromList = given.map((one) => one.isFromList);
  return {
    score,
    words: `${[`${first!.name} gave it ${rounded(first!.score)}`, ...rest].join(", ")}${last ? ` and ${last}` : ""}`,
    about: isFromList.every(Boolean)
      ? "In lists you share"
      : isFromList.some(Boolean)
        ? "From scores and lists you share"
        : "From scores you share",
  };
}

/** What people you share scores or a list with gave a place. */
export function useKnownScores(place: PlaceInfo): KnownScore | undefined {
  const me = useProfile()?.id;
  const { lists } = useLists();
  const { people } = useSharing();
  const accounts = useAccounts();
  const { overtureId, position } = place;
  const town = useMemo(
    () => (overtureId && position ? townNear(position) : undefined),
    [overtureId, position],
  );
  const averages = useShownAverages(town);
  const hidden = useHidden();
  const twin = useTwin();
  const canAsk = me !== undefined && people.length > 0;
  useEffect(() => {
    if (!town || !canAsk || Date.now() - scoresHeardAt(town) < askAgainAfter) return;
    // Without signal, what the phone has is enough.
    refreshAverages(town).catch((error: unknown) => console.warn(error));
  }, [town, canAsk]);
  // A list that this phone never opened may have a score too. It is asked for once, and kept.
  const unread = lists
    .filter(
      ({ id, audience, people: all }) =>
        audience !== "me" && all.length > 1 && !readListContent(id),
    )
    .map(({ id }) => id)
    .join(" ");
  useEffect(() => {
    if (!me || !unread) return;
    for (const id of unread.split(" "))
      refreshListContent(id).catch((error: unknown) => console.warn(error));
  }, [me, unread]);
  /** Each list that this phone has read, with when, so that a new answer counts at once. */
  const read = useSyncExternalStore(subscribe, () =>
    lists
      .flatMap(({ id }) => {
        const content = readListContent(id);
        return content ? [`${id}@${content.asOf ?? 0}`] : [];
      })
      .join(" "),
  );

  return useMemo(() => {
    if (!me) return undefined;
    // Someone whose taste is yours says more than an average with others in it.
    const byTwin = twin && twinScoreAt(twin, place);
    if (byTwin !== undefined && byTwin >= lovedFrom)
      return {
        score: byTwin,
        words: "Your taste twin loved it",
        about: `${nameOnPhone(twin!.person)}’s average for this place`,
      };
    const here = lists.filter(({ id }) => read.includes(`${id}@`));
    const given = new Map<string, Omit<Given, "name">>();
    const inLists = new Map<string, number[]>();
    for (const { personId, place: other, visit } of sharedIn(
      here,
      sharersIn(lists, me),
      readListContent,
      hidden,
    ))
      if (visit?.score !== undefined && samePlace(other, place))
        inLists.set(personId, [...(inLists.get(personId) ?? []), visit.score]);
    for (const [id, scores] of inLists) given.set(id, { score: mean(scores), isFromList: true });
    // This counts all their visits, and not only those in a list.
    for (const { personId, overtureId: id, score } of averages)
      if (id === overtureId && score !== undefined)
        given.set(personId, { score, isFromList: false });
    return knownScore(
      accounts.flatMap(({ account, names }) => {
        const one = given.get(account.id);
        return one ? [{ ...one, name: names[0] ?? account.name }] : [];
      }),
    );
  }, [me, lists, place, averages, hidden, overtureId, accounts, read, twin]);
}
