import { getForegroundPermissionsAsync, requestForegroundPermissionsAsync } from "expo-location";
import { useEffect, useMemo, useRef, useState } from "react";
import { type PlaceInfo, samePlace, usePlaces, useWants } from "./places";
import { whereYouAreClosely } from "./search-area";
import type { Position } from "./squares";
import { metresBetween, savePlacesAround, ukPlacesNear } from "./uk-places";

// All in metres.

/** How far a place is looked for when the phone knows well where it is. Further is likely next door. */
const closeBy = 60;
/** A place's pin is in the middle of its building or on its door, and they sit somewhere else in it. */
const building = 40;
/**
 * However poor the reading is. Further away there are so many places in a town that the nearest is no
 * better than any other, and that is already two minutes on foot.
 */
const furthest = 150;
/** Whose names may be on the menu, should the guess be wrong. */
const around = 300;

type Reading = Position & { accuracy: number };
type Seen = {
  place?: PlaceInfo;
  /** The names of all places close by, also of doubtful ones, which are never guessed. */
  near: string[];
};
const nothing: Seen = { near: [] };

const nearest = (places: PlaceInfo[], here: Reading) =>
  places
    .flatMap((place) =>
      place.position ? [{ place, metres: metresBetween(here, place.position) }] : [],
    )
    .filter(({ metres }) => metres <= around)
    .sort((a, b) => a.metres - b.metres);

function lookAround(own: PlaceInfo[], here: Reading): Seen {
  const reach = Math.min(furthest, Math.max(closeBy, here.accuracy + building));
  const mine = nearest(own, here);
  const names = ukPlacesNear(here, around).map(({ name }) => name);
  const near = [...mine.map(({ place }) => place.name), ...names];
  const [first] = mine;
  const [found] = ukPlacesNear(here, around, true);
  // One of their own is likelier than whatever else the reading can't tell it from.
  const isAsClose =
    first && (!found || first.metres <= found.metresAway + Math.max(closeBy, here.accuracy));
  if (isAsClose && first.metres <= reach) return { place: first.place, near };
  if (!found || found.metresAway > reach) return { near };
  const { metresAway: _, ...place } = found;
  return { place: own.find((other) => samePlace(other, place)) ?? place, near };
}

/**
 * The place someone seems to be at, and the names of those close by. It is only a guess, for them to
 * change. Where they are is neither saved nor sent: the server only hears the square of about 3 km that
 * any search asks for.
 *
 * `canAsk` is whether the phone may ask for location now, if it never has. Once refused, it isn't asked
 * for again. Without location, or with nothing close by, there is no guess.
 */
export function useSeemHere(canAsk: boolean) {
  const places = usePlaces();
  const wants = useWants();
  const [isAllowed, setIsAllowed] = useState<boolean>();
  /** New once the phone has more places to look through, although they haven't moved. */
  const [here, setHere] = useState<Reading>();
  const [isLooking, setIsLooking] = useState(true);

  const hasAsked = useRef(false);
  useEffect(() => {
    if (isAllowed) return;
    let open = true;
    const check = async () => {
      const now = await getForegroundPermissionsAsync();
      if (now.granted || !now.canAskAgain) return now.granted;
      if (hasAsked.current) return false;
      if (!canAsk) return undefined;
      hasAsked.current = true;
      return (await requestForegroundPermissionsAsync()).granted;
    };
    check()
      .catch(() => false)
      .then((granted) => {
        if (open) setIsAllowed(granted);
      });
    return () => {
      open = false;
    };
  }, [canAsk, isAllowed]);

  useEffect(() => {
    if (!isAllowed) return;
    let open = true;
    const look = async () => {
      const found = await whereYouAreClosely();
      if (!found || !open) return;
      // With what the phone has already, as the signal in a restaurant is often poor.
      setHere(found);
      await savePlacesAround(found);
      if (open) setHere({ ...found });
    };
    look()
      // Nobody asked for this, so there is nothing to say.
      .catch(() => undefined)
      .finally(() => {
        if (open) setIsLooking(false);
      });
    return () => {
      open = false;
    };
  }, [isAllowed]);

  const seen = useMemo(
    () => (here ? lookAround([...places, ...wants], here) : nothing),
    [here, places, wants],
  );
  return { ...seen, isLooking: isLooking && isAllowed !== false };
}
