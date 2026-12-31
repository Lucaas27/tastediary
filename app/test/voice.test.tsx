import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { renderRouter } from "expo-router/testing-library";
import { openBrowserAsync } from "expo-web-browser";
import { Alert, Linking } from "react-native";
import { readAccount, signIn } from "../src/account";
import { loadSmallAreas } from "../src/areas";
import { db } from "../src/db";
import { learnedNames, readLearned } from "../src/learned-dishes";
import { keep } from "../src/lists";
import { reloadPlaces, saveVisit } from "../src/places";
import { readRecords } from "../src/records";
import { forgetChosenArea, mapStart } from "../src/search-area";
import { forgetSetting, readSetting, saveSetting } from "../src/settings";
import { type PlaceRow, squareAt } from "../src/squares";
import { signOutAndClear } from "../src/sync";
import { whatIsSent } from "../src/voice";
import { turnVoice } from "../src/voice-choice";
import { panelWords, problemWords, turnOnWords } from "../src/voice-words";

/** A stand-in for the microphone and Apple's recognisers. */
const mockListener = {
  stateAsync: jest.fn(),
  downloadAsync: jest.fn(),
  startAsync: jest.fn(),
  stopAsync: jest.fn(),
  cancelAsync: jest.fn(async () => undefined),
  addListener: (name: string, handler: (event: object) => void) => {
    mockHandlers.set(name, handler);
    return { remove: () => mockHandlers.delete(name) };
  },
};
const mockHandlers = new Map<string, (event: object) => void>();
jest.mock("expo", () => {
  const expo = jest.requireActual("expo");
  return {
    ...expo,
    requireOptionalNativeModule: (name: string) =>
      name === "VisitListener"
        ? {
            stateAsync: () => mockListener.stateAsync(),
            downloadAsync: () => mockListener.downloadAsync(),
            startAsync: (expected: string[]) => mockListener.startAsync(expected),
            stopAsync: () => mockListener.stopAsync(),
            cancelAsync: () => mockListener.cancelAsync(),
            addListener: (event: string, handler: (one: object) => void) =>
              mockListener.addListener(event, handler),
          }
        : expo.requireOptionalNativeModule(name),
  };
});

const answer = {
  place: null as string | null,
  day: null as string | null,
  score: null as number | null,
  price: null as number | null,
  people: [] as string[],
  dishes: [] as { name: string; rating: string | null }[],
  note: null as string | null,
  unsure: [] as string[],
};

let turn = 0;
let here: { longitude: number; latitude: number };
let near: PlaceRow[];
let asked: { method: string; path: string; body: unknown }[];
let voiceOn: () => Response;
/** Answers what is asked about a visit. */
let read: () => Response | Promise<Response>;

const row = (name: string, metres: number, confidence = 0.9): PlaceRow => [
  `made-up-${name}-${metres}`,
  name,
  "Restaurant",
  `${metres} Example St`,
  here.longitude,
  here.latitude + metres / 111_195,
  confidence,
];
const sent = () => asked.filter(({ path, method }) => path === "/voice" && method === "POST");

// It loads in small steps, and a test that ends halfway would stop it for good.
beforeAll(loadSmallAreas);
beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  forgetChosenArea();
  here = { longitude: -4 + ++turn / 4, latitude: 53.5 };
  near = [row("Kiln House", 40), row("Momo Shack", 80), row("Taverna Eleni", 120)];
  asked = [];
  voiceOn = () => Response.json({ on: true });
  read = () => Response.json(answer);
  mockHandlers.clear();
  mockListener.stateAsync.mockResolvedValue({ canListen: true, needsDownload: false });
  mockListener.downloadAsync.mockResolvedValue(undefined);
  mockListener.startAsync.mockReset().mockResolvedValue("listening");
  mockListener.stopAsync.mockReset().mockResolvedValue([]);
  saveSetting("voice", "on");
  saveSetting("voice-server", "on");
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted: true, canAskAgain: true } as never);
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
  jest
    .mocked(Location.getCurrentPositionAsync)
    .mockImplementation(async () => ({ coords: here }) as never);
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "apple-token" } as never);
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : options?.body;
    asked.push({ method, path, body });
    if (path === "/voice") return method === "GET" ? voiceOn() : read();
    if (path.includes("/places/")) {
      const [, square] = path.split("/places/")[1]!.split("/");
      const inSquare = near.filter(
        ([, , , , longitude, latitude]) => squareAt({ longitude, latitude }) === square,
      );
      return Response.json(square ? { places: inSquare } : { version: "v1" });
    }
    const profile = { id: "p1", name: "Sam", photo: null, signIns: ["apple"] };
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
  jest.useRealTimers();
});

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
/** The sheet comes after the list behind it. */
const pick = async (name: RegExp) =>
  fireEvent.press((await screen.findAllByRole("button", { name })).at(-1)!);
const isGone = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();

async function openLog(path = "/log") {
  if (!readAccount()) await signIn("apple");
  await renderRouter("./src/app", { initialUrl: path });
}
/** The form of a place that is in the diary already. */
async function openForm() {
  saveVisit({ place: { name: "Kiln House", kind: "Restaurant" }, score: 6 });
  const { id } = readRecords().places.find(({ name }) => name === "Kiln House")!;
  await openLog(`/log?placeId=${id}`);
}
const say = async (words: string) => {
  await screen.findByText(panelWords.listening);
  await act(async () => mockHandlers.get("words")?.({ words }));
  expect(screen.getByText(words)).toBeOnTheScreen();
  mockListener.stopAsync.mockResolvedValue([words]);
};
const speak = async (words: string, microphone: string | RegExp = "Add or change by voice") => {
  await press(microphone);
  await say(words);
  await press("Done");
};
const note = () => screen.getByLabelText("Note for future me").props.value;

describe("the microphone", () => {
  it("isn't shown when this iPhone can't do it, or when the server has it off", async () => {
    mockListener.stateAsync.mockResolvedValue({ canListen: false, needsDownload: false });
    await openLog();
    await screen.findByText("Kiln House");
    isGone(/Say it instead/);
    expect(asked.some(({ path }) => path === "/voice")).toBe(false);

    mockListener.stateAsync.mockResolvedValue({ canListen: true, needsDownload: false });
    voiceOn = () => Response.json({ on: false });
    await screen.unmount();
    await openLog();
    await waitFor(() => expect(readSetting("voice-server")).toBe("off"));
    isGone(/Say it instead/);
  });

  it("keeps what the server said last time when there is no signal", async () => {
    await openLog();
    await button("Say it instead");
    voiceOn = () => {
      throw new Error("no signal");
    };
    await screen.unmount();
    await openLog();
    expect(await button("Say it instead")).toBeOnTheScreen();
  });

  it("says that it needs an account, and offers signing in", async () => {
    await renderRouter("./src/app", { initialUrl: "/log" });
    expect(await screen.findByText("Needs an account")).toBeOnTheScreen();
    await press("Say it instead, Needs an account");
    expect(screen.getByText("Logging by voice needs an account")).toBeOnTheScreen();
    expect(mockListener.startAsync).not.toHaveBeenCalled();
    await press("Sign in or create an account");
    expect(screen).toHavePathname("/sign-in");
  });
});

