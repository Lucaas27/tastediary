import {
  type Answer,
  bestOrder,
  declineBest,
  dishIdeas,
  mayHave,
  moveBest,
  placedWords,
  rankWords,
  startBest,
  startedIn,
  stopBest,
} from "../src/best-dishes";
import { answerBest, closeSaved, readSaved, refuseBest, showSaved } from "../src/after-saving";
import { highestFor, together } from "../src/best-with";
import { db } from "../src/db";
import {
  changeVisit,
  deleteVisit,
  type NewVisit,
  readEntries,
  reloadPlaces,
  saveVisit,
} from "../src/places";
import { insertRecord, isVisit, readRecords } from "../src/records";
import { landsAt } from "../src/ui/movable-rows";

// Jest gives no ID otherwise.
jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

let day = 0;
/** Saves a visit, each a day after the last, and shows the card. */
function had(name: string, dishes: string | string[], more: Partial<NewVisit> = {}) {
  const visitedOn = new Date(Date.UTC(2026, 0, (day += 1))).toISOString().slice(0, 10);
  const before = new Set(readEntries().map(({ visit }) => visit.id));
  saveVisit({
    place: { name, kind: "Restaurant", overtureId: name },
    score: 7,
    visitedOn,
    dishes: [dishes].flat(),
    ...more,
  });
  const { id } = readEntries().find(({ visit }) => !before.has(visit.id))!.visit;
  showSaved(id);
  return id;
}
const card = () => readSaved()?.best;
/** What another phone gets of this diary, or this one after it was put on again. */
function reinstall() {
  const { visits } = JSON.parse(JSON.stringify(readRecords())) as ReturnType<typeof readRecords>;
  db.execSync("DELETE FROM visits; DELETE FROM settings;");
  for (const { placeId: at, ...visit } of visits) {
    expect(isVisit({ ...visit, placeId: at })).toBe(true);
    insertRecord(visit, at, 1, "{}");
  }
  reloadPlaces();
}
const answer = (one: Answer) => answerBest(one);
const order = (group = "ramen") => bestOrder(readEntries(), group).map(({ place }) => place.name);
const placeId = (name: string) => readEntries().find(({ place }) => place.name === name)!.place.id;
/** Three places with a ramen, in this order. */
function three() {
  had("One", "Ramen", { score: 9 });
  had("Two", "Miso ramen", { score: 8 });
  had("Three", "Shio ramen", { score: 7 });
  startBest("ramen");
  closeSaved();
}

beforeEach(() => {
  closeSaved();
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places; DELETE FROM settings;");
  db.execSync("DELETE FROM unsent;");
  reloadPlaces();
  day = 0;
});

describe("the offer", () => {
  it("comes at the third place, and not before", () => {
    had("One", "Ramen");
    expect(card()).toBeUndefined();
    had("Two", "Miso ramen");
    expect(card()).toBeUndefined();
    had("Three", ["Gyoza", "Shio ramen"]);
    expect(card()).toMatchObject({
      step: "offer",
      group: "ramen",
      words: "That’s your third ramen",
      about: "Want to find your best one? Each time you have ramen, we’ll ask which was better.",
    });
  });

  it("counts places, not times, and says so", () => {
    had("One", "Latte");
    had("One", "Latte");
    had("One", "Flat white");
    had("Two", "Coffee");
    expect(card()).toBeUndefined();
    had("Three", "Cappuccino");
    expect(card()?.words).toBe("You’ve had coffee at 3 places");
  });

  it("waits for another new place when it was only closed", () => {
    had("One", "Ramen");
    had("Two", "Ramen");
    had("Three", "Ramen");
    closeSaved();
    had("Three", "Ramen");
    expect(card()).toBeUndefined();
    had("Four", "Ramen");
    expect(card()?.step).toBe("offer");
  });

  it("never comes again for that dish after No thanks, but does for another", () => {
    had("One", ["Ramen", "Gyoza"]);
    had("Two", ["Ramen", "Gyoza"]);
    had("Three", "Ramen");
    refuseBest();
    had("Four", "Miso ramen");
    expect(card()).toBeUndefined();
    had("Five", ["Ramen", "Gyoza"]);
    expect(card()).toMatchObject({ step: "offer", group: "gyoza" });
  });

  it("still stands after signing in on another phone", () => {
    had("One", "Ramen");
    had("Two", "Ramen");
    const id = had("Three", "Ramen");
    declineBest("ramen", id);
    reinstall();
    had("Four", "Ramen");
    expect(card()).toBeUndefined();
  });

  it("isn't made for water, or beside a narrower one that was started", () => {
    for (const name of ["One", "Two", "Three"]) had(name, "Tap water");
    expect(card()).toBeUndefined();
    startBest("flat white");
    for (const name of ["Four", "Five", "Six"]) {
      had(name, "Flat white");
      expect(card()?.step).not.toBe("offer");
      closeSaved();
    }
  });
});

