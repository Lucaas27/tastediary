import { act, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { knownScore } from "../src/known-scores";
import { refreshListContent, refreshLists } from "../src/lists";
import { reloadPlaces, saveWant } from "../src/places";
import { refreshSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";

const done = () => new Response(null, { status: 204 });
const cafe = {
  name: "Sample Coffee",
  kind: "Coffee" as const,
  overtureId: "real",
  position: { latitude: 53.48, longitude: -2.24 },
};
const person = (id: string, name: string) => ({ id, name, code: null, photo: null, joined: true });
const reviewed = (personId: string, id: string, score: number, place: object = cafe) => ({
  personId,
  id,
  kind: "visit",
  addedAt: 1,
  body: { place, score, visitedOn: "2026-03-01", dishes: [], photos: [] },
  comments: [],
  reactions: [],
});
let people: object[];
let averages: object[];
let entries: object[];
let asked: { path: string; body: unknown }[];

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  people = [];
  averages = [];
  entries = [];
  asked = [];
  const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
  const list = {
    id: "us",
    name: "Us",
    audience: "people",
    ownerId: "alex",
    news: 0,
    people: [person("alex", "Alex"), person("sam", "Sam")],
  };
  const answers: Record<string, () => Response> = {
    "POST /sign-in/code": () => Response.json({ code: "one-time" }),
    "POST /sign-in": () => Response.json({ key: "secret-key", profile }),
    "GET /me": () => Response.json(profile),
    "POST /sign-out": done,
    "GET /lists": () => Response.json({ lists: [list], invitations: [] }),
    "GET /lists/us/entries": () => Response.json({ entries, more: false, asOf: 1 }),
    "GET /sharing": () =>
      Response.json({ people, requests: [], asked: [], links: 0, hidden: [], linked: [] }),
    "POST /sharing/scores": () => Response.json({ people: averages }),
  };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    asked.push({ path, body: options?.body && JSON.parse(String(options.body)) });
    const answer = answers[`${options?.method ?? "GET"} ${path}`];
    if (!answer) throw new Error("no signal");
    return answer();
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const openWant = async () => {
  await act(async () => {
    await signIn("apple");
    await Promise.all([refreshLists(), refreshSharing()]);
    await refreshListContent("us");
  });
  await act(async () => void saveWant(cafe));
  const [want] = db.getAllSync<{ id: string }>("SELECT place_id AS id FROM wants");
  await renderRouter("./src/app", { initialUrl: `/place/${want!.id}` });
  await screen.findByText("On your want to try list");
};
const questions = () => asked.filter(({ path }) => path === "/sharing/scores");

it("shows one score from the people you share with, once each", async () => {
  people = [{ ...person("ana", "Ana Reed"), names: ["Ana"] }];
  averages = [{ id: "ana", places: [{ overtureId: "real", score: 9 }] }];
  entries = [
    reviewed("sam", "1", 8),
    reviewed("sam", "2", 9),
    reviewed("alex", "3", 1),
    reviewed("sam", "4", 2, { ...cafe, overtureId: "another" }),
  ];
  await openWant();
  expect(
    await screen.findByLabelText("Ana gave it 9 and Sam 8.5. From scores and lists you share"),
  ).toBeOnTheScreen();
  // Only the town is sent, and not again within the hour.
  expect(questions()).toHaveLength(1);
  expect(Object.keys(questions()[0]!.body as object).sort()).toEqual([
    "km",
    "latitude",
    "longitude",
  ]);
  expect(questions()[0]!.body).not.toMatchObject(cafe.position);
  await screen.unmount();
  const [want] = db.getAllSync<{ id: string }>("SELECT place_id AS id FROM wants");
  await renderRouter("./src/app", { initialUrl: `/place/${want!.id}` });
  expect(await screen.findByText("Ana gave it 9 and Sam 8.5")).toBeOnTheScreen();
  expect(questions()).toHaveLength(1);
});

it("has no row, and asks nothing, when nobody you share with has been", async () => {
  await openWant();
  await waitFor(() => expect(screen.queryByText(/gave it/)).toBeNull());
  expect(questions()).toEqual([]);
  expect(asked.filter(({ path }) => path.startsWith("/public"))).toEqual([]);
});

it("names up to three people, and counts more", () => {
  const from = (name: string, score: number) => ({ name, score, isFromList: true });
  expect(knownScore([])).toBeUndefined();
  expect(knownScore([from("Sam", 8.5), from("Ana", 9)])).toEqual({
    score: 8.8,
    words: "Ana gave it 9 and Sam 8.5",
    about: "In lists you share",
  });
  expect(knownScore([from("Ana", 9), from("Bo", 8), from("Kit", 7)])?.words).toBe(
    "Ana gave it 9, Bo 8 and Kit 7",
  );
  expect(knownScore(["A", "B", "C", "D"].map((name) => from(name, 8.4)))).toEqual({
    score: 8.4,
    words: "People you know gave it 8.4",
    about: "Average of 4 people you share scores or a list with",
  });
});
