import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { ActionSheetIOS } from "react-native";
import { forgotten, stopSuggesting, weekOf, noteSuggested } from "../src/been-a-while";
import { db } from "../src/db";
import { deleteVisit, reloadPlaces, readEntries, saveVisit, today } from "../src/places";
import { removePlan, savePlan } from "../src/plans";
import { signOutAndClear } from "../src/sync";
import { squareAt } from "../src/squares";
import { savePlacesAround } from "../src/uk-places";

jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const setClock = (day: string) => jest.setSystemTime(new Date(`${day}T12:00:00`));
const log = (name: string, visitedOn: string, score = 9, overtureId?: string, address?: string) =>
  saveVisit({ place: { name, kind: "Restaurant", overtureId, address }, score, visitedOn });
const placesNow = () => [...new Set(readEntries().map(({ place }) => place))];
const placeCalled = (name: string) => placesNow().find((place) => place.name === name)!;
const pick = (day = today()) => forgotten(placesNow(), day)?.name;
/** Looks at Taste on that day, as someone who opens it does. */
const see = (day: string) => {
  const place = forgotten(placesNow(), day);
  if (place) noteSuggested(place.id, weekOf(day));
  return place?.name;
};
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const open = (initialUrl = "/taste") => renderRouter("./src/app", { initialUrl });

beforeEach(() => {
  jest.useFakeTimers();
  // A Monday.
  setClock("2026-12-28");
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places; DELETE FROM unsent;");
  reloadPlaces();
});
afterEach(() => jest.restoreAllMocks());

describe("which place it is", () => {
  it("is one with an average of 8 or more", () => {
    log("Pine Bar", "2026-05-01", 7.9);
    expect(pick()).toBeUndefined();
    log("The Tin Kettle", "2026-05-01", 8);
    expect(pick()).toBe("The Tin Kettle");
    log("The Tin Kettle", "2026-05-02", 7);
    expect(pick()).toBeUndefined();
  });

  it("is one whose last visit was three months ago or longer", () => {
    log("The Tin Kettle", "2026-01-01");
    log("The Tin Kettle", "2026-09-29");
    expect(pick("2026-12-28")).toBeUndefined();
    expect(pick("2026-12-29")).toBe("The Tin Kettle");
  });

  it.each([
    ["2026-11-30", "2027-02-28", "2027-03-01"],
    ["2026-02-28", "2026-05-27", "2026-05-28"],
    ["2026-10-31", "2027-01-30", "2027-01-31"],
  ])("counts months of any length: from %s", (visitedOn, before, after) => {
    log("The Tin Kettle", visitedOn);
    expect(pick(before)).toBeUndefined();
    expect(pick(after)).toBe("The Tin Kettle");
  });
});

describe("a new one each week", () => {
  beforeEach(() => {
    log("Kiln House", "2026-01-01", 9.5);
    log("Little Fern", "2026-02-01", 9);
    log("Corner Cup", "2026-03-01", 8.5);
  });

  it("starts the week on Monday", () => {
    expect(weekOf("2026-12-28")).toBe("2026-12-28");
    expect(weekOf("2027-01-03")).toBe("2026-12-28");
    expect(weekOf("2027-01-04")).toBe("2027-01-04");
  });

  it("shows each of them once before any comes back", () => {
    expect(see("2026-12-28")).toBe("Kiln House");
    expect(see("2027-01-03")).toBe("Kiln House");
    expect(see("2027-01-04")).toBe("Little Fern");
    expect(see("2027-01-11")).toBe("Corner Cup");
    expect(see("2027-01-18")).toBe("Kiln House");
  });

  it("keeps this week's one when a better one starts to fit", () => {
    see("2026-12-28");
    log("The Tin Kettle", "2026-04-01", 10);
    expect(see("2026-12-30")).toBe("Kiln House");
    expect(see("2027-01-04")).toBe("The Tin Kettle");
  });

  it("goes on to the next one once you went back or it is gone", () => {
    see("2026-12-28");
    log("Kiln House", "2026-12-29", 9.5);
    expect(see("2026-12-29")).toBe("Little Fern");
    deleteVisit(placeCalled("Little Fern").visits[0].id);
    expect(see("2026-12-29")).toBe("Corner Cup");
  });
});

describe("stop suggesting", () => {
  it("leaves a place out until it is taken back, and tells the account nothing", () => {
    log("The Tin Kettle", "2026-05-01");
    db.execSync("DELETE FROM unsent;");
    stopSuggesting(placeCalled("The Tin Kettle").id, true);
    expect(pick()).toBeUndefined();
    expect(pick("2028-12-28")).toBeUndefined();
    stopSuggesting(placeCalled("The Tin Kettle").id, false);
    expect(pick()).toBe("The Tin Kettle");
    expect(db.getAllSync("SELECT * FROM unsent")).toEqual([]);
  });

  it("is kept through another visit", () => {
    log("The Tin Kettle", "2026-05-01");
    stopSuggesting(placeCalled("The Tin Kettle").id, true);
    log("The Tin Kettle", "2026-06-01");
    expect(pick()).toBeUndefined();
  });

  it("goes with the diary when someone signs out", async () => {
    log("The Tin Kettle", "2026-05-01");
    stopSuggesting(placeCalled("The Tin Kettle").id, true);
    await signOutAndClear();
    expect(db.getAllSync("SELECT * FROM places")).toEqual([]);
    log("The Tin Kettle", "2026-05-01");
    expect(pick()).toBe("The Tin Kettle");
  });
});

