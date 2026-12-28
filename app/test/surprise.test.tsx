import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import * as Notifications from "expo-notifications";
import { renderRouter } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { Alert, Share } from "react-native";
import { readAccount, signIn } from "../src/account";
import { anotherClue, clueKinds, noteCluesSent, readyClues, suggestClues } from "../src/clues";
import { db } from "../src/db";
import { forgetInvited, lookAt, readInvited, refreshInvited } from "../src/invitations";
import { keep } from "../src/lists";
import { reloadPlaces, saveVisit, saveWant } from "../src/places";
import { forgetSetting, readSetting, saveSetting } from "../src/settings";
import { setAlerts, turnAlerts } from "../src/surprise-alerts";
import {
  forgetPlanned,
  linkOf,
  planSurprise,
  readPlanned,
  refreshPlanned,
  type Surprise,
  isSurprisePlace,
  onlyPlace,
  placeOf,
} from "../src/surprises";
import { deleteEverything, signOutAndClear } from "../src/sync";
import { daysAfter, timeName, ukClock, ukMoment, ukToday } from "../src/uk-time";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

/** Nothing outside the form and an opened lid may ever say this. */
const secret = "Quokka Kitchen";
const secretWords = /quokka|lantern street/i;
const place = {
  name: secret,
  kind: "Restaurant" as const,
  overtureId: "made-up-quokka",
  address: "14 Lantern Street",
  position: { longitude: -2.24, latitude: 53.48 },
};
const code = "c".repeat(43);
const inDays = (days: number) => daysAfter(ukToday(), days);
const surprise = (more: Partial<Surprise> = {}): Surprise => ({
  guest: "Ana",
  place,
  on: inDays(5),
  at: "19:30",
  meet: "Piccadilly Gardens",
  clues: ["You’ll need both hands", "Don’t wear white", ""],
  extra: "Slurp",
  ...more,
});

type Kept = Surprise & { id: string; guesses: { text: string; clue: number }[] };
/** A stand-in for our server, which keeps the place to itself until the dinner. */
let kept: Kept | undefined;
let isOff: boolean;
let isDown: boolean;
/** Empty for someone without a name in their profile. */
let from: string;
let refusal: Response | undefined;
let asked: { method: string; path: string; body: Record<string, unknown> }[];

function invitation({ inApp }: { inApp?: boolean }) {
  const { guest, on, at, meet, clues, extra, guesses, place: where } = kept!;
  const startsAt = ukMoment(on, at);
  const opens = [0, ukMoment(daysAfter(on, -2), "09:00"), ukMoment(daysAfter(on, -1), "09:00")];
  const shown = clues.flatMap((text, index): ({ text: string } | { opensAt: string })[] =>
    !text
      ? []
      : Date.now() >= opens[index]!
        ? [{ text }]
        : [{ opensAt: new Date(opens[index]!).toISOString() }],
  );
  const latest = shown.filter((clue) => "text" in clue).length;
  const isOut = Date.now() >= startsAt;
  return {
    guest,
    from,
    on,
    at,
    meet,
    startsAt: new Date(startsAt).toISOString(),
    ends: new Date(startsAt + 7 * 24 * 3_600_000).toISOString(),
    clues: shown,
    hasExtra: extra !== "",
    ...(inApp && extra ? { extra } : {}),
    guesses,
    mayGuess: !isOut && !guesses.some(({ clue }) => clue === latest),
    ...(isOut ? { place: where } : {}),
  };
}

