import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { closeSaved } from "../src/after-saving";
import { db } from "../src/db";
import { forgetDraft, readDraft } from "../src/draft";
import * as Invited from "../src/invited";
import { clearLeftoverPhotos } from "../src/photos";
import { reloadPlaces, saveVisit, today } from "../src/places";
import { readRecords } from "../src/records";
import { lastSaved } from "../src/reminder";
import { forgetChosenArea } from "../src/search-area";
import { type PlaceRow, type Position, squareAt } from "../src/squares";

const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
type Exif = Record<string, unknown>;

const taken = (day: string | undefined, at?: Position): Exif => ({
  ...(day ? { DateTimeOriginal: `${day.replaceAll("-", ":")} 19:42:10` } : {}),
  ...(at
    ? {
        GPSLatitude: Math.abs(at.latitude),
        GPSLatitudeRef: at.latitude < 0 ? "S" : "N",
        GPSLongitude: Math.abs(at.longitude),
        GPSLongitudeRef: at.longitude < 0 ? "W" : "E",
      }
    : {}),
});

// Each test looks somewhere new, because the phone keeps what it has downloaded.
let turn = 0;
let grill: Position;
let arch: Position;
let requests: string[];
let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

const row = (name: string, { longitude, latitude }: Position): PlaceRow => [
  `made-up-${name}-${turn}`,
  name,
  "Restaurant",
  "1 Example St",
  longitude,
  latitude,
  0.9,
];
let picks = 0;
function choose(...all: (Exif | "broken")[]) {
  picks += 1;
  library.mockResolvedValueOnce({
    canceled: false,
    assets: all.map((exif, index) => {
      const file = new File(Paths.cache, "ImagePicker", `${picks}-${index}.heic`);
      void file.write(exif === "broken" ? exif : `${index}`);
      return { uri: file.uri, width: 4000, height: 3000, exif: exif === "broken" ? {} : exif };
    }),
  });
}
const filesIn = (name: string) => {
  const folder = new Directory(Paths.cache, name);
  return folder.exists ? folder.list().length : 0;
};
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const start = async (...all: (Exif | "broken")[]) => {
  await open("/");
  choose(...all);
  await press("Choose past meals");
};
const answer = async (text: string) => {
  const [title, , buttons] = alert.mock.lastCall!;
  const found = buttons?.find((one) => one.text === text);
  if (!found) throw new Error(`${title} has no ${text}`);
  await act(async () => found.onPress?.());
};
const visits = () => readRecords().visits;
const score = async (place: RegExp, points: string, action = "Save and next") => {
  await press(place);
  await press(points);
  await press(action);
};

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  forgetDraft();
  clearLeftoverPhotos();
  reloadPlaces();
  forgetChosenArea();
  turn += 1;
  grill = { longitude: -4 + turn / 5, latitude: 51.5 };
  arch = { longitude: -4 + turn / 5, latitude: 54.5 };
  requests = [];
  const places = [row("Near Me Grill", grill), row("Noodle Arch", arch)];
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted: true, canAskAgain: true } as never);
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
  jest
    .mocked(Location.getCurrentPositionAsync)
    .mockImplementation(async () => ({ coords: grill }) as never);
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, init) => {
    requests.push(`${String(address)} ${String(init?.body ?? "")}`);
    if (!String(address).includes("/places/")) throw new Error("no signal");
    const [, square] = String(address).split("/places/")[1]!.split("/");
    const inSquare = places.filter(
      ([, , , , longitude, latitude]) => squareAt({ longitude, latitude }) === square,
    );
    return Response.json(square ? { places: inSquare } : { version: "v1" });
  });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(async () => {
  await act(async () => closeSaved());
  jest.restoreAllMocks();
  library.mockReset();
  jest.mocked(Notifications.requestPermissionsAsync).mockClear();
});