describe("turning it on", () => {
  beforeEach(() => forgetSetting("voice"));

  it("explains first, and listens only after a yes", async () => {
    await openLog();
    await press("Say it instead");
    for (const text of turnOnWords.text) expect(screen.getByText(text)).toBeOnTheScreen();
    await press("Privacy policy");
    expect(openBrowserAsync).toHaveBeenCalledWith(
      expect.stringMatching(/\/privacy$/),
      expect.anything(),
    );
    await press("Not now");
    expect(readSetting("voice")).toBeUndefined();
    expect(mockListener.startAsync).not.toHaveBeenCalled();

    await press("Say it instead");
    await press("Turn on");
    expect(await screen.findByText("Listening")).toBeOnTheScreen();
    expect(readSetting("voice")).toBe("on");
  });

  it("has a switch in Settings, and signing out turns it off", async () => {
    await openLog("/settings");
    const control = () => screen.findByRole("switch", { name: "Log a visit by voice" });
    await fireEvent(await control(), "valueChange", true);
    expect((await control()).props.value).toBe(false);
    await press("Turn on");
    expect((await control()).props.value).toBe(true);
    await fireEvent(await control(), "valueChange", false);
    expect(readSetting("voice")).toBe("off");
    await fireEvent(await control(), "valueChange", true);
    await press("Turn on");
    await act(signOutAndClear);
    expect(readSetting("voice")).toBe("off");
  });

  it("offers Apple's download first, and waits for it", async () => {
    saveSetting("voice", "on");
    mockListener.stateAsync.mockResolvedValue({ canListen: true, needsDownload: true });
    let finish: (() => void) | undefined;
    mockListener.downloadAsync.mockRejectedValueOnce(new Error("no signal")).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await openLog();
    await press("Say it instead");
    await press("Download");
    expect(await screen.findByText("That didn’t download. Try again.")).toBeOnTheScreen();
    await press("Download");
    await act(async () => mockHandlers.get("download")?.({ part: 0.42 }));
    expect(screen.getByText("Downloading… 42%")).toBeOnTheScreen();
    expect(mockListener.startAsync).not.toHaveBeenCalled();
    await act(async () => finish?.());
    expect(await screen.findByText("Listening")).toBeOnTheScreen();
  });

  it("sends someone who said no to the microphone to Settings", async () => {
    saveSetting("voice", "on");
    mockListener.startAsync.mockResolvedValue("denied");
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const settings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    await openLog();
    await press("Say it instead");
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.lastCall?.[0]).toBe("The microphone is off");
    alert.mock.lastCall?.[2]?.[1]?.onPress?.();
    expect(settings).toHaveBeenCalled();
    expect(await button("Say it instead")).toBeOnTheScreen();
  });
});

describe("saying where you went", () => {
  it("finds the place, fills in the form and saves nothing", async () => {
    read = () =>
      Response.json({
        ...answer,
        place: "Kiln House",
        score: 9,
        price: 31.5,
        dishes: [
          { name: "miso cod", rating: "loved" },
          { name: "gyoza", rating: null },
        ],
        note: "ask for the corner table",
      });
    await openLog();
    await screen.findByText("Kiln House");
    await speak(
      "Kiln House, the miso cod was amazing, had gyoza too. Nine, thirty one fifty. Ask for the corner table",
      "Say it instead",
    );
    expect(await button("Miso cod, Loved it")).toBeOnTheScreen();
    expect(screen.getByText("Kiln House")).toBeOnTheScreen();
    expect(await button("Gyoza, not rated")).toBeOnTheScreen();
    expect(screen.getByLabelText("Price").props.value).toBe("£31.50");
    expect(note()).toBe("Ask for the corner table");
    expect(screen.queryByText("Check")).toBeNull();
    expect(readRecords().visits).toEqual([]);
    // It was clear, so no other place's name went along.
    expect(sent()[0]!.body).toEqual(expect.objectContaining({ places: ["Kiln House"] }));

    await press("Save visit");
    expect(readRecords().visits).toEqual([expect.objectContaining({ score: 9, pricePence: 3150 })]);
  });

  it.each(["Old Momo", "New Momo"])("knows a saved place as %s too", async (name) => {
    const [id, ...rest] = row("New Momo", 40);
    const replaced = [["old-id", here.longitude, here.latitude]];
    near = [[id, ...rest, null, null, null, replaced] as unknown as PlaceRow];
    const old = { kind: "Restaurant" as const, position: here, overtureId: "old-id" };
    saveVisit({ place: { ...old, name: "Old Momo" }, score: 9 });
    read = () => Response.json({ ...answer, place: name, score: 9 });
    await openLog();
    await screen.findByText("Old Momo");
    await speak(`${name}, a nine`, "Say it instead");
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(screen.getByText("Old Momo")).toBeOnTheScreen();
  });

  it("offers a saved place with two names only once", async () => {
    const [id, ...rest] = row("Momo Shack Bar", 40);
    const replaced = [["old-id", here.longitude, here.latitude]];
    const joined = [id, ...rest, null, null, null, replaced] as unknown as PlaceRow;
    near = [joined, row("Momo Shed", 60)];
    const old = { kind: "Restaurant" as const, position: here, overtureId: "old-id" };
    saveVisit({ place: { ...old, name: "Momo Shack Grill" }, score: 9 });
    read = () => Response.json({ ...answer, score: 9 });
    await openLog();
    await screen.findByText("Momo Shed");
    await speak("Momo, a nine", "Say it instead");
    expect(await screen.findByText("Which place was it?")).toBeOnTheScreen();
    // One is in the search, behind the question.
    expect(screen.getAllByText(/^Momo Shack/)).toHaveLength(2);
  });

  it("knows both of two saved entries when one replaced the other", async () => {
    const [id, ...rest] = row("New Momo", 40);
    const replaced = [["old-id", here.longitude, here.latitude]];
    near = [[id, ...rest, null, null, null, replaced] as unknown as PlaceRow];
    const kept = { kind: "Restaurant" as const, position: here };
    saveVisit({ place: { ...kept, name: "Old Momo", overtureId: "old-id" }, score: 9 });
    saveVisit({ place: { ...kept, name: "New Momo", overtureId: id }, score: 5 });
    read = () => Response.json({ ...answer, place: "Old Momo", score: 9 });
    await openLog();
    await screen.findByText("New Momo");
    await speak("Old Momo, a nine", "Say it instead");
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(screen.getByText("Old Momo")).toBeOnTheScreen();
  });

  it("finds a doubtful place by its name, although it isn't suggested", async () => {
    near = [row("Kiln House", 40), row("Momo Shack", 80, 0.4)];
    read = () => Response.json({ ...answer, place: "Momo Shack", score: 9 });
    await openLog();
    await screen.findByText("Kiln House");
    expect(screen.queryByText("Momo Shack")).toBeNull();
    await speak("Momo Shack, a nine", "Say it instead");
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(screen.getByText("Momo Shack")).toBeOnTheScreen();
  });

  it("asks which place when it isn't sure", async () => {
    await openLog();
    await screen.findByText("Kiln House");
    await speak("Lovely dinner last night", "Say it instead");
    expect(await screen.findByText("Which place was it?")).toBeOnTheScreen();
    expect((sent()[0]!.body as { places: string[] }).places).toHaveLength(3);
    await pick(/^Momo Shack/);
    expect(screen.queryByText("Which place was it?")).toBeNull();
    expect(screen.getByText("Momo Shack")).toBeOnTheScreen();
  });

  it("asks which branch when two share the name", async () => {
    near = [row("Test Chain", 50), row("Test Chain", 900)];
    await openLog();
    await screen.findAllByText("Test Chain");
    await speak("Test Chain, a nine", "Say it instead");
    expect(await screen.findByText("Which place was it?")).toBeOnTheScreen();
    await pick(/900 Example St/);
    expect(await button(/^(Save visit|Pick a score to save)$/)).toBeOnTheScreen();
    expect(screen.getByText(/900 Example St/)).toBeOnTheScreen();
  });

  it("asks for the place first when no name can be sent", async () => {
    near = [];
    saveVisit({ place: { name: "Nan’s kitchen", kind: "Restaurant" }, score: 6 });
    read = () => Response.json({ ...answer, score: 8 });
    await openLog();
    await speak("Lovely dinner, an eight", "Say it instead");
    expect(await screen.findByText("Choose the place to carry on.")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
    await fireEvent.press((await screen.findAllByText("Nan’s kitchen"))[0]!);
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]!.body).toEqual(expect.objectContaining({ places: ["Nan’s kitchen"] }));
    expect(await button(/^(Save visit|Pick a score to save)$/)).toBeOnTheScreen();
  });
});

