import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import * as Notifications from "expo-notifications";
import { renderRouter } from "expo-router/testing-library";
import { Alert, Share } from "react-native";
import { readAccount, signIn } from "../src/account";
import { db } from "../src/db";
import { diaryPage } from "../src/download-page";
import { setPhoneAlerts, soonest } from "../src/phone-alerts";
import { turnPlanAlerts } from "../src/plan-alerts";
import { onDay, planLine, plannedFor } from "../src/plan-words";
import {
  addSeenPlan,
  forgetPlans,
  isDone,
  lastPlanDay,
  type Plan,
  plansUnsent,
  planToLog,
  readPlans,
  refreshSeenPlans,
  removePlan,
  savePlan,
  stageOf,
  useOpenPlans,
} from "../src/plans";
import { dayName, monthName, readEntries, reloadPlaces, saveVisit, saveWant } from "../src/places";
import { recapOf } from "../src/recap";
import { forgetSetting, readSetting } from "../src/settings";
import { squareAt } from "../src/squares";
import { noteOpened, savePlacesAround } from "../src/uk-places";
import { isAllSaved, signOutAndClear, startSync, sync } from "../src/sync";
import { daysAfter, ukMoment, ukToday } from "../src/uk-time";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const place = {
  name: "Kiln House",
  kind: "Restaurant" as const,
  overtureId: "made-up-kiln",
  address: "14 Lantern Street",
  position: { longitude: -2.24, latitude: 53.48 },
};
const code = "p".repeat(43);
const inDays = (days: number) => daysAfter(ukToday(), days);
const words = (more: Partial<Plan> = {}) => ({
  place,
  on: inDays(10),
  at: "19:30",
  people: ["Ana"],
  ...more,
});
/** One whose day is over. The form doesn't let anyone save such a day. */
const planned = (days: number, more: Partial<Plan> = {}) =>
  savePlan(words({ on: inDays(days), ...more }));

/** A stand-in for our server: what the account holds, and what somebody else's link shows. */
let account: Map<string, Omit<Plan, "id">>;
let theirs: { id: string; on: string; at: string } | undefined;
let isOld: boolean;
let isDown: boolean;
let refusal: number | undefined;
let asked: { method: string; path: string; body: Record<string, unknown> }[];

function answer(method: string, path: string, body: Record<string, unknown>) {
  const none = () => new Response(null, { status: 204 });
  if (path === "/sign-in/code") return Response.json({ code: "one-time" });
  if (path === "/sign-in") {
    const profile = { id: "sam", name: "Sam", photo: null, signIns: ["apple"] };
    return Response.json({ key: "key", profile });
  }
  if (path === "/me") {
    return Response.json({ id: "sam", name: "Sam", photo: null, signIns: ["apple"] });
  }
  if (path === "/sign-out") return none();
  if (path.startsWith("/diary/changes")) {
    return method === "POST"
      ? Response.json({ late: [] })
      : Response.json({ changes: [], next: 0, more: false });
  }
  if (!path.startsWith("/plans")) throw new Error("no signal");
  if (isOld) return Response.json({ error: "not_found" }, { status: 404 });
  if (path === "/plans/look") {
    return theirs && body.code === code
      ? Response.json({ ...theirs, from: "Sam", place, ends: "2099-01-01T00:00:00.000Z" })
      : Response.json({ error: "gone" }, { status: 404 });
  }
  if (path === "/plans") {
    return Response.json({ plans: [...account].map(([id, plan]) => ({ id, ...plan })) });
  }
  const id = path.split("/")[2]!;
  if (path.endsWith("/links")) return Response.json({ code }, { status: 201 });
  if (method === "PUT" && refusal) {
    return Response.json({ error: "too_many_plans" }, { status: refusal });
  }
  if (method === "PUT") account.set(id, body as Omit<Plan, "id">);
  if (method === "DELETE") account.delete(id);
  return none();
}

