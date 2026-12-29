import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import * as Notifications from "expo-notifications";
import { renderRouter } from "expo-router/testing-library";
import { Share } from "react-native";
import { readAccount, signIn } from "../src/account";
import { readWanted } from "../src/notices";
import { readSetting, saveSetting } from "../src/settings";
import { signOutAndClear } from "../src/sync";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const permission = (granted: boolean, canAskAgain = true) =>
  ({ granted, canAskAgain }) as Notifications.NotificationPermissionsStatus;
const allow = (granted: boolean, canAskAgain = true) =>
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue(permission(granted, canAskAgain));
const answerTo = (granted: boolean) =>
  jest.mocked(Notifications.requestPermissionsAsync).mockImplementation(async () => {
    allow(granted, false);
    return permission(granted, false);
  });
const tap = (data: object) =>
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue({
    notification: { request: { identifier: "n1", content: { data } } },
  } as unknown as Notifications.NotificationResponse);

const atTable = (id: string, name: string) => ({
  id,
  name,
  photo: null,
  names: [name],
  meals: { mine: true, theirs: true },
  agreement: "key",
});
const all = { invitations: true, comments: true, reactions: true, meals: true };
const none = { invitations: false, comments: false, reactions: false, meals: false };
const asks = () => jest.mocked(Notifications.requestPermissionsAsync).mock.calls.length;
/** Longer than it takes for a sheet to close and the iPhone to ask. */
const aWhile = () => act(() => jest.advanceTimersByTimeAsync(900));

const closeSheet = () =>
  fireEvent.press(screen.getByRole("button", { name: "Close", includeHiddenElements: true }));

const alex = { id: "alex", name: "Alex", photo: null, joined: true };
const entry = {
  id: "v1",
  personId: "alex",
  kind: "visit",
  addedAt: 5,
  body: {
    place: { name: "Corner Cup", kind: "Coffee", overtureId: "corner" },
    visitedOn: "2026-12-01",
    score: 8,
    dishes: [],
    photos: [],
  },
  comments: [{ id: "c1", personId: "alex", words: "Hello there", at: 6 }],
  reactions: [],
};
let devices: unknown[];
let forgotten: number;
let sharing: Record<string, unknown>;
let listPeople: object[];
let isDown: boolean;

beforeEach(async () => {
  devices = [];
  forgotten = 0;
  sharing = { people: [], requests: [], asked: [], links: 0, hidden: [] };
  listPeople = [alex];
  isDown = false;
  jest.clearAllMocks();
  allow(false);
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null);
  const answers: Record<string, () => Response> = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: [] },
      }),
    "POST /sign-out": () => new Response(null, { status: 204 }),
    "GET /lists": () =>
      Response.json({
        lists: [
          {
            id: "us",
            name: "Us",
            audience: "people",
            ownerId: "alex",
            news: 0,
            people: listPeople,
          },
        ],
        invitations: [],
      }),
    "GET /lists/us/entries": () => Response.json({ entries: [entry], more: false, asOf: 900 }),
    "PUT /me/device": () => new Response(null, { status: 204 }),
    "DELETE /me/device": () => {
      forgotten += 1;
      return new Response(null, { status: 204 });
    },
    "GET /sharing": () => Response.json(sharing),
    "PUT /sharing/requests/tom": () => new Response(null, { status: 204 }),
    "POST /sharing/links": () => Response.json({ code: "a-code" }),
    "POST /sharing/requests/tom/yes": () => {
      sharing = { ...sharing, requests: [], people: [atTable("tom", "Tom")] };
      return new Response(null, { status: 204 });
    },
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const answer = answers[`${options?.method} ${path}`];
    if (!answer || (isDown && path === "/me/device")) throw new Error("no signal");
    if (path === "/me/device" && options?.body) devices.push(JSON.parse(String(options?.body)));
    return answer();
  });
  jest.spyOn(Apple, "signInAsync").mockResolvedValue({
    identityToken: "token",
    fullName: null,
  } as Apple.AppleAuthenticationCredential);
  await signIn("apple");
});
afterEach(async () => {
  if (readAccount()) await signOutAndClear();
  jest.restoreAllMocks();
});

const toggle = (name: string, on: boolean) =>
  fireEvent(screen.getByRole("switch", { name }), "valueChange", on);
const open = (initialUrl = "/notifications") => renderRouter("./src/app", { initialUrl });