describe("while it listens", () => {
  it("stops when you tap elsewhere, and sends nothing until Done", async () => {
    await openForm();
    await press("Add or change by voice");
    await say("An eight");
    await fireEvent.press(screen.getByTestId("stop-listening", { includeHiddenElements: true }));
    expect(await screen.findByText("Stopped listening")).toBeOnTheScreen();
    expect(mockListener.stopAsync).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([]);
    await press("Done");
    await waitFor(() => expect(sent()).toHaveLength(1));
    // The phone gives the words only once.
    expect(mockListener.stopAsync).toHaveBeenCalledTimes(1);
  });

  it("keeps the words when a call, the background or a minute ends it", async () => {
    await openForm();
    await press("Add or change by voice");
    await say("An eight");
    await act(async () => mockHandlers.get("stopped")?.({ why: "time" }));
    expect(screen.getByText("Stopped after a minute")).toBeOnTheScreen();
    expect(screen.getByText("An eight")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
    // iOS may end the app here, so they are kept with the draft.
    await waitFor(() => expect(JSON.stringify(readSetting("draft"))).toContain("An eight"));
    await press("Done");
    await waitFor(() => expect(sent()).toHaveLength(1));
  });

  it("forgets everything on Cancel", async () => {
    await openForm();
    await press("Add or change by voice");
    await say("An eight");
    await press("Cancel");
    expect(mockListener.cancelAsync).toHaveBeenCalled();
    expect(await button(/^(Save visit|Pick a score to save)$/)).toBeOnTheScreen();
    expect(note()).toBe("");
    expect(sent()).toEqual([]);
  });

  it("offers another try when it heard nothing, or can't start", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockListener.startAsync.mockRejectedValueOnce(new Error("no microphone"));
    await openForm();
    await press("Add or change by voice");
    expect(await screen.findByText("The microphone couldn’t start.")).toBeOnTheScreen();
    await press("Try again");
    await screen.findByText("Listening");
    await press("Done");
    expect(await screen.findByText("Didn’t catch that")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
  });
});

describe("speaking on the form", () => {
  it.each([
    ["keeps the dish of the last visit when they say they had it", "flat white", true],
    ["takes it away with the place when they only said another", "mocha", false],
  ])("%s", async (_, name, isKept) => {
    for (const day of ["2026-01-01", "2026-01-02", "2026-01-03"]) {
      const place = { name: "Little Fern", kind: "Coffee" as const, position: here };
      saveVisit({ place, score: 8, visitedOn: day, dishes: ["Flat white"] });
    }
    read = () => Response.json({ ...answer, dishes: [{ name, rating: null }] });
    await openLog();
    await fireEvent.press(await screen.findByText("Flat white"));
    await speak(`I had a ${name}`);
    await waitFor(() => isGone("Done"));
    await press("Change place");
    await pick(/^Kiln House/);
    await screen.findByText("What I had");
    expect(screen.queryByText("Flat white") !== null).toBe(isKept);
    expect(screen.queryByText("Mocha") !== null).toBe(!isKept);
  });

  it("only adds to what was typed, or changes what was mentioned", async () => {
    read = () =>
      Response.json({ ...answer, dishes: [{ name: "gyoza", rating: "ok" }], note: "loud" });
    await openForm();
    await press("9");
    await fireEvent.changeText(screen.getByLabelText("Price"), "20");
    await fireEvent.changeText(screen.getByLabelText("Note for future me"), "By the window");
    await speak("The gyoza was okay, and it was loud");
    expect(await button("Gyoza, OK")).toBeOnTheScreen();
    expect(note()).toBe("By the window\nLoud");
    expect(screen.getByLabelText("Price").props.value).toMatch(/20/);
    await press("Save visit");
    expect(readRecords().visits).toContainEqual(
      expect.objectContaining({ score: 9, pricePence: 2000, dishes: ["Gyoza"] }),
    );
  });

  it("keeps what is typed while the answer is on its way", async () => {
    let arrive: ((response: Response) => void) | undefined;
    read = () =>
      new Promise<Response>((resolve) => {
        arrive = resolve;
      });
    await openForm();
    await speak("Twelve pounds, a four, and it was loud");
    expect(await screen.findByText("Filling in the form…")).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText("Price"), "15");
    await fireEvent.changeText(screen.getByLabelText("Note for future me"), "Cosy");
    await waitFor(() => expect(arrive).toBeDefined());
    await act(async () =>
      arrive?.(Response.json({ ...answer, score: 4, price: 12, note: "loud" })),
    );
    expect(await button(/^(Save visit|Pick a score to save)$/)).toBeOnTheScreen();
    expect(screen.getByLabelText("Price").props.value).toMatch(/15/);
    expect(note()).toBe("Cosy\nLoud");
  });

  it("marks what it is unsure of in words, until someone looks", async () => {
    read = () =>
      Response.json({
        ...answer,
        score: 8,
        dishes: [{ name: "bhindi", rating: null }],
        unsure: ["bhindi", "score"],
      });
    await openForm();
    await speak("Bhindi, an eight");
    expect(await screen.findByText("Check the score")).toBeOnTheScreen();
    await press("7");
    expect(screen.queryByText("Check the score")).toBeNull();
    await press("Bhindi, not rated, check");
    await press("Loved it");
    expect(await button("Bhindi, Loved it")).toBeOnTheScreen();
    expect(screen.queryByText("Check")).toBeNull();
  });

  it("asks who it was when two people in the diary fit", async () => {
    for (const people of [["Hanna"], ["Hana"]]) {
      saveVisit({ place: { name: "Momo Shack", kind: "Restaurant" }, score: 6, people });
    }
    read = () => Response.json({ ...answer, people: ["Hannah"] });
    await openForm();
    await speak("Dinner with Hannah");
    expect(await screen.findByText("Who was it?")).toBeOnTheScreen();
    await press("Hana");
    expect(await button(/^With.*Hana/)).toBeOnTheScreen();
    isGone(/^With.*check/);
  });
});