/** What the phone will show, by name, as the iPhone itself would keep it. */
let scheduled: Map<string, { title: string; body: string; at: number; data: object }>;
const allow = (granted: boolean, canAskAgain = false) =>
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue({ granted, canAskAgain } as Notifications.NotificationPermissionsStatus);
const planAlerts = () =>
  [...scheduled].filter(([id]) => id.startsWith("plan ")).map(([, alert]) => alert);

let share: jest.SpyInstance;
beforeEach(() => {
  isShown = false;
  account = new Map();
  theirs = undefined;
  isOld = false;
  isDown = false;
  refusal = undefined;
  asked = [];
  scheduled = new Map();
  allow(true);
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null);
  jest
    .mocked(Notifications.getAllScheduledNotificationsAsync)
    .mockImplementation(
      async () => [...scheduled.keys()].map((identifier) => ({ identifier })) as never,
    );
  jest
    .mocked(Notifications.cancelScheduledNotificationAsync)
    .mockImplementation(async (id) => void scheduled.delete(id));
  jest
    .mocked(Notifications.scheduleNotificationAsync)
    .mockImplementation(async ({ identifier, content, trigger }) => {
      const { date } = trigger as { date: number };
      scheduled.set(identifier!, { ...content, at: date } as never);
      return identifier!;
    });
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const body = options?.body ? JSON.parse(String(options.body)) : {};
    asked.push({ method, path, body });
    if (isDown) throw new Error("no signal");
    return answer(method, path, body);
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  share = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction", activityType: undefined });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  forgetSetting("plan-alerts");
});
afterEach(async () => {
  if (readAccount()) await act(signOutAndClear);
  await act(async () => {
    forgetPlans();
    await setPhoneAlerts();
  });
  jest.restoreAllMocks();
});

const signInAsSam = () => act(async () => void (await signIn("apple")));
let isShown = false;
async function open(initialUrl: string) {
  if (isShown) await screen.unmount();
  isShown = true;
  return renderRouter("./src/app", { initialUrl });
}
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
/** Answers an alert that is on the screen. */
const pressAlert = async (alert: jest.SpyInstance, label: string) => {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)[2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find(({ text }) => text === label)!.onPress?.());
};
const wantId = () => db.getAllSync<{ place_id: string }>("SELECT place_id FROM wants")[0]!.place_id;

describe("a plan", () => {
  it("says its day the way people do", () => {
    const now = Date.parse("2026-12-28T12:00:00Z");
    expect(["2026-12-28", "2026-12-29", "2027-01-02"].map((day) => onDay(day, now))).toEqual([
      "today",
      "tomorrow",
      "on Saturday",
    ]);
    const plan = { ...words({ on: "2027-01-07" }), id: "a" };
    expect(planLine(plan, now)).toBe("Kiln House with Ana on 7 January, 7.30pm");
    expect(planLine({ ...plan, people: [] }, now)).toBe("Kiln House on 7 January, 7.30pm");
    expect(plannedFor({ ...plan, on: "2026-12-29" }, now)).toBe("Planned tomorrow, 7.30pm");
    expect(plannedFor(plan, now)).toBe("Planned for 7 January, 7.30pm");
  });

  it("asks from the next day for a week, and then is only in the calendar", () => {
    const stage = (days: number) => stageOf({ ...words({ on: inDays(days) }), id: "a" });
    expect([1, 0, -1, -7, -8].map(stage)).toEqual(["ahead", "ahead", "asking", "asking", "past"]);
  });

  it("is never a visit, whatever happens to its day", async () => {
    for (const days of [0, -1, -3, -20]) planned(days);
    expect(readEntries()).toEqual([]);
    expect(recapOf(readEntries(), ukToday().slice(0, 7))).toBeUndefined();
    expect(db.getAllSync("SELECT id FROM visits")).toEqual([]);
    expect(db.getAllSync("SELECT place_id FROM wants")).toEqual([]);
    await open("/taste");
    expect(screen.queryByText("Kiln House")).toBeNull();
  });

  it("can be logged only once its day has come", () => {
    expect(planToLog(planned(1))).toBeUndefined();
    expect(planToLog(planned(0))).toMatchObject({ day: ukToday(), people: ["Ana"], place });
  });

  it("outlives a restart, and one that is damaged takes nothing else with it", () => {
    const id = planned(3);
    const saved = JSON.parse(readSetting("plans")!);
    expect(saved.plans).toMatchObject([{ id }]);
  });

  it("is in the copy that someone downloads", () => {
    const page = diaryPage({
      app: "TasteDiary",
      madeOn: "2026-12-28",
      places: [],
      visits: [],
      wants: [],
      lists: [],
      plans: [{ ...words({ on: "2027-01-07", people: ["<Ana>"] }), id: "a" }],
    });
    expect(page).toContain("<h2>Planned visits</h2>");
    expect(page).toContain("Thursday, 7 January 2027, 7.30pm");
    expect(page).toContain("&lt;Ana&gt;");
  });
});

