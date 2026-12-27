import { useEffect, useMemo, useState } from "react";
import type { Kind } from "../places";
import { type Bounds, savePlacesAround, type UkPlace, ukPlacesWithin } from "../uk-places";

/** Zoomed out further than this, in degrees across, names would only be a jumble. */
const closeUp = 0.035;

/** Whether the places around are too small to tell apart, on their way, or couldn't be had. */
export type Around = "far" | "looking" | "missing" | "ready";

const none: UkPlace[] = [];

/** The real places in view, once the map is close enough to tell them apart. */
export function useOthers(bounds: Bounds | undefined, kind: Kind | undefined) {
  const [saved, setSaved] = useState<{ for?: Bounds; state: Around; turn: number }>({
    state: "looking",
    turn: 0,
  });
  const near = bounds && bounds[2] - bounds[0] < closeUp ? bounds : undefined;
  useEffect(() => {
    if (!near) return;
    let open = true;
    const now = (state: Around) => {
      if (open) setSaved(({ turn }) => ({ for: near, state, turn: turn + 1 }));
    };
    const [west, south, east, north] = near;
    // Those already on the phone at once, and the rest when they arrive. Without signal they don't.
    void Promise.resolve().then(() => now("looking"));
    void savePlacesAround({
      longitude: (west + east) / 2,
      latitude: (south + north) / 2,
    }).then(
      ({ missing }) => now(missing > 0 ? "missing" : "ready"),
      (error: unknown) => {
        console.error(error);
        now("missing");
      },
    );
    return () => {
      open = false;
    };
  }, [near]);
  // Read again when more of them have arrived.
  const { turn } = saved;
  const places = useMemo(
    () => (near && turn > 0 ? ukPlacesWithin(near, kind) : none),
    [near, kind, turn],
  );
  const state: Around = !near ? "far" : saved.for === near ? saved.state : "looking";
  return { places, state };
}