describe("one of several past meals", () => {
  /** Opens two meals from two days, both near the places here, on the first step of the first. */
  const openMeals = async () => {
    await openLog();
    await screen.findByText("Kiln House");
    const assets = ["2025:12:12", "2025:03:02"].map((day, index) => {
      const file = new File(Paths.cache, "ImagePicker", `voice-meal-${index}.heic`);
      file.create({ intermediates: true, overwrite: true });
      const exif = {
        DateTimeOriginal: `${day} 19:42:10`,
        GPSLatitude: here.latitude,
        GPSLatitudeRef: "N",
        GPSLongitude: Math.abs(here.longitude),
        GPSLongitudeRef: here.longitude < 0 ? "W" : "E",
      };
      return { uri: file.uri, width: 4000, height: 3000, exif };
    });
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets,
    });
    await press("From photos");
    await screen.findByLabelText("Meal 1 of 2");
    await screen.findByText("Places near your photos");
  };

  it("has no microphone beside the photos, and one on the form that fills in only that meal", async () => {
    read = () => Response.json({ ...answer, score: 9, note: "ask for the corner table" });
    await openMeals();
    isGone(/Say it instead/);
    await press(/^Kiln House/);
    await speak("A nine. Ask for the corner table");
    await waitFor(() => expect(note()).toBe("Ask for the corner table"));
    // The only name that goes along is that of the place they chose.
    expect(sent().map(({ body }) => (body as { places: string[] }).places)).toEqual([
      ["Kiln House"],
    ]);
    expect(JSON.stringify(sent())).not.toContain(String(here.latitude));
    expect(readRecords().visits).toEqual([]);
    await press("Save and next");
    await screen.findByLabelText("Meal 2 of 2");
    await press(/^Momo Shack/);
    expect(note()).toBe("");
    expect(await button("Pick a score to save")).toBeOnTheScreen();
    expect(readRecords().visits).toEqual([
      expect.objectContaining({ score: 9, visitedOn: "2025-12-12" }),
    ]);
  });

  it("stops listening when the meal is skipped, and drops an answer that comes later", async () => {
    let reply: (response: Response) => void = () => undefined;
    read = () =>
      new Promise((resolve) => {
        reply = resolve;
      });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await openMeals();
    await press(/^Kiln House/);
    await speak("Lovely, a nine");
    await waitFor(() => expect(sent()).toHaveLength(1));
    mockListener.cancelAsync.mockClear();
    await press("Skip this meal");
    // What they said counts as something written.
    expect(alert.mock.lastCall?.[0]).toBe("Skip this meal?");
    await act(async () =>
      alert.mock.lastCall?.[2]?.find(({ text }) => text === "Skip")?.onPress?.(),
    );
    await screen.findByLabelText("Meal 2 of 2");
    expect(mockListener.cancelAsync).toHaveBeenCalled();
    await act(async () => reply(Response.json({ ...answer, score: 9, note: "too late" })));
    await press(/^Momo Shack/);
    expect(note()).toBe("");
    expect(await button("Pick a score to save")).toBeOnTheScreen();
  });

  describe("while it listens", () => {
    /** Ends listening with a tap elsewhere, because the panel covers the buttons. */
    const listenAndTapElsewhere = async () => {
      await openMeals();
      await press(/^Kiln House/);
      await press("7");
      await press("Add or change by voice");
      await screen.findByText(panelWords.listening);
      await fireEvent.press(screen.getByTestId("stop-listening", { includeHiddenElements: true }));
      expect(mockListener.stopAsync).toHaveBeenCalled();
      await press("Cancel");
      mockListener.cancelAsync.mockClear();
    };

    it("lets go of the microphone when the meal is saved", async () => {
      await listenAndTapElsewhere();
      await press("Save and next");
      await screen.findByLabelText("Meal 2 of 2");
      expect(mockListener.cancelAsync).toHaveBeenCalled();
      expect(sent()).toEqual([]);
    });

    it("lets go of it when they stop halfway", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
      await listenAndTapElsewhere();
      await press("Close");
      await act(async () =>
        alert.mock.lastCall?.[2]?.find(({ text }) => text === "Stop")?.onPress?.(),
      );
      await waitFor(() => expect(mockListener.cancelAsync).toHaveBeenCalled());
      expect(screen.queryByLabelText("Meal 1 of 2")).toBeNull();
      expect(sent()).toEqual([]);
    });
  });

  it("learns from a dish that was corrected", async () => {
    read = () =>
      Response.json({ ...answer, score: 8, dishes: [{ name: "bheri", rating: "loved" }] });
    await openMeals();
    await press(/^Kiln House/);
    await speak("The bheri was gorgeous, an eight");
    await button("Bheri, Loved it");
    await press("Remove Bheri");
    await press("Add a dish");
    await fireEvent.changeText(screen.getByLabelText("Dish"), "Bhindi");
    await press("Add “Bhindi”");
    await press("Loved it");
    await press("Done");
    await press("Save and next");
    await screen.findByLabelText("Meal 2 of 2");
    expect(readLearned()).toEqual([{ heard: "Bheri", meant: "Bhindi", isSure: false }]);
  });
});

