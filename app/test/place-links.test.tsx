import { act, fireEvent, screen } from "@testing-library/react-native";
import { openBrowserAsync } from "expo-web-browser";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Alert, Dimensions, Linking } from "react-native";
import { db } from "../src/db";
import { type PlaceInfo, reloadPlaces, saveVisit, saveWant } from "../src/places";
import { type PlaceRow, squareAt } from "../src/squares";
import { savePlacesAround } from "../src/uk-places";

const position = { longitude: -2.2374, latitude: 53.4809 };
const place: PlaceInfo = {
  overtureId: "made-up",
  name: "Test Cafe",
  kind: "Coffee",
  address: "1 Example St",
  position,
};
const website = "example.com";
const menu = "/menu.pdf";
const phone = "1610000000";
const everything = [website, menu, phone, "@example"];

const row = (id: string, links?: unknown) =>
  [id, id, "Coffee", "", position.longitude, position.latitude, 0.9, null, null, links] as PlaceRow;

/** Puts a file with these links on the phone, as a search nearby would. */
let version = 0;
async function filesSay(links?: unknown) {
  const current = `v${++version}`;
  jest.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * 24 * 60 * 60 * 1000 * version);
  const asked = jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const isHere = String(url).endsWith(`/${squareAt(position)}`);
    const places = isHere ? [row("another", ["elsewhere.example"]), row("made-up", links)] : [];
    const answer = String(url).endsWith("/current") ? { version: current } : { places };
    return { ok: true, json: async () => JSON.parse(JSON.stringify(answer)) } as Response;
  });
  await savePlacesAround(position);
  jest.mocked(Date.now).mockRestore();
  asked.mockClear();
  return asked;
}

const pages = {
  "a place you've been to": (one: PlaceInfo) => {
    saveVisit({ place: one, score: 8, visitedOn: "2026-12-01", people: [], dishes: [] } as never);
  },
  "a place to try": (one: PlaceInfo) => void saveWant(one),
};

async function open(save: (one: PlaceInfo) => void, one = place) {
  await act(async () => save(one));
  const table = db.getAllSync<{ id: string }>("SELECT id FROM places")[0];
  await renderRouter("./src/app", { initialUrl: `/place/${table!.id}` });
  await screen.findByText("Test Cafe");
}

const shown = () =>
  screen
    .queryAllByRole("link")
    .map((link) => String(link.props.accessibilityLabel))
    .filter((label) => label.includes("leaves the app"))
    .map((label) => label.split(",")[0]);
const press = (name: RegExp) => fireEvent.press(screen.getByRole("link", { name }));

let opened: jest.SpyInstance;
beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  jest.mocked(openBrowserAsync).mockClear();
  jest.mocked(Linking.openURL).mockClear();
  opened = jest.spyOn(Linking, "openURL").mockResolvedValue();
  jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
});
afterEach(() => jest.restoreAllMocks());

describe.each(Object.entries(pages))("on the page of %s", (_, save) => {
  it.each([
    ["one", [website], ["Website"]],
    ["two", ["", "", phone, "example"], ["Call", "Facebook"]],
    ["three", [website, "", phone, "@example"], ["Website", "Call", "Instagram"]],
    ["four", everything, ["Menu", "Website", "Call", "Instagram"]],
    ["only a menu on another site", ["", "files.example.org/menu"], ["Menu"]],
  ])("shows %s in order", async (_count, links, names) => {
    await filesSay(links);
    await open(save);
    expect(shown()).toEqual(names);
  });

  it.each([
    ["nothing", undefined],
    ["something else", { website }],
    ["only empty values", ["", "", "", ""]],
  ])("has no row when the file holds %s", async (_what, links) => {
    await filesSay(links);
    await open(save);
    expect(shown()).toEqual([]);
    expect(screen.queryByTestId("place-links")).toBeNull();
  });

  it("has no row for a place added by hand, even with the same name", async () => {
    await filesSay(everything);
    await open(save, { name: "Test Cafe", kind: "Coffee", position });
    expect(shown()).toEqual([]);
  });

  it("has no row while its square isn't on the phone, and asks for nothing", async () => {
    const asked = await filesSay(everything);
    const far = { longitude: -0.1276, latitude: 51.5072 };
    await open(save, { ...place, position: far });
    expect(shown()).toEqual([]);
    expect(asked.mock.calls.filter(([url]) => String(url).includes("/places/"))).toEqual([]);
  });
});

