import { getForegroundPermissionsAsync } from "expo-location";
import { useEffect, useState } from "react";
import { type Place, type PlaceInfo, samePlace, usePlaces, useWants, type Want } from "./places";
import { whereYouAre } from "./search-area";
import type { Position } from "./squares";
import { metresBetween, savePlacesAround, searchUkPlaces } from "./uk-places";

/** Further away than this, they are more likely to be next door. In metres. */
const closeBy = 60;

const closest = (all: (Place | Want)[], here: Position): PlaceInfo | undefined => {
  const near = (places: PlaceInfo[]) =>
    places
      .flatMap((place) =>
        place.position ? [{ place, metres: metresBetween(here, place.position) }] : [],
      )
      .filter(({ metres }) => metres <= closeBy)
      .sort((a, b) => a.metres - b.metres)[0]?.place;
  // One of their own is likelier than whatever else is in the same building.
  const mine = near(all);
  if (mine) return mine;
  const [found] = searchUkPlaces("", here, 1);
  if (!found || found.metresAway > closeBy) return undefined;
  const { metresAway: _, ...place } = found;
  return all.find((other) => samePlace(other, place)) ?? place;
};

/**
 * The place someone seems to be at. It never asks for location, and works this out on the phone: the server
 * only hears the square of about 3 km that any search asks for. Without it, or with nothing close by, they
 * choose the place themselves.
 */
export function useSeemHere() {
  const all = [...usePlaces(), ...useWants()];
  const [here, setHere] = useState<Position>();
  const [isLooking, setIsLooking] = useState(true);
  useEffect(() => {
    let open = true;
    const look = async () => {
      const { granted } = await getForegroundPermissionsAsync();
      if (!granted) return;
      const { rough, ...position } = await whereYouAre();
      if (rough) return;
      await savePlacesAround(position);
      if (open) setHere(position);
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
  }, []);
  return { place: here && closest(all, here), isLooking };
}
