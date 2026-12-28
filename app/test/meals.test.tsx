import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { ActionSheetIOS, Alert } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { recall, refreshLists } from "../src/lists";
import { refreshMeals } from "../src/meals";
import { reloadPlaces, saveVisit } from "../src/places";
import { leaveBehind } from "../src/safety";
import { readSharing, refreshSharing, stopSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";
import { upToThree } from "../src/tagging";

// Jest gives no ID otherwise.
jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

/** A stand-in for our server. */
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
let sharing: { people: object[] };
let meals: ReturnType<typeof meal>[];
const done = () => new Response(null, { status: 204 });
const both = { meals: { mine: true, theirs: true }, agreement: "key" };
const ana = { id: "ana", name: "Ana Reed", code: null, photo: null, names: ["Ana"], ...both };
const guest = (id: string, name: string | null) => ({ id, name, photo: null });
const alex = guest("alex", "Alex");

/** One as the server gives it. Someone else's phone wrote what is in `body`. */
const meal = (id: string, more: object = {}, body: object = {}) => ({
  personId: "ana",
  id,
  guests: [alex],
  others: 0,
  parts: [],
  ...more,
  body: {
    place: { name: "Noodle Yard", kind: "Restaurant", address: "3 Test Street" },
    visitedOn: "2026-12-12",
    score: 9,
    dishes: [] as string[],
    dishRatings: [] as object[],
    photos: [] as string[],
    ...body,
  },
});

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const openMeal = (id = "one") => open(`/meal/ana/${id}`);
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const sent = (method: string, path: string) =>
  asked.filter((one) => one.method === method && one.path === path).map(({ body }) => body);
const agree = async (title: RegExp) => {
  const [asks, , buttons] = jest.mocked(Alert.alert).mock.lastCall!;
  expect(asks).toMatch(title);
  await act(async () => buttons?.at(-1)?.onPress?.());
};
const choose = async (text: string) => {
  const [{ options }, then] = jest.mocked(ActionSheetIOS.showActionSheetWithOptions).mock.lastCall!;
  expect(options).toContain(text);
  await act(async () => then(options.indexOf(text)));
};
const keptMeals = () => recall<{ meals: { id: string }[] }>("/meals")?.meals.map(({ id }) => id);

beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  asked = [];
  meals = [];
  const nothing = { requests: [], asked: [], links: 0, hidden: [] };
  sharing = { people: [ana] };
  answers = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () =>
      Response.json({
        key: "secret-key",
        profile: { id: "alex", name: "Alex", photo: null, signIns: ["apple"] },
      }),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists: [], invitations: [] }),
    "GET /sharing": () => Response.json({ ...nothing, ...sharing }),
    "GET /meals": () => Response.json({ meals, more: false }),
    "GET /meals/mine": () => Response.json({ meals: [], more: false }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const method = options?.method ?? "GET";
    asked.push({ method, path, body: options?.body && JSON.parse(String(options.body)) });
    const answer = answers[`${method} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => undefined);
  await act(async () => {
    await signIn("apple");
    await Promise.all([refreshLists(), refreshSharing()]);
  });
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

describe("the page of someone you share meals with", () => {
  it("has both people's meals, the newest first", async () => {
    const mine = (name: string, visitedOn: string) =>
      saveVisit({ place: { name, kind: "Coffee" }, score: 7, visitedOn, people: ["Ana"] });
    mine("Old Cup", "2026-11-01");
    mine("New Cup", "2026-12-20");
    meals = [meal("one"), meal("two", {}, { visitedOn: "2026-10-01", score: 6 })];
    await open("/with?name=Ana");
    expect(await screen.findByRole("header", { name: "Visits together" })).toBeOnTheScreen();
    await screen.findAllByRole("button", { name: /Noodle Yard/ });
    const names = screen.getAllByText(/^(Old Cup|New Cup|Noodle Yard)$/).map(textOf);
    expect(names).toEqual(["New Cup", "Noodle Yard", "Old Cup", "Noodle Yard"]);
    // Alex hasn't said how either was.
    expect(screen.getAllByLabelText(/^Ana’s score, hidden/).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(/Ana’s score, \d/)).toBeNull();
    await fireEvent.press(screen.getAllByRole("button", { name: /Noodle Yard/ })[0]!);
    expect(screen).toHavePathname("/meal/ana/one");
  });

  it("asks for every page of them", async () => {
    answers["GET /meals"] = () => Response.json({ meals: [meal("one")], more: true });
    answers["GET /meals?person=ana&after=one"] = () =>
      Response.json({ meals: [meal("two")], more: false });
    await act(refreshMeals);
    expect(keptMeals()).toEqual(["one", "two"]);
  });

  it("keeps the first answer when another screen asks at the same time", async () => {
    const waiting: ((response: Response) => void)[] = [];
    answers["GET /meals"] = () => new Promise((resolve) => waiting.push(resolve));
    const [first, second] = [refreshMeals(), refreshMeals()];
    await waitFor(() => expect(waiting).toHaveLength(2));
    await act(async () => {
      waiting[0]!(Response.json({ meals: [meal("one")], more: false }));
      await first;
    });
    expect(keptMeals()).toEqual(["one"]);
    await act(async () => {
      waiting[1]!(Response.json({ meals: [meal("two")], more: false }));
      await second;
    });
    expect(keptMeals()).toEqual(["two"]);
  });

  it("asks for none when nobody shares meals", async () => {
    sharing.people = [{ ...ana, meals: { mine: true, theirs: false }, agreement: null }];
    await act(refreshMeals);
    expect(sent("GET", "/meals")).toEqual([]);
  });
});

describe("a meal", () => {
  it("says who was there, what they had and how it was", async () => {
    sharing.people = [ana, { ...ana, id: "tom", name: "Tom Hall", names: ["Tommy"] }];
    meals = [
      meal(
        "one",
        { guests: [alex, guest("tom", "Tom Hall"), guest("kim", null)], others: 1 },
        {
          dishes: ["Miso ramen", "Gyoza", "Cheesecake"],
          dishRatings: [
            { dish: "Miso ramen", rating: "loved" },
            { dish: "Cheesecake", rating: "not-again" },
            // From a newer version of the app.
            { dish: "Gyoza", rating: "wonderful" },
          ],
          note: "Sit by the window",
        },
      ),
    ];
    saveVisit({
      place: { name: "Noodle Yard", kind: "Restaurant" },
      score: 7,
      visitedOn: "2026-12-12",
      people: [],
      joins: { person: "ana", visit: "one", agreement: "key" },
    });
    await openMeal();
    expect(await screen.findByRole("header", { name: "Noodle Yard" })).toBeOnTheScreen();
    expect(screen.getByText("12 December, 3 Test Street")).toBeOnTheScreen();
    await press("Ana, 9 out of 10");
    expect(screen.getByLabelText("Ana’s score, 9 out of 10")).toBeOnTheScreen();
    expect(screen.getByText("Ana, you, Tommy and 2 others")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "What Ana had" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Miso ramen, Loved it")).toBeOnTheScreen();
    expect(screen.getByLabelText("Cheesecake, Not again")).toBeOnTheScreen();
    expect(screen.getByLabelText("Gyoza")).toBeOnTheScreen();
    expect(screen.getByText("“Sit by the window”")).toBeOnTheScreen();
  });

  it("works for 20 people, and names each of them", async () => {
    const guests = Array.from({ length: 19 }, (_, index) => guest(`g${index}`, `Guest ${index}`));
    meals = [meal("one", { guests: [alex, ...guests], others: 3 })];
    await openMeal();
    expect(await screen.findByText("Ana, you, Guest 0 and 21 others")).toBeOnTheScreen();
    expect(screen.getByText("Guest 18")).toBeOnTheScreen();
  });

  it("shows its photos, whole when tapped", async () => {
    const photo = `${"a".repeat(8)}-0000-4000-8000-000000000000.jpg`;
    meals = [meal("one", {}, { photos: [photo] })];
    await openMeal();
    const button = await screen.findByRole("imagebutton", { name: "Photos of Noodle Yard" });
    expect(screen.getByTestId("shared-photo").props.source.uri).toMatch(
      new RegExp(`/meals/ana/one/photos/${photo}$`),
    );
    await fireEvent.press(button);
    expect(await screen.findByLabelText("Photo 1 of 1, Ana, 12 December")).toBeOnTheScreen();
  });

  it("shows the last answer without signal", async () => {
    meals = [meal("one")];
    await act(refreshMeals);
    delete answers["GET /meals"];
    await openMeal();
    expect(screen.getByRole("header", { name: "Noodle Yard" })).toBeOnTheScreen();
    expect(await screen.findByRole("alert")).toHaveTextContent(/This is the visit from today/);
    answers["GET /meals"] = () => Response.json({ meals, more: false });
    await press("Try again");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("shows the exact kind of its place", async () => {
    const shop = { name: "Test Sweets", kind: "Bakery", exactKind: "Sweets and desserts" };
    meals = [meal("one", {}, { place: shop })];
    await act(refreshMeals);
    await openMeal();
    expect(await screen.findByText("Sweets and desserts")).toBeOnTheScreen();
  });

  it("goes from the phone when sharing stops", async () => {
    meals = [meal("one")];
    await act(refreshMeals);
    expect(keptMeals()).toEqual(["one"]);
    sharing.people = [];
    await act(refreshSharing);
    expect(keptMeals()).toEqual([]);
    await openMeal();
    expect(
      await screen.findByRole("header", { name: "You can’t see this visit any more" }),
    ).toBeOnTheScreen();
  });

  it("counts another guest without a name once you blocked them, also without signal", async () => {
    meals = [meal("one", { guests: [alex, guest("tom", "Tom Hall")] })];
    await act(refreshMeals);
    answers = {};
    await act(() => leaveBehind("tom"));
    await openMeal();
    expect(await screen.findByText("Ana, you and 1 other")).toBeOnTheScreen();
  });

  it("leaves out one that can't be read, and keeps the others", async () => {
    meals = [meal("bad", {}, { score: 99 }), meal("good"), meal("worse", {}, { place: null })];
    await act(refreshMeals);
    expect(keptMeals()).toEqual(["good"]);
  });
});

describe("an answer that comes too late", () => {
  /** Holds back the next answer to this, and gives the one from now when it is let go. */
  const heldBack = async (what: string, ask: () => Promise<void>) => {
    let release!: (response: Response) => void;
    const usual = answers[what]!;
    const old = await usual();
    answers[what] = () => new Promise((resolve) => (release = resolve));
    const running = ask();
    await waitFor(() => expect(release).toBeDefined());
    answers[what] = usual;
    return () =>
      act(async () => {
        release(old);
        await running;
      });
  };
  beforeEach(() => {
    meals = [meal("one")];
    answers["DELETE /sharing/people/ana"] = () => {
      sharing.people = [];
      return done();
    };
  });

  it("doesn't bring back meals after sharing stopped", async () => {
    const letGo = await heldBack("GET /meals", refreshMeals);
    await act(async () => void (await stopSharing("ana")));
    await letGo();
    expect(keptMeals() ?? []).toEqual([]);
  });

  it("doesn't bring back the person after sharing stopped", async () => {
    const letGo = await heldBack("GET /sharing", refreshSharing);
    await act(async () => void (await stopSharing("ana")));
    await letGo();
    expect(readSharing().people).toEqual([]);
  });

  it("doesn't bring back someone who was blocked", async () => {
    const letGo = await heldBack("GET /sharing", refreshSharing);
    sharing.people = [];
    await act(() => leaveBehind("ana"));
    await letGo();
    expect(readSharing().people).toEqual([]);
  });

  it("isn't needed for sharing to stop on this phone", async () => {
    delete answers["GET /sharing"];
    await act(async () => void (await stopSharing("ana")));
    expect(readSharing().people).toEqual([]);
  });
});

it("hides meals from before two people stopped and agreed again", async () => {
  meals = [meal("one")];
  await act(refreshMeals);
  sharing.people = [{ ...ana, agreement: "another key" }];
  delete answers["GET /meals"];
  await act(async () => void (await refreshMeals().catch(() => undefined)));
  expect(keptMeals()).toEqual([]);
});

describe("someone who wasn't there", () => {
  const path = "/meals/ana/one/not-there";
  beforeEach(async () => {
    meals = [meal("one"), meal("two")];
    await open("/with?name=Ana");
    await screen.findAllByRole("button", { name: /Noodle Yard/ });
    await act(async () => router.push("/meal/ana/one"));
  });

  it("is asked first, and then it goes at once", async () => {
    answers[`PUT ${path}`] = done;
    await press("I wasn’t there");
    expect(sent("PUT", path)).toEqual([]);
    // The page behind must not need another answer for it.
    delete answers["GET /meals"];
    await agree(/You weren’t there\?/);
    await waitFor(() => expect(screen).toHavePathname("/with"));
    expect(sent("PUT", path)).toHaveLength(1);
    expect(keptMeals()).toEqual(["two"]);
  });

  it("can say so when its author deleted it meanwhile", async () => {
    answers[`PUT ${path}`] = () => Response.json({ error: "no_meal" }, { status: 404 });
    meals = [meal("two")];
    await press("I wasn’t there");
    await agree(/You weren’t there\?/);
    await waitFor(() => expect(keptMeals()).toEqual(["two"]));
  });

  it("keeps the meal when it didn't work", async () => {
    await press("I wasn’t there");
    await agree(/You weren’t there\?/);
    expect(await screen.findByRole("alert")).toBeOnTheScreen();
    expect(keptMeals()).toEqual(["one", "two"]);
  });

  it("doesn't get it back from an answer that was already on its way", async () => {
    let answer!: (response: Response) => void;
    answers["GET /meals"] = () => new Promise((resolve) => (answer = resolve));
    answers[`PUT ${path}`] = done;
    const late = refreshMeals();
    await waitFor(() => expect(answer).toBeDefined());
    // The page behind asks again too, without signal.
    delete answers["GET /meals"];
    await press("I wasn’t there");
    await agree(/You weren’t there\?/);
    await act(async () => {
      answer(Response.json({ meals, more: false }));
      await late;
    });
    expect(keptMeals()).toEqual(["two"]);
  });

  it("can be reported, and is gone afterwards", async () => {
    await press("Report this visit");
    await choose("Report this visit");
    await fireEvent.press(screen.getByRole("radio", { name: "Unkind or bullying" }));
    asked = [];
    const put = jest.mocked(globalThis.fetch).getMockImplementation()!;
    jest.mocked(globalThis.fetch).mockImplementation(async (address, options) => {
      if (!String(address).includes("/reports/")) return put(address, options);
      asked.push({ method: "PUT", path: "report", body: JSON.parse(String(options?.body)) });
      return done();
    });
    meals = [meal("two")];
    await press("Send report");
    await press("Done");
    expect(sent("PUT", "report")).toEqual([{ personId: "ana", entryId: "one", reason: "unkind" }]);
    await waitFor(() => expect(keptMeals()).not.toContain("one"));
    expect(screen).toHavePathname("/with");
  });
});

it("counts those whose names it leaves out", () => {
  expect(upToThree(["Ana"], 1)).toBe("Ana and 1 other");
  expect(upToThree(["Ana", "Tom", "Kim"], 1)).toBe("Ana, Tom, Kim and 1 other");
  expect(upToThree(["Ana", "Tom", "Kim", "Jo"])).toBe("Ana, Tom, Kim and Jo");
  expect(upToThree(["Ana", "Tom", "Kim", "Jo"], 1)).toBe("Ana, Tom, Kim and 2 others");
});

/** All the words in one text on the screen. */
function textOf(one: { props: { children?: unknown } }): string {
  const read = (part: unknown): string =>
    Array.isArray(part)
      ? part.map(read).join("")
      : typeof part === "string"
        ? part
        : typeof part === "object" && part !== null && "props" in part
          ? read(
              (part as { props: { children?: unknown; text?: string } }).props.text ??
                (part as { props: { children?: unknown } }).props.children,
            )
          : "";
  return read(one.props.children);
}
