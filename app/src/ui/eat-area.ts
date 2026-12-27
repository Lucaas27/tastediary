import { useCallback, useEffect, useRef, useState } from "react";
import { readEntries } from "../places";
import { manchester, mayLocate, whereAllowed } from "../search-area";
import type { SaidArea } from "../spoken-town";
import type { Position } from "../squares";
import { cityAt, keepTown, lastTown, nearestTown, type Town, townNear } from "../towns";

/** Where to look for somewhere to eat. */
export type EatArea = {
  /** Undefined near this person. */
  name?: string;
  middle: Position;
  /** How far to look, in metres. The next one only when there is nothing within the first. */
  reach: number[];
  /** The phone may be far out, so distances would be wrong. */
  isRough?: boolean;
  /** What the server hears instead of the position. */
  town: Town;
};

/** A walk or a short drive, and then as far as the files for one place go. */
const aroundYou = [3000, 10_000];

/** How long to wait for a slow answer before showing a town, in milliseconds. A later one still counts. */
const patience = 4000;

const inTown = (town: Town): EatArea => ({
  name: town.name,
  middle: { latitude: town.latitude, longitude: town.longitude },
  reach: [town.km * 1000],
  town,
});

/** The town they chose last, else the one of their latest visit, else where every search starts. */
function likelyTown() {
  const latest = readEntries().find(({ place }) => place.position)?.place.position;
  return lastTown() ?? cityAt(latest ?? manchester);
}

/**
 * Near this person when that is allowed, and otherwise a likely town, so that nobody has to choose one
 * first. When the phone has never asked about location, it asks now, as "What should I order?" does.
 */
export function useEatArea() {
  const [area, setArea] = useState<EatArea>();
  /** Why it isn't near them, when they didn't choose it. */
  const [why, setWhy] = useState<"off" | "not-found">();
  // A town they choose while the phone is still looking wins.
  const turn = useRef(0);
  const findYou = useCallback(() => {
    const mine = ++turn.current;
    const isLatest = () => mine === turn.current;
    const giveUp = (reason: "off" | "not-found") => {
      if (!isLatest()) return;
      setWhy(reason);
      setArea((now) => now ?? inTown(likelyTown()));
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Not while the phone's own question is still open.
    void mayLocate().then((may) => {
      if (may) timer = setTimeout(() => giveUp("not-found"), patience);
    });
    void whereAllowed(true).then(async (position) => {
      clearTimeout(timer);
      const town = position && townNear(position);
      if (!town) {
        giveUp(position || (await mayLocate()) ? "not-found" : "off");
        return;
      }
      if (!isLatest()) return;
      const { rough, ...middle } = position;
      setWhy(undefined);
      setArea({ middle, isRough: rough, reach: aroundYou, town });
    });
  }, []);
  useEffect(() => {
    findYou();
    return () => {
      turn.current += 1;
    };
  }, [findYou]);

  const set = (next: EatArea) => {
    turn.current += 1;
    setWhy(undefined);
    setArea(next);
  };
  return {
    area,
    why,
    nearYou: findYou,
    choose: (town: Town) => {
      keepTown(town);
      set(inTown(town));
    },
    /** Only for now: the next time starts where they are again. */
    say: ({ name, position, reach }: SaidArea) =>
      set({ name, middle: position, reach: [reach, reach * 2], town: nearestTown(position) }),
  };
}
