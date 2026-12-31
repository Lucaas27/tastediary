import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { afterSaving, closeSaved } from "../src/after-saving";
import { db } from "../src/db";
import { hiddenIn, isHiddenIn } from "../src/hidden-scores";
import { arrange, cupsOf, groupPlaces, shotsOf } from "../src/list-places";
import { refreshListContent, refreshLists, type SharedEntry } from "../src/lists";
import { refreshMeals } from "../src/meals";
import {
  deleteVisit,
  type NewVisit,
  readEntries,
  reloadPlaces,
  saveVisit,
  saveWant,
} from "../src/places";
import { refreshSharing } from "../src/sharing";
import { type PlaceRow, squareAt, squaresAround } from "../src/squares";
import { signOutAndClear } from "../src/sync";
import { atTable } from "../src/twin";
import { savePlacesAround } from "../src/uk-places";
import { findIdeas } from "../src/where-to-eat";
import { aroundNow, openedBy } from "../src/whole-meal";

// Jest gives no ID otherwise.
jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

// Alex holds this phone. Sam, Priya and Tom are at Alex's table. Sam gave the meal 7.5 and Priya 8.
let answers: Record<string, () => Response | Promise<Response>>;
let asked: string[];
let theirs: object[];
const done = () => new Response(null, { status: 204 });
const both = { code: null, photo: null, meals: { mine: true, theirs: true } };
const person = (id: string, name: string) => ({ ...both, id, name, names: [name], agreement: id });
const table = [person("sam", "Sam"), person("priya", "Priya"), person("tom", "Tom")];
const guest = (id: string, name: string) => ({ id, name, photo: null });
const [alex, priya, tom] = [guest("alex", "Alex"), guest("priya", "Priya"), guest("tom", "Tom")];
const joins = { person: "sam", visit: "one", agreement: "sam" };
const kiln = {
  name: "Kiln House",
  kind: "Restaurant",
  overtureId: "kiln",
  position: { latitude: 53.8, longitude: -1.55 },
} as const;

const said = (score: number, more: object = {}) => ({
  place: kiln,
  visitedOn: "2026-12-12",
  score,
  dishes: ["Ramen", "Gyoza"],
  dishRatings: [{ dish: "Gyoza", rating: "loved" }],
  photos: [] as string[],
  note: "Sam’s own words",
  ...more,
});
const meal = (more: object = {}) => ({
  personId: "sam",
  id: "one",
  body: said(7.5),
  guests: [alex],
  others: 0,
  parts: [] as object[],
  ...more,
});
const withThree = (more: object = {}) =>
  meal({
    guests: [alex, priya, tom],
    parts: [{ personId: "priya", id: "p1", body: said(8) }],
    ...more,
  });
const log = (more: Partial<NewVisit> = {}) => {
  saveVisit({ place: kiln, score: 9, visitedOn: "2026-12-12", people: ["Sam"], ...more });
  return readEntries()[0]!;
};

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
type Drawn = ReturnType<typeof screen.toJSON> | string;
/** Every word on the screen, drawn or spoken. */
const wordsIn = (one: Drawn | Drawn[]): string[] => {
  if (one === null) return [];
  if (typeof one === "string") return [one];
  if (Array.isArray(one)) return one.flatMap(wordsIn);
  const { accessibilityLabel, "aria-label": label } = one.props;
  return [accessibilityLabel, label, ...(one.children ?? []).flatMap(wordsIn)].filter(Boolean);
};
/** Nothing may say what they gave it, how a dish was or what they wrote. */
const saysNothing = () => {
  const all = wordsIn(screen.toJSON()).join("\n");
  expect(all).toContain("Kiln House");
  for (const secret of [/7\.5/, /\b8 out of 10/, /own words/, /[Ll]oved it/, /[Aa]verage of/])
    expect(all).not.toMatch(secret);
};

beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  [asked, theirs] = [[], []];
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
      Response.json({ people: table, requests: [], asked: [], links: 0, hidden: [] }),
    "GET /meals": () => Response.json({ meals: theirs, more: false }),
    "GET /meals/mine": () => Response.json({ meals: [], more: false }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const what = `${options?.method ?? "GET"} ${path}`;
    asked.push(what);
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
  await act(async () => closeSaved());
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

describe("a visit someone tagged you in", () => {
  it("hides their score, ratings and note, and says what they had", async () => {
    theirs = [meal()];
    await open("/meal/sam/one");
    expect(await screen.findByRole("header", { name: "What did Sam think?" })).toBeOnTheScreen();
    expect(screen.getByText("Add how it was for you to find out.")).toBeOnTheScreen();
    expect(screen.getByLabelText("Sam’s score, hidden until you add how it was")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Sam, has scored" })).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "What Sam had" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Gyoza")).toBeOnTheScreen();
    saysNothing();
  });

  it("has one hidden cup for several people, and says who has scored", async () => {
    theirs = [withThree()];
    await open("/meal/sam/one");
    expect(
      await screen.findByRole("header", { name: "What did everyone think?" }),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Everyone’s scores, hidden/)).toBeOnTheScreen();
    for (const name of [
      "Everyone, scores hidden",
      "Sam, has scored",
      "Priya, has scored",
      "Tom, not yet",
    ])
      expect(screen.getByRole("button", { name })).toBeOnTheScreen();
    saysNothing();
    await press("Priya, has scored");
    saysNothing();
  });

  it("shows it all once you say how it was, without signal too, and hides it again if that goes", async () => {
    theirs = [meal()];
    await act(refreshMeals);
    answers = {};
    await open("/meal/sam/one");
    await screen.findByRole("header", { name: "What did Sam think?" });
    await act(async () => void log({ joins }));
    expect(screen.getByLabelText("Sam’s score, 7.5 out of 10")).toBeOnTheScreen();
    expect(screen.queryByRole("header", { name: "What did Sam think?" })).toBeNull();
    await press("Sam, 7.5 out of 10");
    expect(screen.getByLabelText("Gyoza, Loved it")).toBeOnTheScreen();
    expect(screen.getByText("“Sam’s own words”")).toBeOnTheScreen();
    await act(async () => deleteVisit(readEntries()[0]!.visit.id));
    expect(screen.getByRole("button", { name: "Sam, has scored" })).toBeOnTheScreen();
    saysNothing();
  });

  it("stays hidden while it asks whether a visit of yours is the same one", async () => {
    theirs = [meal()];
    log();
    await open("/meal/sam/one");
    expect(await screen.findByText("Say if it was the same visit to find out.")).toBeOnTheScreen();
    saysNothing();
    await press("Yes, one visit");
    expect(screen.getByLabelText("Sam’s score, 7.5 out of 10")).toBeOnTheScreen();
  });

  it("shows once you logged one that can't be joined", async () => {
    theirs = [meal({ canJoin: false })];
    await act(refreshMeals);
    expect(hiddenIn(aroundNow()).visits.size).toBe(1);
    log();
    expect(hiddenIn(aroundNow()).visits.size).toBe(0);
  });

  it("is hidden in the row on their page, with a way to add yours", async () => {
    theirs = [meal()];
    await open("/with?name=Sam");
    const row = await screen.findByRole("button", { name: /Kiln House/ });
    saysNothing();
    expect(row.props.accessibilityActions).toEqual([
      { name: "add", label: "Add how it was" },
      { name: "profile", label: "Open Sam’s profile" },
    ]);
    await fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "add" } });
    expect(screen).toHavePathname("/log");
  });
});

const entry = (personId: string, id: string, score: number, more: object = {}): SharedEntry => ({
  personId,
  id,
  addedAt: 1,
  place: kiln,
  visit: { visitedOn: "2026-12-12", score, dishes: [], photos: [`${id}.jpg`], note: "Words" },
  comments: [],
  reactions: [],
  ...more,
});