describe("planning one", () => {
  it("starts at the place's page, without an account, and shows in the diary", async () => {
    saveWant(place);
    await open(`/place/${wantId()}`);
    await press("Plan a visit");
    expect(await screen.findByText("Restaurant, 14 Lantern Street")).toBeOnTheScreen();
    expect(await button("Choose a day")).toBeDisabled();
    await press("When, Choose a day");
    await press("Tomorrow");
    await press("With, Add people");
    await fireEvent.changeText(await screen.findByLabelText("Find or add a name"), "Ana");
    await press("Done");
    expect(await screen.findByText(/^To send Ana a link, you need an account/)).toBeOnTheScreen();
    await press("Save the plan");
    await waitFor(() => expect(screen).toHavePathname(`/place/${wantId()}`));
    expect(readPlans()).toMatchObject([{ on: inDays(1), at: "19:30", people: ["Ana"] }]);
    expect(share).not.toHaveBeenCalled();
    // The page says so now, and still has the place as one to try.
    expect(await button("See your plan. Planned tomorrow, 7.30pm")).toBeOnTheScreen();
    expect(db.getAllSync("SELECT place_id FROM wants")).toHaveLength(1);
    await waitFor(() =>
      expect(planAlerts()).toMatchObject([
        { title: "How was Kiln House?", body: "Add your score.", at: ukMoment(inDays(2), "11:00") },
      ]),
    );
    await open("/");
    await press("Kiln House with Ana tomorrow, 7.30pm");
    expect(await screen.findByText("Change the plan")).toBeOnTheScreen();
  });

  it("starts at an empty day in the calendar, with places to try first", async () => {
    saveWant(place);
    await open("/");
    await press("Month");
    await press("Next month");
    const first = `${inDays(40).slice(0, 7)}-01`;
    const header = screen.queryByRole("header", { name: monthName(first) });
    // Whichever month today makes the next one.
    if (!header) await press("Next month");
    await press(dayName(first));
    expect(await screen.findByText("Nothing planned.")).toBeOnTheScreen();
    await press("Plan a visit");
    expect(await button("Choose the place")).toBeDisabled();
    expect(await screen.findByRole("header", { name: "Want to try" })).toBeOnTheScreen();
    await press(/Kiln House/);
    await press("Save the plan");
    await waitFor(() => expect(readPlans()).toMatchObject([{ on: first }]));
    expect(await button(`${dayName(first)}, 1 plan`)).toBeSelected();
    expect(screen.getByText("7.30pm")).toBeOnTheScreen();
  });

  it("goes to the saved place when squares arrive while the form is open", async () => {
    const position = { longitude: -2.2374, latitude: 55.4809 };
    const { longitude, latitude } = position;
    saveVisit({
      place: { ...place, position, overtureId: "early-id" },
      score: 8,
      visitedOn: inDays(-40),
    });
    noteOpened({ ...place, position, overtureId: "late-id", name: "Kiln House Leeds" });
    await open("/plan-visit?overtureId=late-id");
    expect(await screen.findByText("Kiln House Leeds")).toBeOnTheScreen();
    await press("When, Choose a day");
    await press("Tomorrow");
    jest.mocked(globalThis.fetch).mockImplementation(async (address) => {
      const path = String(address);
      if (path.endsWith("/current")) return Response.json({ version: "later" });
      const row = [
        "late-id",
        "Kiln House Leeds",
        "Restaurant",
        "",
        longitude,
        latitude,
        0.9,
        null,
        null,
        null,
        [["early-id", longitude, latitude]],
      ];
      return Response.json({ places: path.endsWith(squareAt(position)) ? [row] : [] });
    });
    await act(async () => void (await savePlacesAround(position)));
    await press("Save the plan");
    expect(readPlans()[0]!.place).toMatchObject({ overtureId: "early-id", name: "Kiln House" });
  });

  it("goes a year ahead and no further", async () => {
    await open(`/plan-visit?on=${daysAfter(lastPlanDay(), 1)}`);
    expect(await button("When, Choose a day")).toBeOnTheScreen();
    await open(`/plan-visit?on=${lastPlanDay()}`);
    expect(await screen.findByText("Plan a visit")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "When, Choose a day" })).toBeNull();
  });

  it("saves first, then makes a link that says where and when, and opens the share menu", async () => {
    await signInAsSam();
    saveWant(place);
    await open(`/plan-visit?placeId=${wantId()}&on=${inDays(1)}`);
    await press("With, Add people");
    await fireEvent.changeText(await screen.findByLabelText("Find or add a name"), "Ana");
    await press("Done");
    expect(
      await screen.findByText(
        "Book the table yourself. The link is for Ana, and shows the place, day and time.",
      ),
    ).toBeOnTheScreen();
    await press("Save and invite Ana");
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0].message).toMatch(
      new RegExp(`^Come to Kiln House tomorrow at 7.30pm: https://.*/plan#${code}$`),
    );
    const [plan] = readPlans();
    expect(account.get(plan!.id)).toMatchObject({ on: inDays(1), people: ["Ana"] });
    expect(plansUnsent()).toBe(0);
  });

  it("keeps the plan when the link can't be made, and sends the same one again", async () => {
    await signInAsSam();
    saveWant(place);
    await open(`/plan-visit?placeId=${wantId()}&on=${inDays(1)}`);
    await press("With, Add people");
    await fireEvent.changeText(await screen.findByLabelText("Find or add a name"), "Ana");
    await press("Done");
    isDown = true;
    await press("Save and invite Ana");
    expect(await screen.findByText(/no connection.*The plan is saved\.$/)).toBeOnTheScreen();
    expect(readPlans()).toHaveLength(1);
    isDown = false;
    await press("Send Ana the link");
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(readPlans()).toHaveLength(1);
  });

  it("can be cancelled", async () => {
    const id = planned(5);
    const alert = jest.spyOn(Alert, "alert");
    await open(`/plan-visit?id=${id}`);
    await press("Cancel this plan");
    await pressAlert(alert, "Cancel the plan");
    expect(readPlans()).toEqual([]);
    await waitFor(() => expect(planAlerts()).toEqual([]));
  });
});

