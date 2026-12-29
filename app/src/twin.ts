import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useProfile } from "./account";
import type { Theirs } from "./after-saving";
import { closeEnough, compareTastes } from "./compare-tastes";
import { isHiddenIn, useIsHidden } from "./hidden-scores";
import { rounded } from "./list-places";
import { groupAt } from "./meals";
import { countOf, type Entry, type Place, type PlaceInfo, usePlaces } from "./places";
import {
  nameOnPhone,
  readTableScores,
  refreshTableScores,
  type Sharer,
  sharesMeals,
  type TableScores,
  useSharing,
  useTableScores,
} from "./sharing";
import type { Around } from "./whole-meal";

// Your taste twin: the one at your table whose scores are closest to yours. The phone works it out from the
// averages that they share with you anyway. The server isn't told who it is, and nor are they. See
// docs/adr/2026-12-28-the-phone-finds-your-taste-twin.md.

/** With fewer places that both have scored, it would be chance. */
export const enoughShared = 5;
/** From here on, it is worth saying how many more it takes. */
const nearlyEnough = 3;
/** The averages are asked for once in this time at most, in milliseconds. */
const askAgainAfter = 60 * 60 * 1000;

export type Twin = {
  person: Sharer;
  /** How many places both have scored. */
  shared: number;
  agreed: number;
  /** The biggest first. */
  disagreements: { place: Place; mine: number; theirs: number }[];
  /** What they gave every real place, without those that are hidden from you. */
  scores: ReadonlyMap<string, number>;
};
/** Someone who may turn out to be, and how many more places it takes. */
type Maybe = { person: Sharer; left: number };

type AtTable = { person: Sharer; scores: ReadonlyMap<string, number> };

/** Everyone at your table, with the scores of theirs that you may see by now. */
export const atTable = (
  people: Sharer[],
  table: TableScores,
  isHidden: (personId: string, overtureId: string) => boolean,
): AtTable[] =>
  people.filter(sharesMeals).flatMap((person) => {
    const places = table.people.find(({ id }) => id === person.id)?.places ?? [];
    const seen = places.filter(({ overtureId }) => !isHidden(person.id, overtureId));
    return seen.length === 0
      ? []
      : [{ person, scores: new Map(seen.map((one) => [one.overtureId, one.score])) }];
  });

const me = "me";
function compareWith({ person, scores }: AtTable, places: Place[]): Twin {
  const both = places.flatMap((place) => {
    const theirs = place.overtureId ? scores.get(place.overtureId) : undefined;
    return theirs === undefined
      ? []
      : [
          {
            place,
            scores: [
              { personId: me, score: place.score },
              { personId: person.id, score: theirs },
            ],
          },
        ];
  });
  const { shared, agreed, disagreements } = compareTastes(both, me, person.id);
  return {
    person,
    shared,
    agreed,
    disagreements: disagreements.map(({ place, mine, theirs }) => ({
      place: place.place,
      mine,
      theirs,
    })),
    scores,
  };
}

/** Nobody is a twin who disagrees with you as often as not. */
const isClose = ({ shared, agreed }: Twin) => agreed * 2 > shared;
const share = ({ shared, agreed }: Twin) => agreed / shared;

/** Whose scores are closest to yours, or else who may be with a few more places. */
export function findTwin(table: AtTable[], places: Place[]): { twin?: Twin; maybe?: Maybe } {
  const close = table.map((one) => compareWith(one, places)).filter(isClose);
  // By the numbers that show, so that anyone can check it.
  const [twin] = close
    .filter(({ shared }) => shared >= enoughShared)
    .sort(
      (a, b) =>
        share(b) - share(a) || b.shared - a.shared || a.person.id.localeCompare(b.person.id),
    );
  if (twin) return { twin };
  const [nearest] = close
    .filter(({ shared }) => shared >= nearlyEnough)
    .sort(
      (a, b) =>
        b.shared - a.shared || b.agreed - a.agreed || a.person.id.localeCompare(b.person.id),
    );
  return nearest ? { maybe: { person: nearest.person, left: enoughShared - nearest.shared } } : {};
}

