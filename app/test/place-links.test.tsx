import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { openBrowserAsync } from "expo-web-browser";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Alert, Dimensions, Linking } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { openIdea } from "../src/idea-opened";
import { refreshLists } from "../src/lists";
import { refreshMeals } from "../src/meals";
import { placeLinks } from "../src/place-links";
import { type PlaceInfo, reloadPlaces, saveVisit, saveWant } from "../src/places";
import { hearLinks } from "../src/shared-links";
import { refreshSharing } from "../src/sharing";
import { type PlaceRow, squareAt } from "../src/squares";
import { signOutAndClear } from "../src/sync";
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
/** Published files still have phone numbers and Facebook pages, which the app no longer shows. */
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
    .filter((label) => /leaves the app|opens over the app/.test(label))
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
    ["two", [website, "", "", "@example"], ["Website", "Instagram"]],
    ["three", everything, ["Menu", "Website", "Instagram"]],
    ["only a menu on another site", ["", "files.example.org/menu"], ["Menu"]],
  ])("shows %s in order", async (_count, links, names) => {
    await filesSay(links);
    await open(save);
    expect(shown()).toEqual([...names, "Maps"]);
  });

  it.each([
    ["nothing", undefined],
    ["something else", { website }],
    ["only empty values", ["", "", "", ""]],
    ["only a phone number and a Facebook page", ["", "", phone, "example"]],
  ])("has only Maps when the file holds %s", async (_what, links) => {
    await filesSay(links);
    await open(save);
    expect(shown()).toEqual(["Maps"]);
  });

  it("has only Maps for a place added by hand, even with the same name", async () => {
    await filesSay(everything);
    await open(save, { name: "Test Cafe", kind: "Coffee", position });
    expect(shown()).toEqual(["Maps"]);
  });

  it("has only Maps while its square isn't on the phone, and asks for nothing", async () => {
    const asked = await filesSay(everything);
    const far = { longitude: -0.1276, latitude: 51.5072 };
    await open(save, { ...place, position: far });
    expect(shown()).toEqual(["Maps"]);
    expect(asked.mock.calls.filter(([url]) => String(url).includes("/places/"))).toEqual([]);
  });
});

it("shows the others once its square has come to the phone", async () => {
  db.execSync("DELETE FROM places;");
  await filesSay(undefined);
  await open(pages["a place to try"]);
  expect(shown()).toEqual(["Maps"]);
  await act(async () => router.push("/credits"));
  await filesSay(everything);
  await act(async () => router.back());
  expect(shown()).toEqual(["Menu", "Website", "Instagram", "Maps"]);
});

it.each([
  [1, 375, [4]],
  [1, 320, [2, 2]],
  [2, 375, [2, 2]],
  [3.1, 440, [2, 2]],
])("with text %s times as large, on %s points, has rows of %j", async (fontScale, width, sizes) => {
  const before = Dimensions.get("window");
  await filesSay(everything);
  Dimensions.set({ window: { ...before, width, fontScale } });
  await open(pages["a place to try"]);
  const rows = screen.getByTestId("place-links").children as { children: unknown[] }[];
  expect(rows.map(({ children }) => children.length)).toEqual(sizes);
  expect(shown()).toEqual(["Menu", "Website", "Instagram", "Maps"]);
  await screen.unmount();
  Dimensions.set({ window: before });
});

