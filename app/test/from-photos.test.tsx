import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { renderRouter } from "expo-router/testing-library";
import { Alert } from "react-native";
import { db } from "../src/db";
import { forgetDraft, readDraft } from "../src/draft";
import { detailsOf, firstDetails } from "../src/photo-details";
import { clearLeftoverPhotos } from "../src/photos";
import { reloadPlaces, saveVisit, today } from "../src/places";
import { readRecords } from "../src/records";
import { forgetChosenArea } from "../src/search-area";
import { type PlaceRow, type Position, squareAt } from "../src/squares";

const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
type Exif = Record<string, unknown>;

/** What the phone says of a photo. It gives plain numbers, and which side of zero in a letter. */
const taken = (when: string | undefined, at?: Position): Exif => ({
  LensModel: "Made up",
  ...(when ? { DateTimeOriginal: when } : {}),
  ...(at
    ? {
        GPSLatitude: Math.abs(at.latitude),
        GPSLatitudeRef: at.latitude < 0 ? "S" : "N",
        GPSLongitude: Math.abs(at.longitude),
        GPSLongitudeRef: at.longitude < 0 ? "W" : "E",
      }
    : {}),
});

describe("what a photo says", () => {
  it("reads the day and the place, on every side of zero", () => {
    for (const position of [
      { latitude: 53.4, longitude: -2.2 },
      { latitude: -33.8, longitude: 151.2 },
      { latitude: 51.4, longitude: 0 },
    ]) {
      expect(detailsOf(taken("2025:12:12 19:42:10", position))).toEqual({
        day: "2025-12-12",
        position,
      });
    }
  });

  it("says nothing when a photo doesn't, or can't be right", () => {
    const nothing = { day: undefined, position: undefined };
    for (const exif of [
      undefined,
      null,
      {},
      taken("0000:00:00 00:00:00", { latitude: 0, longitude: 0 }),
      taken("2025:02:30 10:00:00", { latitude: 91, longitude: 0 }),
      taken("2999:01:01 10:00:00", { latitude: Number.NaN, longitude: 2 }),
      { DateTimeOriginal: 20251212, GPSLatitude: "53.4", GPSLongitude: -2.2 },
      { GPSLatitude: 53.4 },
    ]) {
      expect(detailsOf(exif)).toEqual(nothing);
    }
  });

  it("takes each from the first photo that says it", () => {
    const position = { latitude: 53.4, longitude: -2.2 };
    expect(
      firstDetails([undefined, { day: "2025-12-12" }, { day: "2025-12-14", position }]),
    ).toEqual({ day: "2025-12-12", position });
  });
});

