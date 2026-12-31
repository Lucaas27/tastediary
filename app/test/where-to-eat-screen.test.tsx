import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import * as Location from "expo-location";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { eatTitle, eatWords, saidWords, whoWords } from "../src/eat-words";
import { refreshListContent, refreshLists } from "../src/lists";
import { refreshMeals } from "../src/meals";
import { forgetTaste } from "../src/my-taste";
import { type Kind, reloadPlaces, saveVisit, saveWant, today } from "../src/places";
import { forgetSetting } from "../src/settings";
import { refreshSharing } from "../src/sharing";
import { type Food, squareAt } from "../src/squares";
import { signOutAndClear } from "../src/sync";
import { keepTown, listedTowns } from "../src/towns";
import { savePlacesAround } from "../src/uk-places";

const mockListener = { startAsync: jest.fn(), stopAsync: jest.fn() };
jest.mock("expo", () => {
  const expo = jest.requireActual("expo");
  return {
    ...expo,
    requireOptionalNativeModule: (name: string) =>
      name === "VisitListener"
        ? {
            stateAsync: async () => ({ canListen: true, needsDownload: false }),
            startAsync: () => mockListener.startAsync(),
            stopAsync: () => mockListener.stopAsync(),
            cancelAsync: async () => undefined,
            addListener: () => ({ remove: () => undefined }),
          }
        : expo.requireOptionalNativeModule(name),
  };
});

const leeds = listedTowns().find(({ town }) => town.name === "Leeds")!.town;
/** Not quite in the middle, as nobody is. Somewhere else in each test, as the phone keeps the places it has. */
let here = { latitude: leeds.latitude + 0.00417, longitude: leeds.longitude };
const north = (metres: number, from = here) => ({
  longitude: from.longitude,
  latitude: from.latitude + metres / 111_195,
});
const placeInfo = (name: string, metres: number, kind: Kind = "Restaurant") => ({
  name,
  kind,
  overtureId: `uk-${name}`,
  address: `4 ${name} Street, Leeds`,
  position: north(metres),
});
/** The same in every test, as the app keeps the places it has. */
const nearby: [name: string, metres: number, food?: Food][] = [
  ["Noodle Yard", 200, "ramen"],
  ["Curry Yard", 250, "indian"],
];
/** The entry that Noodle Yard replaced in the files, if any. */
let replaced: string | undefined;
let meals: object[];
let asked: { method: string; path: string; text: string }[];
const scoresAsked = () => asked.filter(({ path }) => path === "/sharing/scores");
const person = (id: string, name: string) => ({ id, name, photo: null, joined: true });
const entry = (personId: string, name: string, metres: number, score?: number) => ({
  id: `${personId}-${name.replaceAll(" ", "-")}`,
  personId,
  addedAt: 1,
  kind: score ? "visit" : "want",
  body: {
    place: placeInfo(name, metres),
    ...(score && { visitedOn: "2026-12-01", score, dishes: [], dishRatings: [], photos: [] }),
  },
  comments: [],
  reactions: [],
});
let entries: ReturnType<typeof entry>[];
let isOnline: boolean;
/** Whoever shares scores, and the averages that they gave. */
let sharers: { id: string; name: string; photo: null; code: null; names: string[] }[];
/** For a slow answer about who shares. */
let sharingComes: Promise<void> | undefined;
let averages: { id: string; places: { overtureId: string; score: number }[] }[];
let averagesFail: boolean;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  forgetTaste();
  forgetSetting("town");
  here = { ...here, longitude: here.longitude + 0.0001 };
  entries = [];
  replaced = undefined;
  meals = [];
  sharers = [];
  averages = [];
  averagesFail = false;
  sharingComes = undefined;
  asked = [];
  isOnline = true;
  mockListener.startAsync.mockReset().mockResolvedValue("listening");
  mockListener.stopAsync.mockReset().mockResolvedValue([]);
  allow(true);
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "apple-token" } as never);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    asked.push({ method, path, text: typeof options?.body === "string" ? options.body : "" });
    if (!isOnline) throw new Error("no signal");
    if (path === "/places/current") return Response.json({ version: `v${here.longitude}` });
    if (path.startsWith("/places/")) {
      const places = nearby.map(([name, metres, food]) => {
        const { address: street, position } = placeInfo(name, metres);
        const { longitude, latitude } = position;
        const row = [`uk-${name}`, name, "Restaurant", street, longitude, latitude, 0.9, food];
        return replaced && name === "Noodle Yard"
          ? [...row, null, null, [[replaced, longitude, latitude]]]
          : row;
      });
      return Response.json({ places: path.endsWith(`/${squareAt(here)}`) ? places : [] });
    }
    const profile = { id: "me", name: "Lee", photo: null, signIns: ["apple"] };
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
    if (path === "/sharing") {
      await sharingComes;
      return Response.json({ people: sharers, requests: [], asked: [], links: 0, hidden: [] });
    }
    if (path === "/sharing/scores" && averagesFail) return new Response(null, { status: 500 });
    if (path === "/sharing/scores") return Response.json({ people: averages });
    if (path === "/meals") return Response.json({ meals, more: false });
    if (path === "/meals/mine") return Response.json({ meals: [], more: false });
    if (path === "/me") return Response.json(profile);
    if (path === "/lists") {
      const people = [person("me", "Lee"), person("ana", "Ana"), person("sam", "Sam")];
      const list = {
        id: "l1",
        name: "Fridays",
        audience: "people",
        ownerId: "me",
        news: 0,
        people,
      };
      return Response.json({ lists: [list], invitations: [] });
    }
    if (path.startsWith("/lists/l1/entries")) {
      return Response.json({ entries, guests: [], more: false, asOf: 1 });
    }
    if (path.startsWith("/diary/changes") && method === "GET") {
      return Response.json({ changes: [], next: 0, more: false });
    }
    if (method === "GET") throw new Error("no signal");
    return new Response(null, { status: 204 });
  });
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