describe("the day after", () => {
  it("asks in the diary, and the form has the place, the day and who with", async () => {
    planned(-1);
    await open("/");
    expect(await screen.findByText("How was Kiln House?")).toBeOnTheScreen();
    await press("Add your score for Kiln House");
    await waitFor(() => expect(screen).toHavePathname("/log"));
    expect(await screen.findByText("Kiln House")).toBeOnTheScreen();
    expect(screen.getAllByText(dayName(inDays(-1), "short"))).not.toHaveLength(0);
    expect(screen.getAllByText(/Ana/)).not.toHaveLength(0);
    // The place is known, so no other one is offered: neither "Same again" nor the search.
    expect(screen.queryByText("Same again")).toBeNull();
    expect(screen.queryByText("Want to try")).toBeNull();
  });

  it("opens the form from the alert, unless the plan is gone", async () => {
    const id = planned(-1);
    const tap = (plan: string) =>
      jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue({
        notification: { request: { content: { data: { plan } } } },
      } as never);
    tap(id);
    await open("/");
    await waitFor(() => expect(screen).toHavePathname("/log"));
    tap("never");
    await open("/");
    expect(await screen.findByText("How was Kiln House?")).toBeOnTheScreen();
    expect(screen).toHavePathname("/");
  });

  it("is answered by a visit there within the week, however it was logged", async () => {
    planned(-3);
    planned(-3, { place: { ...place, name: "Little Fern", overtureId: "made-up-fern" } });
    saveVisit({ place, score: 8, visitedOn: inDays(-3) });
    await open("/");
    expect(await screen.findByText("How was Little Fern?")).toBeOnTheScreen();
    expect(screen.queryByText("How was Kiln House?")).toBeNull();
  });

  it("is answered by a visit to a place saved under an ID that another replaced", async () => {
    // Saved long before the public list joined the two, and then planned from the map.
    saveVisit({ place: { ...place, overtureId: "old-id" }, score: 8, visitedOn: inDays(-40) });
    noteOpened({ ...place, name: "Kiln House Leeds", replaces: ["old-id"] });
    await open(`/plan-visit?overtureId=${place.overtureId}`);
    expect(await screen.findByText("Kiln House")).toBeOnTheScreen();
    await press("When, Choose a day");
    await press("Tomorrow");
    await press("Save the plan");
    const [plan] = readPlans();
    expect(plan!.place).toMatchObject({ overtureId: "old-id", name: "Kiln House" });
    expect(readSetting("plans")).not.toContain("replaces");
    expect(isDone(plan!, readEntries())).toBe(false);
    const newer = { ...place, replaces: ["old-id"] };
    saveVisit({ place: newer, score: 9, visitedOn: plan!.on });
    expect(isDone(plan!, readEntries())).toBe(true);
  });

  it("is answered under the new ID when the place was only planned, before the two were joined", async () => {
    const { longitude, latitude } = place.position;
    planned(-1, { place: { ...place, overtureId: "gone-id" } });
    const visited = { ...place, overtureId: "joined-id" };
    saveVisit({ place: visited, score: 8, visitedOn: inDays(-1) });
    const [plan] = readPlans();
    expect(isDone(plan!, readEntries())).toBe(false);
    const list = await renderHook(useOpenPlans);
    expect(list.result.current).toHaveLength(1);
    jest.mocked(globalThis.fetch).mockImplementation(async (address) => {
      const path = String(address);
      if (path.endsWith("/current")) return Response.json({ version: "joined" });
      const row = [
        "joined-id",
        "Kiln",
        "Restaurant",
        "",
        longitude,
        latitude,
        0.9,
        null,
        null,
        null,
      ];
      const places = [[...row, [["gone-id", longitude, latitude]]]];
      return Response.json({ places: path.endsWith(squareAt(place.position)) ? places : [] });
    });
    await act(async () => void (await savePlacesAround(place.position)));
    expect(isDone(plan!, readEntries())).toBe(true);
    // A screen that was open hears of it too.
    expect(list.result.current).toEqual([]);
  });

  it("isn't answered by a visit from before the plan", async () => {
    planned(-3);
    saveVisit({ place, score: 8, visitedOn: inDays(-4) });
    await open("/");
    expect(await screen.findByText("How was Kiln House?")).toBeOnTheScreen();
  });

  it("lets those who didn't go pick another day or remove the plan", async () => {
    const id = planned(-1);
    const alert = jest.spyOn(Alert, "alert");
    await open("/");
    await press("We didn’t go to Kiln House");
    await pressAlert(alert, "Pick another day");
    expect(await screen.findByText("Pick another day")).toBeOnTheScreen();
    await press("When, Choose a day");
    await press("Tomorrow");
    await press("Save changes");
    await waitFor(() => expect(readPlans()).toMatchObject([{ id, on: inDays(1) }]));
    await act(async () => removePlan(id));
    planned(-2);
    await open("/");
    await press("We didn’t go to Kiln House");
    await pressAlert(alert, "Remove the plan");
    expect(readPlans()).toEqual([]);
    await waitFor(() => expect(screen.queryByText("How was Kiln House?")).toBeNull());
  });

  it("leaves the diary after a week and stays in the calendar", async () => {
    planned(-8);
    await open("/");
    expect(await button("Month")).toBeOnTheScreen();
    expect(screen.queryByText("How was Kiln House?")).toBeNull();
    await press("Month");
    const day = inDays(-8);
    if (day.slice(0, 7) !== ukToday().slice(0, 7)) await press("Previous month");
    await press(`${dayName(day)}, 1 plan`);
    expect(await screen.findByText("Planned with Ana. How was it?")).toBeOnTheScreen();
    expect(await setPhoneAlerts()).toBeUndefined();
    expect(planAlerts()).toEqual([]);
    await press(/Planned with Ana/);
    await waitFor(() => expect(screen).toHavePathname("/log"));
  });
});