describe("logging a visit from photos", () => {
  // Each test looks somewhere new, because the phone keeps what it has downloaded.
  let turn = 0;
  let here: Position;
  let there: Position;
  let requests: string[];

  const row = (name: string, { longitude, latitude }: Position, metres: number): PlaceRow => [
    `made-up-${name}-${turn}`,
    name,
    "Restaurant",
    "1 Example St",
    longitude,
    latitude + metres / 111_195,
    0.9,
  ];
  const choose = (...all: Exif[]) => {
    library.mockResolvedValueOnce({
      canceled: false,
      assets: all.map((exif, index) => {
        const file = new File(Paths.cache, "ImagePicker", `${turn}-${index}-${all.length}.heic`);
        void file.write(`${index}`);
        return { uri: file.uri, width: 4000, height: 3000, exif };
      }),
    });
  };
  const button = (name: string | RegExp) => screen.findByRole("button", { name });
  const press = async (name: string | RegExp) => fireEvent.press(await button(name));
  const start = async (...all: Exif[]) => {
    await renderRouter("./src/app", { initialUrl: "/log" });
    await screen.findByText("Near Me Grill");
    choose(...all);
    await press("From photos");
    await waitFor(() => expect(screen.getAllByLabelText(/^Photo \d$/)).toHaveLength(all.length));
  };
  const addOnForm = async (...all: Exif[]) => {
    choose(...all);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await press("Add photos");
    const buttons = alert.mock.lastCall?.[2];
    await act(async () => buttons?.find(({ text }) => text === "Choose from library")?.onPress?.());
    await screen.findByRole("button", { name: /^Remove photo/ });
  };
  const save = async () => {
    await press("8");
    await press("Save visit");
    const saved = () => readRecords().visits.find(({ score }) => score === 8);
    await waitFor(() => expect(saved()).toBeDefined());
    return saved()!;
  };

  beforeEach(() => {
    db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
    forgetDraft();
    clearLeftoverPhotos();
    reloadPlaces();
    forgetChosenArea();
    turn += 1;
    here = { longitude: -4 + turn / 4, latitude: 51.5 };
    there = { longitude: -4 + turn / 4, latitude: 54.5 };
    requests = [];
    const places = [row("Near Me Grill", here, 40), row("Noodle Arch", there, 10)];
    jest
      .mocked(Location.getForegroundPermissionsAsync)
      .mockResolvedValue({ granted: true, canAskAgain: true } as never);
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    jest
      .mocked(Location.getCurrentPositionAsync)
      .mockImplementation(async () => ({ coords: here }) as never);
    jest.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
      requests.push(String(address));
      if (!String(address).includes("/places/")) throw new Error("no signal");
      const [, square] = String(address).split("/places/")[1]!.split("/");
      const inSquare = places.filter(
        ([, , , , longitude, latitude]) => squareAt({ longitude, latitude }) === square,
      );
      return Response.json(square ? { places: inSquare } : { version: "v1" });
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    library.mockReset();
  });

  it("fills in the day, and lists what is near where they were taken", async () => {
    // The first says only when, and the second also where.
    await start(taken("2025:12:12 19:42:10"), taken("2025:12:12 20:01:00", there));
    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({ exif: true, selectionLimit: 30 }),
    );
    expect(await screen.findByText(/^Friday,? 12 December 2025$/)).toBeOnTheScreen();
    expect(screen.getByText("Day and place from your photos")).toBeOnTheScreen();
    expect(screen.getByText("Places near your photos")).toBeOnTheScreen();
    await press(/^Noodle Arch/);
    expect(await button(/^When, .*12 Dec.*, From your photos$/)).toBeOnTheScreen();

    const saved = await save();
    expect(saved.visitedOn).toBe("2025-12-12");
    expect(saved.photos).toHaveLength(2);
  });

  it("keeps and sends nothing of where a photo was taken", async () => {
    const exact = { longitude: there.longitude + 0.0012345, latitude: there.latitude + 0.0054321 };
    await start(taken("2025:12:12 19:42:10", exact));
    await screen.findByText("Places near your photos");
    // The draft is what is on the phone if the app ends now.
    await waitFor(() => expect(readDraft()).toBeDefined());
    const kept = JSON.stringify(readDraft());
    await press(/^Noodle Arch/);
    await save();
    const saved = JSON.stringify([readRecords(), db.getAllSync("SELECT * FROM places")]);
    for (const digits of [exact.latitude, exact.longitude].map((one) => String(one).slice(-6))) {
      expect(kept).not.toContain(digits);
      expect(saved).not.toContain(digits);
      expect(requests.join()).not.toContain(digits);
    }
  });

  it("stays near you when no photo says where", async () => {
    await start(taken("2025:12:12 19:42:10"));
    expect(await screen.findByText("Day from your photos")).toBeOnTheScreen();
    expect(screen.getByText("Places near you")).toBeOnTheScreen();
  });

  it("says so when they say nothing, and the visit is today", async () => {
    await start({}, {});
    expect(await screen.findByText("2 photos")).toBeOnTheScreen();
    expect(screen.getByText("They don’t say when or where they were taken")).toBeOnTheScreen();
    await press(/^Near Me Grill/);
    expect(await button("When, Today")).toBeOnTheScreen();
  });

  it("goes back to where you are, today, when they are removed", async () => {
    await start(taken("2025:12:12 19:42:10", there));
    await screen.findByText("Places near your photos");
    await press("Remove the photos");
    expect(await screen.findByText("Places near you")).toBeOnTheScreen();
    expect(await button("From photos")).toBeOnTheScreen();
    await press(/^Near Me Grill/);
    expect(await button("When, Today")).toBeOnTheScreen();
  });

  it("keeps the day you choose over the photos'", async () => {
    await start(taken("2025:12:12 19:42:10", there));
    await press(/^Noodle Arch/);
    await press(/^When, /);
    await press("Yesterday");
    expect(screen.queryByText("From your photos")).toBeNull();
    expect(screen.queryByText(/This photo is from/)).toBeNull();
  });

  describe("adding one to a visit that is already begun", () => {
    const begin = async () => {
      saveVisit({ place: { name: "Test Café", kind: "Coffee" }, score: 6 });
      const [place] = readRecords().places;
      await renderRouter("./src/app", { initialUrl: `/log?placeId=${place!.id}` });
    };

    it("offers its day, and uses it only when you say so", async () => {
      await begin();
      await addOnForm(taken("2025:12:12 19:42:10", there));
      expect(await screen.findByText(/^This photo is from .*12 Dec.*\.$/)).toBeOnTheScreen();
      expect(await button("When, Today")).toBeOnTheScreen();
      await press("Use that day");
      expect(screen.queryByText(/This photo is from/)).toBeNull();
      expect(await save()).toMatchObject({ visitedOn: "2025-12-12" });
    });

    it("leaves the day alone when you say no", async () => {
      await begin();
      await addOnForm(taken("2025:12:12 19:42:10"));
      await press("Keep the day as it is");
      expect(screen.queryByText(/This photo is from/)).toBeNull();
      expect(await save()).toMatchObject({ visitedOn: today() });
    });

    it("offers nothing for a photo from the same day", async () => {
      await begin();
      await addOnForm(taken(`${today().replaceAll("-", ":")} 00:00:01`));
      expect(screen.queryByText(/This photo is from/)).toBeNull();
    });
  });
});
