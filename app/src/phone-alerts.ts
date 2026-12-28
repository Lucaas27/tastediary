import * as Notifications from "expo-notifications";
import { isAllowed } from "./notices";

// Every alert that this phone sets for itself: about surprise dinners and planned visits, the weekly
// reminder and the month. An iPhone keeps 64 for each app and drops the rest without a word, so they are
// set together, from one place, and the soonest win. The others get their turn as soon as there is room,
// because all of them are worked out again each time the app is opened and whenever something changes.

export const room = 64;

export type PhoneAlert = {
  /** Starts with the prefix of its kind. */
  id: string;
  at: number;
  content: Notifications.NotificationContentInput;
  trigger: Notifications.SchedulableNotificationTriggerInput;
  /** One with this name is right already, so it isn't set again. */
  stays?: boolean;
};

type Kind = { prefix: string; read: () => PhoneAlert[] | Promise<PhoneAlert[]> };
const kinds: Kind[] = [];

/** Adds a kind of alert. `read` gives all that it wants now, however many. */
export const addAlerts = (prefix: string, read: Kind["read"]) => kinds.push({ prefix, read });

export const soonest = <T extends { at: number }>(all: T[], most = room) =>
  [...all].sort((a, b) => a.at - b.at).slice(0, Math.max(0, most));

/** Undefined for a kind that couldn't be worked out. What is set of it then stays as it is. */
async function wantedOf({ prefix, read }: Kind) {
  try {
    return { prefix, alerts: await read() };
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

async function setAll() {
  const found = (await Promise.all(kinds.map(wantedOf))).filter((kind) => kind !== undefined);
  const were = (await Notifications.getAllScheduledNotificationsAsync()).map(
    ({ identifier }) => identifier,
  );
  const isOurs = (id: string) => found.some(({ prefix }) => id.startsWith(prefix));
  const others = were.filter((id) => !isOurs(id)).length;
  const next = (await isAllowed())
    ? soonest(
        found.flatMap(({ alerts }) => alerts),
        room - others,
      )
    : [];
  // First what goes, such as one for a time that changed, so that there is room for the rest.
  for (const id of were) {
    if (isOurs(id) && !next.some((one) => one.id === id)) {
      await Notifications.cancelScheduledNotificationAsync(id);
    }
  }
  for (const { id, content, trigger, stays } of next) {
    if (stays && were.includes(id)) continue;
    // One with the same name takes its place.
    await Notifications.scheduleNotificationAsync({ identifier: id, content, trigger });
  }
}

let last = Promise.resolve();
let waiting: Promise<void> | undefined;
/**
 * Makes the alerts fit what the phone knows now. One run at a time, so that an older one can't put back
 * what a newer one took away, and one that hasn't begun serves everyone who asks meanwhile.
 */
export function setPhoneAlerts() {
  waiting ??= last = last
    .then(() => {
      waiting = undefined;
      return setAll();
    })
    .catch((error: unknown) => console.error(error));
  return waiting;
}

/** A day and time on the phone's own clock. */
export const onTheClock = (at: Date): Notifications.CalendarTriggerInput => ({
  type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
  repeats: false,
  year: at.getFullYear(),
  month: at.getMonth() + 1,
  day: at.getDate(),
  hour: at.getHours(),
  minute: at.getMinutes(),
});