it("starts with all on, and tells the server nothing before the iPhone allows them", async () => {
  answerTo(true);
  await open("/settings");
  await fireEvent.press(screen.getByRole("button", { name: "Notifications" }));
  for (const name of ["Invitations", "Comments", "Reactions", "Visits with you"]) {
    expect(screen.getByRole("switch", { name })).toHaveProp("value", true);
  }
  expect(await screen.findByText(/^Your iPhone hasn’t asked you/)).toBeOnTheScreen();
  // Turning one off is no reason to ask.
  await toggle("Comments", false);
  await waitFor(() => expect(readWanted()).toEqual({ ...all, comments: false }));
  expect([asks(), devices]).toEqual([0, []]);
  await fireEvent.press(await screen.findByRole("button", { name: "Allow notifications" }));
  await waitFor(() => expect(devices).toEqual([{ token: "abc123", ...all, comments: false }]));
  await waitFor(() => expect(screen.queryByText(/hasn’t asked you/)).toBeNull());
  await toggle("Comments", true);
  await waitFor(() => expect(devices).toHaveLength(2));
  expect(devices[1]).toEqual({ token: "abc123", ...all });
  expect(asks()).toBe(1);
});

it("asks at the first one that someone turns on", async () => {
  saveSetting("weekly-reminder", "off");
  saveSetting("monthly-recap", "off");
  saveSetting("plan-alerts", "off");
  saveSetting("notices", JSON.stringify(none));
  answerTo(true);
  await open();
  expect(screen.queryByText(/hasn’t asked you/)).toBeNull();
  await toggle("Comments", true);
  await waitFor(() => expect(devices).toEqual([{ token: "abc123", ...none, comments: true }]));
  expect(asks()).toBe(1);
});

it("lets the server forget a phone whose iPhone keeps them off, without its code", async () => {
  saveSetting("weekly-reminder", "off");
  saveSetting("monthly-recap", "off");
  saveSetting("plan-alerts", "off");
  allow(false, false);
  saveSetting("notices", JSON.stringify({ ...none, comments: true }));
  await open();
  expect(await screen.findByText(/off for TasteDiary in your iPhone/)).toBeOnTheScreen();
  await toggle("Comments", false);
  await waitFor(() => expect(readWanted()).toEqual(none));
  expect([forgotten, devices]).toEqual([1, []]);
  await waitFor(() => expect(screen.queryByText(/off for TasteDiary/)).toBeNull());
});

describe("when the iPhone asks", () => {
  it("isn't at the start or on a page with nobody else, and is once someone shares", async () => {
    answerTo(true);
    await open("/");
    await aWhile();
    await screen.unmount();
    await open("/your-table");
    await aWhile();
    await screen.unmount();
    await open("/list/us");
    await aWhile();
    expect(asks()).toBe(0);
    await screen.unmount();
    sharing = { ...sharing, requests: [{ id: "tom", name: "Tom", photo: null, meals: true }] };
    await open("/your-table");
    await aWhile();
    expect(asks()).toBe(0);
    await screen.unmount();
    await open("/together?from=tom");
    await fireEvent.press(await screen.findByRole("button", { name: "Share a table with Tom" }));
    await waitFor(() => expect(screen).toHavePathname("/with"));
    await waitFor(() => expect(devices).toEqual([{ token: "abc123", ...all }]));
    expect(asks()).toBe(1);
    // Nobody chose anything, so there is nothing to keep.
    expect(readSetting("notices")).toBeUndefined();
  });

  it("waits until the sheet that someone invited from is closed", async () => {
    jest.spyOn(Share, "share").mockResolvedValueOnce({
      action: Share.dismissedAction,
      activityType: undefined,
    });
    answerTo(true);
    await open("/your-table");
    await fireEvent.press(await screen.findByRole("button", { name: "Add to your table" }));
    await fireEvent.press(screen.getByRole("button", { name: "Send a link" }));
    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));
    // They sent nothing.
    await closeSheet();
    await aWhile();
    expect(asks()).toBe(0);
    jest.mocked(Share.share).mockResolvedValueOnce({
      action: Share.sharedAction,
      activityType: undefined,
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to your table" }));
    await fireEvent.press(screen.getByRole("button", { name: "Send a link" }));
    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(2));
    await aWhile();
    expect(asks()).toBe(0);
    await closeSheet();
    await waitFor(() => expect(asks()).toBe(1));
  });

  it.each(["/your-table", "/list/us"])(
    "is at %s for someone who shared before, and never again after a no",
    async (page) => {
      sharing = { ...sharing, people: [atTable("ana", "Ana")] };
      listPeople = [alex, { ...alex, id: "ana", name: "Ana" }];
      answerTo(false);
      await open(page);
      await waitFor(() => expect(asks()).toBe(1));
      await screen.unmount();
      await open(page);
      await aWhile();
      expect([asks(), devices]).toEqual([1, []]);
      await screen.unmount();
      await open();
      expect(await screen.findByText(/off for TasteDiary in your iPhone/)).toBeOnTheScreen();
    },
  );

  it("isn't for someone who turned them all off", async () => {
    saveSetting("notices", JSON.stringify(none));
    sharing = { ...sharing, people: [atTable("ana", "Ana")] };
    await open("/your-table");
    await screen.findByText("At your table");
    await aWhile();
    expect(asks()).toBe(0);
  });

  it("is never when it allowed them already, and the server hears of the phone once", async () => {
    sharing = { ...sharing, people: [atTable("ana", "Ana")] };
    // Such as for a surprise dinner, after the app had opened.
    allow(true);
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce(permission(false));
    await open("/your-table");
    await waitFor(() => expect(devices).toEqual([{ token: "abc123", ...all }]));
    await screen.unmount();
    devices = [];
    await open("/your-table");
    await aWhile();
    // Only from the start of the app.
    expect([asks(), devices.length]).toEqual([0, 1]);
  });
});