describe("learning from corrections", () => {
  const curry = (...dishes: { name: string; rating: string | null }[]) => {
    read = () => Response.json({ ...answer, score: 8, dishes });
  };
  const save = async () => {
    await press("Save visit");
    await screen.unmount();
  };
  const visit = async (words: string) => {
    await openForm();
    await speak(words);
  };
  const change = async (from: string, to: string) => {
    await press(`Remove ${from}`);
    await press("Add a dish");
    await fireEvent.changeText(screen.getByLabelText("Dish"), to);
    await press(`Add “${to}”`);
    await press("Loved it");
    await press("Done");
  };
  const teach = async () => {
    curry({ name: "bheri", rating: "loved" });
    await visit("The bheri was gorgeous, an eight");
    await button("Bheri, Loved it");
    await change("Bheri", "Bhindi");
    // Not before it is saved.
    expect(readLearned()).toEqual([]);
    await save();
    expect(readLearned()).toEqual([{ heard: "Bheri", meant: "Bhindi", isSure: false }]);
  };

  it("has the second visit right, marks it once, and never sends what it learned", async () => {
    await teach();
    curry({ name: "bheri", rating: "not-again" }, { name: "naan", rating: null });
    await visit("The bheri was awful, and a naan");
    expect(await button("Bhindi, Not again, check")).toBeOnTheScreen();
    expect(await button("Naan, not rated")).toBeOnTheScreen();
    expect(mockListener.startAsync.mock.lastCall?.[0][0]).toBe("Bhindi");
    await save();
    expect(readRecords().visits).toContainEqual(
      expect.objectContaining({
        dishes: ["Bhindi", "Naan"],
        dishRatings: [{ dish: "Bhindi", rating: "not-again" }],
      }),
    );

    await visit("The bheri was awful, and a naan");
    expect(await button("Bhindi, Not again")).toBeOnTheScreen();
    expect(sent()).toHaveLength(3);
    for (const { body } of sent()) {
      expect(Object.keys(body as object).sort()).toEqual(["heard", "places", "today"]);
      expect(JSON.stringify(body)).toMatch(/bheri/);
    }
    // The diary has the dish that was saved. Nothing has what was heard but the words themselves.
    const others = asked.filter(({ path }) => path !== "/voice");
    expect(JSON.stringify(others)).not.toMatch(/bheri/i);
  });

  it("forgets it when someone puts back what was heard, and keeps that from then on", async () => {
    await teach();
    curry({ name: "bheri", rating: "loved" });
    await visit("The bheri was gorgeous");
    await button("Bhindi, Loved it, check");
    await change("Bhindi", "Bheri");
    await save();
    expect(readLearned()).toEqual([]);
    await visit("The bheri was gorgeous");
    expect(await button("Bheri, Loved it")).toBeOnTheScreen();
  });

  it("rates the dish that they typed, and adds no other beside it", async () => {
    await teach();
    curry({ name: "bheri", rating: "loved" });
    await openForm();
    await press("Add a dish");
    await fireEvent.changeText(screen.getByLabelText("Dish"), "Bheri");
    await press("Add “Bheri”");
    await press("OK");
    await press("Done");
    await speak("The bheri was gorgeous");
    expect(await button("Bheri, Loved it")).toBeOnTheScreen();
    isGone(/^Remove Bhindi/);
  });

  it("still learns when iOS closed the app before the visit was saved", async () => {
    curry({ name: "bheri", rating: "loved" });
    await openForm();
    await speak("The bheri was gorgeous, an eight");
    await button("Bheri, Loved it");
    const { id } = readRecords().places[0]!;
    await waitFor(() => expect(readSetting("draft")).toMatch(/"filled":\[\{/));
    await screen.unmount();
    await openLog(`/log?placeId=${id}`);
    await change("Bheri", "Bhindi");
    await press("Save visit");
    expect(readLearned()).toHaveLength(1);
  });

  it("learns nothing from a dish that they didn't have", async () => {
    curry({ name: "bheri", rating: null }, { name: "naan", rating: null });
    await visit("The bheri, and a naan");
    await press("Remove Bheri");
    await save();
    expect(readLearned()).toEqual([]);
  });

  it("forgets everything when voice is turned off, and on signing out", async () => {
    await teach();
    const kept = readSetting("learned-dishes")!;
    turnVoice(false);
    expect(readSetting("learned-dishes")).toBeUndefined();
    turnVoice(true);
    saveSetting("learned-dishes", kept);
    expect(readLearned()).toHaveLength(1);
    await act(signOutAndClear);
    expect(readSetting("learned-dishes")).toBeUndefined();
  });

  it("is never another person's", async () => {
    await teach();
    const kept = JSON.parse(readSetting("learned-dishes")!);
    saveSetting("learned-dishes", JSON.stringify({ ...kept, person: "p2" }));
    expect(learnedNames()).toEqual([]);
    expect(readSetting("learned-dishes")).toBeUndefined();
  });
});

describe("what is sent", () => {
  it("is only the words, the names of places and the day", async () => {
    saveVisit({
      place: { name: "Secret supper club", kind: "Restaurant" },
      score: 6,
      people: ["Persephone"],
      dishes: ["Octopus"],
    });
    await openForm();
    await fireEvent.changeText(screen.getByLabelText("Note for future me"), "My typed note");
    await speak("The gyoza was okay");
    await waitFor(() => expect(sent()).toHaveLength(1));
    const body = sent()[0]!.body as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["heard", "places", "today"]);
    expect(body).toEqual({
      heard: ["The gyoza was okay"],
      places: ["Kiln House"],
      today: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
    });
  });

  it("never holds people, dishes, coordinates or places added by hand", async () => {
    saveVisit({
      place: { name: "Secret supper club", kind: "Restaurant" },
      score: 6,
      people: ["Persephone"],
      dishes: ["Octopus"],
    });
    await openLog();
    await screen.findByText("Kiln House");
    await speak("Lovely dinner last night", "Say it instead");
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect((sent()[0]!.body as { places: string[] }).places).toEqual([
      "Kiln House",
      "Momo Shack",
      "Taverna Eleni",
    ]);
    const text = JSON.stringify(sent()[0]);
    for (const secret of ["Persephone", "Octopus", "Secret", "Example St", String(here.latitude)]) {
      expect(text).not.toContain(secret);
    }
    // They do help the phone to listen.
    expect(mockListener.startAsync.mock.lastCall?.[0]).toEqual(
      expect.arrayContaining(["Persephone", "Octopus"]),
    );
  });

  it("is only the one name when a place is called what people call it", async () => {
    near = [row("Sapori Pasta Kitchen", 40), row("Momo Shack", 80)];
    await openLog();
    await screen.findByText("Momo Shack");
    await speak("Um so we went to Sapori and it was honestly like an eight", "Say it instead");
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect((sent()[0]!.body as { places: string[] }).places).toEqual(["Sapori Pasta Kitchen"]);
  });

  it("is all the names nearby when one could be a person's", async () => {
    near = [row("Tom's Kitchen", 40), row("Momo Shack", 80)];
    await openLog();
    await screen.findByText("Momo Shack");
    await speak("It was Tom's birthday so we went for a curry", "Say it instead");
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect((sent()[0]!.body as { places: string[] }).places).toEqual([
      "Tom's Kitchen",
      "Momo Shack",
    ]);
  });

  it("stays inside the server's limits", () => {
    const body = whatIsSent(
      ["a".repeat(2000), "b", "c"],
      ["x".repeat(101), ...Array.from({ length: 50 }, (_, index) => `Place ${index}`)],
      "2026-01-02",
    );
    expect(body.heard.map(({ length }) => length)).toEqual([1500, 1]);
    expect(body.places).toHaveLength(40);
    expect(body.places).not.toContain("x".repeat(101));
  });
});

describe("when it doesn't work", () => {
  const refuse = (status: number, error: string) => () => Response.json({ error }, { status });
  it.each([
    ["offline", () => Promise.reject(new Error("no signal"))],
    ["you", refuse(429, "you")],
    ["everyone", refuse(429, "everyone")],
    ["too-fast", refuse(429, "too-fast")],
    ["failed", refuse(503, "failed")],
    ["failed", refuse(503, "off")],
    ["failed", refuse(400, "invalid_voice")],
    ["failed", () => Response.json({ hello: "there" })],
  ] as const)("puts the words in the note and says why: %s", async (reason, response) => {
    read = response as typeof read;
    await openForm();
    await fireEvent.changeText(screen.getByLabelText("Note for future me"), "Typed");
    await speak("The gyoza was okay");
    expect(await screen.findByText(problemWords[reason])).toBeOnTheScreen();
    expect(note()).toBe("Typed\nThe gyoza was okay");
  });

  it("still opens the form with the place it found by itself", async () => {
    read = refuse(503, "failed");
    await openLog();
    await screen.findByText("Kiln House");
    await speak("Kiln House, a nine", "Say it instead");
    expect(await screen.findByText(problemWords.failed)).toBeOnTheScreen();
    expect(note()).toBe("Kiln House, a nine");
    expect(await button(/^(Save visit|Pick a score to save)$/)).toBeOnTheScreen();
  });

  it("gives up after eighteen seconds, and ignores a later answer", async () => {
    let arrive: ((response: Response) => void) | undefined;
    read = () =>
      new Promise<Response>((resolve) => {
        arrive = resolve;
      });
    await openForm();
    await press("Add or change by voice");
    await say("The gyoza was okay");
    jest.useFakeTimers();
    await press("Done");
    await act(async () => jest.advanceTimersByTimeAsync(17_900));
    expect(screen.getByText("Filling in the form…")).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(200));
    expect(screen.getByText(problemWords.failed)).toBeOnTheScreen();
    await act(async () => arrive?.(Response.json({ ...answer, note: "late" })));
    expect(note()).toBe("The gyoza was okay");
  });

  it("asks for a shorter note rather than cutting words off", async () => {
    read = refuse(503, "failed");
    await openForm();
    await press("8");
    await fireEvent.changeText(screen.getByLabelText("Note for future me"), "a".repeat(990));
    await speak("The gyoza was okay");
    expect(await button("Shorten the note to save")).toBeDisabled();
    expect(note()).toContain("The gyoza was okay");
  });
});

