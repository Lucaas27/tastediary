import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { readAccount } from "./account";
import { type Invited, readInvited, refreshInvited, watchInvited } from "./invitations";
import { mayNotify } from "./notices";
import { addAlerts, setPhoneAlerts } from "./phone-alerts";
import { type Entry, readEntries, samePlace } from "./places";
import { isRecord } from "./records";
import { readSetting, saveSetting } from "./settings";
import { alertWords } from "./surprise-words";
import {
  type Planned,
  placeOf,
  readPlanned,
  refreshPlannedIfNeeded,
  startOf,
  type SurprisePlace,
  watchPlanned,
} from "./surprises";
import { withOtherIds } from "./uk-places";
import { daysAfter, ukMoment } from "./uk-time";

// Alerts about surprise dinners. This phone sets them for itself, so our server hears nothing of them.
// They are on unless someone turns them off in Settings or in the iPhone. None may name the place.

type Alert = { id: string; at: number; title: string; body: string; data: Tapped };
/** What a tap needs to know. */
type Tapped = { surprise: string; as: "guest" | "planner"; toScore?: boolean };

const prefix = "surprise ";

export const areAlertsOn = () => readSetting("surprise-alerts") !== "off";

type Dinner = { on: string; at: string; place?: SurprisePlace };
/** Whether a visit there is in the diary since. Without the place, nobody can tell. */
export function isScored({ on, place }: Dinner, entries: Entry[]) {
  const since = entries.filter(({ visit }) => visit.visitedOn >= on);
  if (!place || since.length === 0) return false;
  const dinner = withOtherIds(placeOf(place));
  return since.some(({ place: other }) => samePlace(dinner, other));
}

/** At 11.00 the morning after. */
const after = (dinner: Dinner, entries: Entry[], data: Tapped): Alert[] => {
  const at = ukMoment(daysAfter(dinner.on, 1), "11:00");
  return isScored(dinner, entries)
    ? []
    : [
        {
          id: `${prefix}${data.surprise} after`,
          at,
          ...alertWords.after(dinner, at),
          data: { ...data, toScore: true },
        },
      ];
};

/** Everything still to come, the soonest first. `phone-alerts.ts` says which of them there is room for. */
export function alertsFor(
  { invited, planned }: { invited: Invited[]; planned: Planned[] },
  entries: Entry[],
  now = Date.now(),
): Alert[] {
  const forGuest = invited.flatMap(({ id, invitation }) => {
    const data: Tapped = { surprise: id, as: "guest" };
    return [
      ...invitation.clues.flatMap((clue, index) => {
        if (!("opensAt" in clue)) return [];
        const at = Date.parse(clue.opensAt);
        return [
          { id: `${prefix}${id} clue ${index}`, at, ...alertWords.clue(invitation.on, at), data },
        ];
      }),
      { id: `${prefix}${id} lid`, at: Date.parse(invitation.startsAt), ...alertWords.lid, data },
      ...after(invitation, entries, data),
    ];
  });
  const forPlanner = planned.flatMap((one) =>
    after(one, entries, { surprise: one.id, as: "planner" }),
  );
  return [...forGuest, ...forPlanner].filter(({ at }) => at > now).sort((a, b) => a.at - b.at);
}

const wanted = () =>
  areAlertsOn() ? alertsFor({ invited: readInvited(), planned: readPlanned() }, readEntries()) : [];

addAlerts(prefix, () =>
  wanted().map(({ id, at, title, body, data }) => ({
    id,
    at,
    content: { title, body, data },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
  })),
);

/**
 * Makes this phone's alerts fit what it knows now. With `ask`, the iPhone asks whether they may show,
 * if it never has.
 */
export async function setAlerts(ask = false) {
  if (ask && wanted().length > 0)
    await mayNotify(true).catch((error: unknown) => console.error(error));
  await setPhoneAlerts();
}

// Whatever changes them, such as a new time, a deleted dinner or signing out.
watchPlanned(() => void setAlerts());
watchInvited(() => void setAlerts());

export function turnAlerts(on: boolean) {
  saveSetting("surprise-alerts", on ? "on" : "off");
  return setAlerts(on);
}

/** Asks how each surprise is now, and corrects the alerts. */
async function refresh() {
  await Promise.all([refreshInvited(), readAccount() && refreshPlannedIfNeeded()]);
  await setAlerts();
}

const isTapped = (data: unknown): data is Tapped =>
  isRecord(data) && typeof data.surprise === "string";

/** Keeps the alerts right each time the app is opened, and opens what one is about. */
export function useSurpriseAlerts() {
  const router = useRouter();
  const tapped = Notifications.useLastNotificationResponse();

  useEffect(() => {
    void refresh();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => back.remove();
  }, []);

  useEffect(() => {
    const data: unknown = tapped?.notification.request.content.data;
    if (!isTapped(data)) return;
    // Otherwise the next start would open it again.
    Notifications.clearLastNotificationResponse();
    const { surprise, as, toScore } = data;
    if (as === "planner") router.push({ pathname: "/log", params: { surprise } });
    else {
      router.push({
        pathname: "/surprise",
        params: { id: surprise, ...(toScore && { score: "yes" }) },
      });
    }
  }, [tapped, router]);
}

/** The visit that a dinner becomes: where it was, when, and who with. */
export function dinnerToLog(id: string) {
  const invitation = readInvited().find((one) => one.id === id)?.invitation;
  const mine = readPlanned().find((one) => one.id === id);
  const dinner = invitation ?? mine;
  if (!dinner?.place || startsIn(dinner) > 0) return undefined;
  const person = (invitation ? invitation.from : mine?.guest)?.trim();
  return {
    place: placeOf(dinner.place),
    day: dinner.on,
    people: person ? [person] : [],
  };
}
const startsIn = (dinner: Dinner) => startOf(dinner) - Date.now();
