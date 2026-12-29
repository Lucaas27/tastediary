import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { Share } from "react-native";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { readAccount } from "../src/account";
import { db } from "../src/db";
import { forgetDraft } from "../src/draft";
import type { Invited } from "../src/invitations";
import { deleteVisit, type NewVisit, readEntries, reloadPlaces, saveVisit } from "../src/places";
import { lastRecap, newPlacesLine, nextRecap, recapCounts, recapName, recapOf } from "../src/recap";
import { setRecap, turnRecap } from "../src/recap-alerts";
import { forgetReminder } from "../src/reminder";
import { setReminders } from "../src/reminder-alerts";
import { forgetSetting, readSetting } from "../src/settings";
import { alertsFor } from "../src/surprise-alerts";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const scheduled = new Map<string, Notifications.NotificationRequestInput>();
const allow = (granted: boolean) =>
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue({ granted, canAskAgain: false } as never);
const tap = (month: string) =>
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue({
    notification: { request: { identifier: "x", content: { data: { recap: month } } } },
  } as unknown as Notifications.NotificationResponse);
const setClock = (at: string) => jest.setSystemTime(new Date(at));

const photo = (text: string) => {
  const file = new File(Paths.cache, `${text}.jpg`);
  void file.write(text);
  return file.uri;
};
const log = (name: string, visitedOn: string, score = 7, more: Partial<NewVisit> = {}) =>
  saveVisit({
    place: { name, kind: "Restaurant", overtureId: `made-up ${name}` },
    score,
    visitedOn,
    ...more,
  });
const loved = (dish: string) => ({
  dishes: [dish],
  dishRatings: [{ dish, rating: "loved" as const }],
});
/** Seven visits and four new places, with one place from the month before. */
function logDecember() {
  log("Corner Cup", "2026-11-30", 8);
  log("Corner Cup", "2026-12-02", 7, { people: ["Sam"], photos: [photo("cup")] });
  log("Little Fern", "2026-12-05", 8.4, { people: ["Sam"], photos: [photo("fern")] });
  log("Kiln House", "2026-12-12", 9.2, {
    ...loved("Tonkotsu ramen"),
    people: ["Sam", "Priya"],
    note: "Birthday secret",
    pricePence: 4321,
    photos: [photo("kiln"), photo("kiln two")],
  });
  log("Loaf Room", "2026-12-15", 6);
  log("Pine Bar", "2026-12-20", 5);
  log("Corner Cup", "2026-12-21", 7);
  log("Corner Cup", "2026-12-22", 7);
}

beforeEach(async () => {
  jest.useFakeTimers();
  setClock("2027-01-01T12:00:00");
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
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  forgetReminder();
  forgetSetting("monthly-recap");
  forgetDraft();
  reloadPlaces();
  await setReminders();
  await setRecap();
});
afterEach(() => jest.restoreAllMocks());