describe("a place in another town", () => {
  const leeds = { latitude: 53.796, longitude: -1.548 };
  const york = { latitude: 53.958, longitude: -1.082 };
  const bristol = { latitude: 51.454, longitude: -2.588 };
  const norwich = { latitude: 52.628, longitude: 1.297 };
  const rowIn = ({ latitude, longitude }: typeof leeds, name: string, metres: number): PlaceRow => [
    `made-up-${name}-${latitude}-${metres}`,
    name,
    "Restaurant",
    `${metres} Far St`,
    longitude,
    latitude + metres / 111_195,
    0.9,
  ];
  const bodies = () => sent().map(({ body }) => (body as { places: string[] }).places);
  const squaresAsked = () => asked.filter(({ path }) => path.includes("/places/v1/")).length;

  it("opens the form with it, and sends no other name from there", async () => {
    // Two kilometres out, with more than forty places closer to the middle.
    const others = Array.from({ length: 60 }, (_, index) =>
      rowIn(leeds, `Far ${index} Diner`, index),
    );
    near = [...near, ...others, rowIn(leeds, "Crooked Lantern", 2000)];
    read = () => Response.json({ ...answer, place: "Crooked Lantern", score: 9 });
    await openLog();
    await screen.findByText("Kiln House");
    await speak("I went to Crooked Lantern in Leeds last night, a nine", "Say it instead");
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(screen.getByText("Crooked Lantern")).toBeOnTheScreen();
    expect(screen.getByText(/2000 Far St/)).toBeOnTheScreen();
    expect(screen.queryByText("Check")).toBeNull();
    expect(bodies()).toEqual([["Crooked Lantern"]]);
  });

  it("asks which branch before anything is sent, then fills in the form", async () => {
    near = [...near, rowIn(york, "Test Chain", 50), rowIn(york, "Test Chain", 900)];
    read = () => Response.json({ ...answer, score: 7 });
    await openLog();
    await screen.findByText("Kiln House");
    await speak("Test Chain in York, a seven", "Say it instead");
    expect(await screen.findByText("Which place was it?")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
    await pick(/900 Far St/);
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(bodies()).toEqual([["Test Chain"]]);
  });

  it("moves the search there when no name was said, and fills in the form after a choice", async () => {
    near = [...near, rowIn(bristol, "Harbour Lights", 100)];
    read = () => Response.json({ ...answer, score: 8 });
    await openLog();
    await screen.findByText("Kiln House");
    const before = mapStart();
    await speak("I went to this place in Bristol, an eight", "Say it instead");
    expect(await screen.findByText("Places near Bristol")).toBeOnTheScreen();
    expect(screen.getByText("Choose the place to carry on.")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
    await fireEvent.press(await screen.findByText("Harbour Lights"));
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(bodies()).toEqual([["Harbour Lights"]]);

    // The next visit starts where they are again.
    expect(mapStart()).toEqual(before);
    await screen.unmount();
    await openLog();
    expect(await screen.findByText("Places near you")).toBeOnTheScreen();
  });

  it("never sends a list of names from a town that was said", async () => {
    near = [...near, rowIn(bristol, "Harbour Lights", 100)];
    await openLog();
    await screen.findByText("Kiln House");
    await speak("I went to this place in Bristol, an eight", "Say it instead");
    await screen.findByText("Places near Bristol");
    await speak("Lovely dinner last night", "Say it instead");
    expect(await screen.findByText("Choose the place to carry on.")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
  });

  it("sends no list from an area that was chosen on the map, only the place that is found", async () => {
    near = [...near, rowIn(bristol, "Harbour Lights", 100), rowIn(bristol, "Copper Ladle", 200)];
    read = () => Response.json({ ...answer, score: 8 });
    await openLog();
    await screen.findByText("Kiln House");
    await press("Change area");
    fireEvent(screen.getByTestId("map"), "onRegionDidChange", {
      nativeEvent: { center: [bristol.longitude, bristol.latitude], userInteraction: true },
    });
    await press("Look for places here");
    await screen.findByText("Harbour Lights");
    await speak("Lovely dinner last night", "Say it instead");
    expect(await screen.findByText("Choose the place to carry on.")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
    await speak("Harbour Lights last night, an eight", "Say it instead");
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(bodies()).toEqual([["Harbour Lights"]]);
  });

  it("sends no list from Manchester when it is said and the phone doesn't know where it is", async () => {
    const manchester = { latitude: 53.4808, longitude: -2.2426 };
    near = [rowIn(manchester, "Harbour Lights", 100), rowIn(manchester, "Copper Ladle", 200)];
    jest
      .mocked(Location.getForegroundPermissionsAsync)
      .mockResolvedValue({ granted: false, canAskAgain: false } as never);
    await openLog();
    await screen.findByText("Harbour Lights");
    await speak("I went to this place in Manchester, an eight", "Say it instead");
    expect(await screen.findByText("Places near Manchester")).toBeOnTheScreen();
    expect(screen.getByText("Choose the place to carry on.")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
  });

  describe("with photos", () => {
    const whitby = { latitude: 54.486, longitude: -0.613 };
    /** Chooses one photo, taken in Whitby. It is ready when what it returns is called. */
    const choosePhoto = async (label: string) => {
      const file = new File(Paths.cache, "ImagePicker", `town-${label.length}.heic`);
      file.create({ intermediates: true, overwrite: true });
      let give = () => {};
      jest.mocked(ImagePicker.launchImageLibraryAsync).mockReturnValueOnce(
        new Promise((resolve) => {
          give = () =>
            resolve({
              canceled: false,
              assets: [
                {
                  uri: file.uri,
                  width: 4000,
                  height: 3000,
                  exif: {
                    GPSLatitude: whitby.latitude,
                    GPSLatitudeRef: "N",
                    GPSLongitude: -whitby.longitude,
                    GPSLongitudeRef: "W",
                  },
                },
              ],
            });
        }),
      );
      await press(label);
      return () => act(async () => give());
    };
    beforeEach(() => {
      near = [...near, rowIn(bristol, "Harbour Lights", 100), rowIn(whitby, "Whale Bone", 100)];
      read = () => Response.json({ ...answer, score: 8 });
    });

    it("looks where the photos were taken when they are chosen after a town was said", async () => {
      await openLog();
      await screen.findByText("Kiln House");
      await speak("I went to this place in Bristol, an eight", "Say it instead");
      await screen.findByText("Places near Bristol");
      const ready = await choosePhoto("From photos");
      await ready();
      expect(await screen.findByText("Places near your photos")).toBeOnTheScreen();
      expect(sent()).toEqual([]);
      // The words are kept for the place they choose there.
      await fireEvent.press(await screen.findByText("Whale Bone"));
      expect(await button("Save visit")).toBeOnTheScreen();
      expect(bodies()).toEqual([["Whale Bone"]]);
    });

    it("goes back to the town when those photos are removed", async () => {
      await openLog();
      await screen.findByText("Kiln House");
      await speak("I went to this place in Bristol, an eight", "Say it instead");
      await screen.findByText("Places near Bristol");
      const ready = await choosePhoto("From photos");
      await ready();
      await screen.findByText("Places near your photos");
      await press("Remove the photos");
      expect(await screen.findByText("Places near Bristol")).toBeOnTheScreen();
    });

    it("looks in the town when it is said after the photos were chosen", async () => {
      await openLog();
      await screen.findByText("Kiln House");
      const ready = await choosePhoto("From photos");
      await press("Say it instead");
      await say("I went to this place in Bristol, an eight");
      await ready();
      // The panel hides the list from a screen reader.
      await screen.findByText("Places near your photos", { includeHiddenElements: true });
      await press("Done");
      expect(await screen.findByText("Places near Bristol")).toBeOnTheScreen();
      expect(sent()).toEqual([]);
      await fireEvent.press(await screen.findByText("Harbour Lights"));
      expect(await button("Save visit")).toBeOnTheScreen();
      expect(bodies()).toEqual([["Harbour Lights"]]);
    });

    it("never sends the names around photos", async () => {
      await openLog();
      await screen.findByText("Kiln House");
      const ready = await choosePhoto("From photos");
      await press("Say it instead");
      await say("Lovely dinner last night");
      await ready();
      await screen.findByText("Whale Bone", { includeHiddenElements: true });
      await press("Done");
      expect(await screen.findByText("Choose the place to carry on.")).toBeOnTheScreen();
      expect(sent()).toEqual([]);
    });
  });

  it("moves back when the same town is said again after another area was looked at", async () => {
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValue({ granted: true, canAskAgain: true } as never);
    near = [...near, rowIn(bristol, "Harbour Lights", 100)];
    await openLog();
    await screen.findByText("Kiln House");
    await speak("I went to this place in Bristol, an eight", "Say it instead");
    await screen.findByText("Places near Bristol");
    await press("Near me");
    await screen.findByText("Places near you");
    await speak("I went to this place in Bristol, an eight", "Say it instead");
    expect(await screen.findByText("Places near Bristol")).toBeOnTheScreen();
  });

  it("knows your own places there", async () => {
    saveVisit({
      place: {
        name: "Secret supper club",
        kind: "Restaurant",
        position: { ...norwich, latitude: norwich.latitude + 0.01 },
      },
      score: 6,
    });
    read = () => Response.json({ ...answer, score: 9 });
    await openLog();
    await screen.findByText("Kiln House");
    await speak("Secret Supper Club in Norwich, a nine", "Say it instead");
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(screen.getByText("Secret supper club")).toBeOnTheScreen();
    expect(bodies()).toEqual([["Secret supper club"]]);
  });

  it("takes the one in the town over the same name nearby, and asks when the town is a weak sign", async () => {
    const derby = { latitude: 52.922, longitude: -1.477 };
    near = [...near, rowIn(derby, "Kiln House", 300)];
    read = () => Response.json({ ...answer, score: 9 });
    await openLog();
    await screen.findByText("Kiln House");
    await speak("Kiln House in Derby, a nine", "Say it instead");
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(screen.getByText(/300 Far St/)).toBeOnTheScreen();

    for (const words of ["Kiln House Derby, a nine", "Kiln House, we had met in Derby first"]) {
      await screen.unmount();
      await openLog();
      await screen.findByText("Kiln House");
      await speak(words, "Say it instead");
      expect(await screen.findByText("Which place was it?")).toBeOnTheScreen();
      expect(screen.getAllByRole("button", { name: /300 Far St/ }).length).toBeGreaterThan(0);
      expect(screen.getAllByRole("button", { name: /40 Example St/ }).length).toBeGreaterThan(0);
    }
    expect(sent()).toHaveLength(1);
  });

  it("asks about your own place without a pin, which could be anywhere", async () => {
    saveVisit({ place: { name: "Nan’s kitchen", kind: "Restaurant" }, score: 6 });
    await openLog();
    await screen.findByText("Kiln House");
    await speak("Nan's kitchen in Carlisle, an eight", "Say it instead");
    expect(await screen.findByText("Which place was it?")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
  });

  it("offers the one nearby when the town has none and only came up", async () => {
    await openLog();
    await screen.findByText("Kiln House");
    await speak("Kiln House, we had met in Gloucester first", "Say it instead");
    expect(await screen.findByText("Which place was it?")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
    await press("Another place");
    expect(await screen.findByText("Places near Gloucester")).toBeOnTheScreen();
  });

  it("looks nowhere else when the town isn't where it was", async () => {
    await openLog();
    await screen.findByText("Kiln House");
    await waitFor(() => expect(squaresAsked()).toBe(9));
    read = () => Response.json({ ...answer, score: 9 });
    await speak("Kiln House, the Bakewell tart was lovely, a nine", "Say it instead");
    expect(await button("Save visit")).toBeOnTheScreen();
    expect(bodies()).toEqual([["Kiln House"]]);
    expect(squaresAsked()).toBe(9);
  });

  it("keeps the words when the town takes too long to load", async () => {
    const answered = jest.mocked(globalThis.fetch).getMockImplementation()!;
    await openLog();
    await screen.findByText("Kiln House");
    jest
      .mocked(globalThis.fetch)
      .mockImplementation(async (address, options) =>
        String(address).includes("/places/v1/")
          ? new Promise<Response>(() => undefined)
          : answered(address, options),
      );
    await press("Say it instead");
    await say("Crooked Lantern in Exeter, a nine");
    jest.useFakeTimers();
    await press("Done");
    await act(async () => jest.advanceTimersByTimeAsync(3_500));
    expect(screen.getByText("Filling in the form…")).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(1_000));
    expect(screen.getByText("Places near Exeter")).toBeOnTheScreen();
    expect(screen.getByText("Choose the place to carry on.")).toBeOnTheScreen();
    expect(sent()).toEqual([]);
    jest.useRealTimers();
    await waitFor(() =>
      expect(JSON.stringify(readSetting("draft"))).toContain("Crooked Lantern in Exeter"),
    );
  });
});

describe("someone you share meals with, whose name was only guessed", () => {
  const ana = {
    id: "ana",
    name: "Ana Reed",
    code: null,
    photo: null,
    names: ["Ana"],
    meals: { mine: true, theirs: true },
    agreement: "key",
  };
  const share = () =>
    act(() => keep("/sharing", { people: [ana], requests: [], asked: [], links: 0, hidden: [] }));
  beforeEach(() => {
    // It has their name from an earlier visit, and heard something close to it.
    saveVisit({ place: { name: "Old Cup", kind: "Coffee" }, score: 7, people: ["Ana"] });
    read = () => Response.json({ ...answer, score: 8, people: ["Anna"] });
  });
  const visitWithNew = () => readRecords().visits.at(-1)!;

  it("sees the meal only after someone looked at the name", async () => {
    await openForm();
    await share();
    await speak("An eight, with Anna");
    const before = readRecords().visits.length;
    await press("Check who was there to save");
    expect(readRecords().visits).toHaveLength(before);
    expect(screen.getByRole("header", { name: "Who was there?" })).toBeOnTheScreen();
    await press("Done");
    await press("Save visit");
    await waitFor(() => expect(readRecords().visits).toHaveLength(before + 1));
    expect(visitWithNew().sharedWith).toMatchObject([{ id: "ana" }]);
  });

  it("must still be looked at in a visit that is picked up again", async () => {
    await openForm();
    await share();
    await speak("An eight, with Anna");
    await button("Check who was there to save");
    await waitFor(() => expect(readSetting("draft")).toContain('"guessed":["Ana"]'));
  });
});

it("gives the names of people in the form a tag each", async () => {
  read = () => Response.json({ ...answer, people: ["Bonita"] });
  await openForm();
  await speak("Lunch with Bonita");
  await press(/^With.*check$/);
  const person = await screen.findByRole("button", { name: "Remove Bonita, check" });
  expect(within(person).getByText("Check")).toBeOnTheScreen();
});
