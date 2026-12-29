import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { ActionSheetIOS, Alert, Share } from "react-native";
import { signIn } from "../src/account";
import { closeSaved } from "../src/after-saving";
import { bestOrder, startBest, startedIn } from "../src/best-dishes";
import { db } from "../src/db";
import { refreshLists } from "../src/lists";
import { type NewVisit, readEntries, reloadPlaces, saveVisit, saveWant } from "../src/places";
import { refreshMeals } from "../src/meals";
import { readRecords } from "../src/records";
import { refreshSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";

// Jest gives no ID otherwise.
jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const place = (name: string) => ({
  name,
  kind: "Restaurant" as const,
  overtureId: name.toLowerCase().replaceAll(" ", "-"),
  position: { latitude: 53.8, longitude: -1.55 },
});
const log = (name: string, dish: string, visitedOn: string, more: Partial<NewVisit> = {}) =>
  saveVisit({ place: place(name), score: 8, visitedOn, dishes: [dish], ...more });
const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const order = () => bestOrder(readEntries(), "ramen").map((one) => one.place.name);
const rows = () =>
  screen.getAllByRole("button", { name: /^\d+\. / }).map((one) => one.props.accessibilityLabel);

function three() {
  log("Test Lantern", "Shio ramen", "2026-01-03", { score: 9 });
  log("Test Kiln", "Black garlic ramen", "2026-01-02");
  log("Test Kettle", "Tonkotsu ramen", "2026-01-01", { score: 7 });
}

beforeEach(() => {
  db.execSync(
    "DELETE FROM visits; DELETE FROM wants; DELETE FROM places; DELETE FROM settings WHERE name = 'best-dishes';",
  );
  reloadPlaces();
});
afterEach(async () => {
  await act(async () => closeSaved());
  jest.restoreAllMocks();
});

describe("the card after saving", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => {
    await act(async () => closeSaved());
    jest.useRealTimers();
  });
  const wait = () => act(async () => jest.advanceTimersByTimeAsync(1000));
  /** Logs one more visit to a place, with the dish it had there before. */
  async function logAt(name: string, dish: string) {
    const id = readEntries().find((one) => one.place.name === name)!.place.id;
    await act(async () => router.push(`/log?placeId=${id}`));
    await press("8");
    await press("Add a dish");
    await fireEvent.changeText(screen.getByLabelText("Dish"), dish);
    await press(`Add “${dish}”`);
    await press("Add without rating");
    await press("Done");
    await press("Save visit");
    await wait();
  }

  it("offers it, starts it and opens the order", async () => {
    log("Test Lantern", "Shio ramen", "2026-01-03", { score: 9 });
    log("Test Kiln", "Ramen", "2026-01-02");
    log("Test Kettle", "Tea", "2026-01-01");
    await open("/");
    await logAt("Test Kettle", "Tonkotsu ramen");
    expect(screen.getByText("That’s your third ramen")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "No thanks" })).toBeOnTheScreen();
    await press("Find my best");
    await wait();
    expect(screen).toHavePathname("/best/ramen");
    expect(rows()).toHaveLength(3);
  });

  it("asks which was better, and says where it came", async () => {
    three();
    startBest("ramen");
    log("Test Yard", "Tea", "2026-01-01");
    await open("/");
    await logAt("Test Yard", "Miso ramen");
    expect(screen.getByText("Which ramen was better?")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Test Lantern, Shio ramen" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Can’t choose" })).toBeOnTheScreen();
    await press(/^Test Yard, Miso ramen, /);
    expect(screen.getByText("Your new best ramen")).toBeOnTheScreen();
    expect(screen.getByText("Test Yard beat Test Lantern")).toBeOnTheScreen();
    await press("See all 4");
    await wait();
    expect(screen).toHavePathname("/best/ramen");
    expect(order()[0]).toBe("Test Yard");
  });
});