describe("in a list", () => {
  const hidden = new Map([["sam/one", "sam/one"]]);

  it("leaves out the score and the note, and never counts it in an average", () => {
    const [place] = groupPlaces([entry("sam", "one", 7.5)], hidden);
    expect(place).toMatchObject({ scores: [], hidden: ["sam"] });
    expect(place!.visits[0]!.visit).toMatchObject({ score: undefined, note: undefined });
    expect(cupsOf(place!, "alex")).toEqual({ mine: undefined, other: { hidden: ["sam"] } });
    const [several] = groupPlaces(
      [entry("sam", "one", 7.5), entry("priya", "p", 6), entry("tom", "t", 4)],
      hidden,
    );
    expect(cupsOf(several!, "alex").other).toEqual({ people: 2, score: 5 });
  });

  it("keeps a score they gave the same place another time", () => {
    const [place] = groupPlaces([entry("sam", "one", 2), entry("sam", "two", 8)], hidden);
    expect(place).toMatchObject({ scores: [{ personId: "sam", score: 8 }], hidden: [] });
  });

  it("gives nothing away by the order of places or photos", () => {
    const other = { ...kiln, name: "Other", overtureId: "other" };
    for (const score of [1, 10]) {
      const places = groupPlaces(
        [entry("sam", "one", score), entry("sam", "two", 5, { place: other })],
        hidden,
      );
      expect(arrange(places).been.map(({ place }) => place.name)).toEqual(["Other", "Kiln House"]);
      const [mixed] = groupPlaces([entry("sam", "one", score), entry("tom", "t", 5)], hidden);
      expect(shotsOf(mixed!).map(({ photo }) => photo)).toEqual(["t.jpg", "one.jpg"]);
    }
  });

  const people = [
    { ...alex, joined: true },
    { ...guest("sam", "Sam"), joined: true },
  ];
  const list = { id: "l1", name: "Leeds", ownerId: "alex", audience: "people", news: 0, people };
  const raw = { personId: "sam", id: "one", addedAt: 1, kind: "visit", body: said(7.5) };
  const content = () =>
    Response.json({
      entries: [{ ...raw, comments: [], reactions: [] }],
      more: false,
      asOf: 1,
    });

  it("hears that it tags you before it shows, and adds yours to the meal", async () => {
    answers["GET /lists"] = () => Response.json({ lists: [list], invitations: [] });
    answers["GET /lists/l1/entries"] = content;
    theirs = [meal()];
    await open("/list/l1");
    expect((await screen.findAllByLabelText(/Sam’s score, hidden/)).length).toBeGreaterThan(0);
    expect(asked).toContain("GET /meals");
    saysNothing();
    await fireEvent.press(
      screen.getAllByRole("button", { name: "I’ve been too, Kiln House" }).at(-1)!,
    );
    expect(await screen.findByText(/Everyone who was there will see it/)).toBeOnTheScreen();
    await press("9");
    await press("Save visit");
    await waitFor(() => expect(readEntries()[0]?.visit.joins).toEqual(joins));
  });

  it("is hidden on the place's page there", async () => {
    answers["GET /lists"] = () => Response.json({ lists: [list], invitations: [] });
    answers["GET /lists/l1/entries"] = content;
    theirs = [meal()];
    await open("/list/l1/place/place:kiln");
    expect((await screen.findAllByLabelText(/Sam’s score, hidden/)).length).toBeGreaterThan(0);
    saysNothing();
  });

  it("is hidden in a public list", async () => {
    answers["GET /public/lists/l2"] = () =>
      Response.json({
        name: "Sam’s best",
        ownerId: "sam",
        people: [guest("sam", "Sam")],
        entries: [{ ...raw, comments: [], reactions: [] }],
        more: false,
        asOf: 1,
      });
    theirs = [meal()];
    await open("/public/l2");
    expect(await screen.findByLabelText(/Sam’s score, hidden/)).toBeOnTheScreen();
    saysNothing();
  });
});

it("leaves the place out of their best three until then", async () => {
  answers["GET /people/sam/top-three"] = () =>
    Response.json({
      places: [
        { ...kiln, score: 7.5 },
        { name: "Other Yard", kind: "Coffee", score: 7 },
      ],
    });
  theirs = [meal()];
  await act(refreshMeals);
  await open("/with?name=Sam");
  expect(await screen.findByLabelText(/Other Yard/)).toBeOnTheScreen();
  // It is still in "Visits together".
  saysNothing();
  await act(async () => void log({ joins }));
  expect(screen.getByLabelText(/Kiln House, 7\.5 out of 10/)).toBeOnTheScreen();
});

