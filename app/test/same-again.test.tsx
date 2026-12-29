import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { renderRouter } from "expo-router/testing-library";
import { Alert, AppState } from "react-native";
import { closeSaved } from "../src/after-saving";
import { db } from "../src/db";
import { forgetDraft, readDraft } from "../src/draft";
import { saveHaving, forgetHaving } from "../src/having";
import { clearLeftoverPhotos } from "../src/photos";
import { type Place, type PlaceInfo, reloadPlaces, saveVisit } from "../src/places";
import { readRecords } from "../src/records";
import { sameAgain } from "../src/same-again";
import { forgetChosenArea } from "../src/search-area";
import { type PlaceRow, type Position, squareAt } from "../src/squares";

const middle: Position = { longitude: -2.5, latitude: 53 };
const north = ({ longitude, latitude }: Position, metres: number) => ({
  longitude,
  latitude: latitude + metres / 111_195,
});

describe("which places are offered", () => {
  let made = 0;
  /** `visits` has the latest first, as a day and what they had. */
  const place = (
    name: string,
    visits: [day: string, ...dishes: string[]][],
    more: Partial<PlaceInfo> = {},
  ) =>
    ({
      id: `place-${++made}`,
      name,
      kind: "Coffee",
      sharesName: false,
      score: 8,
      visits: visits.map(([visitedOn, ...dishes]) => ({ visitedOn, dishes })),
      ...more,
    }) as unknown as Place;
  const often = (day: string, dish = "Flat white") =>
    [day, "2026-02-01", "2026-01-01"].map((one): [string, string] => [one, dish]);
  const names = (...args: Parameters<typeof sameAgain>) =>
    sameAgain(...args).map((one) => one.place.name);

  it("takes three visits", () => {
    const all = [
      place("Twice", often("2026-03-01").slice(0, 2)),
      place("Three times", often("2026-03-01")),
    ];
    expect(names(all)).toEqual(["Three times"]);
  });

  it("offers the two nearest, and those without a pin last", () => {
    const all = [
      place("No pin", often("2026-03-09")),
      place("Far", often("2026-03-08"), { position: north(middle, 900) }),
      place("Near", often("2026-03-01"), { position: north(middle, 50) }),
      place("Nearer", often("2026-03-02"), { position: north(middle, 20) }),
    ];
    expect(names(all, middle)).toEqual(["Nearer", "Near"]);
    expect(names([all[0]!, all[1]!], middle)).toEqual(["Far", "No pin"]);
  });

  it("offers where they were last when it doesn't know where they are", () => {
    const all = [
      place("Long ago", often("2026-03-01"), { position: middle }),
      place("Last week", often("2026-03-08")),
      place("Yesterday", often("2026-03-14"), { position: north(middle, 900) }),
    ];
    expect(names(all)).toEqual(["Yesterday", "Last week"]);
  });

  it("takes the first dish of the last visit that has any", () => {
    const [found] = sameAgain([
      place("Café", [
        ["2026-03-03"],
        ["2026-03-02", "Mocha", "Cinnamon bun"],
        ["2026-03-01", "Flat white"],
      ]),
    ]);
    expect(found!.dish).toBe("Mocha");
    const [none] = sameAgain([place("Pub", [["2026-03-03"], ["2026-03-02"], ["2026-03-01"]])]);
    expect(none!.dish).toBeUndefined();
  });
});