function allow(granted: boolean) {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ granted } as never);
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({ granted } as never);
  jest
    .mocked(Location.getLastKnownPositionAsync)
    .mockImplementation(async () => ({ coords: { ...here, accuracy: 10 } }) as never);
}
const log = (
  name: string,
  metres: number,
  score: number,
  dishes: string[] = [],
  people: string[] = [],
) => saveVisit({ place: placeInfo(name, metres), score, visitedOn: today(), dishes, people });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const open = async () => {
  await renderRouter("./src/app", { initialUrl: "/where-to-eat" });
  await button(/^Coffee/);
};
async function join() {
  await signIn("apple");
  await refreshLists();
  await refreshListContent("l1");
}
async function hear(words: string) {
  mockListener.stopAsync.mockResolvedValue([words]);
  await press(eatWords.say);
  await press("Done");
}

it("is on both pages of Discover", async () => {
  await renderRouter("./src/app", { initialUrl: "/public" });
  await press(eatTitle);
  expect(await screen.findByRole("header", { name: eatTitle })).toBeOnTheScreen();
});

it("shows ideas straight away, each with its score and why", async () => {
  log("Spice House", 300, 9);
  await open();
  expect(
    await button(/^Spice House, Restaurant, 300 m, 9 out of 10, You gave it 9\.$/),
  ).toBeOnTheScreen();
  expect(screen.getByText(eatWords.opening)).toBeOnTheScreen();
  expect(screen.queryByText(eatWords.empty)).toBeNull();
});

it("never asks for scores from public lists", async () => {
  await signIn("apple");
  log("Spice House", 300, 9);
  await open();
  await button(/^Spice House/);
  expect(asked.filter(({ path }) => path.startsWith("/public/"))).toEqual([]);
});

it("says how to get ideas when the diary is empty and nobody shares anything", async () => {
  await signIn("apple");
  await open();
  expect(await screen.findByText(eatWords.noneYet)).toBeOnTheScreen();
  // They picked one already.
  await press("Coffee");
  expect(await screen.findByText(eatWords.none)).toBeOnTheScreen();
  expect(screen.queryByText(eatWords.noneYet)).toBeNull();
});

it("shows ten, and then ten more", async () => {
  for (let at = 0; at < 13; at += 1) log(`Place ${at}`, 100 + at, 8);
  await open();
  await button(/^Place 0,/);
  expect(screen.getAllByRole("button", { name: /^Place / })).toHaveLength(10);
  await press(eatWords.more);
  // The list draws more only once it knows how tall it is.
  const list = screen.getByTestId("ideas");
  await fireEvent(list, "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 9000 } },
  });
  await fireEvent(list, "contentSizeChange", 390, 1500);
  await waitFor(() => expect(screen.getAllByRole("button", { name: /^Place 12/ })).toHaveLength(1));
  expect(screen.getAllByRole("button", { name: /^Place / })).toHaveLength(13);
  expect(screen.queryByText(eatWords.more)).toBeNull();
});