function answer(method: string, path: string, body: Record<string, unknown>, key: boolean) {
  const none = () => new Response(null, { status: 204 });
  if (path === "/sign-in/code") return Response.json({ code: "one-time" });
  if (path === "/sign-in") {
    const profile = { id: "sam", name: "Sam", photo: null, signIns: ["apple"] };
    return Response.json({ key: "key", profile });
  }
  if (path === "/sign-out" || path === "/me/delete") return none();
  if (!path.startsWith("/surprises")) throw new Error("no signal");
  if (isOff) return Response.json({ error: "not_found" }, { status: 404 });
  if (path === "/surprises/look") {
    if (!kept || body.code !== code) return Response.json({ error: "gone" }, { status: 404 });
    return Response.json(invitation(body));
  }
  if (path === "/surprises/guess") {
    if (!invitation({}).mayGuess) return Response.json({ error: "guessed" }, { status: 409 });
    const clue = invitation({}).clues.filter((one) => "text" in one).length;
    kept!.guesses.push({ text: String(body.text), clue });
    return Response.json(invitation({}));
  }
  if (!key) return Response.json({ error: "signed_out" }, { status: 401 });
  if (method === "GET") {
    const ends = kept && new Date(ukMoment(kept.on, kept.at) + 7 * 86_400_000).toISOString();
    return Response.json({ surprises: kept ? [{ ...kept, ends }] : [] });
  }
  if (method === "POST") {
    if (refusal) return refusal;
    kept = { ...(body as Surprise), id: "s1", guesses: [] };
    return Response.json({ id: "s1", code }, { status: 201 });
  }
  if (method === "PUT") kept = { ...kept!, ...(body as Surprise) };
  if (method === "DELETE") kept = undefined;
  return none();
}

/** What the phone will show, by name, as the iPhone itself would keep it. */
let scheduled: Map<string, { title: string; body: string; at: number; data: object }>;
const permission = (granted: boolean, canAskAgain: boolean) =>
  ({ granted, canAskAgain }) as Notifications.NotificationPermissionsStatus;
const allow = (granted: boolean, canAskAgain = false) =>
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue(permission(granted, canAskAgain));

let logs: jest.SpyInstance[];
let share: jest.SpyInstance;