describe("the rows on Log a visit", () => {
  // Each test looks somewhere new, because the phone keeps what it has downloaded.
  let turn = 0;
  let here: Position;
  let places: PlaceRow[];
  let requests: string[];
  let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;
  const library = jest.mocked(ImagePicker.launchImageLibraryAsync);

  const allow = (granted: boolean, canAskAgain = !granted) =>
    jest
      .mocked(Location.getForegroundPermissionsAsync)
      .mockResolvedValue({ granted, canAskAgain } as Location.LocationPermissionResponse);
  const button = (name: string | RegExp) => screen.findByRole("button", { name });
  const press = async (name: string | RegExp) => fireEvent.press(await button(name));
  const tap = async (words: string) => fireEvent.press(await screen.findByText(words));
  const open = (initialUrl = "/log") => renderRouter("./src/app", { initialUrl });
  const rows = () => screen.queryByText("Same again");
  /** Three visits, the last with this dish. */
  const regular = (name: string, dish: string | undefined, metres: number, score = 8) => {
    for (const day of ["2026-01-01", "2026-01-02", "2026-01-03"]) {
      saveVisit({
        place: { name, kind: "Coffee", address: "Made-up Street", position: north(here, metres) },
        score,
        visitedOn: day,
        dishes: dish && day.endsWith("3") ? [dish] : [],
      });
    }
  };
  const row = (name: string, metres: number): PlaceRow => {
    const at = north(here, metres);
    return [`again-${name}-${turn}`, name, "Restaurant", "Mill St", at.longitude, at.latitude, 0.9];
  };

  beforeEach(() => {
    db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
    reloadPlaces();
    forgetDraft();
    forgetHaving();
    forgetChosenArea();
    clearLeftoverPhotos();
    closeSaved();
    here = { longitude: -4 + ++turn / 4, latitude: 53.5 };
    places = [];
    requests = [];
    allow(true);
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    jest
      .mocked(Location.getCurrentPositionAsync)
      .mockImplementation(async () => ({ coords: here }) as Location.LocationObject);
    alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      requests.push(String(url));
      const [, square] = String(url).split("/places/")[1]?.split("/") ?? [];
      const inSquare = places.filter(
        ([, , , , longitude, latitude]) => squareAt({ longitude, latitude }) === square,
      );
      return {
        ok: true,
        json: async () => (square ? { places: inSquare } : { version: "v1" }),
      } as Response;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it("opens the form with the last dish and no score, and saves another visit there", async () => {
    regular("Daily Loaf", "Cinnamon bun", 300);
    regular("Little Fern", "Flat white", 40, 8.1);
    await open();
    expect(await screen.findByText("Same again")).toBeOnTheScreen();
    const shown = screen.getAllByText(/^(Daily Loaf|Little Fern)$/);
    expect(shown.map((one) => one.props.children)).toEqual(["Little Fern", "Daily Loaf"]);
    expect(screen.getByRole("image", { name: "8.1 out of 10" })).toBeOnTheScreen();
    for (const url of requests) expect(url).toMatch(/\/places\/(current|v1\/\d+-\d+)$/);

    await tap("Flat white");
    expect(await button("Pick a score to save")).toBeOnTheScreen();
    expect(screen.getByText("Tap a dish to rate it")).toBeOnTheScreen();
    await press("9");
    await press("Save visit");
    expect(readRecords().places).toHaveLength(2);
    expect(db.getAllSync("SELECT id FROM visits")).toHaveLength(7);
    expect(
      db.getAllSync(
        "SELECT dishes.name, score FROM visits JOIN dishes ON visit_id = visits.id WHERE score = 9",
      ),
    ).toEqual([{ name: "Flat white", score: 9 }]);
  });

  it("tells two branches of a chain apart", async () => {
    for (const [overtureId, address, dish] of [
      ["one", "1 Near St", "Mocha"],
      ["two", "2 Far Rd", "Latte"],
    ] as const) {
      for (const visitedOn of ["2026-01-01", "2026-01-02", "2026-01-03"]) {
        const place = { name: "Test Chain", kind: "Coffee" as const, overtureId, address };
        saveVisit({ place, score: 8, visitedOn, dishes: [dish] });
      }
    }
    await open();
    expect(await screen.findByText("Mocha, 1 Near St")).toBeOnTheScreen();
    expect(screen.getByText("Latte, 2 Far Rd")).toBeOnTheScreen();
  });

  it("goes while someone types, and comes back", async () => {
    regular("Little Fern", "Flat white", 40);
    await open();
    await screen.findByText("Same again");
    const field = screen.getByLabelText("Where did you go?");
    await fireEvent.changeText(field, "Lit");
    expect(rows()).toBeNull();
    expect(screen.getByText("Little Fern")).toBeOnTheScreen();
    await fireEvent.changeText(field, "");
    expect(rows()).toBeOnTheScreen();
  });

  it("offers nothing twice, and still knows that there are places here", async () => {
    places = [row("Marlow Yard", 60)];
    const [[id, , , , longitude, latitude]] = places as [PlaceRow];
    for (const day of ["2026-01-01", "2026-01-02", "2026-01-03"]) {
      saveVisit({
        place: {
          name: "Marlow Yard",
          kind: "Restaurant",
          overtureId: id,
          position: { longitude, latitude },
        },
        score: 7,
        visitedOn: day,
      });
    }
    await open();
    await screen.findByText("Same again");
    await waitFor(() => expect(requests.length).toBeGreaterThanOrEqual(9));
    await act(async () => undefined);
    expect(screen.getAllByText("Marlow Yard")).toHaveLength(1);
    // Without a dish it says what kind of place it is.
    expect(screen.getByText("Restaurant")).toBeOnTheScreen();
    expect(screen.queryByText(/^No places near you/)).toBeNull();
  });

  it.each([
    ["never asked", true],
    ["off", false],
  ])("offers where they were last when location is %s", async (_, canAskAgain) => {
    allow(false, canAskAgain);
    regular("Little Fern", "Flat white", 40);
    await open();
    expect(await screen.findByText("Same again")).toBeOnTheScreen();
    await tap("Flat white");
    expect(await button("Pick a score to save")).toBeOnTheScreen();
  });

  it("shows nothing before there is a regular place", async () => {
    saveVisit({ place: { name: "Once", kind: "Coffee", position: here }, score: 6 });
    await open();
    await screen.findByText("Places near you");
    expect(rows()).toBeNull();
  });

  it("closes without asking, or leaving a draft, until something is written", async () => {
    regular("Little Fern", "Flat white", 40);
    const listen = jest.spyOn(AppState, "addEventListener");
    await open();
    await tap("Flat white");
    await screen.findByText("What I had");
    await act(async () => {
      for (const [, hear] of listen.mock.calls) hear("background");
    });
    expect(readDraft()).toBeUndefined();
    await press("8");
    await press("Close");
    expect(alert.mock.lastCall?.[0]).toBe("Throw this visit away?");
  });

  it("takes its dish along when they choose another place, but not one they rated", async () => {
    regular("Daily Loaf", "Cinnamon bun", 300);
    regular("Little Fern", "Flat white", 40);
    await open();
    await tap("Flat white");
    await press("7");
    await press("Change place");
    await tap("Cinnamon bun");
    expect(await screen.findByText("What I had")).toBeOnTheScreen();
    expect(screen.queryByText("Flat white")).toBeNull();
    expect(screen.getByText("Tap a dish to rate it")).toBeOnTheScreen();

    await press(/^Cinnamon bun/);
    await press("Loved it");
    await press("Change place");
    // What they had is on the visit now, so nothing would fill it in.
    await screen.findByText("Where did you go?");
    expect(rows()).toBeNull();
  });

  it("still takes the dish away after the app was ended", async () => {
    regular("Little Fern", "Flat white", 40);
    const listen = jest.spyOn(AppState, "addEventListener");
    await open();
    await tap("Flat white");
    await press("7");
    await act(async () => {
      for (const [, hear] of listen.mock.calls) hear("background");
    });
    await screen.unmount();
    expect(readDraft()?.visit.dishes).toEqual(["Flat white"]);
    await open();
    await press("Change place");
    expect(await screen.findByText("Same again")).toBeOnTheScreen();
  });

  it("isn't there for a visit from photos", async () => {
    regular("Little Fern", "Flat white", 40);
    await open();
    await screen.findByText("Same again");
    const file = new File(Paths.cache, "ImagePicker", `again-${turn}.heic`);
    void file.write("made up");
    library.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: file.uri, width: 4000, height: 3000, exif: {} }],
    });
    await press("From photos");
    await screen.findByLabelText("Photo 1");
    expect(rows()).toBeNull();
  });

  it("isn't there for a meal that already has its dishes", async () => {
    regular("Little Fern", "Flat white", 40);
    saveHaving({ dishes: ["Ramen"] });
    await open("/log?having=yes");
    await screen.findByText("Where did you go?");
    await screen.findByText("Places near you");
    expect(rows()).toBeNull();
  });
});
