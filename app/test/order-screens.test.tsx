import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Alert } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { forgetHaving, havingLine, readHaving, saveHaving } from "../src/having";
import { forgetTaste, type MyTaste, saveTaste } from "../src/my-taste";
import type { Suggestion } from "../src/order";
import {
  answerWords,
  checkWords,
  eachTimeWords,
  firstWords,
  orderTitle,
  problemWords,
  tasteWords,
  wayWords,
} from "../src/order-words";
import { reloadPlaces, saveVisit, saveWant, today } from "../src/places";
import { readRecords } from "../src/records";
import { forgetSetting, readSetting, saveSetting } from "../src/settings";
import { squareAt } from "../src/squares";
import { signOutAndClear } from "../src/sync";
import { savePlacesAround } from "../src/uk-places";
import { downloadWords } from "../src/voice-words";

const { orderFrom } = jest.requireActual<{
  orderFrom: (body: unknown) => unknown;
}>("../../server/src/order-picks.ts");

const mockRead = jest.fn();
const mockListener = {
  stateAsync: jest.fn(),
  startAsync: jest.fn(),
  stopAsync: jest.fn(),
  cancelAsync: jest.fn(async () => undefined),
};
const mockHandlers = new Map<string, (event: object) => void>();
jest.mock("expo", () => {
  const expo = jest.requireActual("expo");
  return {
    ...expo,
    requireNativeModule: (name: string) =>
      name === "MenuReader" ? { readAsync: mockRead } : expo.requireNativeModule(name),
    requireOptionalNativeModule: (name: string) =>
      name === "VisitListener"
        ? {
            stateAsync: () => mockListener.stateAsync(),
            startAsync: (expected: string[]) => mockListener.startAsync(expected),
            stopAsync: () => mockListener.stopAsync(),
            cancelAsync: () => mockListener.cancelAsync(),
            addListener: (event: string, handler: (one: object) => void) => {
              mockHandlers.set(event, handler);
              return { remove: () => mockHandlers.delete(event) };
            },
          }
        : expo.requireOptionalNativeModule(name),
  };
});

const line = (text: string, top: number, left = 50) => ({
  text,
  left,
  top,
  width: text.length * 15,
  height: 30,
});
const menu = {
  width: 1000,
  height: 1500,
  lines: [
    line("Test Curry House", 20),
    line("Black daal", 100),
    line("7", 100, 800),
    line("Onion bhaji", 200),
    line("5.50", 200, 800),
    line("Pork vindaloo", 300),
    line("12", 300, 800),
    line("Mushroom masala", 400),
    line("11", 400, 800),
  ],
};
type Sent = { menu: { name: string }[]; taste: Record<string, unknown> };
let asked: { method: string; path: string; body: unknown; text: string }[];
let isOn: boolean;
/** The real places that the made-up server has, by name: how far north they are, in metres. */
let nearby: Record<string, number>;
/** How sure we are that each exists. */
let sureness: Record<string, number>;
/** The IDs of the entries that a place nearby replaced. */
let replaced: Record<string, string[]>;
/** Somewhere else in each test, as the phone keeps the places it has. */
let spot = { longitude: -2.2374, latitude: 53.4809 };
const north = (metres: number) => ({
  ...spot,
  latitude: spot.latitude + metres / 111_195,
});
let suggest: (order: Sent) => Response | Promise<Response>;
const orders = () =>
  asked.filter(({ method, path }) => method === "POST" && path === "/what-to-order");

const pick = (
  order: Sent,
  name: string,
  from: Suggestion["why"][number]["from"],
  item: number,
  words: string,
): Suggestion => ({
  dish: order.menu.findIndex((one) => one.name === name),
  name,
  why: [{ from, item, name: words }],
});
const likes: MyTaste = {
  loves: ["crispy things"],
  notKeen: ["mushrooms"],
  neverEats: ["pork"],
};

beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  for (const name of ["order", "order-server", "nearby-hidden"] as const) {
    forgetSetting(name);
  }
  forgetTaste();
  forgetHaving();
  asked = [];
  isOn = true;
  spot = { ...spot, longitude: spot.longitude - 0.2 };
  nearby = {};
  sureness = {};
  replaced = {};
  suggest = (order) =>
    Response.json({
      picks: [
        pick(order, "Black daal", "dishes", 0, "Black daal"),
        pick(order, "Onion bhaji", "loves", 0, "crispy things"),
      ],
      skip: [pick(order, "Mushroom masala", "notKeen", 0, "mushrooms")],
      leftOut: [pick(order, "Pork vindaloo", "neverEats", 0, "pork")],
    });
  mockHandlers.clear();
  mockRead.mockReset().mockResolvedValue(menu);
  mockListener.stateAsync.mockResolvedValue({
    canListen: true,
    needsDownload: false,
  });
  mockListener.startAsync.mockReset().mockResolvedValue("listening");
  mockListener.stopAsync.mockReset().mockResolvedValue([]);
  jest
    .mocked(ImagePicker.launchImageLibraryAsync)
    .mockClear()
    .mockImplementation(async () => {
      const file = new File(Paths.cache, "ImagePicker", "menu.heic");
      await file.write("menu");
      return {
        canceled: false,
        assets: [{ uri: file.uri, width: 3000, height: 4000 }],
      } as never;
    });
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted: false } as never);
  jest.mocked(Location.requestForegroundPermissionsAsync).mockReset();
  jest.mocked(Location.getLastKnownPositionAsync).mockReset().mockResolvedValue(null);
  jest.mocked(Location.getCurrentPositionAsync).mockReset();
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "apple-token" } as never);
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const text = typeof options?.body === "string" ? options.body : "";
    const body: unknown = text ? JSON.parse(text) : undefined;
    asked.push({ method, path, body, text });
    if (path === "/what-to-order") {
      return method === "GET" ? Response.json({ on: isOn }) : suggest(body as Sent);
    }
    if (path === "/places/current") return Response.json({ version: "v1" });
    if (path.startsWith("/places/")) {
      const places = Object.entries(nearby).map(([name, metres]) => {
        const { longitude, latitude } = north(metres);
        return [
          `uk-${name}`,
          name,
          "Restaurant",
          "2 Real Street",
          longitude,
          latitude,
          sureness[name] ?? 0.9,
          null,
          null,
          null,
          replaced[name]?.map((id) => [id, longitude, latitude]),
        ];
      });
      return Response.json({
        places: path.endsWith(`/${squareAt(spot)}`) ? places : [],
      });
    }
    const profile = {
      id: "p1",
      name: "Sam",
      photo: null,
      signIns: ["apple"],
    };
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
    if (path === "/me") return Response.json(profile);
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

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
function logTheDiary() {
  saveVisit({
    place: {
      name: "Test Curry House",
      kind: "Restaurant",
      address: "1 Secret Street",
    },
    score: 9,
    visitedOn: `${today().slice(0, 4)}-01-02`,
    dishes: ["Black daal"],
    dishRatings: [{ dish: "Black daal", rating: "loved" }],
    people: ["Secret Person"],
    note: "Secret note",
  });
}

/** Signed in, turned on, with a taste and a place, and past the first question to the page before the menu. */
async function open({ taste = likes }: { taste?: MyTaste } = {}) {
  await signIn("apple");
  logTheDiary();
  saveSetting("order", "on");
  saveSetting("order-server", "on");
  saveTaste(taste);
  await renderRouter("./src/app", { initialUrl: "/order" });
  await press(tasteWords.skip);
}
async function choosePlace() {
  await press("Choose place");
  await press(/^Test Curry House/);
  await press(eachTimeWords.next);
}
async function scan() {
  await choosePlace();
  await press(eachTimeWords.library);
}

describe("the button", () => {
  it.each(["/lists", "/public"])("isn't on %s while the server has it off", async (page) => {
    isOn = false;
    await renderRouter("./src/app", { initialUrl: page });
    await waitFor(() => expect(asked.some(({ path }) => path === "/what-to-order")).toBe(true));
    expect(screen.queryByText(orderTitle)).toBeNull();
  });

  it.each(["/lists", "/public"])("is on %s once it is on", async (page) => {
    await renderRouter("./src/app", { initialUrl: page });
    await press(orderTitle);
    expect(await screen.findByText(firstWords.menu)).toBeOnTheScreen();
    expect(screen.getByText(firstWords.never)).toBeOnTheScreen();
  });

  it("leaves the page about someone's taste where it was", async () => {
    saveTaste(likes);
    await renderRouter("./src/app", { initialUrl: "/taste" });
    expect(await screen.findByText("Five visits to go")).toBeOnTheScreen();
    expect(screen.queryByText(checkWords.title)).toBeNull();
  });

  it("goes again, and stays without signal", async () => {
    saveSetting("order-server", "on");
    isOn = false;
    await renderRouter("./src/app", { initialUrl: "/lists" });
    await waitFor(() => expect(screen.queryByText(orderTitle)).toBeNull());
  });

  it("can't be passed by a link while it is off", async () => {
    isOn = false;
    await renderRouter("./src/app", { initialUrl: "/order" });
    expect(await screen.findByRole("header", { name: "Discover" })).toBeOnTheScreen();
    expect(screen.queryByText(firstWords.menu)).toBeNull();
  });
});