it("shows the row once its square has come to the phone", async () => {
  db.execSync("DELETE FROM places;");
  await filesSay(undefined);
  await open(pages["a place to try"]);
  expect(shown()).toEqual([]);
  await act(async () => router.push("/credits"));
  await filesSay(everything);
  await act(async () => router.back());
  expect(shown()).toEqual(["Menu", "Website", "Call", "Instagram"]);
});

it.each([
  [1, 375, [4]],
  [2, 375, [2, 2]],
  [3.1, 440, [2, 2]],
])("with text %s times as large, on %s points, has rows of %j", async (fontScale, width, sizes) => {
  const before = Dimensions.get("window");
  await filesSay(everything);
  Dimensions.set({ window: { ...before, width, fontScale } });
  await open(pages["a place to try"]);
  const rows = screen.getByTestId("place-links").children as { children: unknown[] }[];
  expect(rows.map(({ children }) => children.length)).toEqual(sizes);
  expect(shown()).toEqual(["Menu", "Website", "Call", "Instagram"]);
  await screen.unmount();
  Dimensions.set({ window: before });
});

describe("a button", () => {
  const save = pages["a place to try"];

  it("opens outside the app, and never in a page over it", async () => {
    await filesSay(["http://example.com/a", menu, phone, "@example"]);
    await open(save);
    await press(/^Menu/);
    expect(opened).toHaveBeenLastCalledWith("http://example.com/menu.pdf");
    await press(/^Website/);
    expect(opened).toHaveBeenLastCalledWith("http://example.com/a");
    await press(/^Call/);
    expect(opened).toHaveBeenLastCalledWith("tel:+441610000000");
    await press(/^Instagram/);
    expect(opened).toHaveBeenLastCalledWith("https://www.instagram.com/example");
    expect(openBrowserAsync).not.toHaveBeenCalled();
  });

  // A simulated iPhone showed that opening the number can seem to work there, and do nothing.
  it.each([
    ["knows it", false],
    ["finds out", true],
  ])("says the number on a phone that can't call and %s", async (_when, saysItCan) => {
    await filesSay(everything);
    await open(save);
    jest.mocked(Linking.canOpenURL).mockResolvedValue(saysItCan);
    if (saysItCan) opened.mockRejectedValue(new Error("no phone"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation();
    await press(/^Call/);
    expect(opened).toHaveBeenCalledTimes(saysItCan ? 1 : 0);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      "This phone can’t make calls",
      "The number is +441610000000.",
    );
  });

  it("says so when a page can't be opened", async () => {
    await filesSay(everything);
    await open(save);
    opened.mockRejectedValue(new Error("no browser"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation();
    await press(/^Website/);
    expect(alert).toHaveBeenCalledWith("That didn’t work", expect.stringContaining("The website"));
  });
});

it("leaves out what isn't an ordinary web page or phone number", async () => {
  const bad = [
    ["javascript:alert(1)", "javascript:alert(1)", "javascript:alert(1)", "@"],
    ["bank.example@evil.example", "user:secret@evil.example/menu", "161;ext=1", "@a b"],
    ["", "", "+44161#31#", "\n"],
    ["exa mple.com", "/menu", "*#06#", "@../evil?x= y"],
    ["", "/menu", "12", ""],
    [7, null, {}, []],
  ];
  for (const links of bad) {
    db.execSync("DELETE FROM wants; DELETE FROM places;");
    reloadPlaces();
    await filesSay(links);
    await open(pages["a place to try"]);
    expect([links, shown()]).toEqual([links, []]);
    await screen.unmount();
  }
});

it("still shows the good ones beside a bad one", async () => {
  await filesSay(["bank.example@evil.example", "files.example.org/menu", phone, "@a b"]);
  await open(pages["a place to try"]);
  expect(shown()).toEqual(["Menu", "Call"]);
});