describe("a button", () => {
  const save = pages["a place to try"];

  it("opens a page over the app, and Instagram outside it", async () => {
    await filesSay(["http://example.com/a", menu, phone, "@example"]);
    await open(save);
    await press(/^Menu/);
    expect(openBrowserAsync).toHaveBeenLastCalledWith(
      "http://example.com/menu.pdf",
      expect.anything(),
    );
    await press(/^Website/);
    expect(openBrowserAsync).toHaveBeenLastCalledWith("http://example.com/a", expect.anything());
    expect(opened).not.toHaveBeenCalled();
    await press(/^Instagram/);
    expect(opened).toHaveBeenLastCalledWith("https://www.instagram.com/example");
    expect(openBrowserAsync).toHaveBeenCalledTimes(2);
  });

  it("says so when a page can't be opened", async () => {
    await filesSay(everything);
    await open(save);
    jest.mocked(openBrowserAsync).mockRejectedValueOnce(new Error("no browser"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation();
    await press(/^Website/);
    expect(alert).toHaveBeenCalledWith("That didn’t work", expect.stringContaining("The page"));
  });
});

it("leaves out what isn't an ordinary web page", async () => {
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
    expect([links, shown()]).toEqual([links, ["Maps"]]);
    await screen.unmount();
  }
});

it("still shows the good ones beside a bad one", async () => {
  await filesSay(["bank.example@evil.example", "files.example.org/menu", phone, "@a b"]);
  await open(pages["a place to try"]);
  expect(shown()).toEqual(["Menu", "Maps"]);
});

describe("a place that someone else wrote down, or that the app suggests", () => {
  const seconds = Math.floor(Date.now() / 1000);
  const person = (id: string, name: string) => ({ id, name, photo: null, joined: true });
  const all = ["Menu", "Website", "Instagram"];
  let asked: string[];
  /** What a newer server says about links, by its address. */
  let known: Record<string, unknown> = {};

  /** Signed in as Alex, who shares a list and meals with Ana. She put this place in both. */
  async function shares(one: PlaceInfo) {
    const people = [person("alex", "Alex"), person("ana", "Ana")];
    const part = { visitedOn: "2026-12-12", score: 9, dishes: [], dishRatings: [], photos: [] };
    const entry = { personId: "ana", addedAt: 5, comments: [], reactions: [] };
    const visit = { ...entry, id: "one", kind: "visit", body: { place: one, ...part } };
    const wanted = { ...one, name: "Test Wish", overtureId: one.overtureId && "another" };
    const want = { ...entry, id: "two", kind: "want", body: { place: wanted } };
    const list = { id: "us", name: "Us", audience: "people", ownerId: "ana", news: 0, people };
    const both = { meals: { mine: true, theirs: true }, agreement: "key" };
    const ana = { id: "ana", name: "Ana", code: null, photo: null, names: ["Ana"], ...both };
    const answers: Record<string, unknown> = {
      "/sign-in/code": { code: "one-time" },
      "/sign-in": {
        key: "secret-key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
      },
      "/lists": { lists: [list], invitations: [] },
      "/lists/us/entries": { entries: [visit, want], more: false, asOf: seconds },
      "/public/lists/flat": {
        id: "flat",
        name: "Flat whites",
        ownerId: "ana",
        people: [people[1]],
        entries: [visit, want],
        more: false,
        asOf: seconds,
      },
      "/sharing": { people: [ana], requests: [], asked: [], links: 0, hidden: [] },
      "/meals": {
        meals: [{ ...visit, guests: [person("alex", "Alex")], others: 0, parts: [] }],
        more: false,
      },
      "/meals/mine": { meals: [], more: false },
      ...known,
    };
    asked = [];
    jest.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
      const path = String(address).replace(/^https:\/\/[^/]+/, "");
      asked.push(path);
      if (path === "/sign-out") return new Response(null, { status: 204 });
      if (!(path in answers)) throw new Error("no signal");
      return Response.json(answers[path]);
    });
    jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
    await act(async () => {
      await signIn("apple");
      await Promise.all([refreshLists(), refreshSharing()]);
      await refreshMeals();
    });
  }
  afterEach(async () => {
    known = {};
    await act(signOutAndClear);
  });

  const key = (one: PlaceInfo) =>
    encodeURIComponent(one.overtureId ? `place:${one.overtureId}` : "ana/one");
  const theirs: [page: string, url: (one: PlaceInfo) => string][] = [
    ["a shared list", (one) => `/list/us/place/${key(one)}`],
    ["a public list", (one) => `/public/flat/place/${key(one)}`],
    ["a meal that someone shared", () => "/meal/ana/one"],
  ];
  const show = async (initialUrl: string, name = "Test Cafe") => {
    await renderRouter("./src/app", { initialUrl });
    expect((await screen.findAllByText(name)).length).toBeGreaterThan(0);
  };

  it.each(theirs)("shows what a place in %s has, and downloads nothing", async (_page, url) => {
    await filesSay(everything);
    await shares(place);
    await show(url(place));
    expect(shown()).toEqual(all);
    expect(asked.filter((path) => path.startsWith("/places"))).toEqual([]);
    await press(/^Website/);
    expect(openBrowserAsync).toHaveBeenCalledWith("https://example.com/", expect.anything());
  });

  it.each(theirs)("shows nothing in %s without known links", async (_page, url) => {
    await filesSay();
    await shares(place);
    await show(url(place));
    expect(shown()).toEqual([]);
    expect(screen.queryByTestId("place-links")).toBeNull();
  });

  it.each(theirs)("shows nothing in %s for one added by hand", async (_page, url) => {
    await filesSay(everything);
    const byHand = { ...place, overtureId: undefined };
    await shares(byHand);
    await show(url(byHand));
    expect(shown()).toEqual([]);
  });

  it.each(["/list/us", "/public/flat"])("shows for a place to try in %s too", async (list) => {
    await filesSay(everything);
    await shares(place);
    await show(`${list}/place/${encodeURIComponent("place:another")}`, "Test Wish");
    expect(shown()).toEqual(["Website"]);
  });

  /** In two answers, as for a list with places in many towns. */
  const serverKnows = (links: unknown) => {
    known = Object.fromEntries(
      ["/lists/us", "/public/lists/flat", "/meals"].flatMap((path) => [
        [`${path}/place-links?from=0`, { links: { another: ["elsewhere.example"] }, next: 8 }],
        [`${path}/place-links?from=8`, { links: { "far-away": links } }],
      ]),
    );
  };
  const linkCalls = () => asked.filter((path) => path.includes("place-links"));

  describe("when its part of the map isn't on the phone", () => {
    const far = {
      ...place,
      overtureId: "far-away",
      position: { longitude: -1, latitude: 52 },
    };

    it.each(theirs)("shows in %s what the server knows of the whole", async (_page, url) => {
      serverKnows(everything);
      await shares(far);
      await show(url(far));
      await waitFor(() => expect(shown()).toEqual(all));
      expect(linkCalls()).toHaveLength(2);
      // Neither the place nor where it is.
      expect(asked.filter((path) => /^\/places|far-away/.test(path))).toEqual([]);
      await press(/^Menu/);
      expect(openBrowserAsync).toHaveBeenCalledWith(
        "https://example.com/menu.pdf",
        expect.anything(),
      );
    });

    it.each(theirs)("shows %s without them when the server is older", async (_page, url) => {
      await shares(far);
      await show(url(far));
      await waitFor(() => expect(linkCalls()).toHaveLength(1));
      expect(shown()).toEqual([]);
      expect(screen.queryByText(/didn’t work|no signal/i)).toBeNull();
    });

    it.each([
      ["only a phone number and a Facebook page", ["", "", phone, "example"]],
      ["a pretended site", ["bank.com@other.com"]],
      ["something else", "https://example.com"],
    ])("shows nothing for %s that the server sends", async (_what, links) => {
      serverKnows(links);
      await shares(far);
      await show(theirs[0]![1](far));
      await waitFor(() => expect(linkCalls()).toHaveLength(2));
      expect(shown()).toEqual([]);
    });

    it("asks once for the same places, and forgets them with the account", async () => {
      serverKnows(everything);
      await shares(far);
      const entry = { overtureId: "far-away", position: far.position };
      await act(() => hearLinks("/lists/us", [entry]));
      await act(() => hearLinks("/lists/us", [entry]));
      expect(linkCalls()).toHaveLength(2);
      expect(placeLinks(entry)).toHaveLength(3);
      await act(() => hearLinks("/lists/us", [entry, { ...entry, overtureId: "another" }]));
      expect(linkCalls()).toHaveLength(4);
      await act(signOutAndClear);
      expect(placeLinks(entry)).toEqual([]);
    });
  });

  it("shows for an idea that isn't in the diary", async () => {
    await filesSay(everything);
    const idea = { place, shared: [], metres: 100 };
    openIdea({ idea, reason: "It is near you." } as never);
    await show("/idea");
    expect(shown()).toEqual([...all, "Maps"]);
  });
});

it("gives a saved place its buttons back when another entry replaced it", async () => {
  const now = `joined${++version}`;
  jest.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * 24 * 60 * 60 * 1000 * version);
  const joined = [
    ...row("new-id", everything),
    [["old-id", position.longitude, position.latitude]],
  ];
  jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const isHere = String(url).endsWith(`/${squareAt(position)}`);
    const answer = String(url).endsWith("/current")
      ? { version: now }
      : { places: isHere ? [row("another", ["elsewhere.example"]), joined] : [] };
    return { ok: true, json: async () => JSON.parse(JSON.stringify(answer)) } as Response;
  });
  await savePlacesAround(position);
  expect(placeLinks({ overtureId: "old-id", position })).toHaveLength(3);
  expect(placeLinks({ overtureId: "old", position })).toEqual([]);
});