describe("the taste", () => {
  async function first() {
    saveSetting("order-server", "on");
    await renderRouter("./src/app", { initialUrl: "/order" });
    await press(firstWords.yes);
  }
  const hear = async (words: string) => {
    await press(tasteWords.say);
    await act(async () => mockHandlers.get("words")?.({ words }));
    mockListener.stopAsync.mockResolvedValue([words]);
    await press("Done");
  };

  const again = async (page: "/order" | "/my-taste" = "/order") => {
    await screen.unmount();
    await renderRouter("./src/app", { initialUrl: page });
  };

  it("is asked each time it opens, whatever someone chose before", async () => {
    await first();
    expect(await screen.findByText(tasteWords.about)).toBeOnTheScreen();
    expect(await button(tasteWords.say)).toBeOnTheScreen();
    await press(tasteWords.skip);
    expect(await screen.findByText(eachTimeWords.fancy)).toBeOnTheScreen();
    expect(readSetting("taste")).toBeUndefined();

    await again();
    expect(await screen.findByText(tasteWords.about)).toBeOnTheScreen();
    await press(tasteWords.tap);
    // Nothing was said, so there is nothing to check.
    expect(await screen.findByText(tasteWords.title)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: tasteWords.skip })).toBeNull();
    await press("Pizza");
    // The cross goes on, and keeps nothing.
    await press("Close");
    expect(await screen.findByText(eachTimeWords.fancy)).toBeOnTheScreen();
    expect(readSetting("taste")).toBeUndefined();

    await again();
    expect(await screen.findByText(tasteWords.about)).toBeOnTheScreen();
    await press(tasteWords.tap);
    await press("Pizza");
    await press(checkWords.yes);
    expect(await screen.findByText("Loves pizza.")).toBeOnTheScreen();
    await again();
    expect(await screen.findByText(tasteWords.about)).toBeOnTheScreen();
  });

  it("shows a taste they have as told, and changes nothing by itself", async () => {
    saveTaste(likes);
    const kept = readSetting("taste");
    await first();
    expect(await screen.findByText("Crispy things")).toBeOnTheScreen();
    expect(screen.getByText("Mushrooms")).toBeOnTheScreen();
    expect(screen.getByText("Pork")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: checkWords.remove })).toBeNull();
    await press(tasteWords.skip);
    expect(await screen.findByText(eachTimeWords.fancy)).toBeOnTheScreen();
    expect(readSetting("taste")).toBe(kept);

    await again();
    await press(checkWords.sayMore);
    await act(async () => mockHandlers.get("words")?.({ words: "I love ramen" }));
    mockListener.stopAsync.mockResolvedValue(["I love ramen"]);
    await press("Done");
    expect(await screen.findByText(checkWords.title)).toBeOnTheScreen();
    expect(await button("Crispy things")).toBeSelected();
    expect(await button("Ramen")).toBeSelected();
    expect(readSetting("taste")).toBe(kept);
    await press(checkWords.yes);
    expect(readSetting("taste")).toBe(
      JSON.stringify({ ...likes, loves: ["crispy things", "ramen"] }),
    );
  });

  it("comes first from Add, Change and Settings too, with a cross that goes back", async () => {
    await first();
    await press(tasteWords.skip);
    await press(`${eachTimeWords.add} taste`);
    expect(await screen.findByText(tasteWords.about)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: tasteWords.skip })).toBeNull();
    await press("Close");
    expect(await screen.findByText(eachTimeWords.fancy)).toBeOnTheScreen();
    await act(() => saveTaste(likes));
    await press(`${eachTimeWords.change} taste`);
    expect(await screen.findByText("Crispy things")).toBeOnTheScreen();

    await again("/my-taste");
    expect(await screen.findByText(tasteWords.about)).toBeOnTheScreen();
    expect(await button("Close")).toBeOnTheScreen();
    expect(await button(checkWords.remove)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: tasteWords.skip })).toBeNull();
    await press(tasteWords.tap);
    expect(await button("Crispy things")).toBeSelected();
    expect(await button(checkWords.remove)).toBeOnTheScreen();
  });

  it("isn't asked again after choosing a place, or for another menu", async () => {
    await open();
    await scan();
    await screen.findByText(answerWords.title);
    expect(screen.queryByText(tasteWords.about)).toBeNull();
    suggest = () => Response.json({ picks: [], skip: [], leftOut: [] });
    await press(answerWords.else);
    await press(wayWords.scan);
    expect(await screen.findByText(eachTimeWords.fancy)).toBeOnTheScreen();
    expect(screen.queryByText(tasteWords.about)).toBeNull();
  });

  it("is sorted on the phone, and kept only on Continue", async () => {
    await first();
    await hear("I love curry, I’m not keen on mushrooms and I never eat pork");
    expect(await screen.findByText(checkWords.title)).toBeOnTheScreen();
    expect(await button("Curry")).toBeSelected();
    expect(await button("Mushrooms")).toBeSelected();
    expect(await button("Pork")).toBeSelected();
    expect(readSetting("taste")).toBeUndefined();
    // Nothing that was said went anywhere.
    expect(asked.map(({ text }) => text).join("")).not.toMatch(/curry|pork/i);

    await press("Curry");
    await press("Pizza");
    await press(checkWords.sayMore);
    await act(async () => mockHandlers.get("words")?.({ words: "I love ramen" }));
    mockListener.stopAsync.mockResolvedValue(["I love ramen"]);
    await press("Done");
    expect(await button("Ramen")).toBeSelected();
    expect(await button("Pizza")).toBeSelected();
    expect(await button("Pork")).toBeSelected();
    expect(await button("Curry")).not.toBeSelected();
    await press(checkWords.yes);
    expect(
      await screen.findByText("Loves pizza and ramen. Not keen on mushrooms. Never eats pork."),
    ).toBeOnTheScreen();
  });

  it("opens the choices when nothing could be sorted", async () => {
    await first();
    await hear("Can I have the bill please");
    expect(await screen.findByText(tasteWords.unsorted)).toBeOnTheScreen();
  });

  it("takes anything typed", async () => {
    await first();
    await press(tasteWords.tap);
    await press(`${checkWords.more}, I never eat`);
    await fireEvent.changeText(await screen.findByLabelText(checkWords.search), "Nan’s trifle");
    await press(checkWords.add("Nan’s trifle"));
    await press(checkWords.done);
    await press(checkWords.yes);
    expect(await screen.findByText("Never eats Nan’s trifle.")).toBeOnTheScreen();
  });

  it("goes straight to the choices on a phone that can't listen", async () => {
    mockListener.stateAsync.mockResolvedValue({
      canListen: false,
      needsDownload: false,
    });
    await first();
    expect(await button("Curry")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: checkWords.sayMore })).toBeNull();
    expect(screen.queryByRole("button", { name: tasteWords.say })).toBeNull();
    await press(tasteWords.skip);
    expect(await screen.findByText(eachTimeWords.fancy)).toBeOnTheScreen();
    await again();
    expect(await button("Curry")).toBeOnTheScreen();
    expect(await button(tasteWords.skip)).toBeOnTheScreen();
  });

  it("listens at once from the choices, and goes back to them with nothing lost", async () => {
    await first();
    await press(tasteWords.tap);
    await press("Pizza");
    expect(screen.queryByRole("button", { name: tasteWords.say })).toBeNull();
    await press(checkWords.sayMore);
    await waitFor(() => expect(mockListener.startAsync).toHaveBeenCalledTimes(1));
    // What to talk about is behind the panel.
    await screen.findByText(tasteWords.about, { includeHiddenElements: true });
    await press("Cancel");
    expect(await button("Pizza")).toBeSelected();
    expect(screen.queryByText(tasteWords.about)).toBeNull();

    // The cross, once it has stopped listening.
    await press(checkWords.sayMore);
    await button("Done");
    await act(async () => mockHandlers.get("stopped")?.({ why: "interrupted" }));
    await fireEvent.press(screen.getByLabelText("Close", { includeHiddenElements: true }));
    expect(await button("Pizza")).toBeSelected();
    await press(checkWords.yes);
    expect(await screen.findByText("Loves pizza.")).toBeOnTheScreen();
  });

  it("stays on the choices when the microphone is off, or the language must download", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await first();
    await press(tasteWords.tap);
    await press("Pizza");
    mockListener.startAsync.mockResolvedValueOnce("denied");
    await press(checkWords.sayMore);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(await button("Pizza")).toBeSelected();

    mockListener.stateAsync.mockResolvedValue({ canListen: true, needsDownload: true });
    await press(checkWords.sayMore);
    expect(await screen.findByText(downloadWords.title)).toBeOnTheScreen();
  });

  it("leaves nothing that an older version kept when someone signs out", async () => {
    saveSetting("taste-asked", "yes");
    await act(signOutAndClear);
    expect(readSetting("taste-asked")).toBeUndefined();
  });

  it("is deleted from Settings, and goes when someone signs out", async () => {
    saveTaste(likes);
    saveSetting("order-server", "on");
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await renderRouter("./src/app", { initialUrl: "/settings" });
    await press(eachTimeWords.taste);
    await press(checkWords.remove);
    expect(readSetting("taste")).toBeDefined();
    await act(async () =>
      alert.mock.lastCall?.[2]?.find(({ text }) => text === checkWords.removeYes)?.onPress?.(),
    );
    expect(readSetting("taste")).toBeUndefined();

    await act(() => saveTaste(likes));
    await act(signOutAndClear);
    expect(readSetting("taste")).toBeUndefined();
    expect(readSetting("order")).toBe("off");
  });
});

