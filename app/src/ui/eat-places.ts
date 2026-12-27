import { useEffect, useRef, useState } from "react";
import { useProfile } from "../account";
import { findPublicScores } from "../lists";
import type { PlaceRow } from "../squares";
import { allPlacesAround, savePlacesAround } from "../uk-places";
import type { PublicScores } from "../where-to-eat";
import type { EatArea } from "./eat-area";

/** How long the first ideas wait for places and scores, so that they don't move about. In milliseconds. */
const patience = 1500;
const none: PlaceRow[] = [];

type Heard = { of: EatArea; rows?: PlaceRow[]; scores?: PublicScores; isDone?: boolean };

/**
 * The real places around an area, and what people in public lists gave them. What can't be reached is
 * left out without a word, because the diary and the lists on the phone still give ideas.
 */
export function useEatPlaces(area: EatArea | undefined) {
  const me = useProfile()?.id;
  const [heard, setHeard] = useState<Heard>();
  // Each town is asked about once while the screen is open: an answer costs the server a lot of reading.
  const asked = useRef(new Map<string, Promise<PublicScores>>());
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
    const findScores = async () => {
      if (!me) return;
      const { latitude, longitude, km } = area.town;
      const key = [me, latitude, longitude, km].join(" ");
      const answer = asked.current.get(key) ?? findPublicScores(area.town);
      asked.current.set(key, answer);
      try {
        note({ scores: await answer });
      } catch (error) {
        // Choosing the town again may work.
        asked.current.delete(key);
        throw error;
      }
    };
    const quietly = (error: unknown) => console.warn(error);
    const both = Promise.all([findPlaces().catch(quietly), findScores().catch(quietly)]);
    const timer = setTimeout(() => note({ isDone: true }), patience);
    void both.then(() => note({ isDone: true }));
    return () => {
      open = false;
      clearTimeout(timer);
    };
  }, [area, me]);
  const now = heard?.of === area ? heard : undefined;
  return {
    rows: now?.rows ?? none,
    scores: now?.scores,
    isReady: now?.isDone === true,
  };
}