describe("the diary", () => {
  it("offers past meals only while it is empty", async () => {
    await open("/");
    expect(await button("Choose past meals")).toBeOnTheScreen();
    await act(
      async () => void saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 }),
    );
    expect(screen.queryByRole("button", { name: "Choose past meals" })).toBeNull();
  });

  it("lets them pick up to 30, and stays when they pick none", async () => {
    await open("/");
    library.mockResolvedValueOnce({ canceled: true, assets: null });
    await press("Choose past meals");
    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({ exif: true, selectionLimit: 30 }),
    );
    expect(screen).toHavePathname("/");
    expect(await button("Choose past meals")).toBeEnabled();
  });
});

describe("going through past meals", () => {
  it("never offers the same again, because it isn't an ordinary new visit", async () => {
    await open("/");
    choose(taken("2025-03-02", arch), taken("2025-12-12", grill));
    const past = await button("Choose past meals");
    for (const day of ["2026-01-01", "2026-01-02", "2026-01-03"]) {
      const place = { name: "Little Fern", kind: "Coffee" as const, position: grill };
      saveVisit({ place, score: 8, visitedOn: day, dishes: ["Flat white"] });
    }
    await fireEvent.press(past);
    expect(await screen.findByLabelText("Meal 1 of 2")).toBeOnTheScreen();
    expect(await button(/^Near Me Grill/)).toBeOnTheScreen();
    expect(screen.queryByText("Same again")).toBeNull();
  });

  it("saves each with its own day, place and photos, then sums up once", async () => {
    await start(taken("2025-03-02", arch), taken("2025-12-12", grill), taken("2025-12-12", grill));
    expect(await screen.findByLabelText("Meal 1 of 2")).toBeOnTheScreen();
    expect(screen.getByText(/^Friday,? 12 December 2025$/)).toBeOnTheScreen();
    await score(/^Near Me Grill/, "9");

    expect(await screen.findByLabelText("Meal 2 of 2")).toBeOnTheScreen();
    expect(screen.getByText(/^Sunday,? 2 March 2025$/)).toBeOnTheScreen();
    await score(/^Noodle Arch/, "7", "Save visit");

    expect(await screen.findByText("2 visits in your diary")).toBeOnTheScreen();
    expect(screen.getByText("From March to December 2025")).toBeOnTheScreen();
    // The card after saving would say this.
    expect(screen.queryByLabelText(/out of 10/)).toBeNull();
    expect(
      visits()
        .map(({ visitedOn, score: points, photos }) => [visitedOn, points, photos.length])
        .sort(),
    ).toEqual([
      ["2025-03-02", 7, 1],
      ["2025-12-12", 9, 2],
    ]);

    await press("See your diary");
    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(screen.queryByRole("button", { name: "Choose past meals" })).toBeNull();
    expect(filesIn("ImagePicker")).toBe(0);
    expect(filesIn("ImageManipulator")).toBe(0);
  });

  it("starts each meal like any visit, without what makes no sense there", async () => {
    await start(taken("2025-12-12", grill), taken("2025-12-12", grill), taken("2025-03-02", arch));
    expect(await screen.findByLabelText("Meal 1 of 2")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "Log a visit" })).toBeOnTheScreen();
    expect(screen.getByText("Day and place from your photos")).toBeOnTheScreen();
    expect(screen.getAllByRole("image", { name: /^Photo \d$/ })).toHaveLength(2);
    expect(screen.getByLabelText("Where did you go?")).toBeOnTheScreen();
    for (const name of ["From photos", "Add more photos", "Remove the photos", /^Say it instead/]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(await button("Close")).toBeOnTheScreen();
    expect(await button("Skip this meal")).toBeOnTheScreen();
  });

  it("asks for your location only when the photos don't say where", async () => {
    const allowed = { granted: false, canAskAgain: true };
    jest
      .mocked(Location.getForegroundPermissionsAsync)
      .mockImplementation(async () => ({ ...allowed }) as never);
    const ask = jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockImplementation(async () => {
        allowed.granted = true;
        return { ...allowed } as never;
      });
    await start(taken("2025-12-12", arch), taken("2025-03-02"));
    expect(await screen.findByText("Places near your photos")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Use my location" })).toBeNull();
    await press("Skip this meal");
    await screen.findByLabelText("Meal 2 of 2");
    expect(screen.getByText("Day from your photos")).toBeOnTheScreen();
    expect(ask).not.toHaveBeenCalled();
    await press("Use my location");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Places near you")).toBeOnTheScreen();
    expect(await button(/^Near Me Grill/)).toBeOnTheScreen();
  });

  it("saves a meal once, even when telling who was invited fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const invite = jest.spyOn(Invited, "inviteToVisit").mockImplementation(() => {
      throw new Error("made up");
    });
    await start(taken("2025-12-12", grill), taken("2025-03-02", arch));
    await score(/^Near Me Grill/, "9");
    expect(await screen.findByLabelText("Meal 2 of 2")).toBeOnTheScreen();
    expect(invite).toHaveBeenCalled();
    expect(visits()).toHaveLength(1);
  });

  it("leaves out a meal that is skipped", async () => {
    await start(taken("2025-12-12", grill), taken("2025-03-02", arch));
    await press("Skip this meal");
    expect(alert).not.toHaveBeenCalled();
    await score(/^Noodle Arch/, "7", "Save visit");
    expect(await screen.findByText("1 visit in your diary")).toBeOnTheScreen();
    expect(screen.getByText("In March 2025")).toBeOnTheScreen();
    expect(visits()).toHaveLength(1);
  });

  it("asks before skipping one that has something written", async () => {
    await start(taken("2025-12-12", grill), taken("2025-03-02", arch));
    await press(/^Near Me Grill/);
    await press("8");
    await press("Skip this meal");
    expect(alert.mock.lastCall?.[0]).toBe("Skip this meal?");
    expect(screen.getByLabelText("Meal 1 of 2")).toBeOnTheScreen();
    await answer("Skip");
    expect(await screen.findByLabelText("Meal 2 of 2")).toBeOnTheScreen();
    expect(visits()).toHaveLength(0);
  });

  it("closes without a summary when all are skipped", async () => {
    await start(taken("2025-12-12", grill), taken("2025-03-02", arch));
    await press("Skip this meal");
    await screen.findByLabelText("Meal 2 of 2");
    await press("Skip this meal");
    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(alert).not.toHaveBeenCalled();
    expect(filesIn("ImageManipulator")).toBe(0);
  });

  it("keeps what was saved when someone leaves halfway", async () => {
    await start(taken("2025-12-12", grill), taken("2025-03-02", arch), taken("2025-02-02", arch));
    await score(/^Near Me Grill/, "9");
    await screen.findByLabelText("Meal 2 of 3");
    await press("Close");
    expect(alert.mock.lastCall?.slice(0, 2)).toEqual([
      "Stop here?",
      "The visit you saved stays in your diary. The other 2 meals won’t be added.",
    ]);
    await answer("Stop");
    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(visits()).toMatchObject([{ visitedOn: "2025-12-12", score: 9 }]);
    expect(filesIn("ImageManipulator")).toBe(0);
    expect(readDraft()).toBeUndefined();
  });

  it("never takes a meal without a day for today's", async () => {
    await start(taken("2025-12-12", grill), taken("2025-12-13", grill), taken(undefined));
    await press("Skip this meal");
    await screen.findByLabelText("Meal 2 of 3");
    await press("Skip this meal");
    await screen.findByText("They don’t say when or where they were taken");
    await press(/^Near Me Grill/);
    expect(await button("When, Pick the day")).toBeOnTheScreen();
    await press("7");
    await press("Pick the day to save");
    await press("Yesterday");
    await press("Save visit");
    await screen.findByText("1 visit in your diary");
    expect(visits()[0]!.visitedOn).not.toBe(today());
  });

  it("puts six on a visit at most, and lets them say which", async () => {
    await start(...Array.from({ length: 8 }, () => taken("2025-12-12", grill)));
    const box = (name: string) => screen.findByRole("checkbox", { name });
    expect(await box("Photo 6")).toBeChecked();
    expect(await box("Photo 7")).not.toBeChecked();
    // There is no room until another comes off.
    expect(await box("Photo 7")).toBeDisabled();
    await fireEvent.press(await box("Photo 1"));
    expect(screen.getByText("5 of 6 photos picked")).toBeOnTheScreen();
    await fireEvent.press(await box("Photo 7"));
    expect(await box("Photo 7")).toBeChecked();
    await score(/^Near Me Grill/, "9", "Save visit");
    await screen.findByText("1 visit in your diary");
    const saved = visits()[0]!.photos.map((name) =>
      new File(Paths.document, "photos", name).textSync(),
    );
    expect(saved).toEqual(["small 1", "small 2", "small 3", "small 4", "small 5", "small 6"]);
  });

  it("goes on without a photo that can't be read, and says so", async () => {
    await start("broken", taken("2025-12-12", grill), taken("2025-03-02", arch));
    expect(await screen.findByText(/^Some photos couldn’t be added/)).toBeOnTheScreen();
    expect(screen.getByLabelText("Meal 1 of 2")).toBeOnTheScreen();
  });

  it("offers to choose again when none can be read", async () => {
    await start("broken");
    expect(await screen.findByText(/^Some photos couldn’t be added/)).toBeOnTheScreen();
    choose(taken("2025-12-12", grill));
    await press("Choose past meals");
    expect(await screen.findByLabelText("Meal 1 of 1")).toBeOnTheScreen();
  });

  it("adds more from the summary, and then sums up all of them", async () => {
    await act(
      async () => void saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 }),
    );
    await open("/log");
    await screen.findByText("Near Me Grill");
    choose(taken("2025-12-12", grill), taken("2025-12-11", grill));
    await press("From photos");
    await score(/^Near Me Grill/, "9");
    await screen.findByLabelText("Meal 2 of 2");
    await score(/^Near Me Grill/, "8", "Save visit");
    expect(await screen.findByText("2 more visits in your diary")).toBeOnTheScreen();
    choose(taken("2025-03-02", arch));
    await press("Add more photos");
    await screen.findByLabelText("Meal 1 of 1");
    await score(/^Noodle Arch/, "7", "Save visit");
    expect(await screen.findByText("3 more visits in your diary")).toBeOnTheScreen();
  });

  it("writes and sends nothing of where a photo was taken", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const exact = { longitude: arch.longitude + 0.0002345, latitude: arch.latitude + 0.0004321 };
    await start(taken("2025-12-12", exact), taken("2025-03-02", exact));
    await screen.findByText("Places near your photos");
    await score(/^Noodle Arch/, "7");
    await screen.findByLabelText("Meal 2 of 2");
    const tables = db.getAllSync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table'",
    );
    const disk = JSON.stringify(tables.map(({ name }) => db.getAllSync(`SELECT * FROM "${name}"`)));
    expect(disk).toContain("Noodle Arch");
    for (const digits of [exact.latitude, exact.longitude].map((one) => String(one).slice(0, 9))) {
      expect(disk).not.toContain(digits);
      expect(requests.join()).not.toContain(digits);
      expect(JSON.stringify(logged.mock.calls)).not.toContain(digits);
    }
  });
});

