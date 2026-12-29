import { db } from "./db";
import { type Place, reloadPlaces, toDate, today } from "./places";

// "It's been a while" in Taste: one place you loved and haven't been back to. The phone works it out by
// itself. What it keeps for this is on the place, never leaves the phone, and goes with the diary.

const lovedFrom = 8;
const months = 3;

/** Whether it could ever be suggested. */
export const isLovedPlace = ({ score }: Place) => score >= lovedFrom;

/** The same date three months before, or the last day of that month if it is shorter. */
function longAgo(day: string) {
  const date = toDate(day);
  const month = date.getMonth() - months;
  const lastDate = new Date(date.getFullYear(), month + 1, 0).getDate();
  return today(new Date(date.getFullYear(), month, Math.min(date.getDate(), lastDate)));
}

/** The Monday of a day's week. */
export function weekOf(day: string) {
  const date = toDate(day);
  const sinceMonday = (date.getDay() + 6) % 7;
  return today(new Date(date.getFullYear(), date.getMonth(), date.getDate() - sinceMonday));
}

/**
 * This week's place: the one already shown this week, for as long as it fits. After that, the one that
 * was shown longest ago or never, and of those the one with the best score.
 */
export function forgotten(places: Place[], day = today()): Place | undefined {
  const week = weekOf(day);
  const before = longAgo(day);
  const fitting = places.filter(
    (place) => isLovedPlace(place) && !place.isNotSuggested && place.visits[0].visitedOn <= before,
  );
  return (
    fitting.find(({ suggestedIn }) => suggestedIn === week) ??
    fitting.sort(
      (a, b) => (a.suggestedIn ?? "").localeCompare(b.suggestedIn ?? "") || b.score - a.score,
    )[0]
  );
}

/** Remembers that a place was shown in a week, so that the next week has another one. */
export function noteSuggested(id: string, week: string) {
  db.runSync("UPDATE places SET suggested_in = ? WHERE id = ?", [week, id]);
  reloadPlaces();
}

/** For somewhere that closed, or that they've gone off. Or takes that back. */
export function stopSuggesting(id: string, isStopped: boolean) {
  db.runSync("UPDATE places SET not_suggested = ? WHERE id = ?", [Number(isStopped), id]);
  reloadPlaces();
}
