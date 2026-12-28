import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { isAllowed, mayNotify, whenAllowed } from "./notices";
import { readEntries, watchPlaces } from "./places";
import { isRecapOn, nextRecap, recapOf, recapWords } from "./recap";
import { isRecord } from "./records";
import { saveSetting } from "./settings";

// Sets the notification about a month that is over. No code of ours runs when it arrives, so whether the
// month deserves one is worked out again after every change to the diary.

/**
 * An iPhone keeps 64 alerts for each app. Surprise dinners take up to 60 and the weekly reminder 3, so there
 * may only ever be one of these.
 */
const prefix = "monthly recap ";
const recapIn = (data: unknown) =>
  isRecord(data) && typeof data.recap === "string" ? data.recap : undefined;

async function set() {
  const entries = readEntries();
  const next = isRecapOn() && (await isAllowed()) ? nextRecap(entries) : undefined;
  const recap = next && recapOf(entries, next.month);
  const identifier = `${prefix}${next?.month}`;
  const were = await Notifications.getAllScheduledNotificationsAsync();
  for (const one of were) {
    if (one.identifier.startsWith(prefix) && one.identifier !== identifier) {
      await Notifications.cancelScheduledNotificationAsync(one.identifier);
    }
  }
  if (!recap) return;
  await Notifications.scheduleNotificationAsync({
    // One with the same name takes its place, because its words may have changed.
    identifier,
    content: { ...recapWords(recap), data: { recap: next.month } },
    // What the phone's clock says and not a moment, so that it is still right in another time zone.
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
      repeats: false,
      year: next.at.getFullYear(),
      month: next.at.getMonth() + 1,
      day: next.at.getDate(),
      hour: next.at.getHours(),
      minute: 0,
    },
  });
}

let last = Promise.resolve();
/** One at a time, so that an older run can't put back what a newer one took away. */
export function setRecap() {
  last = last.then(set).catch((error: unknown) => console.error(error));
  return last;
}

// A visit that is saved, changed or deleted, here or on another phone, or signing out.
watchPlaces(() => void setRecap());
whenAllowed(() => void setRecap());

/** Turning it on is a reason for the iPhone to ask, if it never has. */
export async function turnRecap(on: boolean) {
  saveSetting("monthly-recap", on ? "on" : "off");
  if (on) await mayNotify(true);
  await setRecap();
}

/**
 * Keeps the notification right each time the app is opened, and says which month someone tapped, if they
 * did. Clear that once it is answered.
 */
export function useRecapAlert() {
  const tapped = Notifications.useLastNotificationResponse();
  const [seen, setSeen] = useState<typeof tapped>();
  const [month, setMonth] = useState<string>();
  const tappedMonth = recapIn(tapped?.notification.request.content.data);
  // Kept apart, because it is cleared below before the page can open.
  if (tapped !== seen) {
    setSeen(tapped);
    if (tappedMonth) setMonth(tappedMonth);
  }

  useEffect(() => {
    void setRecap();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void setRecap();
    });
    return () => back.remove();
  }, []);

  useEffect(() => {
    // Otherwise the next start would open it again.
    if (tappedMonth) Notifications.clearLastNotificationResponse();
  }, [tappedMonth]);

  return [month, setMonth] as const;
}
