import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ask } from "./lists";
import type { Place } from "./places";
import { isPlace, isRecord, sharedPlace } from "./records";

// The three places someone else scored highest. The server decides who may see them, and says nothing of
// why when there are none. The phone never saves them, so they go as soon as someone stops sharing.

export type BestPlace = Pick<Place, "name" | "kind" | "address"> & { key: string; score: number };

/** Leaves out what this version can't show, such as a new kind of place. */
export async function readTopThree(personId: string): Promise<BestPlace[]> {
  const answer = await ask("GET", `/people/${encodeURIComponent(personId)}/top-three`);
  const places: unknown = isRecord(answer) ? answer.places : undefined;
  return (Array.isArray(places) ? places : []).flatMap((one: unknown) => {
    if (!isRecord(one) || typeof one.score !== "number") return [];
    // The checks for a diary expect these two.
    const place = { ...one, id: "shared", createdAt: "shared" };
    if (!isPlace(place)) return [];
    const { name, kind, address, overtureId } = sharedPlace(place);
    return [{ key: overtureId ?? name, name, kind, address, score: one.score }];
  });
}

/** Asked for each time their profile opens. Without signal, or from an older server, there are none. */
export function useTopThree(personId?: string) {
  const [found, setFound] = useState<{ personId: string; places: BestPlace[] }>();
  useFocusEffect(
    useCallback(() => {
      if (!personId) return;
      let isHere = true;
      const show = (places: BestPlace[]) => isHere && setFound({ personId, places });
      readTopThree(personId).then(show, () => show([]));
      return () => {
        isHere = false;
      };
    }, [personId]),
  );
  return found && found.personId === personId ? found.places : [];
}