describe("the question", () => {
  it("starts from your own ratings, then scores", () => {
    had("One", "Ramen", { score: 9 });
    had("Two", "Ramen", { score: 6, dishRatings: [{ dish: "Ramen", rating: "loved" }] });
    had("Three", "Ramen", { score: 10, dishRatings: [{ dish: "Ramen", rating: "not-again" }] });
    startBest("ramen");
    expect(order()).toEqual(["Two", "One", "Three"]);
  });

  it("asks against the best first, and one win is enough", () => {
    three();
    had("Four", "Black garlic ramen", { score: 2 });
    expect(card()).toMatchObject({
      words: "Which ramen was better?",
      about: "Tap the one you liked more",
      asking: { mine: { dish: "Black garlic ramen" }, others: [{ dish: "Ramen" }, {}, {}] },
    });
    answer("mine");
    expect(card()).toMatchObject({
      step: "done",
      words: "Your new best ramen",
      about: "Four beat One",
      count: 4,
    });
    expect(order()).toEqual(["Four", "One", "Two", "Three"]);
  });

  it.each<[Answer[], number, string, string]>([
    [["other", "mine"], 2, "Your third best of 4", "Four beat Three"],
    [["other", "other"], 3, "Your fourth best of 4", "Three beat Four"],
    [["other", "same"], 3, "Your fourth best of 4", "Just behind Three"],
    [["same"], 1, "Your second best of 4", "Just behind One"],
  ])("puts it where %j says, in two questions at most", (answers, index, words, about) => {
    three();
    had("Four", "Ramen", { score: 1 });
    for (const one of answers) {
      expect(card()?.step).toBe("ask");
      answer(one);
    }
    expect(card()).toMatchObject({ step: "done", words, about });
    expect(order()[index]).toBe("Four");
  });

  it("never asks a third, however many there are", () => {
    three();
    for (let count = 4; count < 14; count += 1) {
      had(`Place ${count}`, "Ramen");
      answer("other");
      if (card()?.step === "ask") answer("other");
      expect(card()?.step).toBe("done");
      expect(order()).toHaveLength(count);
    }
  });

  it("asks once for each place, not at every visit", () => {
    three();
    had("Four", "Ramen");
    answer("mine");
    had("Four", "Ramen");
    expect(card()).toBeUndefined();
    had("One", "Shio ramen");
    expect(card()).toBeUndefined();
    expect(order()).toEqual(["Four", "One", "Two", "Three"]);
  });

  it("isn't asked again when it was closed", () => {
    three();
    had("Four", "Ramen", { score: 8.5 });
    closeSaved();
    expect(order()).toEqual(["One", "Four", "Two", "Three"]);
    had("Four", "Ramen");
    expect(card()).toBeUndefined();
  });

  it("asks nothing while there is nothing to compare with", () => {
    startBest("ramen");
    had("One", "Ramen");
    expect(card()).toBeUndefined();
    had("Two", "Ramen");
    expect(card()?.step).toBe("ask");
  });

  it("is about one dish at a time", () => {
    had("One", ["Ramen", "Gyoza"]);
    startBest("ramen");
    startBest("gyoza");
    had("Two", ["Ramen", "Gyoza"]);
    const first = card();
    expect(first?.step).toBe("ask");
    answer("mine");
    closeSaved();
    // The other one waits for the next time there.
    had("Two", ["Ramen", "Gyoza"]);
    expect(card()?.step).toBe("ask");
    expect(card()).not.toMatchObject({
      asking: { group: first?.step === "ask" && first.asking.group },
    });
  });
});