describe("on the screen", () => {
  const recent = () => {
    for (const day of ["01", "02", "03", "04", "05"]) log("Corner Cup", `2026-12-${day}`, 7);
  };
  const row = "The Tin Kettle, 2 visits, last on 21 Aug, 9 out of 10";
  const choose = async (label: string) => {
    const [options, then] = jest.mocked(ActionSheetIOS.showActionSheetWithOptions).mock.lastCall!;
    const index = options.options.indexOf(label);
    expect(index).toBeGreaterThanOrEqual(0);
    await act(async () => then(index));
  };
  beforeEach(() => {
    jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => undefined);
  });

  it("has nothing when nothing fits", async () => {
    recent();
    await open();
    await screen.findByText("Your habits");
    expect(screen.queryByText("It’s been a while")).toBeNull();
  });

  it("has one row, which opens the place, and remembers the week", async () => {
    recent();
    log("The Tin Kettle", "2026-05-12");
    log("The Tin Kettle", "2026-08-21");
    log("Little Fern", "2026-05-12", 8);
    await open();
    expect(await screen.findByRole("header", { name: "It’s been a while" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Little Fern, 1 visit,/ })).toBeNull();
    await waitFor(() => expect(placeCalled("The Tin Kettle").suggestedIn).toBe("2026-12-28"));
    await press(row);
    expect(await screen.findByText("Last visit")).toBeOnTheScreen();
  });

  it("leaves it out once squares arrive that join it with the place of a plan", async () => {
    const position = { longitude: -2.2374, latitude: 53.4809 };
    const { longitude, latitude } = position;
    const place = { name: "The Tin Kettle", kind: "Restaurant", position } as const;
    saveVisit({ place: { ...place, overtureId: "new-id" }, score: 9, visitedOn: "2026-05-01" });
    savePlan({
      place: { ...place, overtureId: "old-id" },
      on: "2027-01-07",
      at: "19:30",
      people: [],
    });
    recent();
    await open();
    expect(await screen.findByText("It’s been a while")).toBeOnTheScreen();
    jest.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
      const path = String(address);
      if (path.endsWith("/current")) return Response.json({ version: "v1" });
      const joined = [
        "new-id",
        "The Tin Kettle",
        "Restaurant",
        "",
        longitude,
        latitude,
        0.9,
        null,
        null,
        null,
        [["old-id", longitude, latitude]],
      ];
      return Response.json({ places: path.endsWith(squareAt(position)) ? [joined] : [] });
    });
    await act(async () => void (await savePlacesAround(position)));
    expect(screen.queryByText("It’s been a while")).toBeNull();
  });

  it("leaves out a place that they plan to go back to", async () => {
    recent();
    log("The Tin Kettle", "2026-05-12");
    log("Little Fern", "2026-05-12", 8);
    const { name, kind } = placeCalled("The Tin Kettle");
    const id = savePlan({ place: { name, kind }, on: "2027-01-07", at: "19:30", people: [] });
    await open();
    expect(await button(/^Little Fern, 1 visit,/)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^The Tin Kettle, 1 visit,/ })).toBeNull();
    await act(async () => removePlan(id));
  });

  it("says once when there was one visit, and the address of one of two with the same name", async () => {
    recent();
    log("The Tin Kettle", "2025-08-21", 9, "a", "1 Made-up Lane");
    log("The Tin Kettle", "2026-12-01", 5, "b", "2 Made-up Lane");
    await open();
    expect(
      await button("The Tin Kettle, 1 Made-up Lane, 1 visit, on 21 Aug 2025, 9 out of 10"),
    ).toBeOnTheScreen();
  });

  it("stops and starts again from the place's page, without an account", async () => {
    recent();
    log("The Tin Kettle", "2026-05-12");
    await open(`/place/${placeCalled("The Tin Kettle").id}`);
    await press("More about The Tin Kettle");
    await choose("Stop suggesting this place");
    expect(pick()).toBeUndefined();
    await press("More about The Tin Kettle");
    await choose("Suggest this place again");
    expect(pick()).toBe("The Tin Kettle");
  });

  it("has nothing to stop on the page of a place below 8", async () => {
    recent();
    await open(`/place/${placeCalled("Corner Cup").id}`);
    await button("Log a visit");
    expect(screen.queryByRole("button", { name: /^More about/ })).toBeNull();
  });
});