beforeEach(async () => {
  isShown = false;
  kept = undefined;
  isOff = false;
  isDown = false;
  from = "Sam";
  refusal = undefined;
  asked = [];
  scheduled = new Map();
  jest.mocked(Notifications.getPermissionsAsync).mockClear();
  allow(false, true);
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null);
  jest.mocked(Notifications.requestPermissionsAsync).mockReset();
  jest.mocked(Notifications.requestPermissionsAsync).mockImplementation(async () => {
    allow(true);
    return permission(true, false);
  });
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
    const headers = options?.headers as Record<string, string>;
    return answer(method, path, body, headers.Authorization !== undefined);
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  share = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction", activityType: undefined });
  logs = (["error", "warn", "log", "info"] as const).map((way) => jest.spyOn(console, way));
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  for (const name of ["surprise-server", "surprise-alerts"] as const) forgetSetting(name);
});
afterEach(async () => {
  const said = JSON.stringify(logs.flatMap((log) => log.mock.calls.map(String)));
  // Whatever a test did, no log ever says where the dinner is.
  if (secretWords.test(said)) throw new Error(`A log names the place: ${said}`);
  if (readAccount()) await act(signOutAndClear);
  await act(async () => {
    forgetInvited();
    await forgetPlanned();
    await setAlerts();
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
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const type = async (label: string, words: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), words);
const wantId = () => db.getAllSync<{ place_id: string }>("SELECT place_id FROM wants")[0]!.place_id;
const alerts = () => [...scheduled.values()].sort((a, b) => a.at - b.at);

describe("the time in the UK", () => {
  it("follows the clocks, also around the days when they change", () => {
    expect(new Date(ukMoment("2027-02-13", "19:30")).toISOString()).toBe(
      "2027-02-13T19:30:00.000Z",
    );
    expect(new Date(ukMoment("2027-06-13", "19:30")).toISOString()).toBe(
      "2027-06-13T18:30:00.000Z",
    );
    // The clocks go forward on 28 March 2027 and back on 31 October.
    expect(new Date(ukMoment("2027-03-27", "19:30")).toISOString()).toMatch(/T19:30/);
    expect(new Date(ukMoment("2027-03-28", "09:00")).toISOString()).toMatch(/T08:00/);
    expect(new Date(ukMoment("2027-10-30", "19:30")).toISOString()).toMatch(/T18:30/);
    expect(new Date(ukMoment("2027-10-31", "11:00")).toISOString()).toMatch(/T11:00/);
    expect(ukClock(Date.parse("2027-07-01T23:30:00Z"))).toEqual({
      day: "2027-07-02",
      time: "00:30",
    });
    expect(["19:30", "20:00", "00:15", "12:00"].map(timeName)).toEqual([
      "7.30pm",
      "8pm",
      "12.15am",
      "12pm",
    ]);
  });
});

describe("ready-made clues", () => {
  it("has six pairs of each kind, all different and short enough", () => {
    for (const kind of clueKinds) {
      const all = readyClues[kind].flat();
      expect(all).toHaveLength(12);
      expect(new Set(all).size).toBe(12);
      for (const clue of all) expect(clue.length).toBeLessThanOrEqual(40);
    }
  });

  it("doesn't repeat itself in a second or third surprise", () => {
    const used = [0, 1, 2].flatMap(() => {
      const clues = suggestClues("Pizza");
      noteCluesSent([...clues, "One of my own"]);
      return clues;
    });
    expect(new Set(used).size).toBe(12);
    // Then the one sent longest ago, and never someone's own words.
    expect(suggestClues("Pizza")).toEqual(used.slice(0, 4));
    expect(readSetting("surprise-clues")).not.toMatch(/my own/);
  });

  it("goes round with the arrow", () => {
    expect(anotherClue("Sushi", 2, "Some of it comes rolled up")).toBe("Rice is involved");
    expect(anotherClue("Sushi", 2, "Changed by hand")).toBe("Rice is involved");
  });
});

it("sends the exact kind beside one that every version knows, and reads it back", () => {
  const sent = onlyPlace({ ...place, kind: "Drinks" });
  expect(sent).toEqual({ ...place, kind: "Coffee", exactKind: "Drinks" });
  expect(placeOf(sent)).toEqual({ ...place, kind: "Drinks" });
  expect(isSurprisePlace({ ...sent, exactKind: 7 })).toBe(true);
  expect(placeOf({ ...sent, exactKind: 7 }).kind).toBe("Coffee");
  expect(placeOf({ ...sent, kind: "Something later" }).kind).toBe("Restaurant");
});

describe("planning one", () => {
  it("goes from a place to try to a link, and never says the place", async () => {
    await signInAsSam();
    saveWant(place);
    await open(`/place/${wantId()}`);
    await press("Plan a surprise");
    expect(await screen.findByText("Restaurant, 14 Lantern Street")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Say who it’s for" })).toBeDisabled();
    await type("Who’s it for?", " Ana ");
    await press("When, Choose a day");
    await press("Tomorrow");
    await press("Time, 7.30pm");
    await press("Around 8pm");
    await press("8.15pm");
    await press("Done");
    await type("Where will you meet?", "Piccadilly Gardens");
    expect(screen.getByRole("button", { name: "Write the first clue" })).toBeDisabled();
    await press("Suggest clues");
    await press("Noodles");
    expect(screen.getByLabelText("First clue")).toHaveProp("value", "You’ll need both hands");
    await press("Another first clue");
    await press("Make the link");

    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(kept).toMatchObject({
      guest: "Ana",
      on: inDays(1),
      at: "20:15",
      meet: "Piccadilly Gardens",
      clues: ["Two sticks will help", "Don’t wear white", "It’s loud, in a good way"],
      extra: "You can drink what’s left",
    });
    // As visits send a place, and nothing else that this phone knows about it.
    expect(kept!.place).toEqual({ ...place, exactKind: "Restaurant" });
    const { message } = share.mock.calls[0][0];
    expect(message).toMatch(new RegExp(`^Ana, dinner is a secret.*/surprise#${code}$`));
    expect(message).not.toMatch(secretWords);

    // The next screen has the link and the guesses, and doesn't say the place either.
    expect(await screen.findByText("Surprise for Ana")).toBeOnTheScreen();
    expect(screen).toHavePathname("/planned/s1");
    expect(screen.queryByText(secretWords)).toBeNull();
    await press("Share the link again");
    expect(share.mock.calls[1][0].message).toBe(message);
    // Asked for now, and only now. The morning after is the one alert for whoever planned it.
    await waitFor(() => expect(scheduled.size).toBe(1));
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(alerts()).toMatchObject([
      { title: "How was last night’s surprise?", at: ukMoment(inDays(2), "11:00") },
    ]);
    expect(JSON.stringify(alerts())).not.toMatch(secretWords);
  });

  it("shows at the top of the diary with the latest guess, until the dinner, without the place", async () => {
    await signInAsSam();
    saveWant(place);
    await act(async () => void (await planSurprise(surprise({ on: inDays(1) }))));
    await open("/");
    expect(await screen.findByText("Surprise for Ana tomorrow. No guesses yet")).toBeOnTheScreen();
    kept!.guesses.push({ text: "Pizza", clue: 1 }, { text: "Ramen", clue: 2 });
    await act(refreshPlanned);
    expect(screen.getByText("Surprise for Ana tomorrow. Ana guessed: Ramen")).toBeOnTheScreen();
    expect(screen.queryByText(secretWords)).toBeNull();
    await fireEvent.press(screen.getByText(/^Surprise for Ana/));
    expect(await screen.findByText("Pizza")).toBeOnTheScreen();
    expect(screen.queryByText(secretWords)).toBeNull();
  });

  it("is gone from the diary once the dinner starts", async () => {
    await signInAsSam();
    await act(async () => void (await planSurprise(surprise())));
    kept = { ...kept!, on: inDays(-1) };
    await act(refreshPlanned);
    await open("/");
    await screen.findByText("Where did you last eat or drink?");
    expect(screen.queryByText(/Surprise for/)).toBeNull();
    expect(readPlanned()).toHaveLength(1);
  });

  it("starts in Discover by choosing a place, and on the page of one already visited", async () => {
    await signInAsSam();
    saveVisit({ place, score: 8 });
    await open("/lists");
    await press("Surprise someone with dinner");
    expect(await screen.findByLabelText("Where are you taking them?")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Choose the place" })).toBeDisabled();
    const [{ id }] = db.getAllSync<{ id: string }>("SELECT id FROM places") as [{ id: string }];
    await open(`/place/${id}`);
    expect(await screen.findByRole("button", { name: "Plan a surprise" })).toBeOnTheScreen();
  });

  it("hides every way to start one while the server has it off, or is an older one", async () => {
    isOff = true;
    saveSetting("surprise-server", "on");
    await signInAsSam();
    saveWant(place);
    await open(`/place/${wantId()}`);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Plan a surprise" })).toBeNull(),
    );
    await open("/lists");
    await screen.findAllByText("Discover");
    expect(screen.queryByText("Surprise someone with dinner")).toBeNull();
  });

  it("shows nothing of it while the server has it off, and a visit is added as before", async () => {
    isOff = true;
    await signInAsSam();
    await act(refreshPlanned);
    saveWant(place);
    for (const [address, words] of [
      ["/", "Where did you last eat or drink?"],
      ["/lists", "Discover"],
      [`/place/${wantId()}`, "On your want to try list"],
      ["/notifications", "Notifications"],
    ] as const) {
      await open(address);
      expect((await screen.findAllByText(words)).length).toBeGreaterThan(0);
      expect(screen.queryByText(/surprise/i)).toBeNull();
      expect(screen.queryByLabelText(/surprise/i)).toBeNull();
    }
    await open(`/log?placeId=${wantId()}`);
    await press("8");
    await press("Save visit");
    expect(db.getAllSync("SELECT score FROM visits")).toEqual([{ score: 8 }]);
    expect(scheduled.size).toBe(0);
  });

  it("asks someone without an account to sign in, and keeps what they wrote", async () => {
    saveWant(place);
    await open(`/place/${wantId()}`);
    await press("Plan a surprise");
    await type("Who’s it for?", "Ana");
    await press("Sign in or create an account");
    expect(screen).toHavePathname("/sign-in");
    await signInAsSam();
    await press("Not now");
    expect(await screen.findByLabelText("Who’s it for?")).toHaveProp("value", "Ana");
    expect(screen.getByRole("button", { name: "Choose a day" })).toBeDisabled();
  });

  it("says so without signal, and still has it all after the app closes", async () => {
    await signInAsSam();
    saveWant(place);
    await act(refreshPlanned);
    const form = async () => {
      await open(`/plan-surprise?placeId=${wantId()}`);
      return screen.findByLabelText("First clue");
    };
    await form();
    await type("Who’s it for?", "Ana");
    await press("When, Choose a day");
    await press("Tomorrow");
    await type("First clue", "Bring a coat");
    isDown = true;
    await press("Make the link");
    expect(
      await screen.findByText(/There’s no connection.*What you wrote is still here/),
    ).toBeOnTheScreen();
    await waitFor(() => expect(readSetting("surprise-draft")).toMatch(/Bring a coat/));
    await screen.unmount();
    expect(await form()).toHaveProp("value", "Bring a coat");
    isDown = false;
    await press("Make the link");
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(readSetting("surprise-draft")).toBeUndefined();
  });

  it("says so when the phone can't save the link, which can still be shared, and tries again", async () => {
    await signInAsSam();
    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error("no keychain"));
    await act(async () => void (await planSurprise(surprise())));
    const words = "This phone couldn’t save the link. Share it now, before you close the app.";
    isDown = true;
    await open("/planned/s1");
    expect(await screen.findByText(words)).toBeOnTheScreen();
    await press("Share the link again");
    expect(share.mock.calls[0][0].message).toMatch(code);
    expect(SecureStore.getItem("surprise-codes")).toBeNull();
    isDown = false;
    await act(refreshPlanned);
    expect(SecureStore.getItem("surprise-codes")).toMatch(code);
    expect(screen.queryByText(words)).toBeNull();
  });

  it.each([
    ["too_large", 413, "That’s too long. Make it shorter."],
    ["invalid_surprise", 400, "Something here can’t be used. Check what you wrote."],
    ["invalid_guess", 400, "That guess can’t be used. Try another."],
  ])("has its own words for %s", async (error, status, words) => {
    refusal = Response.json({ error }, { status });
    await signInAsSam();
    await expect(planSurprise(surprise())).rejects.toThrow(words);
  });

  it("says in one line when the most are planned", async () => {
    refusal = Response.json({ error: "too_many" }, { status: 409 });
    await signInAsSam();
    await expect(planSurprise(surprise())).rejects.toThrow(
      "You can plan 20 surprises at a time. Delete one first.",
    );
  });

  it("changes one, keeping its link and guesses, and moves the alert", async () => {
    allow(true);
    await signInAsSam();
    await act(async () => void (await planSurprise(surprise())));
    kept!.guesses.push({ text: "Pizza", clue: 1 });
    await open("/planned/s1");
    await press("Change the surprise");
    // The form is where the place shows.
    expect(await screen.findByText(secret)).toBeOnTheScreen();
    await press(/^Time/);
    await press("Around 1pm");
    await press("Done");
    await press("Save changes");
    await waitFor(() => expect(kept!.at).toBe("13:30"));
    expect(
      asked.filter(({ method, path }) => method === "PUT" && path.startsWith("/surprises/")),
    ).toHaveLength(1);
    expect(linkOf("s1")).toMatch(code);
    await waitFor(() =>
      expect(alerts()).toMatchObject([{ title: "How was yesterday’s surprise?" }]),
    );
  });

  it("asks before deleting one, and takes its alert away", async () => {
    allow(true);
    const alert = jest.spyOn(Alert, "alert");
    await signInAsSam();
    await act(async () => void (await planSurprise(surprise())));
    await act(() => setAlerts());
    expect(scheduled.size).toBe(1);
    await open("/planned/s1");
    await press("Delete the surprise");
    expect(kept).toBeDefined();
    const [title, , buttons] = alert.mock.calls.at(-1)!;
    expect(title).toBe("Delete this surprise?");
    await act(async () => buttons!.find(({ text }) => text === "Delete")!.onPress!());
    await waitFor(() => expect(readPlanned()).toEqual([]));
    expect(linkOf("s1")).toBeUndefined();
    await waitFor(() => expect(scheduled.size).toBe(0));
  });

  it("leaves nothing on the phone after signing out", async () => {
    allow(true);
    await signInAsSam();
    await act(async () => void (await planSurprise(surprise())));
    await act(() => setAlerts());
    expect(SecureStore.getItem("surprise-codes")).toMatch(code);
    await act(signOutAndClear);
    await act(() => setAlerts());
    expect(SecureStore.getItem("surprise-codes")).toBeNull();
    expect(readPlanned()).toEqual([]);
    expect(scheduled.size).toBe(0);
    const all = db.getAllSync<{ value: string }>("SELECT value FROM settings");
    expect(JSON.stringify(all)).not.toMatch(secretWords);
  });

  it.each([
    ["signing out", signOutAndClear],
    ["deleting the account", deleteEverything],
  ])("keeps no dinner, invitation or alert after %s", async (_, leave) => {
    allow(true);
    // Invited to one first, and then planning another.
    kept = { ...surprise(), id: "s0", guesses: [] };
    await act(async () => void (await lookAt(code)));
    await signInAsSam();
    await act(async () => void (await planSurprise(surprise())));
    await act(() => setAlerts());
    expect(scheduled.size).toBe(4);
    await act(async () => void (await leave()));
    await act(() => setAlerts());
    expect(readAccount()).toBeUndefined();
    expect([readPlanned(), readInvited()]).toEqual([[], []]);
    expect(SecureStore.getItem("surprise-codes")).toBeNull();
    expect(SecureStore.getItem("surprise-invitations")).toBeNull();
    expect(scheduled.size).toBe(0);
  });

  it("opens Log a visit from the morning-after alert, with the guest filled in", async () => {
    await signInAsSam();
    await act(async () => void (await planSurprise(surprise())));
    kept = { ...kept!, on: inDays(-1) };
    await act(refreshPlanned);
    jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue({
      notification: {
        request: { content: { data: { surprise: "s1", as: "planner", toScore: true } } },
      },
    } as never);
    await open("/");
    expect(await screen.findByText("What I had")).toBeOnTheScreen();
    expect(screen.getByText(secret)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "With, Ana" })).toBeOnTheScreen();
  });

  it("asks about the guest first when someone they share meals with has that name", async () => {
    const both = { mine: true, theirs: true };
    const ana = { id: "p2", name: "Ana Reed", code: null, photo: null, names: ["Ana"] };
    const agree = () =>
      act(() =>
        keep("/sharing", {
          people: [{ ...ana, meals: both, agreement: "key" }],
          requests: [],
          asked: [],
          links: 0,
          hidden: [],
        }),
      );
    await signInAsSam();
    await act(async () => void (await planSurprise(surprise())));
    kept = { ...kept!, on: inDays(-1) };
    await act(refreshPlanned);
    jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue({
      notification: {
        request: { content: { data: { surprise: "s1", as: "planner", toScore: true } } },
      },
    } as never);
    await agree();
    await open("/");
    expect(await screen.findByText("What I had")).toBeOnTheScreen();
    expect(screen.getByText(secret)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "With, Ana, check" })).toBeOnTheScreen();
    await press("8");
    await screen.findByRole("button", { name: "Check who was there to save" });
  });
});