describe("the order", () => {
  it("moves one, and changes no other visit for it", () => {
    three();
    db.execSync("DELETE FROM unsent");
    moveBest("ramen", placeId("Three"), 0);
    expect(order()).toEqual(["Three", "One", "Two"]);
    expect(db.getAllSync("SELECT * FROM unsent")).toHaveLength(1);
    moveBest("ramen", placeId("Three"), 1);
    expect(order()).toEqual(["One", "Three", "Two"]);
    // Between the same two for ever, until there is no room left between their numbers.
    for (let time = 0; time < 120; time += 1) {
      const [, middle] = order();
      moveBest("ramen", placeId(middle!), 2);
      expect(order()[2]).toBe(middle);
    }
  });

  it("goes to the account with the visits, and comes back", () => {
    three();
    moveBest("ramen", placeId("Three"), 0);
    reinstall();
    expect(order()).toEqual(["Three", "One", "Two"]);
    expect(startedIn(readEntries())).toContain("ramen");
  });

  it("stays when the visit that holds it goes, or is changed", () => {
    three();
    const [first] = readEntries().filter(({ place }) => place.name === "Three");
    had("Three", "Ramen");
    moveBest("ramen", placeId("Three"), 0);
    deleteVisit(first!.visit.id);
    expect(order()).toEqual(["Three", "One", "Two"]);
    const { visit } = readEntries().find((one) => one.place.name === "Three")!;
    changeVisit(visit.id, { ...visit, score: 1, removedPhotos: [], newPhotos: [] });
    expect(order()).toEqual(["Three", "One", "Two"]);
  });

  it("goes when it is stopped, and isn't offered again until you start it", () => {
    three();
    stopBest("ramen");
    expect(startedIn(readEntries())).toEqual([]);
    had("Four", "Ramen");
    expect(card()).toBeUndefined();
    startBest("ramen");
    expect(startedIn(readEntries())).toEqual(["ramen"]);
    expect(order()).toHaveLength(4);
  });

  it("isn't the place's score, which stays as it was", () => {
    three();
    moveBest("ramen", placeId("Three"), 0);
    expect(readEntries().find(({ place }) => place.name === "Three")?.place.score).toBe(7);
  });
});

it("has ideas from what you had, those at most places first", () => {
  had("One", ["Ramen", "Flat white"]);
  had("Two", ["Miso ramen", "Tap water"]);
  startBest("gyoza");
  const ideas = dishIdeas(readEntries());
  expect(ideas[0]).toEqual({ group: "ramen", name: "Ramen", count: 2 });
  expect(ideas.map(({ group }) => group)).toEqual(expect.arrayContaining(["coffee", "flat white"]));
  expect(ideas.map(({ name }) => name)).not.toContain("Tap water");
});

it("takes a place to try only if it says so itself", () => {
  const want = { name: "Test Yard", kind: "Restaurant" as const };
  expect(mayHave(want, "ramen")).toBe(false);
  expect(mayHave({ ...want, note: "For the ramen" }, "ramen")).toBe(true);
  expect(mayHave({ ...want, name: "Test Ramen Bar" }, "ramen")).toBe(true);
  expect(mayHave({ ...want, kind: "Coffee" }, "coffee")).toBe(true);
});

it("says where one came in words", () => {
  expect([0, 1, 2, 10, 20, 21].map(rankWords)).toEqual([
    "best",
    "second best",
    "third best",
    "11th best",
    "21st best",
    "22nd best",
  ]);
  expect([0, 1, 11].map(placedWords)).toEqual(["Best", "Second", "12th"]);
});

it("lands a held row where most of it is", () => {
  const rows = [60, 60, 100];
  expect(landsAt(rows, 0, 29)).toBe(0);
  expect(landsAt(rows, 0, 31)).toBe(1);
  expect(landsAt(rows, 0, 111)).toBe(2);
  expect(landsAt(rows, 0, 900)).toBe(2);
  expect(landsAt(rows, 2, -31)).toBe(1);
  expect(landsAt(rows, 2, -900)).toBe(0);
});

describe("everyone's orders as one", () => {
  const info = (name: string) => ({ name, kind: "Ramen" as never, overtureId: name });
  const tried = (name: string) => ({ place: { ...info(name), id: name } }) as never;

  it("puts two people's best before one's, and says who it is for", () => {
    const all = together(
      "me",
      [tried("Lantern"), tried("Kiln")],
      [
        { dish: "ramen", person: "ana", places: [info("Marlow"), info("Lantern")] },
        { dish: "ramen", person: "tom", places: [info("Lantern")] },
      ],
    );
    expect(all.map(({ place }) => place.name)).toEqual(["Lantern", "Marlow", "Kiln"]);
    expect(all.map(highestFor)).toEqual([
      { index: 0, people: ["me", "tom"] },
      { index: 0, people: ["ana"] },
      { index: 1, people: ["me"] },
    ]);
    expect(all.map(({ mine }) => mine !== undefined)).toEqual([true, false, true]);
  });
});
