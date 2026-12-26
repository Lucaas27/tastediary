import { today } from "./places";
import type { Position } from "./squares";

// What a photo says about when and where it was taken. It is read on the phone, to suggest the day
// and places nearby, and is forgotten with the screen. It must never be saved or sent.

export type PhotoDetails = {
  /** "2026-12-12", by the clock where it was taken. */
  day?: string;
  position?: Position;
};

/** Reads the only two things we use from what the phone says about a photo. */
export function detailsOf(exif: Record<string, unknown> | null | undefined): PhotoDetails {
  return { day: dayOf(exif?.DateTimeOriginal), position: positionOf(exif ?? {}) };
}

/** From "2026:12:12 19:42:10". A camera with its clock wrong can say a day that hasn't come. */
function dayOf(taken: unknown) {
  const [, year, month, date] =
    (typeof taken === "string" && /^(\d{4}):(\d\d):(\d\d) /.exec(taken)) || [];
  if (!year) return undefined;
  const day = `${year}-${month}-${date}`;
  const isReal = today(new Date(Number(year), Number(month) - 1, Number(date))) === day;
  return isReal && day <= today() ? day : undefined;
}

function positionOf(exif: Record<string, unknown>): Position | undefined {
  // Each is a plain number, and a letter says which side of zero it is on.
  const read = (name: string, opposite: string, most: number) => {
    const value = exif[name];
    if (typeof value !== "number" || !(Math.abs(value) <= most)) return undefined;
    return exif[`${name}Ref`] === opposite ? -Math.abs(value) : value;
  };
  const latitude = read("GPSLatitude", "S", 90);
  const longitude = read("GPSLongitude", "W", 180);
  if (latitude === undefined || longitude === undefined) return undefined;
  // What a camera writes when it doesn't know.
  return latitude === 0 && longitude === 0 ? undefined : { longitude, latitude };
}

/** The first of the photos that says a day, and the first that says a place. */
export const firstDetails = (all: (PhotoDetails | undefined)[]): PhotoDetails => ({
  day: all.find((one) => one?.day)?.day,
  position: all.find((one) => one?.position)?.position,
});
