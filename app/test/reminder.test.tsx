import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import * as ImagePicker from "expo-image-picker";
import * as Notifications from "expo-notifications";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { readAccount, signIn } from "../src/account";
import { db } from "../src/db";
import { forgetDraft, saveDraft } from "../src/draft";
import type { Invited } from "../src/invitations";
import { deleteVisit, reloadPlaces, saveVisit } from "../src/places";
import { forgetReminder, nextReminders, readWhen, whenName } from "../src/reminder";
import { turnRecap } from "../src/recap-alerts";
import { changeWhen, setReminders, turnReminder } from "../src/reminder-alerts";
import { forgetSetting, readSetting, saveSetting } from "../src/settings";
import { alertsFor } from "../src/surprise-alerts";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const scheduled = new Map<string, Notifications.NotificationRequestInput>();
const permission = (granted: boolean, canAskAgain: boolean) =>
  ({ granted, canAskAgain }) as Notifications.NotificationPermissionsStatus;
const allow = (granted: boolean, canAskAgain = false) =>
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue(permission(granted, canAskAgain));
const answerTo = (granted: boolean) =>
  jest.mocked(Notifications.requestPermissionsAsync).mockImplementation(async () => {
    allow(granted);
    return permission(granted, false);
  });
const asks = () => jest.mocked(Notifications.requestPermissionsAsync).mock.calls.length;
const tap = () =>
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue({
    notification: {
      request: { identifier: "weekly reminder x", content: { data: { reminder: "weekly" } } },
    },
  } as unknown as Notifications.NotificationResponse);

let requests: string[];

const two = (value: number) => String(value).padStart(2, "0");
/** The day and time on the phone's clock of each reminder that is set. */
const set = () =>
  [...scheduled.values()]
    .map(({ trigger }) => {
      const at = trigger as Notifications.CalendarTriggerInput;
      expect(at).toMatchObject({ type: "calendar", repeats: false });
      // A zone would tie it to where the phone was.
      expect(at.timezone).toBeUndefined();
      return `${at.year}-${two(at.month!)}-${two(at.day!)} ${two(at.hour!)}:${two(at.minute!)}`;
    })
    .sort();

const on = (day: string, time = "12:00") => new Date(`${day}T${time}:00`);
const setClock = (day: string, time?: string) => jest.setSystemTime(on(day, time));
/** Saves a visit now. The database has a clock of its own, so it is told. */
function save(visitedOn?: string) {
  const id = saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 8, visitedOn });
  db.runSync("UPDATE visits SET created_at = datetime(?, 'unixepoch') WHERE id = ?", [
    Date.now() / 1000,
    id,
  ]);
  return id;
}

beforeEach(async () => {
  jest.useFakeTimers();
  // A Wednesday.
  setClock("2027-01-06");
  scheduled.clear();
  jest.clearAllMocks();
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
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (request) => {
    scheduled.set(request.identifier!, request);
    return request.identifier!;
  });
  requests = [];
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    requests.push(`${options?.method ?? "GET"} ${path}`);
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    const profile = { id: "sam", name: "Sam", photo: null, signIns: [] };
    if (path === "/sign-in") return Response.json({ key: "key", profile });
    if (path === "/sign-out" || path === "/me/device") return new Response(null, { status: 204 });
    throw new Error("no signal");
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  forgetReminder();
  forgetSetting("monthly-recap");
  forgetDraft();
  reloadPlaces();
  await setReminders();
});
afterEach(async () => {
  if (readAccount()) await act(signOutAndClear);
  jest.restoreAllMocks();
});

