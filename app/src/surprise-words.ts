import { capital, dayName, toDate } from "./places";
import type { Invitation } from "./invitations";
import type { Planned } from "./surprises";
import { daysBetween, timeName, ukClock, ukToday } from "./uk-time";

// What surprise dinners say outside their own screens: in the diary, in the message with the link and in
// alerts. None of it may name the place, because the guest may see any of it.

export const surpriseTitle = "Plan a surprise";
export const discoverLine = "Surprise someone with dinner";

/** "today", "tomorrow", "Saturday", or "Saturday 13 February" when it is a week away or more. */
export function dayWords(day: string, now = Date.now()) {
  const days = daysBetween(ukToday(now), day);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return toDate(day).toLocaleDateString("en-GB", {
    weekday: "long",
    ...(days > 0 && days < 7 ? {} : { day: "numeric", month: "long" }),
  });
}
/** The same after "on", which only a day with a name takes. */
const onDay = (day: string, now?: number) => {
  const words = dayWords(day, now);
  return /^to/.test(words) ? words : `on ${words}`;
};

/** "Sat 13 Feb". The time goes on a line of its own. */
export const whenWords = ({ on, at }: { on: string; at: string }) => ({
  day: dayName(on, "short").replace(",", ""),
  time: timeName(at),
});

/** Goes with the link, in an app that shows it to the guest. */
export const messageFor = (guest: string, link: string) =>
  `${guest}, dinner is a secret. Here’s your invitation: ${link}`;

/** In the diary, for whoever planned it. */
export function plannedLine({ guest, on, guesses }: Planned, now?: number) {
  const guess = guesses.at(-1)?.text;
  return `Surprise for ${guest} ${onDay(on, now)}. ${
    guess ? `${guest} guessed: ${guess}` : "No guesses yet"
  }`;
}

/** In the diary, for the guest. */
export function invitedLine({ from, on, at, startsAt }: Invitation, now = Date.now()) {
  if (now < Date.parse(startsAt)) {
    return `${from || "Someone"} has a surprise dinner for you ${onDay(on, now)}`;
  }
  if (ukToday(now) === on) return "The lid is off. See where you’re going";
  return morningAfter({ on, at }, now);
}

/** Asked the next day, and later in other words. */
function morningAfter({ on, at }: { on: string; at: string }, now: number) {
  if (daysBetween(on, ukToday(now)) !== 1) return "How was your surprise dinner?";
  // Not every one is in the evening.
  return at < "17:00" ? "How was yesterday’s surprise?" : "How was last night’s surprise?";
}

export const alertWords = {
  clue: (day: string, at: number) => ({
    title: "A new clue is open",
    body: `Where do you think you’re going ${onDay(day, at)}?`,
  }),
  lid: { title: "The lid is off", body: "Open your invitation to see where you’re going." },
  after: (dinner: { on: string; at: string }, at: number) => ({
    title: morningAfter(dinner, at),
    body: "Add your score.",
  }),
};

/** "Opens tomorrow", "Opens Thursday", or "Opens today at 9am". */
export function opensWords(opensAt: string, now = Date.now()) {
  const { day, time } = ukClock(Date.parse(opensAt));
  return day === ukToday(now)
    ? `Opens today at ${timeName(time)}`
    : capital(`opens ${dayWords(day, now)}`);
}
