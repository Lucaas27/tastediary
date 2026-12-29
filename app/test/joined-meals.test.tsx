import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { ActionSheetIOS, Alert } from "react-native";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { keep, refreshLists } from "../src/lists";
import { refreshMeals } from "../src/meals";
import { type NewVisit, readEntries, reloadPlaces, saveVisit } from "../src/places";
import { leaveBehind } from "../src/safety";
import { readSharing, refreshSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";

// Jest gives no ID otherwise.
jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

// Alex holds this phone. Ana and Tom share meals with Alex. Kim shares them only with Ana.
let answers: Record<string, () => Response | Promise<Response>>;
let asked: { method: string; path: string; body: unknown }[];
let sharing: { people: object[] };
let theirs: object[];
let mine: object[];
const done = () => new Response(null, { status: 204 });
const both = { code: null, photo: null, meals: { mine: true, theirs: true } };
const ana = { ...both, id: "ana", name: "Ana Reed", names: ["Ana"], agreement: "key" };
const tom = { ...both, id: "tom", name: "Tom Hall", names: ["Tom"], agreement: "toms" };
const guest = (id: string, name: string) => ({ id, name, photo: null });
const [alex, anaThere, tomThere, kim] = [
  guest("alex", "Alex"),
  guest("ana", "Ana Reed"),
  guest("tom", "Tom Hall"),
  guest("kim", "Kim Lee"),
];
const joins = { person: "ana", visit: "one", agreement: "key" };
const noodles = { name: "Noodle Yard", kind: "Restaurant" } as const;

const body = (more: object = {}) => ({
  place: noodles,
  visitedOn: "2026-12-12",
  score: 9,
  dishes: [] as string[],
  dishRatings: [] as object[],
  photos: [] as string[],
  ...more,
});
const part = (personId: string, id: string, more: object = {}) => ({
  personId,
  id,
  body: body(more),
});
/** Ana's meal with Alex, as the server gives it. */
const meal = (more: object = {}, said: object = {}) => ({
  ...part("ana", "one", said),
  guests: [alex],
  others: 0,
  parts: [] as object[],
  ...more,
});
const log = (more: Partial<NewVisit> = {}) => {
  saveVisit({ place: noodles, score: 7, visitedOn: "2026-12-12", people: ["Ana"], ...more });
  return readEntries()[0]!.visit.id;
};
const shared = [{ id: "ana", name: "Ana", agreement: "key" }];

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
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
const visits = () => readEntries().map(({ visit }) => visit);
const rows = () => screen.getAllByRole("button", { name: /Noodle Yard/ });

beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  [asked, theirs, mine] = [[], [], []];
  sharing = { people: [ana, tom] };
  const nothing = { requests: [], asked: [], links: 0, hidden: [] };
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
    "GET /meals": () => Response.json({ meals: theirs, more: false }),
    "GET /meals/mine": () => Response.json({ meals: mine, more: false }),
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

describe("a meal with everyone's scores", () => {
  /** Four were there. Ana logged it, Alex and Tom added to it, and Kim hasn't. */
  const dinner = () => {
    log({
      joins,
      dishes: ["Miso Ramen", "Gyoza"],
      dishRatings: [{ dish: "Miso Ramen", rating: "loved" }],
    });
    const tomHad = {
      score: 3,
      dishes: ["miso ramen", "Edamame", "Matcha", "Beer"],
      dishRatings: [{ dish: "miso ramen", rating: "not-again" }],
      note: "Too loud",
    };
    const anaHad = {
      dishes: ["Gyoza", "Miso ramen", "Tea"],
      dishRatings: [{ dish: "Miso ramen", rating: "loved" }],
      note: "Sit by the window",
    };
    theirs = [
      meal(
        { guests: [alex, kim, tomThere], others: 1, parts: [part("tom", "t1", tomHad)] },
        anaHad,
      ),
    ];
  };

  it("has your cup and everyone's average, and a face for each with a score", async () => {
    dinner();
    await open("/meal/ana/one");
    expect(await screen.findByLabelText("Your score, 7 out of 10")).toBeOnTheScreen();
    expect(screen.getByLabelText("Average of 3 people, 6.3 out of 10")).toBeOnTheScreen();
    for (const name of [
      "Everyone, 6.3 out of 10",
      "You, 7 out of 10",
      "Ana, 9 out of 10",
      "Tom, 3 out of 10",
      "Kim Lee, not yet",
    ]) {
      expect(screen.getByRole("button", { name })).toBeOnTheScreen();
    }
    expect(screen.getByText("Ana, you, Kim Lee and 2 others")).toBeOnTheScreen();
  });

  it("puts what everyone had together, most people first, and the rest after a tap", async () => {
    dinner();
    await open("/meal/ana/one");
    expect(await screen.findByRole("header", { name: "What everyone had" })).toBeOnTheScreen();
    expect(
      screen.getByLabelText("Miso Ramen, 2 loved it, 1 not again. You, Ana and Tom had it"),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText("Gyoza. You and Ana had it")).toBeOnTheScreen();
    expect(screen.queryByText("Beer")).toBeNull();
    // Whose words these are would not be clear here.
    expect(screen.queryByText(/window/)).toBeNull();
    await press("See all 6 dishes");
    expect(screen.getByText("Beer")).toBeOnTheScreen();
  });

  it("shows only what one person had after a tap on their face", async () => {
    dinner();
    await open("/meal/ana/one");
    await press("Tom, 3 out of 10");
    expect(screen.getByRole("header", { name: "What Tom had" })).toBeOnTheScreen();
    expect(screen.getByLabelText("miso ramen, Not again")).toBeOnTheScreen();
    expect(screen.getByText("“Too loud”")).toBeOnTheScreen();
    expect(screen.queryByText("Gyoza")).toBeNull();
    await press("You, 7 out of 10");
    expect(screen.getByRole("header", { name: "What you had" })).toBeOnTheScreen();
    await press("Kim Lee, not yet");
    expect(screen.getByText("Kim Lee hasn’t added how it was.")).toBeOnTheScreen();
    await press("Everyone, 6.3 out of 10");
    expect(screen.getByRole("header", { name: "What everyone had" })).toBeOnTheScreen();
  });

  it("opens someone's profile from their name after the tap, but not another guest's or yours", async () => {
    dinner();
    await open("/meal/ana/one");
    await press("Kim Lee, not yet");
    expect(screen.queryByRole("button", { name: /profile$/ })).toBeNull();
    await press("You, 7 out of 10");
    expect(screen.queryByRole("button", { name: /profile$/ })).toBeNull();
    await press("Tom, 3 out of 10");
    await press("Tom’s profile");
    expect(screen).toHavePathname("/with");
  });

  it("shows the other's own score when only two have one, and what they had after a tap on it", async () => {
    log({ joins });
    theirs = [meal()];
    await open("/meal/ana/one");
    expect(await screen.findByLabelText("Your score, 7 out of 10")).toBeOnTheScreen();
    await press("Ana’s score, 9 out of 10");
    expect(screen).toHavePathname("/meal/ana/one");
    expect(screen.getByRole("button", { name: "Ana, 9 out of 10" })).toBeSelected();
    await press("Ana’s profile");
    expect(screen).toHavePathname("/with");
  });

  it("opens from your own visit, with what others added, also by the address of their part", async () => {
    const id = log({ people: ["Ana", "Mum"], tagged: shared, note: "Only mine" });
    mine = [{ id, guests: [anaThere], others: 1, parts: [part("ana", "a1", { score: 4 })] }];
    // Ana tagged Alex in hers, so it is a meal of its own too.
    theirs = [meal({ ...part("ana", "a1", { score: 4 }) })];
    await open("/with?name=Ana");
    await waitFor(() => expect(screen.getByLabelText(/Ana’s score, 4/)).toBeOnTheScreen());
    expect(rows()).toHaveLength(1);
    await fireEvent.press(rows()[0]!);
    expect(screen).toHavePathname(`/meal/alex/${id}`);
    expect(screen.getByText("You, Ana and 1 other")).toBeOnTheScreen();
    expect(screen.queryByText(/Only mine/)).toBeNull();
    expect(screen.queryByRole("button", { name: "I wasn’t there" })).toBeNull();
    await act(async () => router.replace("/meal/ana/a1"));
    expect(await screen.findByText("You, Ana and 1 other")).toBeOnTheScreen();
  });

  it("is one row for you when you joined theirs", async () => {
    log({ joins, tagged: shared });
    theirs = [meal()];
    await act(refreshMeals);
    await open("/with?name=Ana");
    expect(await screen.findByLabelText(/Ana’s score, 9/)).toBeOnTheScreen();
    expect(rows()).toHaveLength(1);
    // Screen readers can't reach the cup in the row.
    expect(rows()[0]!.props.accessibilityActions).toEqual([
      { name: "profile", label: "Open Ana’s profile" },
    ]);
    await fireEvent.press(rows()[0]!);
    expect(screen).toHavePathname("/meal/ana/one");
  });

  it("is still one meal when each joined the other's at the same time", async () => {
    const id = log({ joins: { ...joins, visit: "a1" }, tagged: shared });
    mine = [{ id, guests: [anaThere], others: 0, parts: [part("ana", "a1", { score: 4 })] }];
    theirs = [meal({ ...part("ana", "a1", { score: 4 }) })];
    await act(refreshMeals);
    await open("/meal/ana/a1");
    expect(await screen.findByLabelText("Your score, 7 out of 10")).toBeOnTheScreen();
    expect(screen.getByLabelText("Ana’s score, 4 out of 10")).toBeOnTheScreen();
    await act(async () => router.replace("/with?name=Ana"));
    expect(rows()).toHaveLength(1);
  });

  it("is on the place's page too, where others added to it", async () => {
    const id = log({ tagged: shared });
    mine = [{ id, guests: [anaThere], others: 0, parts: [part("ana", "a1", { score: 4 })] }];
    await act(refreshMeals);
    await open(`/place/${readEntries()[0]!.place.id}`);
    await press("Ana gave it 4");
    expect(screen).toHavePathname(`/meal/alex/${id}`);
  });

  it("loses the part of someone who stopped sharing or was blocked, without signal too", async () => {
    const id = log({ people: ["Ana", "Tom"], tagged: shared });
    const parts = [part("ana", "a1", { score: 4 }), part("tom", "t1", { score: 2 })];
    mine = [{ id, guests: [anaThere, tomThere], others: 0, parts }];
    theirs = [meal({ guests: [alex, tomThere], parts: [part("tom", "t2", { score: 2 })] })];
    await act(refreshMeals);
    answers = {};
    await act(() => leaveBehind("tom"));
    await open(`/meal/alex/${id}`);
    expect(await screen.findByLabelText("Ana’s score, 4 out of 10")).toBeOnTheScreen();
    expect(screen.queryByText("Tom")).toBeNull();
    expect(screen.getByText("You, Ana and 1 other")).toBeOnTheScreen();
    await act(async () => router.replace("/meal/ana/one"));
    expect(await screen.findByText("Ana, you and 1 other")).toBeOnTheScreen();
    expect(screen.queryByText("Tom")).toBeNull();
  });

  it("goes with what others added to it when you weren't there", async () => {
    const parts = [part("tom", "t1", { score: 2 })];
    theirs = [
      meal({ guests: [alex, tomThere], parts }),
      meal({ ...part("tom", "t1", { score: 2 }) }),
    ];
    answers["PUT /meals/ana/one/not-there"] = done;
    await open("/meal/ana/one");
    await press("I wasn’t there");
    delete answers["GET /meals"];
    await agree(/You weren’t there/);
    await act(async () => router.replace("/with?name=Tom"));
    expect(await screen.findByRole("header", { name: "Tom" })).toBeOnTheScreen();
    expect(screen.queryByText("Noodle Yard")).toBeNull();
  });

  it("can block someone while the phone has only what an older app kept", async () => {
    const { parts: _, ...old } = meal();
    const { body: seen, ...rest } = old;
    const { place, ...visit } = seen;
    await act(async () =>
      keep("/meals", { meals: [{ ...rest, place, visit, agreement: "key" }], asOf: 1 }),
    );
    answers = {};
    await act(() => leaveBehind("tom"));
    expect(readSharing().people.map(({ id }) => id)).not.toContain("tom");
  });

  it("can report what one person added, and it is gone afterwards", async () => {
    theirs = [meal({ guests: [alex, tomThere], parts: [part("tom", "t1", { score: 2 })] })];
    await open("/meal/ana/one");
    // It can be reported before Alex sees the score.
    await press("Tom, has scored");
    await press("More");
    await choose("Report what Tom added");
    await fireEvent.press(screen.getByRole("radio", { name: "Unkind or bullying" }));
    const usual = jest.mocked(globalThis.fetch).getMockImplementation()!;
    const reports: unknown[] = [];
    jest.mocked(globalThis.fetch).mockImplementation(async (address, options) => {
      if (!String(address).includes("/reports/")) return usual(address, options);
      reports.push(JSON.parse(String(options?.body)));
      return done();
    });
    delete answers["GET /meals"];
    await press("Send report");
    await press("Done");
    expect(reports).toEqual([{ personId: "tom", entryId: "t1", reason: "unkind" }]);
    expect(await screen.findByRole("button", { name: "Tom, not yet" })).toBeOnTheScreen();
    expect(screen).toHavePathname("/meal/ana/one");
  });
});

describe("adding how it was", () => {
  beforeEach(() => {
    theirs = [meal({ guests: [alex, kim, tomThere], others: 1 })];
  });
  const openForm = async () => {
    await open("/meal/ana/one");
    await press("Add how it was");
    expect(await screen.findByRole("button", { name: "Pick a score to save" })).toBeTruthy();
  };
  const save = async () => {
    await press("8");
    await press("Save visit");
  };

  it("starts with the place, the day and who was there, and joins the meal", async () => {
    await openForm();
    expect(screen.getByText("Noodle Yard")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /Change place|Change/ })).toBeNull();
    expect(screen.getByText("Everyone who was there will see it.")).toBeOnTheScreen();
    await save();
    await waitFor(() => expect(screen).toHavePathname("/meal/ana/one"));
    expect(visits()).toHaveLength(1);
    expect(visits()[0]).toMatchObject({
      visitedOn: "2026-12-12",
      people: ["Ana", "Kim Lee", "Tom"],
      joins,
    });
    expect(screen.queryByRole("button", { name: "Add how it was" })).toBeNull();
    expect(screen.queryByRole("button", { name: "I wasn’t there" })).toBeNull();
    await press("Change how it was");
    expect(await screen.findByText("Everyone who was there will see it.")).toBeOnTheScreen();
  });

  it("never fills in a guest under the name of someone else you share with", async () => {
    theirs = [meal({ guests: [alex, guest("other", "Tom")] })];
    await openForm();
    await save();
    await waitFor(() => expect(visits()).toHaveLength(1));
    expect(visits()[0]!.people).toEqual(["Ana"]);
    expect(visits()[0]!.sharedWith?.map(({ id }) => id)).toEqual(["ana"]);
  });

  it("is an ordinary visit when the meal has gone meanwhile", async () => {
    await openForm();
    theirs = [];
    await act(refreshMeals);
    expect(screen.queryByText("Everyone who was there will see it.")).toBeNull();
    await save();
    await waitFor(() => expect(visits()).toHaveLength(1));
    expect(visits()[0]!.joins).toBeUndefined();
  });

  it("says who else will see it when someone who wasn't at the meal is tagged", async () => {
    theirs = [meal()];
    const id = log({
      joins,
      people: ["Ana", "Tom"],
      tagged: [{ ...shared[0]!, ...tom, name: "Tom" }],
    });
    await act(refreshMeals);
    await open(`/visit/${id}`);
    expect(
      await screen.findByText("Everyone who was there will see it, and so will Tom."),
    ).toBeOnTheScreen();
  });

  it("says that everyone sees it on a phone that hasn't heard of the meal yet", async () => {
    const id = log({ joins, people: [] });
    answers["GET /meals"] = () => new Promise(() => undefined);
    await open(`/visit/${id}`);
    expect(await screen.findByText(/^Everyone who was there will see it/)).toBeOnTheScreen();
  });

  it("stops saying so once the server answers without that meal", async () => {
    const id = log({ joins, people: [] });
    theirs = [];
    await open(`/visit/${id}`);
    await waitFor(() => expect(screen.queryByText(/^Everyone at this meal/)).toBeNull());
  });

  it("is a visit of its own when that one is part of a meal you can't see", async () => {
    theirs = [meal({ canJoin: false })];
    await open("/meal/ana/one");
    await press("Add how it was");
    expect(await screen.findByText("Ana will see this visit.")).toBeOnTheScreen();
    await save();
    await waitFor(() => expect(visits()).toHaveLength(1));
    expect(visits()[0]!.joins).toBeUndefined();
    // It isn't asked for twice.
    expect(await screen.findByRole("button", { name: "Change how it was" })).toBeOnTheScreen();
    expect(screen.queryByRole("header", { name: "Same visit?" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add how it was" })).toBeNull();
  });

  it("can be taken out of the meal, and stays in the diary", async () => {
    log({ joins, tagged: shared });
    await open("/meal/ana/one");
    await press("More");
    await choose("Take mine out of this visit");
    await agree(/Take yours out of this visit\?/);
    expect(visits()).toHaveLength(1);
    expect(visits()[0]!.joins).toBeUndefined();
    expect(visits()[0]!.sharedWith).toEqual(shared);
  });
});

describe("two visits that may be one meal", () => {
  beforeEach(() => {
    theirs = [meal()];
  });

  it("are joined after a yes on their page", async () => {
    log({ tagged: shared });
    await open("/with?name=Ana");
    expect(await screen.findByRole("header", { name: "Same visit?" })).toBeOnTheScreen();
    expect(screen.getAllByText("Noodle Yard")).toHaveLength(2);
    expect(visits()[0]!.joins).toBeUndefined();
    await press("Yes, one visit");
    expect(visits()[0]!.joins).toEqual(joins);
    expect(screen.queryByRole("header", { name: "Same visit?" })).toBeNull();
    expect(screen.getAllByText("Noodle Yard")).toHaveLength(1);
  });

  it.each([
    [{}, /sees your score, your dishes and how they were, and your photos\.$/],
    [{ note: "Quiet" }, /and your photos\.$/],
    [{ note: "Quiet", noteShared: true }, /your photos and your note\.$/],
  ])("says what everyone will see first, with %j", async (more, words) => {
    log(more);
    await open("/meal/ana/one");
    expect(await screen.findByText(words)).toBeOnTheScreen();
  });

  it("are asked about on the meal's page, and not again after a no", async () => {
    log({ people: [] });
    await open("/meal/ana/one");
    expect(await screen.findByRole("header", { name: "Same visit?" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Add how it was" })).toBeNull();
    await press("No");
    expect(screen.queryByRole("header", { name: "Same visit?" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add how it was" })).toBeOnTheScreen();
    expect(visits()[0]!.joins).toBeUndefined();
  });

  it.each([
    ["another day", { visitedOn: "2026-12-13" }],
    ["another place", { place: { name: "Other Yard", kind: "Coffee" as const } }],
    ["a visit that is part of another meal", { joins: { ...joins, visit: "two" } }],
  ])("aren't asked about for %s", async (_, more) => {
    log(more);
    theirs.push(meal({ ...part("ana", "two", { visitedOn: "2026-01-01" }) }));
    await open("/meal/ana/one");
    expect(await screen.findByRole("button", { name: "Add how it was" })).toBeOnTheScreen();
    expect(screen.queryByRole("header", { name: "Same visit?" })).toBeNull();
  });

  it("aren't asked about when others already added to yours", async () => {
    const id = log({ people: ["Ana", "Tom"], tagged: shared });
    mine = [{ id, guests: [anaThere, tomThere], others: 0, parts: [part("tom", "t1")] }];
    await open("/meal/ana/one");
    await screen.findByRole("button", { name: "I wasn’t there" });
    await waitFor(() => expect(asked.some(({ path }) => path === "/meals/mine")).toBe(true));
    await act(refreshMeals);
    expect(screen.queryByRole("header", { name: "Same visit?" })).toBeNull();
  });
});

it("says what stays when you stop sharing meals", async () => {
  await open("/with?name=Ana");
  await press("Stop sharing");
  expect(jest.mocked(Alert.alert).mock.lastCall![1]).toBe(
    "You won’t see each other’s visits and scores any more, except in lists you share and what each of you added to someone else’s visit. Your own visits stay as they are.",
  );
});

it("works for 20 people who all added how it was", async () => {
  const guests = Array.from({ length: 19 }, (_, index) => guest(`g${index}`, `Guest ${index}`));
  const parts = guests.map(({ id }, index) =>
    part(id, `p${index}`, { score: 5, dishes: ["Set menu", `Dish ${index}`] }),
  );
  theirs = [meal({ guests: [alex, ...guests], parts }, { dishes: ["Set menu"] })];
  log({ joins, score: 5 });
  await open("/meal/ana/one");
  const dish = await screen.findByLabelText("Set menu. Ana, Guest 0, Guest 1 and 17 others had it");
  expect(within(dish).getByText("+17", { includeHiddenElements: true })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Guest 18, 5 out of 10" })).toBeOnTheScreen();
  expect(screen.getByLabelText("Average of 21 people, 5.2 out of 10")).toBeOnTheScreen();
});