describe("“From photos” on the form", () => {
  const from = async (address: string, ...all: Exif[]) => {
    await open(address);
    choose(...all);
    await press("From photos");
  };

  it("goes on to past meals when there are several, and leaves no draft", async () => {
    await from("/log", taken("2025-12-12", grill), taken("2025-03-02", arch));
    expect(await screen.findByLabelText("Meal 1 of 2")).toBeOnTheScreen();
    expect(screen).toHavePathname("/past-meals");
    expect(library).toHaveBeenCalledWith(expect.objectContaining({ selectionLimit: 30 }));
    expect(alert).not.toHaveBeenCalled();
    expect(readDraft()).toBeUndefined();
  });

  it("forgets the draft that was kept while the library was open", async () => {
    await open("/log");
    let pick: (result: ImagePicker.ImagePickerResult) => void = () => undefined;
    library.mockReturnValueOnce(
      new Promise((resolve) => {
        pick = resolve;
      }),
    );
    await press("From photos");
    await waitFor(() => expect(readDraft()).toBeDefined());
    const assets = ["2025-12-12", "2025-03-02"].map((day) => {
      const file = new File(Paths.cache, "ImagePicker", `${day}.heic`);
      void file.write(day);
      return { uri: file.uri, width: 4000, height: 3000, exif: taken(day, grill) };
    });
    await act(async () => pick({ canceled: false, assets }));
    expect(await screen.findByLabelText("Meal 1 of 2")).toBeOnTheScreen();
    expect(readDraft()).toBeUndefined();
  });

  it("stays on the form for one meal", async () => {
    await from("/log", taken("2025-12-12", grill), taken("2025-12-12"), taken(undefined));
    await waitFor(() => expect(screen.getAllByLabelText(/^Photo \d$/)).toHaveLength(3));
    expect(screen).toHavePathname("/log");
  });

  it("takes six, for one visit, when it was started from a list", async () => {
    await from("/log?listId=made-up", taken("2025-12-12", grill), taken("2025-03-02", arch));
    await waitFor(() => expect(screen.getAllByLabelText(/^Photo \d$/)).toHaveLength(2));
    expect(library).toHaveBeenCalledWith(expect.objectContaining({ selectionLimit: 6 }));
  });
});