describe("asking", () => {
  it("sends the menu and a short summary, and nothing else", async () => {
    await open();
    await choosePlace();
    await press("Comfort food");
    await fireEvent.changeText(
      screen.getByLabelText(eachTimeWords.fancy),
      "Something with lentils",
    );
    await press(eachTimeWords.library);
    await screen.findByText(answerWords.title);
    expect(orders()).toHaveLength(1);
    const [{ body, text }] = orders() as [(typeof asked)[number]];
    expect(body).toEqual({
      menu: [
        { name: "Black daal", pence: 700 },
        { name: "Onion bhaji", pence: 550 },
        { name: "Pork vindaloo", pence: 1200 },
        { name: "Mushroom masala", pence: 1100 },
      ],
      taste: {
        ...likes,
        dishes: [{ name: "Black daal", rating: "loved" }],
        kinds: [],
        fancies: "comfort food and Something with lentils",
      },
    });
    expect(orderFrom(body)).toEqual(body);
    expect(text).not.toMatch(/secret|test curry|20\d\d|file:|p1/i);
    // The photo is gone, and today's wish wasn't kept.
    const left = ["ImagePicker", "ImageManipulator"].flatMap((name) => {
      const folder = new Directory(Paths.cache, name);
      return folder.exists ? folder.list() : [];
    });
    expect(left).toEqual([]);
    const settings = db.getAllSync<{ value: string }>("SELECT value FROM settings");
    expect(JSON.stringify(settings)).not.toMatch(/lentils|comfort/);
  });

  it("says why, what to skip and what was left out", async () => {
    await open();
    await scan();
    expect(
      await screen.findByText(
        "Test Curry House, based on 1 visit. We’re still learning your taste.",
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText("You loved it here in January.")).toBeOnTheScreen();
    expect(screen.getByText("New for you. You love crispy things.")).toBeOnTheScreen();
    expect(screen.getByText("You’re not keen on mushrooms.")).toBeOnTheScreen();
    expect(screen.getByText(/^Left out: 1 dish that may have pork\./)).toBeOnTheScreen();
    expect(screen.getByText(checkWords.allergy)).toBeOnTheScreen();
  });

  it("asks again without the dishes it showed, and keeps a ticked one", async () => {
    await open();
    await scan();
    await fireEvent.press(await screen.findByRole("checkbox", { name: /^Black daal/ }));
    suggest = (order) =>
      Response.json({
        picks: [pick(order, "Pork vindaloo", "loves", 0, "crispy things")],
        skip: [],
        leftOut: [],
      });
    await act(() => saveTaste({ ...likes, neverEats: [] }));
    await press(answerWords.else);
    expect(await screen.findByRole("checkbox", { name: /^Pork vindaloo/ })).toBeOnTheScreen();
    expect(screen.getByRole("checkbox", { name: /^Black daal/ })).toBeChecked();
    expect((orders()[1]!.body as Sent).menu).toEqual([{ name: "Pork vindaloo", pence: 1200 }]);
    // Then there is nothing left to ask about.
    await press(answerWords.else);
    expect(await screen.findByText(problemWords["no-more"].title)).toBeOnTheScreen();
    expect(orders()).toHaveLength(2);
    await press("Back");
    expect(await screen.findByText(answerWords.title)).toBeOnTheScreen();
  });

  it("says that nothing fits when no part of the answer holds up", async () => {
    await open();
    suggest = (order) =>
      Response.json({
        picks: [
          pick(order, "Pork vindaloo", "loves", 0, "crispy things"),
          {
            dish: 0,
            name: "Free wine",
            why: [{ from: "loves", item: 0, name: "crispy things" }],
          },
        ],
        skip: [],
        leftOut: [],
      });
    await scan();
    expect(await screen.findByText(problemWords["no-match"].title)).toBeOnTheScreen();
  });

  it.each([
    [422, "no_taste", "no-taste"],
    [422, "no_match", "no-match"],
    [429, "you", "you"],
    [429, "everyone", "everyone"],
    [429, "too-fast", "too-fast"],
    [503, "failed", "failed"],
    [503, "off", "off"],
    [401, "signed_out", "signed-out"],
  ] as const)("says what is wrong after %i %s, and what to do", async (status, error, problem) => {
    await open();
    suggest = () => Response.json({ error }, { status });
    await scan();
    const { title, text, way } = problemWords[problem];
    expect(await screen.findByText(title)).toBeOnTheScreen();
    expect(screen.getByText(text)).toBeOnTheScreen();
    expect(await button(wayWords[way])).toBeEnabled();
  });

  it("asks about the same menu again after there was no signal", async () => {
    await open();
    const works = suggest;
    suggest = () => {
      throw new Error("no signal");
    };
    await scan();
    expect(await screen.findByText(problemWords.offline.title)).toBeOnTheScreen();
    suggest = works;
    await press(wayWords.again);
    expect(await screen.findByText(answerWords.title)).toBeOnTheScreen();
    expect(mockRead).toHaveBeenCalledTimes(1);
  });

  it("says that a menu can't be read", async () => {
    await open();
    mockRead.mockResolvedValue({ ...menu, lines: [] });
    await scan();
    expect(await screen.findByText(/^No words found/)).toBeOnTheScreen();
    expect(orders()).toEqual([]);
  });

  it("wants an account, and a taste, before it reads a menu", async () => {
    saveSetting("order", "on");
    saveSetting("order-server", "on");
    await renderRouter("./src/app", { initialUrl: "/order" });
    await press(tasteWords.skip);
    await press(eachTimeWords.library);
    expect(await screen.findByText(problemWords["signed-out"].title)).toBeOnTheScreen();
    await act(async () => void (await signIn("apple")));
    await press(eachTimeWords.carryOn);
    await press(eachTimeWords.library);
    expect(await screen.findByText(problemWords["no-taste"].text)).toBeOnTheScreen();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });
});

describe("guessing the place", () => {
  const permission = (answer: object) =>
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(answer as never);
  const askedFor = jest.mocked(Location.requestForegroundPermissionsAsync);
  const reading = (accuracy: number) => ({ coords: { ...spot, accuracy } }) as never;
  const readAt = (accuracy: number) =>
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue(reading(accuracy));

  it("asks for location when the phone never has, and then guesses", async () => {
    nearby = { "Real Bistro": 20 };
    permission({ granted: false, canAskAgain: true });
    askedFor.mockResolvedValue({ granted: true } as never);
    readAt(10);
    await open();
    expect(await screen.findByText("Real Bistro")).toBeOnTheScreen();
    expect(screen.getByText(eachTimeWords.here)).toBeOnTheScreen();
    expect(askedFor).toHaveBeenCalledTimes(1);
  });

  it("never asks again once it was refused", async () => {
    permission({ granted: false, canAskAgain: false });
    await open();
    expect(await screen.findByText(eachTimeWords.choosePlace)).toBeOnTheScreen();
    expect(askedFor).not.toHaveBeenCalled();
  });

  it("asks once, and leaves it at that when the answer is no", async () => {
    permission({ granted: false, canAskAgain: true });
    askedFor.mockImplementation(async () => {
      permission({ granted: false, canAskAgain: false });
      return { granted: false, canAskAgain: false } as never;
    });
    await open();
    expect(await screen.findByText(eachTimeWords.choosePlace)).toBeOnTheScreen();
    await press("Change taste");
    await press("Close");
    expect(await screen.findByText(eachTimeWords.choosePlace)).toBeOnTheScreen();
    expect(askedFor).toHaveBeenCalledTimes(1);
  });

  it("doesn't ask over the first words or the questions about taste", async () => {
    permission({ granted: false, canAskAgain: true });
    askedFor.mockResolvedValue({ granted: false, canAskAgain: false } as never);
    saveSetting("order-server", "on");
    await renderRouter("./src/app", { initialUrl: "/order" });
    await screen.findByText(firstWords.menu);
    await press(firstWords.yes);
    await screen.findByText(tasteWords.about);
    expect(askedFor).not.toHaveBeenCalled();
    await press(tasteWords.skip);
    await waitFor(() => expect(askedFor).toHaveBeenCalledTimes(1));
  });

  it("takes the really nearest, also when one further away is better known", async () => {
    nearby = { "Small Bistro": 20, "Famous Chain": 200 };
    sureness = { "Small Bistro": 0.5, "Famous Chain": 1 };
    permission({ granted: true });
    readAt(10);
    await open();
    expect(await screen.findByText("Small Bistro")).toBeOnTheScreen();
  });

  it("guesses their own when the entry that is nearest replaced it", async () => {
    saveWant({
      name: "Old Bistro",
      kind: "Restaurant",
      overtureId: "old-id",
      position: north(95),
    });
    nearby = { "New Bistro": 5 };
    replaced = { "New Bistro": ["old-id"] };
    permission({ granted: true });
    readAt(10);
    await open();
    expect(await screen.findByText("Old Bistro")).toBeOnTheScreen();
    expect(screen.queryByText("New Bistro")).toBeNull();
  });

  it("passes over a doubtful place for a shown one further away", async () => {
    nearby = { "Closed Bistro": 5, "Real Bistro": 30 };
    sureness = { "Closed Bistro": 0.4 };
    permission({ granted: true });
    readAt(10);
    await open();
    expect(await screen.findByText("Real Bistro")).toBeOnTheScreen();
    expect(screen.queryByText("Closed Bistro")).toBeNull();
  });

  it("leaves out the new public name of a saved place that was joined", async () => {
    saveWant({ name: "Old Bistro", kind: "Restaurant", overtureId: "old-id", position: north(5) });
    nearby = { "New Bistro": 5 };
    replaced = { "New Bistro": ["old-id"] };
    await act(async () => void (await savePlacesAround(spot)));
    mockRead.mockResolvedValue({
      ...menu,
      lines: [line("NEW BISTRO", 20), ...menu.lines.slice(1)],
    });
    await open();
    await press("Choose place");
    await press(/^Old Bistro/);
    await press(eachTimeWords.next);
    await press(eachTimeWords.library);
    await waitFor(() => expect(orders()).toHaveLength(1));
    const sent = (orders()[0]!.body as Sent).menu.map(({ name }) => name);
    expect(sent).toContain("Black daal");
    expect(sent).not.toContain("New bistro");
  });

  it("never guesses a doubtful place, but keeps its name out of what is sent", async () => {
    nearby = { "Test Curry House": 5 };
    sureness = { "Test Curry House": 0.4 };
    permission({ granted: true });
    readAt(10);
    await open();
    expect(await screen.findByText(eachTimeWords.choosePlace)).toBeOnTheScreen();
    expect(screen.queryByText(eachTimeWords.here)).toBeNull();
    await press(eachTimeWords.library);
    await screen.findByText(answerWords.title);
    expect(orders()[0]!.text).not.toMatch(/test curry/i);
  });

  it("guesses a place of their own, also when the public list doubts it", async () => {
    saveWant({
      name: "Real Bistro",
      kind: "Restaurant",
      overtureId: "uk-Real Bistro",
      position: north(10),
    });
    nearby = { "Real Bistro": 10 };
    sureness = { "Real Bistro": 0.4 };
    permission({ granted: true });
    readAt(10);
    await open();
    expect(await screen.findByText("Real Bistro")).toBeOnTheScreen();
    expect(screen.getByText(eachTimeWords.here)).toBeOnTheScreen();
  });

  it("looks further when the reading is poor", async () => {
    nearby = { "Real Bistro": 100 };
    permission({ granted: true });
    readAt(100);
    await open();
    expect(await screen.findByText("Real Bistro")).toBeOnTheScreen();
  });

  it.each([
    ["100 m away when the reading is good", 10, 100],
    ["more than 150 m away", 190, 160],
    ["from a rough reading", 2000, 10],
  ])("guesses nothing %s", async (_, accuracy, metres) => {
    nearby = { "Real Bistro": metres };
    permission({ granted: true });
    readAt(accuracy);
    await open();
    expect(await screen.findByText(eachTimeWords.choosePlace)).toBeOnTheScreen();
    expect(screen.queryByText(eachTimeWords.here)).toBeNull();
  });

  it("prefers a place of their own that is about as close", async () => {
    saveWant({ name: "My Cafe", kind: "Coffee", position: north(50) });
    nearby = { "Real Bistro": 10 };
    permission({ granted: true });
    readAt(20);
    await open();
    expect(await screen.findByText("My Cafe")).toBeOnTheScreen();
  });

  it("never replaces a place they chose, however late it comes", async () => {
    nearby = { "Real Bistro": 10 };
    permission({ granted: true });
    let arrive: (found: never) => void = () => undefined;
    jest
      .mocked(Location.getCurrentPositionAsync)
      .mockReturnValue(new Promise((resolve) => (arrive = resolve as never)));
    await open();
    await choosePlace();
    await act(async () => arrive(reading(10)));
    expect(screen.getByText("Test Curry House")).toBeOnTheScreen();
    expect(screen.queryByText("Real Bistro")).toBeNull();
  });

  it("doesn't change the place of an order that is being asked about", async () => {
    nearby = { "Real Bistro": 10 };
    permission({ granted: true });
    let arrive: (found: never) => void = () => undefined;
    jest
      .mocked(Location.getCurrentPositionAsync)
      .mockReturnValue(new Promise((resolve) => (arrive = resolve as never)));
    let answer = () => undefined as void;
    const works = suggest;
    suggest = (order) =>
      new Promise((resolve) => (answer = () => void resolve(works(order) as Response)));
    await open();
    await press(eachTimeWords.library);
    await waitFor(() => expect(orders()).toHaveLength(1));
    await act(async () => arrive(reading(10)));
    await act(async () => answer());
    expect(await screen.findByText(/^Based on 1 visit/)).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole("checkbox", { name: /^Onion bhaji/ }));
    await press(answerWords.having);
    expect(readHaving()?.place).toBeUndefined();
  });

  it("keeps the names of places close by out of what is sent, as a guess may be wrong", async () => {
    nearby = { "Real Bistro": 10, "Test Curry House": 120 };
    permission({ granted: true });
    readAt(10);
    await open();
    await screen.findByText("Real Bistro");
    await press(eachTimeWords.library);
    await screen.findByText(answerWords.title);
    expect(orders()[0]!.text).not.toMatch(/test curry|real bistro/i);
  });
});