describe("in Taste", () => {
  it("says which is the best, and opens it", async () => {
    three();
    startBest("ramen");
    await open("/taste");
    await press("Ramen: Test Lantern is your best of 3");
    expect(screen).toHavePathname("/best/ramen");
  });

  it("has it before there are enough visits for the rest, and only then", async () => {
    three();
    await open("/taste");
    expect(await screen.findByText("Two more visits to go")).toBeOnTheScreen();
    expect(screen.queryByText("Find your best")).toBeNull();
    await act(async () => startBest("ramen"));
    expect(screen.getByText("Find your best")).toBeOnTheScreen();
    expect(screen.queryByText("Choose another dish")).toBeNull();
  });

  it("starts one for any dish", async () => {
    three();
    log("Test Yard", "Tea", "2025-12-30");
    log("Test Yard", "Tea", "2025-12-29");
    await open("/taste");
    await press("Choose a dish");
    expect(await screen.findByText(/^Ramen/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText("Dish"), "Flat white");
    await press(/Find your best “Flat white”/);
    await waitFor(() => expect(screen).toHavePathname("/best/flat white"));
    expect(await screen.findByRole("header", { name: "Your best flat white" })).toBeOnTheScreen();
    expect(screen.getByText(/^Nowhere yet/)).toBeOnTheScreen();
    expect(startedIn(readEntries())).toEqual(["flat white"]);
  });
});

describe("the order", () => {
  it("shows each place, the best first, and never a score", async () => {
    three();
    log("Test Yard", "Ramen", "2025-12-30", { score: 2 });
    log("Test Arch", "Ramen", "2025-12-29", { score: 1.5 });
    startBest("ramen");
    await open("/best/ramen");
    expect(await screen.findByRole("header", { name: "Your best ramen" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Tried, 5 places")).toBeOnTheScreen();
    expect(rows()).toEqual([
      expect.stringMatching(/^1\. Test Lantern, Shio ramen, 3 Jan/),
      expect.stringMatching(/^2\. Test Kiln, Black garlic ramen, 2 Jan/),
      expect.stringMatching(/^3\. Test Kettle, Tonkotsu ramen, 1 Jan/),
    ]);
    expect(screen.queryByLabelText(/out of 10/)).toBeNull();
    await press("2 more places");
    expect(rows()).toHaveLength(5);
  });

  it("moves a row with VoiceOver", async () => {
    three();
    startBest("ramen");
    await open("/best/ramen");
    const last = await screen.findByRole("button", { name: /^3\. Test Kettle/ });
    await fireEvent(last, "accessibilityAction", { nativeEvent: { actionName: "up" } });
    expect(order()).toEqual(["Test Lantern", "Test Kettle", "Test Kiln"]);
    expect(rows()[1]).toMatch(/^2\. Test Kettle/);
  });

  it("moves a row that is held to where it is let go", async () => {
    three();
    startBest("ramen");
    await open("/best/ramen");
    const last = await screen.findByRole("button", { name: /^3\. Test Kettle/ });
    const all = screen.getByTestId("movable rows");
    for (const row of all.children)
      await fireEvent(row as never, "layout", { nativeEvent: { layout: { height: 68 } } });
    const at = (pageY: number) => ({ nativeEvent: { pageY } });
    // Moving without holding is for the page.
    expect(all.props.onMoveShouldSetResponderCapture()).toBe(false);
    await fireEvent(last, "longPress", at(500));
    expect(all.props.onMoveShouldSetResponderCapture()).toBe(true);
    await fireEvent(all, "responderGrant", at(500));
    await fireEvent(all, "responderMove", at(380));
    await fireEvent(all, "responderRelease", at(380));
    expect(order()).toEqual(["Test Kettle", "Test Lantern", "Test Kiln"]);
  });

  it("has places to try only when you added them for it", async () => {
    three();
    startBest("ramen");
    saveWant({ ...place("Test Ramen Bar") });
    saveWant({ ...place("Test Pizzeria") });
    await open("/best/ramen");
    expect(await screen.findByRole("header", { name: "Try next" })).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: "Test Ramen Bar, On your want to try list" }),
    ).toBeOnTheScreen();
    expect(screen.queryByText("Test Pizzeria")).toBeNull();
    expect(screen.getByLabelText("To try, 1 place")).toBeOnTheScreen();
  });

  it("can be shared as words, without scores or prices", async () => {
    three();
    startBest("ramen");
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction", activityType: undefined });
    await open("/best/ramen");
    await press("Share your order");
    expect(share).toHaveBeenCalledWith({
      message: "My best ramen\n1. Test Lantern\n2. Test Kiln\n3. Test Kettle",
    });
  });

  it("stops after asking, and keeps the visits", async () => {
    three();
    startBest("ramen");
    jest
      .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementation((_, then) => then(0));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await open("/taste");
    await press(/^Ramen: /);
    await press("More");
    expect(alert.mock.calls[0]![0]).toBe("Stop finding your best ramen?");
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    await waitFor(() => expect(screen).toHavePathname("/taste"));
    expect(startedIn(readEntries())).toEqual([]);
    expect(readEntries()).toHaveLength(3);
  });
});

describe("with friends", () => {
  let answers: Record<string, () => Response>;
  let sent: unknown[];
  let best: { mine: object[]; theirs: object[] };
  let hidden: object[];
  const person = (id: string, name: string) => ({
    id,
    name,
    names: [name],
    code: null,
    photo: null,
    agreement: id,
    meals: { mine: true, theirs: true },
  });
  const theirs = (id: string, ...names: string[]) => ({
    dish: "ramen",
    person: id,
    places: names.map(place),
  });

  beforeEach(async () => {
    [sent, hidden] = [[], []];
    best = { mine: [], theirs: [] };
    const done = () => new Response(null, { status: 204 });
    answers = {
      "POST /sign-in/code": () => Response.json({ code: "one-time" }),
      "POST /sign-in": () =>
        Response.json({
          key: "secret-key",
          profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
        }),
      "POST /sign-out": done,
      "GET /lists": () => Response.json({ lists: [], invitations: [] }),
      "GET /sharing": () =>
        Response.json({
          people: [person("ana", "Ana"), person("tom", "Tom")],
          requests: [],
          asked: [],
          links: 0,
          hidden: [],
        }),
      "GET /meals": () => Response.json({ meals: hidden, more: false }),
      "GET /meals/mine": () => Response.json({ meals: [], more: false }),
      "GET /best-dishes": () => Response.json(best),
      "PUT /best-dishes": done,
    };
    jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
      const path = String(address).replace(/^https:\/\/[^/]+/, "");
      const what = `${options?.method ?? "GET"} ${path}`;
      if (what === "PUT /best-dishes") sent.push(JSON.parse(String(options?.body)));
      const answer = answers[what];
      if (!answer) throw new Error("no signal");
      return answer();
    });
    jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
    await act(async () => {
      await signIn("apple");
      await Promise.all([refreshLists(), refreshSharing()]);
    });
  });
  afterEach(async () => {
    await act(signOutAndClear);
  });

  it("asks them, and says who hasn't answered", async () => {
    three();
    startBest("ramen");
    await open("/best/ramen");
    await press("Do it with friends");
    expect(await screen.findByText(/Never the price\./)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("checkbox", { name: "Ana" }));
    best = { mine: [{ dish: "ramen", person: "ana" }], theirs: [] };
    await press("Done");
    await waitFor(() => expect(sent).toEqual([{ dish: "ramen", people: ["ana"] }]));
    expect(await screen.findByText("Waiting for Ana to say yes")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "Your best ramen" })).toBeOnTheScreen();
  });

  it("puts everyone's orders together, and keeps your own", async () => {
    three();
    startBest("ramen");
    best = {
      mine: [
        { dish: "ramen", person: "ana" },
        { dish: "ramen", person: "tom" },
      ],
      theirs: [theirs("ana", "Test Marlow", "Test Kiln"), theirs("tom", "Test Lantern")],
    };
    await open("/best/ramen");
    expect(await screen.findByRole("header", { name: "Our best ramen" })).toBeOnTheScreen();
    expect(screen.getByLabelText("With, Ana, Tom")).toBeOnTheScreen();
    expect(screen.getByLabelText("Tried, 4 places")).toBeOnTheScreen();
    expect(screen.getByLabelText("1. Test Lantern, Best for you and Tom")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "You haven’t tried" })).toBeOnTheScreen();
    await press("Want to try Test Marlow");
    expect(readRecords().wants).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Want to try Test Marlow" })).toBeNull();
    await press("Just me");
    expect(rows()[0]).toMatch(/^1\. Test Lantern, Shio ramen/);
  });

  it("asks you when someone chose you, and Not now hides it", async () => {
    three();
    best = { mine: [], theirs: [{ dish: "ramen", person: "ana" }] };
    await open("/taste");
    await press("Ramen: Ana wants to find the best with you");
    expect(await screen.findByText("Find your best ramen with Ana?")).toBeOnTheScreen();
    await press("Not now");
    expect(screen.queryByText("Find your best ramen with Ana?")).toBeNull();
    expect(sent).toEqual([]);
  });

  it("starts your own when you say yes", async () => {
    three();
    best = { mine: [], theirs: [{ dish: "ramen", person: "ana" }] };
    await open("/best/ramen");
    await press("Yes");
    await waitFor(() => expect(startedIn(readEntries())).toEqual(["ramen"]));
    expect(sent).toEqual([{ dish: "ramen", people: ["ana"] }]);
  });

  it("leaves out a place whose score is still hidden from you", async () => {
    three();
    startBest("ramen");
    hidden = [
      {
        personId: "ana",
        id: "one",
        body: {
          place: place("Test Marlow"),
          visitedOn: "2026-01-04",
          score: 9,
          dishes: ["Ramen"],
          photos: [],
        },
        guests: [{ id: "alex", name: "Alex", photo: null }],
        others: 0,
        parts: [],
      },
    ];
    best = {
      mine: [{ dish: "ramen", person: "ana" }],
      theirs: [theirs("ana", "Test Marlow", "Test Kiln")],
    };
    await act(refreshMeals);
    await open("/best/ramen");
    const page = await screen.findByRole("header", { name: "Our best ramen" });
    expect(page).toBeOnTheScreen();
    await waitFor(() =>
      expect(within(screen.root!).queryByLabelText(/Test Marlow, Best for Ana/)).toBeNull(),
    );
  });

  it("says so, and stops nothing, when there is no signal", async () => {
    three();
    startBest("ramen");
    best = {
      mine: [{ dish: "ramen", person: "ana" }],
      theirs: [theirs("ana", "Test Kiln")],
    };
    jest
      .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementation((_, then) => then(0));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await open("/best/ramen");
    await screen.findByRole("header", { name: "Our best ramen" });
    delete answers["PUT /best-dishes"];
    await press("More");
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    expect(await screen.findByRole("alert")).toBeOnTheScreen();
    expect(startedIn(readEntries())).toEqual(["ramen"]);
  });
});