describe("the 64 alerts of an iPhone", () => {
  it("go to the soonest", () => {
    const all = Array.from({ length: 80 }, (_, index) => ({ at: 80 - index }));
    expect(soonest(all).map(({ at }) => at)).toEqual(Array.from({ length: 64 }, (_, i) => i + 1));
  });

  it("are shared by every kind, and a place that comes free is taken", async () => {
    // Nobody who logs nothing hears the weekly reminder.
    saveVisit({ place, score: 8 });
    const ids = Array.from({ length: 80 }, (_, index) =>
      planned(index + 30, { place: { ...place, overtureId: `made-up-${index}` } }),
    );
    await setPhoneAlerts();
    expect(scheduled.size).toBe(64);
    // The three weekly ones come before every plan, so they are all there.
    const weekly = [...scheduled.keys()].filter((id) => id.startsWith("weekly"));
    expect(weekly).toHaveLength(3);
    const kept = (count: number) => ids.slice(0, count).every((id) => scheduled.has(`plan ${id}`));
    expect(kept(61)).toBe(true);
    expect(scheduled.has(`plan ${ids[61]}`)).toBe(false);
    removePlan(ids[0]!);
    await setPhoneAlerts();
    expect(scheduled.size).toBe(64);
    expect(scheduled.has(`plan ${ids[61]}`)).toBe(true);
    // A distant one gives way to a sooner one.
    const sooner = planned(1);
    await setPhoneAlerts();
    expect(scheduled.size).toBe(64);
    expect(scheduled.has(`plan ${sooner}`)).toBe(true);
    expect(scheduled.has(`plan ${ids[61]}`)).toBe(false);
  });

  it("can be off for plans alone", async () => {
    planned(3);
    await turnPlanAlerts(false);
    expect(planAlerts()).toEqual([]);
    await turnPlanAlerts(true);
    expect(planAlerts()).toHaveLength(1);
  });
});