describe("without a place", () => {
  it("goes from a photo to the suggestions, and never to the places", async () => {
    await open();
    await press(eachTimeWords.library);
    expect(
      await screen.findByText("Based on 1 visit. We’re still learning your taste."),
    ).toBeOnTheScreen();
    expect(screen.getByText("You loved it at Test Curry House.")).toBeOnTheScreen();
    expect(orders()).toHaveLength(1);
  });

  it("remembers the dishes, asks about the meal, and fills them in once a place is chosen", async () => {
    await open();
    await press(eachTimeWords.library);
    await fireEvent.press(await screen.findByRole("checkbox", { name: /^Onion bhaji/ }));
    await press(answerWords.having);
    expect(readHaving()).toMatchObject({
      dishes: ["Onion bhaji"],
      day: today(),
    });
    expect(readHaving()).not.toHaveProperty("place");

    await press("Having Onion bhaji. Tap to log it when you’re done.");
    expect(await screen.findByText("Where did you go?")).toBeOnTheScreen();
    await press(/^Test Curry House/);
    expect(await screen.findByRole("button", { name: /^Onion bhaji/ })).toBeOnTheScreen();
    await press("8");
    await press("Save visit");
    await waitFor(() => expect(readRecords().visits).toHaveLength(2));
    expect(readSetting("having")).toBeUndefined();
  });

  it("stops asking once a visit since then must be that meal", async () => {
    const isAsking = () => screen.queryByText(/^Having Onion bhaji/) !== null;
    const place = { name: "Another Cafe", kind: "Coffee" } as const;
    // Logged before they ordered, so it is another meal.
    saveVisit({ place, score: 7, visitedOn: today(), dishes: ["Toast"] });
    saveSetting("sign-in-offered", "yes");
    await renderRouter("./src/app", { initialUrl: "/" });
    await act(async () => saveHaving({ dishes: ["Onion bhaji"] }));
    expect(isAsking()).toBe(true);
    await act(async () => saveVisit({ place, score: 7, visitedOn: "2020-01-01", dishes: [] }));
    expect(isAsking()).toBe(true);
    await act(async () => saveVisit({ place, score: 7, visitedOn: today(), dishes: [] }));
    expect(isAsking()).toBe(false);
  });
});