describe("when it comes", () => {
  it("is on Sundays at 6 pm until someone chooses, three times and no more", async () => {
    expect(whenName(readWhen())).toBe("Sunday, 6:00 pm");
    save();
    await setReminders();
    // Not this Sunday: the visit was in the seven days before.
    expect(set()).toEqual(["2027-01-17 18:00", "2027-01-24 18:00", "2027-01-31 18:00"]);
    expect([...scheduled.values()][0]?.content).toMatchObject({
      title: "Eat anywhere good this week?",
      body: "Pick a photo, and it fills in the day and finds places nearby.",
    });
  });

  it("starts again after each visit that is saved, whatever day the visit was", async () => {
    save();
    await setReminders();
    setClock("2027-01-20");
    save("2026-11-02");
    await setReminders();
    expect(set()).toEqual(["2027-01-31 18:00", "2027-02-07 18:00", "2027-02-14 18:00"]);
  });

  it("stops after three until the next visit, however often the app is opened", async () => {
    save();
    await setReminders();
    setClock("2027-01-25");
    await setReminders();
    expect(set()).toContain("2027-01-31 18:00");
    expect(set()).not.toContain("2027-02-07 18:00");
    scheduled.clear();
    setClock("2027-03-01");
    await setReminders();
    expect(set()).toEqual([]);
    save();
    await setReminders();
    expect(set()).toEqual(["2027-03-14 18:00", "2027-03-21 18:00", "2027-03-28 18:00"]);
  });

  it("goes back to the visit before when the last one is deleted", async () => {
    save();
    setClock("2027-01-13");
    const id = save();
    await setReminders();
    expect(set()[0]).toBe("2027-01-24 18:00");
    deleteVisit(id);
    await setReminders();
    expect(set()).toEqual(["2027-01-17 18:00", "2027-01-24 18:00", "2027-01-31 18:00"]);
  });

  it("isn't set for an empty diary", async () => {
    await setReminders();
    expect(set()).toEqual([]);
    const id = save();
    await setReminders();
    expect(set()).toHaveLength(3);
    deleteVisit(id);
    await setReminders();
    expect(set()).toEqual([]);
  });

  it("starts from now for a diary that is older than the reminder", async () => {
    const id = save();
    db.runSync("UPDATE visits SET created_at = '2026-03-01 12:00:00' WHERE id = ?", [id]);
    forgetReminder();
    await setReminders();
    expect(set()).toEqual(["2027-01-10 18:00", "2027-01-17 18:00", "2027-01-24 18:00"]);
    setClock("2027-01-12");
    await setReminders();
    expect(set()).not.toContain("2027-01-31 18:00");
  });

  it("counts only the weeks since the iPhone allowed it", async () => {
    allow(false);
    save();
    await setReminders();
    expect(set()).toEqual([]);
    setClock("2027-04-07");
    allow(true);
    await setReminders();
    expect(set()).toEqual(["2027-04-11 18:00", "2027-04-18 18:00", "2027-04-25 18:00"]);
  });

  it("is at the same time on the phone's clock before and after the clocks change", () => {
    const when = { day: 0, time: "18:00" };
    // In the UK they change on 28 March 2027 and 31 October 2027.
    for (const saved of [on("2027-03-16"), on("2027-10-19")]) {
      const days = nextReminders({ when, saved: saved.getTime(), since: 0 }, saved.getTime());
      expect(days.map((at) => [at.getDay(), at.getHours(), at.getMinutes()])).toEqual([
        [0, 18, 0],
        [0, 18, 0],
        [0, 18, 0],
      ]);
    }
  });

  it("counts seven whole days, to the minute", () => {
    const when = { day: 0, time: "18:00" };
    const first = (day: string, time: string) => {
      const saved = on(day, time).getTime();
      return nextReminders({ when, saved, since: 0 }, saved)[0];
    };
    expect(first("2027-01-10", "18:00")).toEqual(on("2027-01-17", "18:00"));
    expect(first("2027-01-10", "18:01")).toEqual(on("2027-01-24", "18:00"));
  });
});

