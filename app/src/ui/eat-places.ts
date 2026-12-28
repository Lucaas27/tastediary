import { useEffect, useRef, useState } from "react";
import { useProfile } from "../account";
import { refreshAverages, useSharing } from "../sharing";
import type { PlaceRow } from "../squares";
import { allPlacesAround, savePlacesAround } from "../uk-places";
import type { EatArea } from "./eat-area";

/** How long the first ideas wait for places and scores, so that they don't move about. In milliseconds. */
const patience = 1500;
const none: PlaceRow[] = [];

type Heard = { of: EatArea; rows?: PlaceRow[]; isDone?: boolean };

/**
 * The real places around an area, and a fresh look at what people who share scores gave them, which
 * `useAverages` has. What can't be reached is left out without a word, because the diary and the lists on
 * the phone still give ideas.
 */
export function useEatPlaces(area: EatArea | undefined) {
  const me = useProfile()?.id;
  // Someone who agrees while the screen is open is asked about too.
  const sharers = useSharing()
    .people.map(({ id }) => id)
    .sort()
    .join(" ");
  const [heard, setHeard] = useState<Heard>();
  // Each town is asked about once while the screen is open: an answer costs the server a lot of reading.
  const asked = useRef(new Map<string, Promise<void>>());
  useEffect(() => {
    if (!area) return;
    let open = true;
    const note = (next: Partial<Heard>) => {
      if (open) setHeard((now) => ({ ...(now?.of === area ? now : undefined), ...next, of: area }));
    };
    const findPlaces = async () => {
      const { rows, isAll } = await allPlacesAround(area.middle, patience);
      note({ rows });
      if (isAll || !open) return;
      // A slow connection may still bring the rest.
      await savePlacesAround(area.middle);
      if (open) note({ rows: (await allPlacesAround(area.middle, 0)).rows });
    };
    const findAverages = async () => {
      if (!me) return;
      const { latitude, longitude, km } = area.town;
      const key = [me, sharers, latitude, longitude, km].join(" ");
      const answer = asked.current.get(key) ?? refreshAverages(area.town);
      asked.current.set(key, answer);
      try {
        await answer;
      } catch (error) {
        // Choosing the town again may work.
        asked.current.delete(key);
        throw error;
      }
    };
    const quietly = (error: unknown) => console.warn(error);
    const all = Promise.all([findPlaces(), findAverages()].map((one) => one.catch(quietly)));
    const timer = setTimeout(() => note({ isDone: true }), patience);
    void all.then(() => note({ isDone: true }));
    return () => {
      open = false;
      clearTimeout(timer);
    };
  }, [area, me, sharers]);
  const now = heard?.of === area ? heard : undefined;
  return {
    rows: now?.rows ?? none,
    isReady: now?.isDone === true,
  };
}