it("leaves their average off the page of a place you want to try until then", async () => {
  const scores = (id: string, score: number) => ({ id, places: [{ overtureId: "kiln", score }] });
  answers["POST /sharing/scores"] = () =>
    Response.json({ people: [scores("sam", 7.5), scores("tom", 6)] });
  theirs = [meal()];
  await act(refreshMeals);
  await act(async () => void saveWant(kiln));
  const [want] = db.getAllSync<{ id: string }>("SELECT place_id AS id FROM wants");
  await open(`/place/${want!.id}`);
  expect(await screen.findByText("Tom gave it 6")).toBeOnTheScreen();
  saysNothing();
  theirs = [];
  await act(refreshMeals);
  expect(screen.getByText("Sam gave it 7.5 and Tom 6")).toBeOnTheScreen();
});

it("isn't an idea of where to eat, and isn't called new to someone who was there", () => {
  const asking = {
    here: kiln.position,
    metres: 1000,
    places: [],
    wants: [],
    shared: [],
    rows: [],
    eating: ["sam"],
  };
  const ideas = (score?: number, more: object = {}) =>
    findIdeas({
      ...asking,
      wants: [{ ...kiln, id: "w", createdAt: "x" }],
      averages: [{ personId: "sam", overtureId: "kiln", score }],
      ...more,
    } as unknown as Parameters<typeof findIdeas>[0]);
  expect(ideas(9)[0]?.score?.value).toBe(9);
  expect(ideas()[0]).toMatchObject({ score: undefined, isNew: false, newFor: ["you"] });
});

