import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { askNow, isAllowed, mayNotify, whenAllowed } from "./notices";
import { today, watchPlaces } from "./places";
import { isRecapOn } from "./recap";
import { isRecord } from "./records";
import { isReminderOn, lastSaved, nextReminders, readWhen, saveWhen, type When } from "./reminder";
import { forgetSetting, readSetting, saveSetting } from "./settings";

// Sets the weekly reminder on this phone. No code of ours runs when one arrives, so only the next three are
// ever set, and they are worked out again whenever something changes them.

export const question = "Eat anywhere good this week?";

/** An iPhone keeps 64 alerts for each app. Surprise dinners take up to 60: see `surprise-alerts.ts`. */
const prefix = "weekly reminder ";
const isReminder = (data: unknown) => isRecord(data) && data.reminder === "weekly";

/** The moment it counts from. Weeks when no reminder could arrive must not use up the three. */
function countedFrom(isStarting: boolean) {
  const kept = Number(readSetting("weekly-reminder-since"));
  const now = Date.now();
  if (!isStarting && kept > 0 && kept <= now) return kept;
  saveSetting("weekly-reminder-since", String(now));
  return now;
}

async function set(isStarting: boolean) {
  const mayShow = await isAllowed();
  const saved = lastSaved();
  const isWanted = mayShow && saved !== undefined && isReminderOn();
  if (!isWanted) forgetSetting("weekly-reminder-since");
  const all = isWanted
    ? nextReminders({
        when: readWhen(),
        // A clock that was ahead must not put them off.
        saved: Math.min(saved, Date.now()),
        since: countedFrom(isStarting),
      })
    : [];
  const next = new Map(
    all.map((at) => [`${prefix}${today(at)} ${at.toTimeString().slice(0, 5)}`, at]),
  );
  const were = await Notifications.getAllScheduledNotificationsAsync();
  for (const { identifier } of were) {
    if (!identifier.startsWith(prefix)) continue;
    // One that is right already stays.
    if (!next.delete(identifier)) {
      await Notifications.cancelScheduledNotificationAsync(identifier);
    }
  }
  for (const [identifier, at] of next) {
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: question,
        body: "Pick a photo, and it fills in the day and finds places nearby.",
        data: { reminder: "weekly" },
      },
      // What the phone's clock says and not a moment, so that it is still right in another time zone.
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
        repeats: false,
        year: at.getFullYear(),
        month: at.getMonth() + 1,
        day: at.getDate(),
        hour: at.getHours(),
        minute: at.getMinutes(),
      },
    });
  }
}

let last = Promise.resolve();
/**
 * Makes the reminders fit the diary and what someone chose. With `isStarting`, the three start again. One
 * at a time, so that an older run can't put back what a newer one took away.
 */
export function setReminders(isStarting = false) {
  last = last.then(() => set(isStarting)).catch((error: unknown) => console.error(error));
  return last;
}

// A visit that is saved or deleted, here or on another phone, or signing out.
watchPlaces(() => void setReminders());
whenAllowed(() => void setReminders());

/** Turning it on is a reason for the iPhone to ask, if it never has. */
export async function turnReminder(on: boolean) {
  saveSetting("weekly-reminder", on ? "on" : "off");
  if (on) await mayNotify(true);
  await setReminders(on);
}

/** Whoever picks a time expects it to come then, also when it had stopped. */
export function changeWhen(when: When) {
  saveWhen(when);
  return setReminders(true);
}

/**
 * They saved a visit, so from now on there is something to remind them of, or a month to look back on. See
 * docs/adr/2026-12-28-notifications-start-on.md.
 */
export async function askAfterSaving() {
  if (isReminderOn() || isRecapOn()) await askNow();
}

/**
 * Keeps the reminders right each time the app is opened, and says whether someone tapped one. Set that back
 * once it is answered.
 */
export function useReminder() {
  const tapped = Notifications.useLastNotificationResponse();
  const [seen, setSeen] = useState<typeof tapped>();
  const [isTapped, setIsTapped] = useState(false);
  // Kept apart, because it is cleared below long before the question can come up.
  if (tapped !== seen) {
    setSeen(tapped);
    if (isReminder(tapped?.notification.request.content.data)) setIsTapped(true);
  }

  useEffect(() => {
    void setReminders();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void setReminders();
    });
    return () => back.remove();
  }, []);

  useEffect(() => {
    if (!isReminder(tapped?.notification.request.content.data)) return;
    // Otherwise the next start would open it again.
    Notifications.clearLastNotificationResponse();
  }, [tapped]);

  return [isTapped, setIsTapped] as const;
}