describe("having these", () => {
  const question = "Having Onion bhaji at Test Curry House. Tap to log it when you’re done.";

  async function have() {
    await open();
    await scan();
    expect(await button(answerWords.having)).toBeDisabled();
    await fireEvent.press(await screen.findByRole("checkbox", { name: /^Onion bhaji/ }));
    await press(answerWords.having);
  }

  it("remembers the place and the ticked dishes on this phone", async () => {
    await have();
    expect(readHaving()).toMatchObject({
      place: { name: "Test Curry House" },
      dishes: ["Onion bhaji"],
      day: today(),
    });
    expect(asked.map(({ text }) => text).join("")).not.toMatch(/having/);
  });

  it("shows the meal at the top of the diary's list at once, and says so", async () => {
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions");
    saveSetting("sign-in-offered", "yes");
    await open();
    await screen.findByText(eachTimeWords.fancy);
    await act(async () => router.replace("/"));
    // Not the list, where it would be out of sight.
    await press("Map");
    await act(async () => router.navigate("/lists"));
    await act(async () => router.push("/order"));
    await press(tasteWords.skip);
    await scan();
    await fireEvent.press(await screen.findByRole("checkbox", { name: /^Onion bhaji/ }));
    await press(answerWords.having);
    const said = "Having Onion bhaji at Test Curry House. Tap to log it when you’re done.";
    expect(await screen.findByText(said)).toBeOnTheScreen();
    expect(screen).toHavePathname("/");
    expect(screen.queryByText(answerWords.title)).toBeNull();
    await waitFor(() => expect(say).toHaveBeenCalledWith(said, { queue: true }));
  });

  it("isn't hidden by a visit that was logged there before, only by one since", async () => {
    saveSetting("sign-in-offered", "yes");
    const place = { name: "Test Curry House", kind: "Restaurant" } as const;
    const log = () => saveVisit({ place, score: 7, visitedOn: today(), dishes: [] });
    log();
    saveHaving({ place, dishes: ["Onion bhaji"] });
    await renderRouter("./src/app", { initialUrl: "/" });
    expect(await screen.findByText(/^Having Onion bhaji/)).toBeOnTheScreen();
    await act(async () => log());
    expect(screen.queryByText(/^Having Onion bhaji/)).toBeNull();
  });

  it("names two dishes, and asks how it was from the next day on", () => {
    const place = { name: "Corner Curry", kind: "Restaurant" } as const;
    const lineOf = (dishes: string[], day = today()) => havingLine({ place, dishes, day });
    const end = "at Corner Curry. Tap to log it when you’re done.";
    expect(lineOf(["Daal", "Naan"])).toBe(`Having Daal and Naan ${end}`);
    expect(lineOf(["Daal", "Naan", "Rice"])).toBe(`Having Daal, Naan and 1 more ${end}`);
    expect(havingLine({ dishes: ["Daal", "Naan"], day: today() })).toBe(
      "Having Daal and Naan. Tap to log it when you’re done.",
    );
    expect(lineOf(["Daal"], "2020-01-01")).toBe("How was Corner Curry? Tap to log your visit");
    expect(havingLine({ dishes: ["Daal"], day: "2020-01-01" })).toBe(
      "How was it? Tap to log your visit",
    );
  });

  const meal = () => ({
    place: { name: "Test Curry House", kind: "Restaurant" },
    dishes: ["Onion bhaji"],
    day: today(),
  });
  async function openDiary() {
    saveSetting("sign-in-offered", "yes");
    saveSetting("having", JSON.stringify(meal()));
    // As it is read when the app starts.
    db.execSync("DELETE FROM visits");
    reloadPlaces();
    jest.requireActual<typeof import("../src/having")>("../src/having").readAgain();
    await renderRouter("./src/app", { initialUrl: "/" });
  }

  it("shows it instead of the places nearby", async () => {
    saveWant({
      name: "Near Cafe",
      kind: "Coffee",
      position: { longitude: -2, latitude: 53.5 },
    });
    jest
      .mocked(Location.getForegroundPermissionsAsync)
      .mockResolvedValue({ granted: true } as never);
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue({
      coords: { longitude: -2, latitude: 53.5, accuracy: 5 },
    } as never);
    await openDiary();
    expect(await screen.findByText(question)).toBeOnTheScreen();
    await act(async () => undefined);
    expect(screen.queryByText(/short walk away/)).toBeNull();
    await press("Don’t ask again");
    expect(await screen.findByText(/short walk away/)).toBeOnTheScreen();
    expect(readSetting("having")).toBeUndefined();
  });

  it("opens the form with the place and the dishes, and goes once it is saved", async () => {
    await openDiary();
    await press(question);
    expect(await screen.findByRole("button", { name: /^Onion bhaji/ })).toBeOnTheScreen();
    expect(screen.getAllByText("Test Curry House").length).toBeGreaterThan(0);
    // Nothing was written yet, so closing it asks nothing.
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await press("Close");
    expect(alert).not.toHaveBeenCalled();
    await press(question);
    await press("8");
    await press("Save visit");
    await waitFor(() => expect(readRecords().visits).toHaveLength(1));
    expect(readRecords().visits[0]).toMatchObject({
      dishes: ["Onion bhaji"],
      visitedOn: today(),
    });
    expect(screen.queryByText(question)).toBeNull();
    expect(readSetting("having")).toBeUndefined();
  });
});