describe("the card after saving", () => {
  const words = async (score: number, shared = meal() as object) => {
    theirs = [shared];
    await act(refreshMeals);
    const added = log({ joins, score, dishes: ["Ramen"] });
    const around = aroundNow();
    return afterSaving(around.entries, added.visit.id, "2026-12-28", [], openedBy(added, around));
  };

  it.each([
    [9, "You liked it more than Sam"],
    [6, "Sam liked it more than you"],
    [8.5, "You two agree"],
    [6.5, "You two agree"],
  ])("compares your %d with one other's", async (score, line) => {
    expect(await words(score)).toMatchObject({
      words: line,
      theirs: { other: { personId: "sam", score: 7.5 }, people: [] },
    });
  });

  it.each([
    [9.5, "You liked it the most"],
    [8.5, "You all agree"],
    [2, "Everyone liked it more than you"],
    [9, "You liked it the most"],
    [6.8, "Here’s what everyone thought"],
  ])("compares your %d with several", async (score, line) => {
    // Everyone else is further apart for the last.
    const parts = [{ personId: "priya", id: "p1", body: said(score === 6.8 ? 3 : 8) }];
    const card = await words(score, withThree({ parts }));
    expect(card).toMatchObject({ words: line, theirs: { other: { people: 3 } } });
    expect(card!.theirs!.people.map(({ personId }) => personId)).toEqual(["sam", "priya", "tom"]);
    expect(card!.theirs!.people.at(-1)!.score).toBeUndefined();
  });

  it("has the usual fact for a visit that nobody tagged you in, or that you shared yourself", async () => {
    const own = log({ people: ["Sam"], tagged: [{ id: "sam", name: "Sam", agreement: "sam" }] });
    expect(openedBy(own, aroundNow())).toBeUndefined();
  });

  it("shows theirs for one that couldn't be joined too", async () => {
    theirs = [meal({ canJoin: false })];
    await act(refreshMeals);
    expect(openedBy(log(), aroundNow())?.parts.map(({ visit }) => visit.score)).toEqual([9, 7.5]);
  });

  it("comes up after the form, and says both scores", async () => {
    theirs = [withThree()];
    await open("/meal/sam/one");
    await press("Add how it was");
    await press("9");
    await press("Save visit");
    expect(
      await screen.findByLabelText(
        "Your score, 9 out of 10. Average of 3 people, 8.2 out of 10. You liked it the most. Kiln House. Sam, 7.5 out of 10. Priya, 8 out of 10. Tom, not yet",
        {},
        { timeout: 3000 },
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText("Everyone’s average is 8.2")).toBeOnTheScreen();
    await act(async () => router.push("/settings"));
  });
});

describe("a meal at a place that replaced another entry", () => {
  const { longitude, latitude } = kiln.position;
  const old = { ...kiln, name: "Old Kiln", overtureId: "old-kiln" };
  let days = 0;
  /** Each time newer files, that join the two or don't. */
  const filesSay = async (isJoined: boolean) => {
    const version = `v${++days}`;
    const start = [kiln.overtureId, kiln.name, kiln.kind, "", longitude, latitude, 0.9] as const;
    const row: PlaceRow = isJoined
      ? [...start, null, null, null, [[old.overtureId, longitude, latitude]]]
      : [...start];
    const usual = jest.mocked(globalThis.fetch).getMockImplementation()!;
    jest.mocked(globalThis.fetch).mockImplementation(async (address, options) => {
      const [, path] = String(address).split("/places/");
      if (!path) return usual(address, options);
      if (path === "current") return Response.json({ version });
      return Response.json({ places: path.endsWith(squareAt(kiln.position)) ? [row] : [] });
    });
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + days * 48 * 3_600_000);
    await savePlacesAround(kiln.position);
    clock.mockRestore();
  };
  const scores = (id: string, overtureId: string, score: number) => ({
    id,
    places: [{ overtureId, score }],
  });
  const saved = () =>
    db.getAllSync(
      `SELECT places.overture_id AS id, visits.score FROM places
       LEFT JOIN visits ON visits.place_id = places.id ORDER BY visits.score`,
    );
  beforeEach(async () => filesSay(true));

  it.each([
    ["the old", kiln, old],
    ["the new", old, kiln],
  ])("hides an average for %s ID on the place's page until you rated it", async (_, at, under) => {
    answers["POST /sharing/scores"] = () =>
      Response.json({
        people: [scores("sam", under.overtureId, 7.5), scores("tom", under.overtureId, 6)],
      });
    theirs = [meal({ body: said(7.5, { place: at }) })];
    await act(refreshMeals);
    await act(async () => void saveWant({ ...under, name: "Kiln House" }));
    const [want] = db.getAllSync<{ id: string }>("SELECT place_id AS id FROM wants");
    await open(`/place/${want!.id}`);
    expect(await screen.findByText("Tom gave it 6")).toBeOnTheScreen();
    saysNothing();
    await act(async () => void log({ place: { ...at, overtureId: "elsewhere" }, joins }));
    expect(screen.getByText("Sam gave it 7.5 and Tom 6")).toBeOnTheScreen();
  });

  it("hides it as soon as the squares say that the two are one", async () => {
    await filesSay(false);
    answers["POST /sharing/scores"] = () =>
      Response.json({ people: [scores("sam", old.overtureId, 7.5)] });
    theirs = [meal()];
    await act(refreshMeals);
    await act(async () => void saveWant({ ...old, name: "Kiln House" }));
    const [want] = db.getAllSync<{ id: string }>("SELECT place_id AS id FROM wants");
    await open(`/place/${want!.id}`);
    expect(await screen.findByText("Sam gave it 7.5")).toBeOnTheScreen();
    await act(async () => filesSay(true));
    expect(screen.queryByText("Sam gave it 7.5")).toBeNull();
    saysNothing();
  });

  it("leaves it out of the scores for a taste twin until then", async () => {
    theirs = [meal()];
    await act(refreshMeals);
    const { sharers } = aroundNow();
    const given = { people: [scores("sam", old.overtureId, 7.5)] } as Parameters<typeof atTable>[1];
    const known = () => atTable(sharers, given, isHiddenIn(aroundNow()));
    expect(known()).toEqual([]);
    log({ joins });
    expect(known().map((one) => [...one.scores])).toEqual([[["old-kiln", 7.5]]]);
  });

  it.each([
    ["old", old, kiln],
    ["new", kiln, old],
  ])("adds yours to the %s entry that you saved, and to the meal", async (_, mine, at) => {
    saveWant(mine);
    theirs = [meal({ body: said(7.5, { place: at }) })];
    await act(refreshMeals);
    await open("/log?meal=sam/one");
    expect(await screen.findByText(mine.name)).toBeOnTheScreen();
    expect(screen.getByText(/Everyone who was there will see it/)).toBeOnTheScreen();
    await press("9");
    await press("Save visit");
    expect(saved()).toEqual([{ id: mine.overtureId, score: 9 }]);
    expect(readEntries()[0]!.visit.joins).toEqual(joins);
    expect(hiddenIn(aroundNow()).visits.size).toBe(0);
  });

  it("knows a place in someone’s list as the one that you saved, and adds the visit to that", async () => {
    const people = [guest("alex", "Alex"), guest("sam", "Sam")].map((one) => ({
      ...one,
      joined: true,
    }));
    const list = { id: "l1", name: "Leeds", ownerId: "alex", audience: "people", news: 0, people };
    const theirEntry = { personId: "sam", id: "two", addedAt: 1, kind: "visit", body: said(7.5) };
    answers["GET /lists"] = () => Response.json({ lists: [list], invitations: [] });
    answers["GET /lists/l1/entries"] = () =>
      Response.json({
        entries: [{ ...theirEntry, comments: [], reactions: [] }],
        more: false,
        asOf: 1,
      });
    saveVisit({ place: old, score: 6 });
    answers["GET /public/lists/l2"] = () =>
      Response.json({
        name: "Sam’s best",
        ownerId: "sam",
        people: [guest("sam", "Sam")],
        entries: [{ ...theirEntry, comments: [], reactions: [] }],
        more: false,
        asOf: 1,
      });
    await open("/public/l2/place/place:kiln");
    expect(await screen.findByText("You’ve been")).toBeOnTheScreen();
    await screen.unmount();
    await act(async () => {
      await refreshLists();
      await refreshListContent("l1");
    });
    await open("/log?listId=l1&from=sam&entry=two");
    expect(await screen.findByText("Old Kiln")).toBeOnTheScreen();
    await press("9");
    await press("Save visit");
    expect(saved()).toEqual([
      { id: "old-kiln", score: 6 },
      { id: "old-kiln", score: 9 },
    ]);
  });

  it("is quick with a hundred meals that wait for your score, in the middle of a city", async () => {
    const version = `v${++days}`;
    const middle = kiln.position;
    const around = squaresAround(middle);
    jest.mocked(globalThis.fetch).mockImplementation(async (address, options) => {
      const [, path] = String(address).split("/places/");
      if (!path) {
        const answer =
          answers[`${options?.method ?? "GET"} ${String(address).replace(/^https:\/\/[^/]+/, "")}`];
        if (!answer) throw new Error("no signal");
        return answer();
      }
      if (path === "current") return Response.json({ version });
      const square = around.indexOf(path.split("/")[1]!);
      const rows = Array.from({ length: 5000 }, (_, one) => {
        const row = [`uk-${square}-${one}`, `Example ${one}`, "Coffee", `${one} Example Street`];
        const replaced = one < 12 ? [[`old-${square}-${one}`, longitude, latitude]] : undefined;
        return [...row, longitude, latitude, 0.9, null, null, null, replaced];
      });
      return Response.json({ places: rows });
    });
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + days * 48 * 3_600_000);
    await savePlacesAround(middle);
    clock.mockRestore();
    theirs = Array.from({ length: 100 }, (_, one) =>
      meal({
        id: `m${one}`,
        body: said(7.5, { place: { ...kiln, overtureId: `uk-${one % 9}-${Math.floor(one / 9)}` } }),
      }),
    );
    await act(refreshMeals);
    const parse = jest.spyOn(JSON, "parse");
    const from = performance.now();
    const isHidden = isHiddenIn(aroundNow());
    const took = performance.now() - from;
    expect(isHidden("sam", "old-4-3")).toBe(true);
    expect(isHidden("sam", "old-4-11")).toBe(false);
    expect(parse.mock.calls.filter(([text]) => text.length > 100_000).length).toBeLessThan(10);
    // Far more than it takes, so that a busy computer passes too.
    expect(took).toBeLessThan(200);
  });

  it("asks whether a visit of yours to the other entry is the same one", async () => {
    theirs = [meal()];
    log({ place: old });
    await open("/meal/sam/one");
    expect(await screen.findByText("Say if it was the same visit to find out.")).toBeOnTheScreen();
    saysNothing();
  });
});