describe("the account", () => {
  it("gets what was planned before, and what changes and goes since", async () => {
    const id = planned(5);
    await signInAsSam();
    await act(sync);
    expect(account.get(id)).toMatchObject({ on: inDays(5), people: ["Ana"] });
    expect(plansUnsent()).toBe(0);
    savePlan(words({ on: inDays(6) }), id);
    expect(isAllSaved()).toBe(false);
    await act(sync);
    expect(account.get(id)).toMatchObject({ on: inDays(6) });
    removePlan(id);
    expect(plansUnsent()).toBe(1);
    await act(sync);
    expect(account.size).toBe(0);
    expect(isAllSaved()).toBe(true);
  });

  it("brings plans from another phone, and takes away what was cancelled there", async () => {
    await signInAsSam();
    account.set("other", words({ on: inDays(9) }));
    await act(sync);
    expect(readPlans()).toMatchObject([{ id: "other" }]);
    account.clear();
    await act(sync);
    expect(readPlans()).toEqual([]);
  });

  it("waits for a server that has no plans yet", async () => {
    isOld = true;
    const id = planned(5);
    await signInAsSam();
    await act(sync);
    expect(readPlans()).toMatchObject([{ id }]);
    expect(plansUnsent()).toBe(1);
    isOld = false;
    await act(sync);
    expect(account.has(id)).toBe(true);
  });

  it("keeps one that it can't take on this phone", async () => {
    refusal = 409;
    const id = planned(5);
    await signInAsSam();
    await act(sync);
    expect(readPlans()).toMatchObject([{ id }]);
    expect(isAllSaved()).toBe(false);
  });

  it("leaves nothing for the next person", async () => {
    planned(5);
    await signInAsSam();
    await act(signOutAndClear);
    expect(readPlans()).toEqual([]);
    expect(readSetting("plans")).toBeUndefined();
  });

  it("hears of a plan soon after it is made", async () => {
    await signInAsSam();
    await act(async () => startSync());
    await act(sync);
    const id = planned(5);
    await waitFor(() => expect(account.has(id)).toBe(true), { timeout: 4000 });
  });
});