describe("what it says about a month", () => {
  it("leads with the best visit, and has what was loved, new and with whom", () => {
    logDecember();
    const recap = recapOf(readEntries(), "2026-12")!;
    expect(recap.best).toMatchObject({ place: { name: "Kiln House" }, visit: { score: 9.2 } });
    expect(recapCounts(recap)).toBe("7 visits, 4 new places");
    expect(recap.loved).toBe("Tonkotsu ramen");
    expect(newPlacesLine(recap)).toBe("Kiln House, Little Fern and 2 more");
    expect(recap.mostWith).toEqual({ name: "Sam", visits: 3 });
    expect(recap.photos).toHaveLength(4);
    expect(recap.photos.slice(0, 2)).toEqual(recap.best.visit.photos);
  });

  it("takes the loved dish from the best visit, unless another was had more often", () => {
    const dish = () => recapOf(readEntries(), "2026-12")!.loved;
    log("Kiln House", "2026-12-01", 9, loved("Ramen"));
    log("Corner Cup", "2026-12-02", 7, loved("Mocha"));
    log("Loaf Room", "2026-12-03", 8, loved("Bun"));
    expect(dish()).toBe("Ramen");
    log("Corner Cup", "2026-12-04", 7, loved("Mocha"));
    expect(dish()).toBe("Mocha");
  });

  it("leaves out what isn't true", () => {
    log("Corner Cup", "2026-11-01");
    log("Corner Cup", "2026-12-01", 7, {
      dishes: ["Tea"],
      dishRatings: [{ dish: "Tea", rating: "ok" }],
      people: ["Sam"],
    });
    log("Corner Cup", "2026-12-02", 7, { people: ["Priya"] });
    log("Corner Cup", "2026-12-03");
    const recap = recapOf(readEntries(), "2026-12")!;
    expect(recap).toMatchObject({ newPlaces: [], loved: undefined, mostWith: undefined });
    expect(recapCounts(recap)).toBe("3 visits");
  });

  it("names up to three new places before it counts the rest", () => {
    for (const [index, name] of ["A", "B", "C"].entries()) log(name, `2026-12-0${index + 1}`);
    const line = () => newPlacesLine(recapOf(readEntries(), "2026-12")!);
    expect(line()).toBe("C, B and A");
    log("D", "2026-12-09", 9);
    expect(line()).toBe("D, C and 2 more");
  });

  it("is the latest month that is over and had three visits", () => {
    const last = (day: string) => lastRecap(readEntries(), [], day)?.month;
    for (const day of ["01", "02", "03"]) log("Corner Cup", `2026-10-${day}`);
    for (const day of ["01", "02"]) log("Corner Cup", `2026-11-${day}`);
    for (const day of ["01", "02", "03"]) log("Corner Cup", `2026-12-${day}`);
    expect(last("2026-12-31")).toBe("2026-10");
    expect(last("2027-01-01")).toBe("2026-12");
    expect(last("2026-10-31")).toBeUndefined();
  });

  it("names the year only once the same month has come round again", () => {
    expect(recapName("2026-12", "2027-01-01")).toBe("December");
    expect(recapName("2026-12", "2027-11-30")).toBe("December");
    expect(recapName("2026-12", "2027-12-01")).toBe("December 2026");
    expect(recapName("2026-12", "2029-02-01")).toBe("December 2026");
  });
});