describe("the choices", () => {
  it("moves to another day and time, and leaves nothing at the old one", async () => {
    save();
    await setReminders();
    await changeWhen({ day: 5, time: "12:30" });
    expect(whenName(readWhen())).toBe("Friday, 12:30 pm");
    expect(set()).toEqual(["2027-01-15 12:30", "2027-01-22 12:30", "2027-01-29 12:30"]);
  });

  it("comes at a newly chosen time also when it had stopped", async () => {
    save();
    await setReminders();
    setClock("2027-03-03");
    await changeWhen({ day: 1, time: "19:00" });
    expect(set()).toEqual(["2027-03-08 19:00", "2027-03-15 19:00", "2027-03-22 19:00"]);
  });

  it("turns off and on", async () => {
    save();
    await setReminders();
    await turnReminder(false);
    expect(set()).toEqual([]);
    await setReminders();
    expect(set()).toEqual([]);
    await turnReminder(true);
    expect(set()).toHaveLength(3);
  });

  it.each(["nonsense", "9 18:00", "2 25:00", "2 18:61"])(
    "goes back to Sunday at 6 pm when what it kept is damaged: %s",
    (damaged) => {
      saveSetting("weekly-reminder-when", damaged);
      expect(readWhen()).toEqual({ day: 0, time: "18:00" });
    },
  );

  it("leaves nothing for the next person after signing out", async () => {
    save();
    await changeWhen({ day: 5, time: "12:30" });
    expect(set()).toHaveLength(3);
    await act(signOutAndClear);
    await setReminders();
    expect(set()).toEqual([]);
    expect(whenName(readWhen())).toBe("Sunday, 6:00 pm");
    for (const name of [
      "weekly-reminder",
      "weekly-reminder-when",
      "weekly-reminder-since",
    ] as const) {
      expect(readSetting(name)).toBeUndefined();
    }
  });
});

it("fits beside as many surprise dinners as there can be, and leaves them alone", async () => {
  const invited = Array.from({ length: 40 }, (_, index) => ({
    id: `s${index}`,
    invitation: { on: "2027-02-01", clues: [], startsAt: "2027-02-01T19:30:00Z" },
  })) as unknown as Invited[];
  const dinners = alertsFor({ invited, planned: [] }, []);
  for (const { id } of dinners) scheduled.set(id, { identifier: id } as never);
  save();
  await setReminders();
  expect(scheduled.size).toBe(dinners.length + 3);
  // An iPhone drops the rest without a word.
  expect(scheduled.size).toBeLessThanOrEqual(64);
  await turnReminder(false);
  expect([...scheduled.keys()]).toEqual(dinners.map(({ id }) => id));
});

const open = (initialUrl = "/") => renderRouter("./src/app", { initialUrl });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
/** Longer than it takes for a sheet to close and the iPhone to ask. */
const aWhile = () => act(() => jest.advanceTimersByTimeAsync(900));
const question = "Eat anywhere good this week?";
/** A visit that only needs saving, as if it was being written when the app closed. */
const writeVisit = () =>
  saveDraft({
    start: {},
    choice: { step: "found", place: { name: "Test Café", kind: "Coffee" } },
    placeName: "Test Café",
    visit: {
      score: 8,
      dishes: [],
      price: "",
      visitedOn: "2027-01-06",
      people: [],
      note: "",
      ticked: [],
      photos: [],
    },
  });

describe("when the iPhone asks", () => {
  beforeEach(() => allow(false, true));

  it("is once the card about the first visit is closed, also without an account, and never at the start", async () => {
    answerTo(true);
    save();
    await open();
    await aWhile();
    await screen.unmount();
    expect(asks()).toBe(0);
    writeVisit();
    await open("/log");
    await press("Save visit");
    expect(await screen.findByText("Visit 2 in your diary")).toBeOnTheScreen();
    await aWhile();
    expect(asks()).toBe(0);
    await press("Done");
    await aWhile();
    expect(screen.queryByText("Visit 2 in your diary")).toBeNull();
    await waitFor(() => expect(asks()).toBe(1));
    await waitFor(() => expect(set()).toHaveLength(3));
    expect(requests).not.toContain("PUT /me/device");
  });

  it("isn't for someone who turned the reminder and their month off", async () => {
    await turnReminder(false);
    await turnRecap(false);
    writeVisit();
    await open("/log");
    await press("Save visit");
    await press("Done");
    await aWhile();
    expect(asks()).toBe(0);
  });

  it("lets the server know of the phone too, for someone with an account", async () => {
    answerTo(true);
    await act(async () => void (await signIn("apple")));
    writeVisit();
    await open("/log");
    await press("Save visit");
    await press("Done");
    await aWhile();
    await waitFor(() => expect(requests).toContain("PUT /me/device"));
  });
});

