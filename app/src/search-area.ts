import {
  Accuracy,
  getCurrentPositionAsync,
  getForegroundPermissionsAsync,
  getLastKnownPositionAsync,
  requestForegroundPermissionsAsync,
} from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Position } from "./squares";

// Where to look for places. The phone's location is read only while a screen that uses it is
// open. It is never saved.

export const manchester: Position = { longitude: -2.2426, latitude: 53.4808 };

/** `rough` when the phone may be far out, as it is with Precise Location turned off. */
export type Whereabouts = Position & { rough: boolean };

export type Area = {
  around: "you" | "chosen" | "shared" | "photos" | "said" | "Manchester";
  position: Position;
  /** Distances from here would be wrong. */
  rough?: boolean;
  /** The town, when someone said it. */
  name?: string;
};

/** Hears where a search is looking, once it is. */
export type OnArea = (position: Position | undefined, around: Area["around"] | undefined) => void;

/** The area last chosen on the map, until the app closes. */
let chosen: Position | undefined;

/** Where the phone last was, until the app closes. */
let lastSeen: Position | undefined;

/** Where a map for choosing an area or a pin should open. */
export const mapStart = () => chosen ?? lastSeen ?? manchester;

/**
 * Where the map for changing the area opens: where you are, then where the search looks. The map
 * itself goes to where you are now, if that's allowed.
 */
export const areaMapStart = (area: Area | undefined) =>
  lastSeen ?? (area && area.around !== "Manchester" ? area.position : mapStart());

export function forgetChosenArea() {
  chosen = undefined;
  lastSeen = undefined;
}

const fallback = (): Area =>
  chosen ? { around: "chosen", position: chosen } : { around: "Manchester", position: manchester };

const closeEnough = 200;
export const isRough = (accuracy: number | null) => (accuracy ?? 0) > closeEnough;

export async function whereYouAre(): Promise<Whereabouts> {
  const recent = await getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: closeEnough });
  const { coords } =
    recent ??
    (await Promise.race([
      getCurrentPositionAsync({ accuracy: Accuracy.Balanced }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("No position in time")), 10_000);
      }),
    ]));
  return {
    longitude: coords.longitude,
    latitude: coords.latitude,
    rough: isRough(coords.accuracy),
  };
}

/** Good enough to tell one place from the next, so there is no need to look again. In metres. */
const exact = 25;

/**
 * The best that the phone can tell, for telling which place someone is at. It can take a while, so nothing
 * should wait for it. Undefined when that is too rough, as it is with Precise Location turned off.
 */
export async function whereYouAreClosely(): Promise<(Position & { accuracy: number }) | undefined> {
  const known = async (maxAge: number, metres: number) => {
    const found = await getLastKnownPositionAsync({ maxAge, requiredAccuracy: metres });
    return found && (found.coords.accuracy ?? 0) <= metres ? found : undefined;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const found =
    // Older than this, they may have walked in from the street since.
    (await known(15_000, exact)) ??
    (await Promise.race([
      getCurrentPositionAsync({ accuracy: Accuracy.High }).catch(() => undefined),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), 15_000);
      }),
    ])) ??
    (await known(60_000, closeEnough));
  clearTimeout(timer);
  if (!found || isRough(found.coords.accuracy)) return undefined;
  const { longitude, latitude, accuracy } = found.coords;
  return { longitude, latitude, accuracy: accuracy ?? 0 };
}

/**
 * - `finding`: not known yet, so there is no area either.
 * - `ask`: the phone hasn't asked. Explain why first, then call `locate`.
 */
export type LocationState = "finding" | "ask" | "on" | "off" | "failed";

type Found = { location: LocationState; area: Area };

/** Where the phone is, if that is allowed. Asks only when told to. */
export async function whereAllowed(ask = false): Promise<Whereabouts | undefined> {
  try {
    const { granted } = await (ask
      ? requestForegroundPermissionsAsync()
      : getForegroundPermissionsAsync());
    return granted ? await whereYouAre() : undefined;
  } catch {
    return undefined;
  }
}

/** Whether the phone lets the app know where it is. Never asks. */
export async function mayLocate() {
  try {
    return (await getForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

async function findArea(ask: boolean): Promise<Found> {
  try {
    const { granted, canAskAgain } = await (ask
      ? requestForegroundPermissionsAsync()
      : getForegroundPermissionsAsync());
    if (!granted) return { location: canAskAgain && !ask ? "ask" : "off", area: fallback() };
    const { rough, ...position } = await whereYouAre();
    lastSeen = position;
    return { location: "on", area: { around: "you", position, rough } };
  } catch {
    return { location: "failed", area: fallback() };
  }
}

/**
 * Near you when that's allowed. Otherwise the area you chose, or central Manchester. `first` is where
 * a maps app or someone's own words said the place is, or where photos were taken. It comes before
 * those, and then nothing needs to know where you are. It isn't remembered for the next visit.
 */
export function useSearchArea(first?: Area) {
  const [found, setFound] = useState<Partial<Found>>(first ? { location: "on", area: first } : {});
  const hasFirst = first !== undefined;
  // Choosing an area on the map wins over a position that arrives later.
  const latest = useRef<Promise<Found>>(undefined);

  const look = useCallback((ask: boolean) => {
    const looking = findArea(ask);
    latest.current = looking;
    void looking.then((result) => {
      if (latest.current === looking) setFound(result);
    });
  }, []);

  useEffect(() => {
    if (!hasFirst) look(false);
    return () => {
      latest.current = undefined;
    };
  }, [look, hasFirst]);

  // Back from Settings, where location may have been turned on.
  const { location = "finding", area } = found;
  useEffect(() => {
    if (location !== "off") return;
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") look(false);
    });
    return () => back.remove();
  }, [location, look]);

  const locate = () => {
    setFound({});
    look(true);
  };
  const choose = (position: Position) => {
    latest.current = undefined;
    chosen = position;
    // Choosing may have interrupted finding you, which means it was allowed.
    setFound({
      location: location === "finding" ? "on" : location,
      area: { around: "chosen", position },
    });
  };
  return { area, location, locate, choose };
}

/** Whether a map may show where you are. It never asks. */
export function useLocationAllowed() {
  const [allowed, setAllowed] = useState(false);
  // Checked again on coming back, because another screen or Settings may have changed it.
  useFocusEffect(
    useCallback(() => {
      let open = true;
      const check = () =>
        void getForegroundPermissionsAsync().then(
          ({ granted }) => {
            if (open) setAllowed(granted);
          },
          () => undefined,
        );
      check();
      const back = AppState.addEventListener("change", (state) => {
        if (state === "active") check();
      });
      return () => {
        open = false;
        back.remove();
      };
    }, []),
  );
  return allowed;
}

/** Kept on one line, with a space that doesn't break. */
export const distance = (metres: number) =>
  metres < 995
    ? `${Math.max(10, Math.round(metres / 10) * 10)}\u00a0m`
    : `${(metres / 1000).toFixed(1)}\u00a0km`;