it.each(["{not json", "null", '{"comments":"yes"}'])(
  "shows everything off when what it kept is damaged: %s",
  async (damaged) => {
    await signIn("apple");
    saveSetting("notices", damaged);
    await open();
    for (const name of ["Invitations", "Comments", "Reactions", "Visits with you"]) {
      expect(screen.getByRole("switch", { name })).toHaveProp("value", false);
    }
  },
);

it("starts with meals on for someone who had others on before there were any", async () => {
  allow(true);
  saveSetting("notices", JSON.stringify({ invitations: false, comments: true, reactions: false }));
  await open();
  expect(screen.getByRole("switch", { name: "Visits with you" })).toHaveProp("value", true);
  // The server hears of it without a tap.
  await waitFor(() => expect(devices).toEqual([expect.objectContaining({ meals: true })]));
  await toggle("Visits with you", false);
  await waitFor(() => expect(readWanted()).toMatchObject({ comments: true, meals: false }));
});

it("keeps meals off for someone who had them all off", async () => {
  saveSetting("notices", JSON.stringify({ invitations: false, comments: false, reactions: false }));
  await open();
  expect(screen.getByRole("switch", { name: "Visits with you" })).toHaveProp("value", false);
});

it("opens the meal that someone added with you", async () => {
  tap({ kind: "meals", person: "ana", visit: "v1" });
  await open("/");
  await waitFor(() => expect(screen).toHavePathname("/meal/ana/v1"));
});

it("says after a no that the iPhone keeps them off, and where to change it", async () => {
  answerTo(false);
  await open();
  await fireEvent.press(await screen.findByRole("button", { name: "Allow notifications" }));
  expect(await screen.findByText(/off for TasteDiary in your iPhone/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Open Settings" })).toBeOnTheScreen();
  await toggle("Reactions", false);
  await waitFor(() => expect(readWanted()).toEqual({ ...all, reactions: false }));
  expect(devices).toEqual([]);
});

it("puts the switch back when the server can't be reached", async () => {
  allow(true);
  isDown = true;
  await open();
  await toggle("Comments", false);
  expect(await screen.findByText(/There’s no connection/)).toBeOnTheScreen();
  expect(screen.getByRole("switch", { name: "Comments" })).toHaveProp("value", true);
  expect(readWanted().comments).toBe(true);
});

it("tells the server again at each start, and leaves nothing for the next person", async () => {
  allow(true);
  await open();
  await waitFor(() => expect(devices).toEqual([{ token: "abc123", ...all }]));
  await toggle("Comments", false);
  await waitFor(() => expect(devices).toHaveLength(2));
  await screen.unmount();
  await open("/settings");
  await waitFor(() => expect(devices).toHaveLength(3));
  await signOutAndClear();
  expect(readSetting("notices")).toBeUndefined();
  expect(readWanted()).toEqual(all);
  expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalled();
  expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalled();
});

it("opens the visit a comment is about, with its comments showing", async () => {
  tap({ kind: "comments", list: "us", person: "alex", entry: "v1", isPublic: false });
  await open("/");
  expect(await screen.findByText("Hello there")).toBeOnTheScreen();
  expect(screen.getByRole("header", { name: "Corner Cup" })).toBeOnTheScreen();
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
});

it("opens the lists for an invitation, and nothing for something it doesn't know", async () => {
  tap({ kind: "invitations", list: "us" });
  await open("/");
  await waitFor(() => expect(screen).toHavePathname("/lists"));
  await screen.unmount();
  tap({ list: 3 });
  await open("/");
  expect(screen).toHavePathname("/");
});