it("works without an account or signal, from the diary", async () => {
  isOnline = false;
  log("Spice House", 300, 9);
  await open();
  expect(await button(/^Spice House/)).toBeOnTheScreen();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(scoresAsked()).toHaveLength(0);
});

describe("without location", () => {
  it("uses the town they chose last, and another is easy to choose", async () => {
    allow(false);
    keepTown(leeds);
    log("Spice House", 300, 9);
    await open();
    expect(await screen.findByText(eatWords.noLocation("Leeds"))).toBeOnTheScreen();
    // The street, as we don't know how far away it is.
    expect(await button(/^Spice House, Restaurant, Spice House Street, 9/)).toBeOnTheScreen();
    await press(/^Leeds, change area/);
    await fireEvent.changeText(screen.getByLabelText("Town"), "York");
    await press(/^York/);
    expect(await button(/^York, change area/)).toBeOnTheScreen();
    expect(screen.queryByText(/Location is off/)).toBeNull();
    expect(await screen.findByText(eatWords.noneWithoutAccount)).toBeOnTheScreen();
  });

  it("doesn't say it is off when the phone just can't find them", async () => {
    jest.mocked(Location.getLastKnownPositionAsync).mockRejectedValue(new Error("no fix"));
    log("Spice House", 300, 9);
    await open();
    expect(await screen.findByText(eatWords.notFound("Leeds"))).toBeOnTheScreen();
  });

  it("uses the town of the latest visit when they never chose one", async () => {
    allow(false);
    log("Spice House", 300, 9);
    await open();
    expect(await button(/^Leeds, change area/)).toBeOnTheScreen();
  });
});

it("picks by kind", async () => {
  log("Spice House", 300, 9);
  await open();
  await press("Ramen and noodles");
  expect(
    await button(/^Noodle Yard, Ramen and noodles, \d+ m, We don’t know of a score yet\.$/),
  ).toBeOnTheScreen();
  expect(screen.queryByText("Spice House")).toBeNull();
  // Again takes it away.
  await press("Ramen and noodles");
  expect(await button(/^Spice House/)).toBeOnTheScreen();
});

describe("a group", () => {
  it("is picked from people they share a list with", async () => {
    entries = [entry("ana", "Corner Curry", 400, 9), entry("sam", "Saffron Room", 500)];
    await join();
    log("Corner Curry", 400, 8);
    saveWant(placeInfo("Saffron Room", 500));
    await open();
    await press(/^Just me/);
    expect(await screen.findByText(whoWords.about)).toBeOnTheScreen();
    await fireEvent.press(
      await screen.findByRole("checkbox", { name: "Ana, Shares 1 list with you" }),
    );
    await fireEvent.press(await screen.findByRole("checkbox", { name: /^Sam/ }));
    await press(whoWords.done);
    expect(await button(/^3 of you/)).toBeOnTheScreen();
    expect(
      await button(
        /^Corner Curry.*8\.5 out of 10, You gave it 8 and Ana gave it 9\. New for Sam\.$/,
      ),
    ).toBeOnTheScreen();
    expect(await button(/^Saffron Room.*You and Sam both want to try it\.$/)).toBeOnTheScreen();
  });

  it("says so when there is nobody to pick", async () => {
    await open();
    await press(/^Just me/);
    expect(await screen.findByText(whoWords.nobody)).toBeOnTheScreen();
  });
});