describe("a tap on it", () => {
  it("asks the question, and Nothing this week closes it", async () => {
    save();
    tap();
    await open();
    expect(await screen.findByText(question)).toBeOnTheScreen();
    expect(
      screen.getByText("Your photos can say which day it was, and which places are near."),
    ).toBeOnTheScreen();
    await press("Nothing this week");
    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(screen.queryByText(question)).toBeNull();
    await aWhile();
    expect(screen).toHavePathname("/");
  });

  it("leads to the ordinary form without a photo", async () => {
    tap();
    await open();
    await press("Log without a photo");
    await waitFor(() => expect(screen).toHavePathname("/log"));
    await aWhile();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    await press("Close");
    await waitFor(() => expect(screen).toHavePathname("/"));
  });

  it("opens the photo library, and starts the form from what was chosen", async () => {
    const { File, Paths } = jest.requireMock("expo-file-system");
    const file = new File(Paths.cache, "ImagePicker", "reminder.heic");
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockImplementationOnce(async () => {
      file.write("lunch");
      const exif = { DateTimeOriginal: "2027:01:05 13:00:00" };
      return { canceled: false, assets: [{ uri: file.uri, width: 4, height: 3, exif }] };
    });
    tap();
    await open();
    await press("Choose photos");
    await waitFor(() => expect(screen).toHavePathname("/log"));
    await aWhile();
    expect(await screen.findByLabelText("Photo 1")).toBeOnTheScreen();
    expect(screen.getByText("Tuesday 5 January")).toBeOnTheScreen();
    expect(screen.getByText("Day from your photos")).toBeOnTheScreen();
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
  });

  it("waits until someone has answered about a visit they were writing", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    writeVisit();
    tap();
    await open();
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(question)).toBeNull();
    await act(async () =>
      alert.mock.lastCall?.[2]?.find(({ text }) => text === "Discard")?.onPress?.(),
    );
    expect(await screen.findByText(question)).toBeOnTheScreen();
  });

  it("says nothing to someone who is logging a visit already", async () => {
    tap();
    await open("/log");
    await aWhile();
    expect(screen.queryByText(question)).toBeNull();
    await press("Close");
    await aWhile();
    expect(screen).toHavePathname("/");
    expect(screen.queryByText(question)).toBeNull();
  });
});

describe("in Settings", () => {
  const theSwitch = () => screen.findByRole("switch", { name: "Weekly reminder" });

  it("is on without an account, and can move to another day and time", async () => {
    save();
    await open("/notifications");
    expect(await theSwitch()).toHaveProp("value", true);
    await press("When, Sunday, 6:00 pm");
    expect(await screen.findByText("When to remind you")).toBeOnTheScreen();
    await press("Day, Sunday");
    await press("Friday");
    await press("Time, 6:00 pm");
    await press("Around 7pm");
    await fireEvent.press((await screen.findAllByRole("button", { name: "Done" }))[0]!);
    await press("Done");
    expect(await button("When, Friday, 7:00 pm")).toBeOnTheScreen();
    expect(screen.queryByText("When to remind you")).toBeNull();
    await waitFor(() =>
      expect(set()).toEqual(["2027-01-15 19:00", "2027-01-22 19:00", "2027-01-29 19:00"]),
    );
    expect(requests.filter((one) => one.includes("device"))).toEqual([]);
  });

  it("turns off without a word to the server, and hides when", async () => {
    await act(async () => void (await signIn("apple")));
    save();
    await open("/notifications");
    await waitFor(() => expect(set()).toHaveLength(3));
    requests = [];
    await fireEvent(await theSwitch(), "valueChange", false);
    await waitFor(() => expect(set()).toEqual([]));
    expect(screen.queryByRole("button", { name: /^When/ })).toBeNull();
    expect(requests.filter((one) => /^(PUT|DELETE)/.test(one))).toEqual([]);
  });

  it("says once, without an account, that the iPhone keeps them off", async () => {
    allow(false);
    await open("/notifications");
    expect(await screen.findAllByText(/off for TasteDiary in your iPhone/)).toHaveLength(1);
    await fireEvent(await theSwitch(), "valueChange", false);
    const theMonth = await screen.findByRole("switch", { name: "Your month" });
    await fireEvent(theMonth, "valueChange", false);
    await waitFor(() => expect(screen.queryByText(/off for TasteDiary/)).toBeNull());
  });
});
