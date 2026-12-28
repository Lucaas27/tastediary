import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AccountProblem, call, readAccount, useProfile, whenAccountChanges } from "./account";
import { entryKey } from "./list-places";
import { refreshLists } from "./lists";
import { refreshMeals } from "./meals";
import { isRecord } from "./records";
import { forgetSetting, readSetting, saveSetting } from "./settings";

// Notifications. This phone keeps which ones it wants, and tells the server where Apple can find it.
// The server decides who hears about what.

export type Wanted = {
  invitations: boolean;
  comments: boolean;
  reactions: boolean;
  meals: boolean;
};
const wantsAny = (wanted: Wanted) => Object.values(wanted).includes(true);

const all: Wanted = { invitations: true, comments: true, reactions: true, meals: true };

/** Everything, until someone chooses. */
export function readWanted(): Wanted {
  const kept = readSetting("notices");
  if (kept === undefined) return all;
  const saved = parse(kept);
  const before = {
    invitations: saved.invitations === true,
    comments: saved.comments === true,
    reactions: saved.reactions === true,
  };
  // Whoever chose before there were meals gets those too, unless they wanted nothing.
  const meals = saved.meals ?? Object.values(before).includes(true);
  return { ...before, meals: meals === true };
}

/** Nothing for one that is damaged. It may have held a no, so all are off then and can be chosen again. */
function parse(saved: string): Record<string, unknown> {
  try {
    const wanted: unknown = JSON.parse(saved);
    return isRecord(wanted) ? wanted : {};
  } catch {
    return {};
  }
}

const whenTheySayYes = new Set<() => void>();
/** Hears of a yes to the iPhone's question, whatever the reason to ask was. */
export const whenAllowed = (listener: () => void) => whenTheySayYes.add(listener);

/** Asks the first time only. After a no, only the iPhone's settings can change it. */
export async function mayNotify(ask: boolean) {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (granted || !ask || !canAskAgain) return granted;
  const answer = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  if (answer.granted) for (const listener of whenTheySayYes) listener();
  return answer.granted;
}

/** Whether the iPhone lets the app show notifications. */
export const isAllowed = () => mayNotify(false);
export type Allowed = "yes" | "no" | "not asked";
/** What they said to the iPhone's question, which it asks only once, or chose in its settings since. */
export async function readAllowed(): Promise<Allowed> {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  return granted ? "yes" : canAskAgain ? "not asked" : "no";
}
export const saidNo = async () => (await readAllowed()) === "no";

/** What the server last heard since the app opened, and from whom. */
let told: string | undefined;
const news = (wanted: Wanted) => JSON.stringify([readAccount()?.key, wanted]);

/** Only once the iPhone allows them. The privacy page promises that we have no code for this phone before. */
async function tellServer(wanted: Wanted) {
  const { data } = await Notifications.getDevicePushTokenAsync();
  const now = news(wanted);
  await call("PUT", "/me/device", { token: String(data).toLowerCase(), ...wanted });
  told = now;
}

/** Keeps what this phone wants. With `ask`, the iPhone asks whether they may show, if it never has. */
export async function saveWanted(wanted: Wanted, ask: boolean) {
  const me = readAccount()?.key;
  if (await mayNotify(ask && wantsAny(wanted))) await tellServer(wanted);
  // The server may still have a code from before they were turned off in the iPhone's settings.
  else if (!wantsAny(wanted)) await call("DELETE", "/me/device");
  // Whoever signed out meanwhile must not leave this for the next person.
  if (me && readAccount()?.key === me) saveSetting("notices", JSON.stringify(wanted));
}

/** Apple can give a phone another address at any time, so the server hears it each time we open. */
async function refreshDevice() {
  const wanted = readWanted();
  if (!readAccount() || !wantsAny(wanted) || !(await isAllowed())) return;
  await tellServer(wanted);
}

let last = Promise.resolve();
/** One at a time, so that the second knows what the first told. */
function inTurn(work: () => Promise<void>) {
  const next = last.then(work);
  last = next.catch(() => undefined);
  return next;
}
/** For when the iPhone may allow them since. */
export const tellIfNew = () =>
  inTurn(async () => {
    if (told !== news(readWanted())) await refreshDevice();
  });

/**
 * The iPhone asks whether they may show, if it never has and this person wants any. Only for when there is
 * a reason: see docs/adr/2026-12-28-notifications-start-on.md.
 */
export async function askToNotify() {
  if (readAccount() && wantsAny(readWanted())) await askNow();
}
/** The same, for a reason that doesn't need an account. */
export async function askNow() {
  if (await mayNotify(true)) await tellIfNew();
}

let isSignedIn = readAccount() !== undefined;
whenAccountChanges(() => {
  const wasSignedIn = isSignedIn;
  isSignedIn = readAccount() !== undefined;
  if (isSignedIn || !wasSignedIn) return;
  // The server may not hear that they left, so Apple must stop too.
  forgetSetting("notices");
  told = undefined;
  Notifications.unregisterForNotificationsAsync().catch(quietly);
  Notifications.dismissAllNotificationsAsync().catch(quietly);
});

/** Nobody waits for these, so only what is wrong in the app itself is worth a word. */
export function quietly(error: unknown) {
  if (!(error instanceof AccountProblem)) console.error(error);
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Opens what a notification is about when someone taps it. */
export function useNotices() {
  const router = useRouter();
  const me = useProfile()?.id;
  const tapped = Notifications.useLastNotificationResponse();

  useEffect(() => {
    inTurn(refreshDevice).catch(quietly);
    const arrived = Notifications.addNotificationReceivedListener(() => {
      if (!readAccount()) return;
      refreshLists().catch(quietly);
      refreshMeals().catch(quietly);
    });
    return () => arrived.remove();
  }, []);

  useEffect(() => {
    if (!tapped) return;
    // Otherwise the next start would open it again.
    Notifications.clearLastNotificationResponse();
    const about: unknown = tapped.notification.request.content.data;
    if (!me || !isRecord(about)) return;
    if (about.kind === "meals") {
      const { person, visit } = about;
      if (typeof person === "string" && typeof visit === "string")
        router.push({ pathname: "/meal/[person]/[visit]", params: { person, visit } });
      return;
    }
    if (typeof about.list !== "string") return;
    if (about.kind === "invitations") {
      router.navigate("/lists");
    } else if (typeof about.person === "string" && typeof about.entry === "string") {
      const visit = entryKey({ personId: about.person, id: about.entry });
      const params = { id: about.list, key: visit, about: visit };
      router.push(
        about.isPublic === true
          ? { pathname: "/public/[id]/place/[key]", params }
          : { pathname: "/list/[id]/place/[key]", params },
      );
    }
  }, [tapped, me, router]);
}