describe("someone who shares scores", () => {
  const pri = { id: "pri", name: "Priya Shah", photo: null, code: null, names: ["Priya", "Pri"] };
  beforeEach(async () => {
    sharers = [pri];
    averages = [{ id: "pri", places: [{ overtureId: "uk-Noodle Yard", score: 9 }] }];
    await signIn("apple");
    await refreshSharing();
  });
  const pick = async () => {
    await press(/^Just me/);
    await fireEvent.press(
      await screen.findByRole("checkbox", { name: "Priya, Shares scores with you" }),
    );
    await press(whoWords.done);
  };
  const hers = /^Noodle Yard.*9 out of 10, Priya gave it 9\. New for you\.$/;

  it("can be picked without a list, and the server isn't told who is eating", async () => {
    await open();
    await pick();
    expect(await button(hers)).toBeOnTheScreen();
    expect(scoresAsked()).toHaveLength(1);
    const { latitude, longitude, km } = leeds;
    expect(JSON.parse(scoresAsked()[0]!.text)).toEqual({ latitude, longitude, km });
  });

  it.each([
    ["shows what they gave an entry that another replaced", false],
    ["keeps that hidden while a meal there waits for your score", true],
  ])("%s", async (_what, isHidden) => {
    replaced = "uk-Old Yard";
    // Newer files than those of the tests before.
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 1000 * 24 * 3_600_000);
    await savePlacesAround(here);
    clock.mockRestore();
    averages = [{ id: "pri", places: [{ overtureId: "uk-Old Yard", score: 9 }] }];
    if (isHidden) {
      sharers = [{ ...pri, meals: { mine: true, theirs: true }, agreement: "key" } as typeof pri];
      const place = placeInfo("Noodle Yard", 200);
      const said = { visitedOn: today(), score: 9, dishes: [], dishRatings: [], photos: [] };
      const guests = [{ id: "me", name: "Lee", photo: null }];
      meals = [
        { personId: "pri", id: "m1", body: { place, ...said }, guests, others: 0, parts: [] },
      ];
    }
    await act(async () => {
      await refreshSharing();
      await refreshMeals();
    });
    saveWant(placeInfo("Curry Yard", 250));
    await open();
    await button(/^Curry Yard/);
    const shown = screen.queryAllByRole("button", { name: /^Noodle Yard.*9 out of 10/ });
    expect(shown).toHaveLength(isHidden ? 0 : 1);
  });

  it("is asked about once for a town, and never with where they are", async () => {
    log("Spice House", 300, 9);
    await open();
    await waitFor(() => expect(scoresAsked()).toHaveLength(1));
    await press("Coffee");
    await press(eatWords.all);
    await press(/^Near me/);
    await press("Near me");
    await button(/^Spice House/);
    expect(scoresAsked()).toHaveLength(1);
    // The diary itself says where its places are.
    for (const { text, path } of asked.filter((one) => !one.path.startsWith("/diary"))) {
      expect(`${path} ${text}`).not.toContain(String(here.latitude));
    }
  });

  it("is where the scores come from when the diary is empty, and the screen says so", async () => {
    await open();
    expect(await button(/^Noodle Yard.*9 out of 10, Priya gave it 9\.$/)).toBeOnTheScreen();
    expect(screen.getByText(eatWords.empty)).toBeOnTheScreen();
  });

  it("is left out without a word when their scores can't be reached", async () => {
    averagesFail = true;
    log("Spice House", 300, 9);
    await open();
    expect(await button(/^Spice House/)).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("isn't told that a place is new for them when they were there with you", async () => {
    averages = [];
    log("Curry Yard", 250, 8, [], ["Pri"]);
    await open();
    await pick();
    expect(await button(/^Curry Yard.*You gave it 8\.$/)).toBeOnTheScreen();
  });

  it("still counts without signal, for a week", async () => {
    await open();
    await button(/^Noodle Yard/);
    isOnline = false;
    await renderRouter("./src/app", { initialUrl: "/where-to-eat" });
    await pick();
    expect(await button(hers)).toBeOnTheScreen();
    jest.spyOn(Date, "now").mockReturnValue(new Date().getTime() + 7 * 24 * 60 * 60 * 1000 + 1);
    await act(async () => void (await refreshSharing().catch(() => undefined)));
    const kept = db.getAllSync<{ body: string }>("SELECT body FROM answers");
    expect(JSON.stringify(kept)).not.toContain("Noodle Yard");
  });

  it("is asked about although the phone hadn't heard of them before it opened", async () => {
    sharers = [];
    await act(refreshSharing);
    sharers = [pri];
    let come = () => {};
    sharingComes = new Promise((resolve) => (come = resolve));
    await renderRouter("./src/app", { initialUrl: "/where-to-eat" });
    await act(async () => come());
    await pick();
    expect(await button(hers)).toBeOnTheScreen();
  });

  it("goes, with every score, when this screen hears that it stopped", async () => {
    await open();
    await button(/^Noodle Yard/);
    sharers = [];
    averages = [];
    await renderRouter("./src/app", { initialUrl: "/where-to-eat" });
    await press(/^Just me/);
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: /^Priya/ })).toBeNull());
    const kept = db.getAllSync<{ body: string }>("SELECT body FROM answers");
    expect(JSON.stringify(kept)).not.toContain("Noodle Yard");
  });

  it("doesn't count with scores from over a week ago, when there is no signal", async () => {
    await open();
    await button(/^Noodle Yard/);
    isOnline = false;
    jest.spyOn(Date, "now").mockReturnValue(new Date().getTime() + 8 * 24 * 60 * 60 * 1000);
    await renderRouter("./src/app", { initialUrl: "/where-to-eat" });
    await pick();
    await button(/^2 of you/);
    expect(screen.queryByRole("button", { name: /Priya gave/ })).toBeNull();
    const kept = db.getAllSync<{ body: string }>("SELECT body FROM answers");
    expect(JSON.stringify(kept)).not.toContain("Noodle Yard");
  });

  it("takes every score with them when it stops", async () => {
    await open();
    await button(/^Noodle Yard/);
    sharers = [];
    await act(refreshSharing);
    const kept = db.getAllSync<{ body: string }>("SELECT body FROM answers");
    expect(JSON.stringify(kept)).not.toContain("Noodle Yard");
    await waitFor(() => expect(screen.queryByRole("button", { name: /Priya gave/ })).toBeNull());
  });
});