describe("what comes after", () => {
  const wait = (time: number) => act(async () => jest.advanceTimersByTimeAsync(time));
  afterEach(() => jest.useRealTimers());

  it("lets the iPhone ask about notifications once, after the summary", async () => {
    jest.useFakeTimers();
    const ask = jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValue({ granted: false } as never);
    await start(taken("2025-12-12", grill), taken("2025-03-02", grill));
    await score(/^Near Me Grill/, "9");
    await screen.findByLabelText("Meal 2 of 2");
    await score(/^Near Me Grill/, "8", "Save visit");
    await screen.findByText("2 visits in your diary");
    await wait(5000);
    expect(ask).not.toHaveBeenCalled();
    await press("See your diary");
    await wait(5000);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("lets it ask after leaving halfway, but not when nothing was saved", async () => {
    jest.useFakeTimers();
    const ask = jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValue({ granted: false } as never);
    const both = [taken("2025-12-12", grill), taken("2025-03-02", grill)];
    await start(...both);
    await screen.findByLabelText("Meal 1 of 2");
    await press("Close");
    await answer("Stop");
    await wait(5000);
    expect(ask).not.toHaveBeenCalled();
    choose(...both);
    await press("Choose past meals");
    await score(/^Near Me Grill/, "9");
    await screen.findByLabelText("Meal 2 of 2");
    await press("Close");
    await answer("Stop");
    await wait(5000);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("counts for the weekly reminder from now, and goes to the account", async () => {
    await start(taken("2025-12-12", grill), taken("2025-03-02", grill));
    await score(/^Near Me Grill/, "9");
    await screen.findByLabelText("Meal 2 of 2");
    await score(/^Near Me Grill/, "8", "Save visit");
    await screen.findByText("2 visits in your diary");
    expect(Date.now() - lastSaved()!).toBeLessThan(60_000);
    const unsent = db.getAllSync<{ id: string }>("SELECT id FROM unsent").map(({ id }) => id);
    expect(unsent).toEqual(expect.arrayContaining(visits().map(({ id }) => id)));
  });

  it("goes to the diary when a link opens it without photos", async () => {
    await open("/");
    await act(async () => router.push("/past-meals"));
    await waitFor(() => expect(screen).toHavePathname("/"));
  });
});