export function useTwinOrMaybe() {
  const { people } = useSharing();
  const table = useTableScores();
  const places = usePlaces();
  const isHidden = useIsHidden();
  return useMemo(
    () => findTwin(atTable(people, table, isHidden), places),
    [people, table, isHidden, places],
  );
}
export const useTwin = () => useTwinOrMaybe().twin;

export const twinScoreAt = ({ scores }: Twin, { overtureId }: PlaceInfo) =>
  overtureId ? scores.get(overtureId) : undefined;

export const agreeWords = ({ agreed, shared }: Pick<Twin, "agreed" | "shared">) =>
  `You agree on ${agreed} of ${countOf(shared, "place")}`;

/** Asks for the averages again when a screen opens, if it has been a while. */
export function useFreshTable() {
  const isSignedIn = useProfile() !== undefined;
  const hasTable = useSharing().people.some(sharesMeals);
  const canAsk = isSignedIn && hasTable;
  useFocusEffect(
    useCallback(() => {
      if (!canAsk || Date.now() - readTableScores().at < askAgainAfter) return;
      // Without signal, or from an older server, what the phone has is enough.
      refreshTableScores().catch(() => undefined);
    }, [canAsk]),
  );
}

export type Loved = { place: PlaceInfo; score: number };
/** Places that your twin loved and you haven't been to, the best first. Asked for each time their page opens. */
export function useLoved(twin: Twin): Loved[] {
  const { id } = twin.person;
  const mine = usePlaces();
  const [found, setFound] = useState<{ id: string; loved: PlaceInfo[] }>();
  useFocusEffect(
    useCallback(() => {
      let isHere = true;
      refreshTableScores().then(
        (people) => isHere && setFound(people.find((one) => one.id === id)),
        () => undefined,
      );
      return () => {
        isHere = false;
      };
    }, [id]),
  );
  return useMemo(
    () => (found?.id === id ? lovedNew(found.loved, twin, mine) : []),
    [found, id, twin, mine],
  );
}

export function lovedNew(loved: PlaceInfo[], twin: Twin, mine: Place[]): Loved[] {
  const been = new Set(mine.map(({ overtureId }) => overtureId));
  const places = loved.flatMap((place) => {
    const score = twinScoreAt(twin, place);
    return score === undefined || been.has(place.overtureId)
      ? []
      : [{ place, scores: [{ personId: twin.person.id, score }] }];
  });
  return compareTastes(places, me, twin.person.id).loved.map(({ place, theirs }) => ({
    place: place.place,
    score: theirs,
  }));
}

/** What the card after saving says about your twin. */
export type TwinCheck = { theirs: Theirs; words: string; about: string };

/**
 * Whether you two agree about a place that you have just been to for the first time. It is about whoever was
 * your twin before this visit, because one place that you see differently mustn't pick somebody else.
 */
export function checkTwin({ visit, place }: Entry, around: Around): TwinCheck | undefined {
  if (place.visits.length > 1) return undefined;
  const { entries, sharers, me: myId = "" } = around;
  const places = [...new Set(entries.map((entry) => entry.place))];
  const table = atTable(sharers, readTableScores(), isHiddenIn(around));
  const { twin } = findTwin(
    table,
    places.filter((one) => one !== place),
  );
  const score = twin && twinScoreAt(twin, place);
  if (!twin || score === undefined) return undefined;
  const { person } = twin;
  const { shared, agreed } = compareWith(twin, places);
  const name = nameOnPhone(person);
  const isAgreed = rounded(Math.abs(visit.score - score)) <= closeEnough;
  const many = `${agreed} of ${countOf(shared, "place")}`;
  return {
    theirs: {
      group: groupAt({ personId: myId, guests: [person] }, sharers),
      other: { personId: person.id, score },
      people: [],
    },
    words: isAgreed ? `You and ${name} agree again` : `You and ${name} don’t agree`,
    about: `You gave ${visit.score}, and ${name} ${score}. ${isAgreed ? `That’s ${many}.` : `You still agree on ${many}.`}`,
  };
}