describe("saying it", () => {
  it("fills in the town, the people and the food", async () => {
    sharers = [{ id: "pri", name: "P Shah", photo: null, code: null, names: ["Priya", "Mimi"] }];
    await join();
    await refreshSharing();
    await open();
    // Any of the names in the diary will do for someone who shares scores.
    await hear("For me, Ana, Sam and Mimi in Leeds, and we fancy a curry");
    expect(await button(/^Leeds, change area/)).toBeOnTheScreen();
    expect(await button(/^4 of you/)).toBeOnTheScreen();
    await waitFor(async () => expect(await button("Indian")).toBeSelected());
    expect(screen.queryByRole("alert")).toBeNull();
    const words = asked.map(({ text }) => text).join();
    expect(words).not.toMatch(/fancy|Ana|Mimi/);
  });

  it("leaves what wasn't said, and says what it didn't know", async () => {
    await join();
    await open();
    await hear("With Ana and Zoltan");
    expect(await screen.findByText(saidWords.missed(["Zoltan"]))).toBeOnTheScreen();
    expect(await button(/^2 of you/)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: /^Near me/ })).toBeOnTheScreen();
    await press("Coffee");
    expect(screen.queryByText(saidWords.missed(["Zoltan"]))).toBeNull();
  });
});

describe("a tap", () => {
  it("opens the page of a place in the diary", async () => {
    log("Spice House", 300, 9);
    await open();
    await press(/^Spice House/);
    expect(router.canGoBack()).toBe(true);
    await waitFor(() => expect(screen).toHavePathname(expect.stringMatching(/^\/place\//)));
  });

  it("opens a page to plan a visit there, which doesn't save the place", async () => {
    entries = [entry("ana", "Luna", 500, 8.5)];
    await join();
    await open();
    await press(/^Luna/);
    await press("Plan a visit");
    await waitFor(() => expect(screen).toHavePathname("/plan-visit"));
    expect(await screen.findByRole("button", { name: "Choose a day" })).toBeDisabled();
    expect((await screen.findAllByText("Luna")).length).toBeGreaterThan(0);
    expect(db.getAllSync("SELECT id FROM places")).toEqual([]);
  });

  it("opens a page to save another, or to log a visit there", async () => {
    entries = [entry("ana", "Luna", 500, 8.5)];
    await join();
    await open();
    await press(/^Luna/);
    await waitFor(() => expect(screen).toHavePathname("/idea"));
    expect(await screen.findByText("Ana gave it 8.5.")).toBeOnTheScreen();
    expect(screen.getByRole("link", { name: /^Maps/ })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: /Want to try/i })).toBeOnTheScreen();
    await press(/Log a visit/);
    await waitFor(() => expect(screen).toHavePathname("/log"));
    expect((await screen.findAllByText("Luna")).length).toBeGreaterThan(0);
  });
});
