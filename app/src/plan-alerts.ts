import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { mayNotify } from "./notices";
import { addAlerts, setPhoneAlerts } from "./phone-alerts";
import { planAlertWords } from "./plan-words";
import { findPlan, isDone, type Plan, readPlans, refreshSeenPlans, watchPlans } from "./plans";
import { type Entry, readEntries } from "./places";
import { isRecord } from "./records";
import { readSetting, saveSetting } from "./settings";
import { daysAfter, ukMoment } from "./uk-time";

// One alert for each planned visit, at 11.00 the morning after. This phone sets them for itself, so our
// server hears nothing of them. They are on unless someone turns them off in Settings or in the iPhone.

const prefix = "plan ";

export const arePlanAlertsOn = () => readSetting("plan-alerts") !== "off";

export const planAlertsFor = (plans: Plan[], entries: Entry[], now = Date.now()) =>
  plans
    .filter((plan) => !isDone(plan, entries))
    .map((plan) => ({
      id: `${prefix}${plan.id}`,
      at: ukMoment(daysAfter(plan.on, 1), "11:00"),
      ...planAlertWords(plan),
      data: { plan: plan.id },
    }))
    .filter(({ at }) => at > now);

const wanted = () => (arePlanAlertsOn() ? planAlertsFor(readPlans(), readEntries()) : []);

addAlerts(prefix, () =>
  wanted().map(({ id, at, title, body, data }) => ({
    id,
    at,
    content: { title, body, data },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
  })),
);

/** With `ask`, the iPhone asks whether they may show, if it never has and there is one to show. */
export async function setPlanAlerts(ask = false) {
  if (ask && wanted().length > 0) {
    await mayNotify(true).catch((error: unknown) => console.error(error));
  }
  await setPhoneAlerts();
}
watchPlans(() => void setPhoneAlerts());

export function turnPlanAlerts(on: boolean) {
  saveSetting("plan-alerts", on ? "on" : "off");
  return setPlanAlerts(on);
}

/** Keeps the alerts right each time the app is opened, and opens the form when one is tapped. */
export function usePlanAlerts() {
  const router = useRouter();
  const tapped = Notifications.useLastNotificationResponse();

  useEffect(() => {
    const refresh = () => void refreshSeenPlans().then(() => setPhoneAlerts());
    refresh();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => back.remove();
  }, []);

  useEffect(() => {
    const data: unknown = tapped?.notification.request.content.data;
    if (!isRecord(data) || typeof data.plan !== "string") return;
    // Otherwise the next start would open it again.
    Notifications.clearLastNotificationResponse();
    const plan = findPlan(data.plan);
    // It may have been logged or taken away since.
    if (plan && !isDone(plan, readEntries())) {
      router.push({ pathname: "/log", params: { plan: plan.id } });
    }
  }, [tapped, router]);
}