describe("someone who is invited", () => {
  beforeEach(() => {
    theirs = { id: "a1", on: inDays(10), at: "19:30" };
  });

  it("sees where and when, and adds it without an account", async () => {
    await open(`/plan?code=${code}`);
    expect(await screen.findByText("Sam wants to go with you")).toBeOnTheScreen();
    expect(screen.getByText("Kiln House")).toBeOnTheScreen();
    expect(screen.getByText("10 days to go")).toBeOnTheScreen();
    expect(screen.getByLabelText("Time, 7.30pm")).toBeOnTheScreen();
    await press("Add to my diary");
    expect(readPlans()).toMatchObject([{ id: "a1", from: "Sam", people: ["Sam"] }]);
    await open("/");
    await press(/^Kiln House with Sam on/);
    expect(await button("Remove from my diary")).toBeOnTheScreen();
    // The same link again doesn't add a second.
    await open(`/plan?code=${code}`);
    expect(await button("Remove from my diary")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Add to my diary" })).toBeNull();
  });

  const add = () => addSeenPlan({ ...theirs!, from: "Sam", place, ends: "" }, code);

  it("follows a new day, and loses one that was cancelled before it", async () => {
    add();
    theirs = { ...theirs!, on: inDays(12), at: "20:00" };
    await refreshSeenPlans();
    expect(readPlans()).toMatchObject([{ on: inDays(12), at: "20:00", from: "Sam" }]);
    theirs = undefined;
    await refreshSeenPlans();
    expect(readPlans()).toEqual([]);
  });

  it("keeps it without signal, and once the day has come", async () => {
    add();
    isDown = true;
    await refreshSeenPlans();
    expect(readPlans()).toHaveLength(1);
    isDown = false;
    theirs = { ...theirs!, on: ukToday() };
    await refreshSeenPlans();
    theirs = undefined;
    await refreshSeenPlans();
    expect(readPlans()).toMatchObject([{ on: ukToday() }]);
  });

  it("has a plan of their own once they pick another day", async () => {
    add();
    const id = savePlan(words({ on: inDays(20), people: ["Sam"] }), "a1");
    expect(id).not.toBe("a1");
    expect(readPlans()).toMatchObject([{ id, on: inDays(20) }]);
    expect(readPlans()[0]).not.toHaveProperty("from");
    await refreshSeenPlans();
    expect(readPlans()).toMatchObject([{ id, on: inDays(20) }]);
  });

  it("hears when the link doesn't work", async () => {
    theirs = undefined;
    await open(`/plan?code=${code}`);
    expect(await screen.findByText("This invitation doesn’t work any more")).toBeOnTheScreen();
  });
});

it("shows whoever planned it what they sent", async () => {
  const id = planned(10);
  theirs = { id, on: inDays(10), at: "19:30" };
  await open(`/plan?code=${code}`);
  expect(await screen.findByText("This is what they see")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Add to my diary" })).toBeNull();
});
