import { db } from "./db";
import { forgetSetting, readSetting, saveSetting } from "./settings";

// The weekly reminder to log a visit: what someone chose about it, and when it comes. It comes only when
// nothing was saved in the seven days before, and after three in a row it waits for the next visit. The
// phone works it all out by itself, and nothing of it reaches our server. See `reminder-alerts.ts`.

/** `day` is 0 for Sunday, as in a `Date`. `time` is like 18:00, on the phone's own clock. */
export type When = { day: number; time: string };

const atFirst: When = { day: 0, time: "18:00" };
const inARow = 3;

export const dayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** Until someone turns it off. */
export const isReminderOn = () => readSetting("weekly-reminder") !== "off";

export function readWhen(): When {
  const [, day, time] =
    /^([0-6]) ((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(readSetting("weekly-reminder-when") ?? "") ?? [];
  return day && time ? { day: Number(day), time } : atFirst;
}
export const saveWhen = ({ day, time }: When) =>
  saveSetting("weekly-reminder-when", `${day} ${time}`);

/** "6:00 pm" for 18:00. */
export function clockName(time: string) {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "am" : "pm"}`;
}
export const whenName = ({ day, time }: When) => `${dayNames[day]}, ${clockName(time)}`;

/** For whoever uses this phone next. */
export function forgetReminder() {
  for (const name of [
    "weekly-reminder",
    "weekly-reminder-when",
    "weekly-reminder-since",
  ] as const) {
    forgetSetting(name);
  }
}

/** When a visit was last saved, on any phone and whatever day it was for. Undefined in an empty diary. */
export function lastSaved() {
  const [row] = db.getAllSync<{ visits: number; at: number | null }>(
    "SELECT count(*) AS visits, max(unixepoch(created_at)) * 1000 AS at FROM visits",
  );
  return row && row.visits > 0 ? (row.at ?? 0) : undefined;
}

/**
 * The reminders still to come: the first three after `since` with nothing saved in the seven days before
 * them. Which three they are depends on the last visit, so asking again later never gives new ones.
 */
export function nextReminders(
  { when, saved, since }: { when: When; saved: number; since: number },
  now = Date.now(),
) {
  const [hours = 0, minutes = 0] = when.time.split(":").map(Number);
  const start = new Date(Math.max(saved, since));
  const untilDay = (when.day - start.getDay() + 7) % 7;
  /** By the calendar, because a week in which the clocks change isn't 168 hours. */
  const inWeeks = (weeks: number) =>
    new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + untilDay + weeks * 7,
      hours,
      minutes,
    );
  // The one on the day itself may be over, and the one after that too close to the visit.
  return Array.from({ length: inARow + 2 }, (_, week) => week)
    .filter((week) => inWeeks(week).getTime() > since && inWeeks(week - 1).getTime() >= saved)
    .slice(0, inARow)
    .map(inWeeks)
    .filter((at) => at.getTime() > now);
}