describe("being invited to one", () => {
  const invite = (more: Partial<Surprise> = {}) => {
    kept = { ...surprise(more), id: "s1", guesses: [] };
  };

  it("opens the link without an account, and sets the alerts by itself", async () => {
    invite();
    await open(`/surprise#${code}`);
    expect(await screen.findByText("Ana, dinner is a secret")).toBeOnTheScreen();
    expect(screen.getByText("From Sam")).toBeOnTheScreen();
    expect(screen.getByText("5 days to go")).toBeOnTheScreen();
    expect(screen.getByLabelText("Meet Sam at, Piccadilly Gardens")).toBeOnTheScreen();
    expect(screen.getByText("You’ll need both hands")).toBeOnTheScreen();
    expect(screen.getByText("Another clue")).toBeOnTheScreen();
    // The one that only the app shows.
    expect(screen.getByText("Slurp")).toBeOnTheScreen();
    // The invitation comes first, then the iPhone's own question, once.
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    await waitFor(() => expect(scheduled.size).toBe(3), { timeout: 3000 });
    expect(alerts()).toMatchObject([
      { title: "A new clue is open", at: ukMoment(inDays(3), "09:00") },
      { title: "The lid is off", at: ukMoment(inDays(5), "19:30") },
      { title: "How was last night’s surprise?", at: ukMoment(inDays(6), "11:00") },
    ]);
    expect(JSON.stringify(alerts())).not.toMatch(secretWords);
    expect(screen.queryByText(/alert/i)).toBeNull();
    // The code is never in an address.
    expect(asked.map(({ path }) => path).join()).not.toMatch(code);
  });

  it("doesn't ask again after a no", async () => {
    allow(false, false);
    invite();
    await open(`/surprise?code=${code}`);
    await screen.findByText("Ana, dinner is a secret");
    // First when the invitation is kept, then when the iPhone would ask.
    await waitFor(
      () =>
        expect(
          jest.mocked(Notifications.getPermissionsAsync).mock.calls.length,
        ).toBeGreaterThanOrEqual(2),
      { timeout: 3000 },
    );
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(scheduled.size).toBe(0);
  });

  it("remembers it in the diary, and takes a guess", async () => {
    invite();
    await open(`/surprise?code=${code}`);
    await press("Make a guess");
    await type("Where do you think you’re going?", " Dim sum ");
    await press("Send my guess to Sam");
    expect(
      await screen.findByText("Sam can see it. Guess again when the next clue opens."),
    ).toBeOnTheScreen();
    expect(kept!.guesses).toEqual([{ text: "Dim sum", clue: 1 }]);
    // The answer to a guess doesn't have it, and it stays.
    expect(screen.getByText("Slurp")).toBeOnTheScreen();
    await open("/");
    await fireEvent.press(await screen.findByText(/^Sam has a surprise dinner for you on /));
    expect(await screen.findByText("Ana, dinner is a secret")).toBeOnTheScreen();
    expect(screen.getByText(/Dim sum/)).toBeOnTheScreen();
  });

  it("reads well from someone without a name", async () => {
    from = "";
    invite();
    await open(`/surprise?code=${code}`);
    expect(await screen.findByText("From a friend")).toBeOnTheScreen();
    expect(screen.getByLabelText("Meet at, Piccadilly Gardens")).toBeOnTheScreen();
    await press("Make a guess");
    await type("Where do you think you’re going?", "Tapas");
    await press("Send my guess");
    expect(await screen.findByText(/^They can see it/)).toBeOnTheScreen();
    await open("/");
    expect(await screen.findByText(/^Someone has a surprise dinner for you/)).toBeOnTheScreen();
  });

  it("shows the guess that was made on the web meanwhile", async () => {
    invite();
    await open(`/surprise?code=${code}`);
    await press("Make a guess");
    kept!.guesses.push({ text: "Tapas", clue: 1 });
    await type("Where do you think you’re going?", "Curry");
    await press("Send my guess to Sam");
    expect(await screen.findByText("Tapas")).toBeOnTheScreen();
    expect(kept!.guesses).toHaveLength(1);
  });

  it("shows the place once the lid is off, and fills in the visit", async () => {
    allow(true);
    invite({ on: ukToday(), at: "00:00" });
    kept!.guesses.push({ text: "Pizza", clue: 1 });
    await open(`/surprise?code=${code}`);
    expect(await screen.findByText(`It’s ${secret}`)).toBeOnTheScreen();
    expect(screen.getByText("Your table is ready")).toBeOnTheScreen();
    expect(screen.getByText(/You guessed/)).toBeOnTheScreen();
    await waitFor(() => expect(scheduled.size).toBe(1));
    expect(JSON.stringify(alerts())).not.toMatch(secretWords);
    await press("Add your score");
    expect(await screen.findByText("What I had")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "With, Sam" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "When, Today" })).toBeOnTheScreen();
    await press("8");
    await press("Save visit");
    expect(
      db.getAllSync("SELECT name, visited_on FROM visits JOIN places ON places.id = place_id"),
    ).toEqual([{ name: secret, visited_on: ukToday() }]);
    // Nobody asks how it was any more. The weekly reminder is another matter.
    const left = () => [...scheduled.keys()].filter((id) => id.startsWith("surprise "));
    await waitFor(() => expect(left()).toEqual([]));
    expect(screen.queryByRole("button", { name: "Add your score" })).toBeNull();
  });

  it("never says the place in the diary, even once this phone knows it", async () => {
    invite({ on: inDays(-1) });
    await open(`/surprise?code=${code}`);
    await screen.findByText(`It’s ${secret}`);
    await open("/");
    expect(await screen.findByText("How was last night’s surprise?")).toBeOnTheScreen();
    expect(screen.queryByText(secretWords)).toBeNull();
  });

  it("corrects the alerts the next time the app is opened", async () => {
    allow(true);
    invite();
    await open(`/surprise?code=${code}`);
    await waitFor(() => expect(scheduled.size).toBe(3));
    await screen.unmount();
    kept = { ...kept!, on: inDays(6) };
    await open("/");
    await waitFor(() => expect(alerts()[1]!.at).toBe(ukMoment(inDays(6), "19:30")));
    await screen.unmount();
    // Without signal, nothing changes.
    isDown = true;
    await act(refreshInvited);
    expect(scheduled.size).toBe(3);
    isDown = false;
    kept = undefined;
    await open("/");
    await waitFor(() => expect(scheduled.size).toBe(0));
    expect(readInvited()).toEqual([]);
    expect(screen.queryByText(/surprise dinner/)).toBeNull();
  });

  it("asks for all of them at once, and one that fails leaves the others alone", async () => {
    invite();
    const answers: (() => void)[] = [];
    const codes = ["a", "b"].map((letter) => letter.repeat(43));
    let isLate = false;
    jest.spyOn(globalThis, "fetch").mockImplementation(async (_address, options) => {
      const { code: mine } = JSON.parse(String(options?.body));
      if (isLate) await new Promise<void>((resolve) => answers.push(resolve));
      if (isLate && mine === codes[0]) throw new Error("no signal");
      return Response.json(invitation({}));
    });
    for (const one of codes) await act(async () => void (await lookAt(one)));
    kept!.meet = "The canal";
    isLate = true;
    const asking = refreshInvited();
    await waitFor(() => expect(answers).toHaveLength(2));
    for (const finish of answers) finish();
    await act(() => asking);
    expect(readInvited().map((one) => one.invitation.meet)).toEqual([
      "Piccadilly Gardens",
      "The canal",
    ]);
  });

  it("isn't covered by the offer to sign in", async () => {
    forgetSetting("sign-in-offered");
    invite();
    await open(`/surprise?code=${code}`);
    expect(await screen.findByText("Ana, dinner is a secret")).toBeOnTheScreen();
    expect(screen).toHavePathname("/surprise");
    expect(readSetting("sign-in-offered")).toBe("yes");
  });

  it("says when a link is over, and lets someone try again without signal", async () => {
    await open(`/surprise?code=${code}`);
    expect(await screen.findByText("This invitation doesn’t work any more")).toBeOnTheScreen();
    await screen.unmount();
    invite();
    isDown = true;
    await open(`/surprise?code=${code}`);
    expect(await screen.findByText("Your invitation didn’t open")).toBeOnTheScreen();
    isDown = false;
    await press("Try again");
    expect(await screen.findByText("Ana, dinner is a secret")).toBeOnTheScreen();
  });

  it("lets whoever planned it look, without guessing or being invited", async () => {
    await signInAsSam();
    await act(async () => void (await planSurprise(surprise())));
    await open(`/surprise?code=${code}`);
    expect(await screen.findByText(/This is what Ana sees/)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Make a guess" })).toBeNull();
    expect(readInvited()).toEqual([]);
  });

  it("starts with the switch on, and turning it off takes the alerts away", async () => {
    allow(true);
    invite();
    await open(`/surprise?code=${code}`);
    await waitFor(() => expect(scheduled.size).toBe(3));
    await open("/notifications");
    const toggle = await screen.findByRole("switch", { name: "Surprise dinners" });
    expect(toggle).toHaveProp("value", true);
    await fireEvent(toggle, "valueChange", false);
    await waitFor(() => expect(scheduled.size).toBe(0));
    await act(() => turnAlerts(true));
    expect(scheduled.size).toBe(3);
  });

  it.each(["{not json", "null", '[{"id":"x"}]', '{"owner":"sam","surprises":[{}]}'])(
    "opens the diary when what it kept is damaged: %s",
    async (damaged) => {
      jest.isolateModules(() => {
        const { saveSetting: save } = require("../src/settings");
        save("surprise-invitations", damaged);
        save("surprises-planned", damaged);
        expect(require("../src/invitations").readInvited()).toEqual([]);
        expect(require("../src/surprises").readPlanned()).toEqual([]);
      });
    },
  );
});
