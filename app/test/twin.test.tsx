import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { closeSaved, readSaved, refuseBest, showSaved } from "../src/after-saving";
import { db } from "../src/db";
import { refreshMeals } from "../src/meals";
import { type Place, readEntries, reloadPlaces, saveVisit, saveWant } from "../src/places";
import { readTableScores, refreshSharing, refreshTableScores, type Sharer } from "../src/sharing";
import { signOutAndClear } from "../src/sync";
import { atTable, findTwin } from "../src/twin";

const day = 24 * 60 * 60 * 1000;
const manchester = { latitude: 53.48, longitude: -2.24 };
const both = { meals: { mine: true, theirs: true }, agreement: "key" };
const sharer = (id: string, name: string, more: object = both) => ({
  id,
  name,
  code: null,
  photo: null,
  names: [name],
  ...more,
});
const scored = (scores: Record<string, number>) =>
  Object.entries(scores).map(([overtureId, score]) => ({ overtureId, score }));

describe("who it is", () => {
  const place = (overtureId: string | undefined, score: number) =>
    ({ id: overtureId ?? "by hand", overtureId, score }) as Place;
  /** So many places, all with 8. */
  const mine = (count: number) => Array.from({ length: count }, (_, at) => place(`p${at}`, 8));
  const theirs = (...scores: number[]) =>
    scored(Object.fromEntries(scores.map((score, at) => [`p${at}`, score])));
  const find = (
    places: Place[],
    people: Record<string, ReturnType<typeof scored>>,
    isHidden: (who: string, where: string) => boolean = () => false,
    more?: object,
  ) => {
    const sharers = Object.keys(people).map((id) => sharer(id, id, more)) as Sharer[];
    const table = {
      at: Date.now(),
      people: Object.entries(people).map(([id, all]) => ({ id, places: all })),
    };
    const { twin, maybe } = findTwin(atTable(sharers, table, isHidden), places);
    return twin
      ? `${twin.person.id} ${twin.agreed}/${twin.shared}`
      : maybe && `${maybe.person.id}? ${maybe.left}`;
  };

  it("agrees within one point, from the scores as they show", () => {
    expect(find(mine(5), { ana: theirs(9, 7, 8, 8, 9.1) })).toBe("ana 4/5");
  });

  it("takes five places, and says how many more from three", () => {
    expect(find(mine(5), { ana: theirs(8, 8, 8, 8) })).toBe("ana? 1");
    expect(find(mine(5), { ana: theirs(8, 8, 8) })).toBe("ana? 2");
    expect(find(mine(5), { ana: theirs(8, 8) })).toBeUndefined();
  });

  it("is nobody who disagrees as often as not, however many places there are", () => {
    expect(find(mine(6), { ana: theirs(8, 8, 8, 1, 1, 1) })).toBeUndefined();
    expect(find(mine(4), { ana: theirs(8, 8, 1, 1) })).toBeUndefined();
  });

  it("is whoever agrees most often, and then on the most places", () => {
    const often = theirs(8, 8, 8, 8, 8);
    expect(find(mine(6), { ana: theirs(8, 8, 8, 8, 8, 1), bo: often })).toBe("bo 5/5");
    expect(find(mine(6), { ana: often, bo: theirs(8, 8, 8, 8, 8, 8) })).toBe("bo 6/6");
    expect(find(mine(6), { bo: often, ana: often })).toBe("ana 5/5");
  });

  it("is only someone at your table", () => {
    const scoresOnly = { meals: { mine: true, theirs: false }, agreement: null };
    expect(find(mine(5), { ana: theirs(8, 8, 8, 8, 8) }, undefined, scoresOnly)).toBeUndefined();
  });

  it("leaves out hidden scores, and places added by hand", () => {
    const all = { ana: theirs(8, 8, 8, 8, 8) };
    expect(find(mine(5), all, (who, where) => who === "ana" && where === "p0")).toBe("ana? 1");
    expect(find([...mine(4), place(undefined, 8)], all)).toBe("ana? 1");
  });
});