describe("the notification", () => {
  const only = () => {
    expect(scheduled.size).toBe(1);
    return [...scheduled.values()][0]!;
  };
  /** Without the weekly reminder's. */
  const settle = async () => {
    await setReminders();
    await setRecap();
    for (const id of scheduled.keys()) if (id.startsWith("weekly")) scheduled.delete(id);
  };

  it("comes on the 1st at 11 am on the phone's clock, after three visits and not two", async () => {
    setClock("2026-12-20T12:00:00");
    log("Kiln House", "2026-12-01");
    log("Kiln House", "2026-12-02");
    await settle();
    expect(scheduled.size).toBe(0);
    const id = log("Kiln House", "2026-12-03", 9, loved("Ramen"));
    await settle();
    expect(only()).toMatchObject({
      content: {
        title: "Your December is ready",
        body: "Your best plate, and the dishes you loved.",
        data: { recap: "2026-12" },
      },
      trigger: { type: "calendar", repeats: false, year: 2027, month: 1, day: 1, hour: 11 },
    });
    expect(only().trigger).not.toHaveProperty("timezone");
    deleteVisit(id);
    await settle();
    expect(scheduled.size).toBe(0);
  });

  it("promises loved dishes and new places only when there are any", async () => {
    setClock("2026-12-20T12:00:00");
    for (const day of ["01", "02", "03"]) log("Kiln House", `2026-12-${day}`);
    await settle();
    expect(only().content.body).toBe("Your best plate, and what was new to you.");
    log("Kiln House", "2026-11-01");
    await settle();
    expect(only().content.body).toBe("See your best plate of the month.");
  });

  it("is about last month until 11 am on the 1st, and then about this one", () => {
    logDecember();
    for (const day of ["01", "01", "01"]) log("Kiln House", `2027-01-${day}`);
    const next = (at: string) => nextRecap(readEntries(), new Date(at))?.month;
    expect(next("2027-01-01T10:59:00")).toBe("2026-12");
    expect(next("2027-01-01T11:00:00")).toBe("2027-01");
    expect(next("2027-02-01T11:00:00")).toBeUndefined();
  });

  it("isn't set while it is off, or while the iPhone keeps it off", async () => {
    setClock("2026-12-28T12:00:00");
    logDecember();
    await settle();
    expect(scheduled.size).toBe(1);
    await turnRecap(false);
    expect(scheduled.size).toBe(0);
    await turnRecap(true);
    expect(scheduled.size).toBe(1);
    allow(false);
    await settle();
    expect(scheduled.size).toBe(0);
  });

  it("fits in the 64 beside every surprise dinner and the weekly reminder", async () => {
    setClock("2026-12-28T12:00:00");
    const invited = Array.from({ length: 40 }, (_, index) => ({
      id: `s${index}`,
      invitation: { on: "2027-02-01", clues: [], startsAt: "2027-02-01T19:30:00Z" },
    })) as unknown as Invited[];
    for (const { id } of alertsFor({ invited, planned: [] }, [])) {
      scheduled.set(id, { identifier: id } as never);
    }
    logDecember();
    await setReminders();
    await setRecap();
    expect(scheduled.size).toBe(64);
  });

  it("leaves nothing for the next person after signing out", async () => {
    setClock("2026-12-28T12:00:00");
    logDecember();
    await turnRecap(true);
    await act(signOutAndClear);
    await settle();
    expect(scheduled.size).toBe(0);
    expect(readSetting("monthly-recap")).toBeUndefined();
  });
});

const open = (initialUrl = "/") => renderRouter("./src/app", { initialUrl });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));

describe("in the app", () => {
  it("is at the top of Taste and opens from there, and never on the diary", async () => {
    logDecember();
    await open();
    expect(await screen.findAllByText("Kiln House")).not.toHaveLength(0);
    expect(screen.queryByText("Your December")).toBeNull();
    await screen.unmount();
    await open("/taste");
    await press("Your December, 7 visits, 4 new places");
    await waitFor(() => expect(screen).toHavePathname("/month"));
    expect(await screen.findByText("Kiln House was your best")).toBeOnTheScreen();
    expect(screen.getByLabelText("A dish you loved, Tonkotsu ramen")).toBeOnTheScreen();
    expect(
      screen.getByLabelText("New to you, Kiln House, Little Fern and 2 more"),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText("Most often with, Sam, 3 visits")).toBeOnTheScreen();
  });

  it("is there before Taste has its five visits, and not after a quiet month", async () => {
    log("Kiln House", "2026-12-01");
    log("Kiln House", "2026-12-02");
    await open("/taste");
    expect(await screen.findByText("Three more visits to go")).toBeOnTheScreen();
    expect(screen.queryByText("Your December")).toBeNull();
    await act(async () => void log("Kiln House", "2026-12-03"));
    expect(await button("Your December, 3 visits, 1 new place")).toBeOnTheScreen();
  });

  it("opens from a tap on the notification, and Back goes to the diary", async () => {
    logDecember();
    tap("2026-12");
    await open();
    expect(await screen.findByText("Kiln House was your best")).toBeOnTheScreen();
    await press("Back");
    await waitFor(() => expect(screen).toHavePathname("/"));
  });

  it("opens nothing from a tap once the visits are gone, and Taste from an old link", async () => {
    tap("2026-12");
    await open();
    await act(() => jest.advanceTimersByTimeAsync(3000));
    expect(screen).toHavePathname("/");
    await screen.unmount();
    jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null);
    await open("/month?month=2026-12");
    await waitFor(() => expect(screen).toHavePathname("/taste"));
  });

  it("has its own switch in Settings, without an account", async () => {
    expect(readAccount()).toBeUndefined();
    await open("/notifications");
    const find = () => screen.findByRole("switch", { name: "Your month" });
    expect(await find()).toHaveProp("value", true);
    await fireEvent(await find(), "valueChange", false);
    expect(await find()).toHaveProp("value", false);
    expect(readSetting("monthly-recap")).toBe("off");
    // The weekly reminder is a choice of its own.
    expect(await screen.findByRole("switch", { name: "Weekly reminder" })).toHaveProp(
      "value",
      true,
    );
  });
});

describe("the picture to share", () => {
  const poster = () => screen.findByRole("image", { name: /^My December/ });
  const drawAll = async () => {
    const photos = within(await poster()).getAllByTestId("photo in the picture");
    expect(photos).toHaveLength(4);
    for (const one of photos) await fireEvent(one, "loadEnd");
  };

  it("has no names of people, no notes and no prices", async () => {
    logDecember();
    await open("/month?month=2026-12");
    await press("Share December");
    const picture = await poster();
    expect(picture).toHaveProp(
      "accessibilityLabel",
      "My December. 7 visits, 4 new places. Best: Kiln House, 9.2 out of 10",
    );
    const words = JSON.stringify(
      within(picture)
        .getAllByText(/./)
        .map((one) => one.props.children),
    );
    for (const word of ["Sam", "Priya", "Birthday", "43", "£", "ramen"]) {
      expect(words).not.toContain(word);
    }
  });

  it("doesn't name a place added by hand, which may be called after someone", async () => {
    for (const day of ["01", "02", "03"]) {
      saveVisit({
        place: { name: "Nan’s kitchen", kind: "Restaurant" },
        score: 9,
        visitedOn: `2026-12-${day}`,
      });
    }
    await open("/month?month=2026-12");
    expect(await screen.findByText("Nan’s kitchen was your best")).toBeOnTheScreen();
    await press("Share December");
    expect(within(await poster()).queryByText(/Nan/)).toBeNull();
    expect(await poster()).toHaveProp(
      "accessibilityLabel",
      "My December. 3 visits, 1 new place. Best, 9 out of 10",
    );
  });

  it("waits for its photos, asks no server, and leaves no file behind", async () => {
    const taken = new File(Paths.cache, "taken.jpg");
    void taken.write("the picture");
    jest.mocked(captureRef).mockResolvedValue(taken.uri);
    let shared: { url: string; text: string } | undefined;
    jest.spyOn(Share, "share").mockImplementation(async (content) => {
      const { url } = content as { url: string };
      shared = { url, text: new File(url).textSync() };
      return { action: "dismissedAction" } as never;
    });
    logDecember();
    await open("/month?month=2026-12");
    const fetched = jest.spyOn(globalThis, "fetch");
    await press("Share December");
    expect(await button("Share picture")).toBeDisabled();
    await drawAll();
    await waitFor(async () => expect(await button("Share picture")).toBeEnabled());
    await press("Share picture");
    await waitFor(() => expect(shared?.text).toBe("the picture"));
    expect(shared?.url).toMatch(/My December\.jpg$/);
    await waitFor(() => expect(new File(shared!.url).exists).toBe(false));
    expect(releaseCapture).toHaveBeenCalledWith(taken.uri);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("says so when it can't be made", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.mocked(captureRef).mockRejectedValue(new Error("no space"));
    for (const day of ["01", "02", "03"]) log("Kiln House", `2026-12-${day}`);
    await open("/month?month=2026-12");
    await press("Share December");
    await press("Share picture");
    expect(await screen.findByText("That didn’t work. Please try again.")).toBeOnTheScreen();
  });
});