describe("in the app", () => {
  let answers: Record<string, () => Response>;
  let asked: { method: string; path: string; body: unknown }[];
  let people: object[];
  let table: { id: string; places: object[]; loved: object[] }[];
  let meals: object[];

  const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
  const been = (overtureId: string, score: number) =>
    saveVisit({
      place: { name: `At ${overtureId}`, kind: "Coffee", overtureId, position: manchester },
      score,
      visitedOn: "2026-05-01",
    });
  const loved = (overtureId: string, more: object = {}) => ({
    overtureId,
    name: `At ${overtureId}`,
    kind: "Restaurant",
    address: "1 Made-up Street",
    position: manchester,
    ...more,
  });
  const signedIn = () =>
    act(async () => {
      await signIn("apple");
      await refreshSharing();
      await refreshTableScores();
    });
  const kept = () =>
    JSON.stringify(db.getAllSync("SELECT * FROM answers WHERE path = '/sharing/table-scores'"));

  beforeEach(() => {
    db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
    reloadPlaces();
    asked = [];
    meals = [];
    people = [sharer("ana", "Ana"), sharer("tom", "Tom")];
    table = [
      {
        id: "ana",
        places: scored({ a: 8, b: 8, c: 8, d: 8, e: 5, new: 9.8, wanted: 9, dull: 6 }),
        loved: [loved("new"), loved("wanted"), loved("a"), loved("odd", { kind: "Spaceship" })],
      },
      { id: "tom", places: scored({ a: 1, b: 1, c: 1, d: 1, e: 1 }), loved: [] },
    ];
    const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
    answers = {
      "POST /sign-in/code": () => Response.json({ code: "one-time" }),
      "POST /sign-in": () => Response.json({ key: "secret-key", profile }),
      "GET /me": () => Response.json(profile),
      "POST /sign-out": () => new Response(null, { status: 204 }),
      "GET /lists": () => Response.json({ lists: [], invitations: [] }),
      "GET /sharing": () =>
        Response.json({ people, requests: [], asked: [], links: 0, hidden: [], linked: [] }),
      "GET /sharing/table-scores": () => Response.json({ people: table }),
      "GET /meals": () => Response.json({ meals, more: false, asOf: 1 }),
      "GET /meals/mine": () => Response.json({ meals: [], more: false, asOf: 1 }),
    };
    jest.spyOn(globalThis, "fetch").mockImplementation(async (address, options) => {
      const path = String(address).replace(/^https:\/\/[^/]+/, "");
      const method = options?.method ?? "GET";
      asked.push({ method, path, body: options?.body });
      const answer = answers[`${method} ${path}`];
      if (!answer) throw new Error("no signal");
      return answer();
    });
    jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
    for (const id of ["a", "b", "c", "d"]) been(id, 8.5);
    been("e", 8.5);
  });
  afterEach(async () => {
    await act(async () => closeSaved());
    await act(signOutAndClear);
    jest.restoreAllMocks();
  });

  it("shows in Taste, and opens their page with what they loved and where you differ", async () => {
    saveWant({ ...loved("wanted"), kind: "Restaurant" });
    await signedIn();
    await open("/taste");
    await fireEvent.press(
      await screen.findByRole("button", { name: "Ana, You agree on 4 of 5 places" }),
    );
    expect(await screen.findByText("Ana loved, and you haven’t been")).toBeOnTheScreen();
    expect(screen).toHavePathname("/with");
    const rows = screen
      .getAllByRole("button", { name: /Ana’s score/ })
      .map((one) => one.props.accessibilityLabel);
    // Neither one you have been to, nor one of a kind that this version doesn't know.
    expect(rows).toEqual([
      "At new, Restaurant, Manchester, Ana’s score, 9.8 out of 10",
      "At wanted, Restaurant, Manchester, Ana’s score, 9 out of 10",
      "At e, Coffee, Manchester, Your score, 8.5 out of 10, Ana’s score, 5 out of 10",
    ]);
    await fireEvent.press(screen.getByRole("button", { name: /^At wanted/ }));
    expect(
      await screen.findByLabelText("Your taste twin loved it. Ana’s average for this place"),
    ).toBeOnTheScreen();
  });

  it("opens a place you haven't saved, with why it is there", async () => {
    await signedIn();
    await open("/with?name=Ana&id=ana");
    await fireEvent.press(await screen.findByRole("button", { name: /^At new/ }));
    expect(await screen.findByText("Your taste twin Ana loved it")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Want to try At new" })).toBeOnTheScreen();
  });

  it("has nothing on the page of someone else", async () => {
    await signedIn();
    await open("/with?name=Tom&id=tom");
    expect(await screen.findByText(/^At your table/)).toBeOnTheScreen();
    expect(screen.queryByText("Your taste twin")).toBeNull();
  });

  it("says who it could be, and nothing when nobody is close", async () => {
    table[0]!.places = scored({ a: 8, b: 8, c: 8, d: 8 });
    await signedIn();
    await open("/taste");
    expect(
      await screen.findByRole("button", {
        name: "Could it be Ana? 1 more place you’ve both scored will tell",
      }),
    ).toBeOnTheScreen();
    table[0]!.places = [];
    await act(async () => void (await refreshTableScores()));
    await waitFor(() => expect(screen.queryByText("Your taste twin")).toBeNull());
  });

  it("tells the server neither whom nor which places it is for", async () => {
    await signedIn();
    await open("/taste");
    await fireEvent.press(await screen.findByRole("button", { name: /^Ana, You agree/ }));
    await screen.findByText("Ana loved, and you haven’t been");
    const questions = asked.filter(({ path }) => path.includes("table-scores"));
    expect(questions.length).toBeGreaterThan(0);
    for (const one of questions)
      expect(one).toEqual({ method: "GET", path: "/sharing/table-scores", body: undefined });
    expect(asked.map(({ path }) => path)).not.toContain("/sharing/scores");
    // The names of someone's best places are never saved.
    expect(kept()).toContain("new");
    expect(kept()).not.toContain("At new");
  });

  it("lets go of the scores after a week, and once someone leaves the table", async () => {
    await signedIn();
    expect(readTableScores().people).toHaveLength(2);
    people = [sharer("ana", "Ana", { meals: { mine: true, theirs: false }, agreement: null })];
    await act(refreshSharing);
    expect(readTableScores().people).toEqual([]);
    people = [sharer("ana", "Ana")];
    await act(async () => void (await refreshTableScores()));
    expect(readTableScores().people).toHaveLength(1);
    const later = Date.now() + 8 * day;
    jest.spyOn(Date, "now").mockReturnValue(later);
    expect(readTableScores().people).toEqual([]);
    answers = {};
    await act(async () => refreshSharing().catch(() => undefined));
    expect(kept()).not.toContain("dull");
  });

  it("isn't there with a server from before it", async () => {
    await act(async () => {
      await signIn("apple");
      await refreshSharing();
    });
    answers["GET /sharing/table-scores"] = () =>
      Response.json({ error: "not_found" }, { status: 404 });
    await open("/taste");
    expect(await screen.findByText("Your habits")).toBeOnTheScreen();
    expect(screen.queryByText("Your taste twin")).toBeNull();
  });

  describe("on the card after saving", () => {
    const save = async (overtureId: string, score: number) => {
      const id = been(overtureId, score);
      await open("/");
      await act(async () => showSaved(id));
    };

    it("says that you agree again, and on how many places", async () => {
      await signedIn();
      await save("new", 9);
      expect(await screen.findByText("You and Ana agree again")).toBeOnTheScreen();
      expect(screen.getByText("You gave 9, and Ana 9.8. That’s 5 of 6 places.")).toBeOnTheScreen();
    });

    it("says that you don't, whatever the score", async () => {
      await signedIn();
      await save("new", 3);
      expect(await screen.findByText("You and Ana don’t agree")).toBeOnTheScreen();
      expect(
        screen.getByText("You gave 3, and Ana 9.8. You still agree on 4 of 6 places."),
      ).toBeOnTheScreen();
    });

    it("has today's fact where your twin hasn't been, and for a place you go back to", async () => {
      await signedIn();
      await save("elsewhere", 7);
      expect(await screen.findByText("Visit 6 in your diary")).toBeOnTheScreen();
      await act(async () => closeSaved());
      await act(async () => showSaved(been("a", 7)));
      expect(await screen.findByText("Visit 7 in your diary")).toBeOnTheScreen();
    });

    it("lets a question about your best dish go first, and says one thing only", async () => {
      await signedIn();
      const ramen = (overtureId: string) => {
        const before = new Set(readEntries().map(({ visit }) => visit.id));
        saveVisit({
          place: { name: `At ${overtureId}`, kind: "Restaurant", overtureId, position: manchester },
          score: 9,
          visitedOn: "2026-05-02",
          dishes: ["Ramen"],
        });
        return readEntries().find(({ visit }) => !before.has(visit.id))!.visit.id;
      };
      ramen("one");
      ramen("two");
      const third = ramen("new");
      await open("/");
      await act(async () => showSaved(third));
      expect(await screen.findByText("That’s your third ramen")).toBeOnTheScreen();
      expect(readSaved()).toMatchObject({ best: { step: "offer" } });
      expect(readSaved()).not.toHaveProperty("theirs");
      expect(screen.queryByText(/Ana/)).toBeNull();
      // Once ramen is never asked about, the twin has its place back.
      await act(async () => refuseBest());
      await act(async () => showSaved(third));
      expect(await screen.findByText("You and Ana agree again")).toBeOnTheScreen();
      expect(readSaved()).not.toHaveProperty("best");
    });

    it("keeps quiet about a place where their score still waits for yours", async () => {
      const visit = {
        place: loved("new"),
        visitedOn: "2026-04-02",
        score: 9.8,
        dishes: [],
        photos: [],
      };
      meals = [
        {
          personId: "ana",
          id: "v1",
          agreement: "key",
          body: visit,
          guests: [],
          others: 0,
          parts: [],
        },
      ];
      await signedIn();
      await act(async () => void (await refreshMeals()));
      await save("new", 8);
      expect(await screen.findByText("Visit 6 in your diary")).toBeOnTheScreen();
      expect(screen.queryByText(/9\.8/)).toBeNull();
      // Without the tag, it would say so.
      meals = [];
      await act(async () => closeSaved());
      await act(async () => void (await refreshMeals()));
      await act(async () =>
        showSaved(readEntries().find(({ place }) => place.overtureId === "new")!.visit.id),
      );
      expect(await screen.findByText("You and Ana don’t agree")).toBeOnTheScreen();
    });
  });
});
