import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { db } from "../src/db";
import { visitsWith } from "../src/people";
import { deleteVisit, peopleIn, type Place, reloadPlaces, saveVisit } from "../src/places";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const visited = (name: string, visitedOn: string, people: string[]) =>
  saveVisit({ place: { name, kind: "Coffee" }, score: 7, visitedOn, people });
const idOf = (sql: string) => db.getAllSync<{ id: string }>(sql)[0]!.id;

beforeEach(() => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
});

afterEach(() => jest.restoreAllMocks());

describe("someone's page", () => {
  it("has every visit with them, however their name is written", async () => {
    visited("Corner Cup", "2026-03-02", ["Sam"]);
    visited("Noodle Arch", "2026-02-01", [" sam ", "Priya"]);
    visited("Pasta Corner", "2026-01-05", ["Samantha"]);
    await open("/with?name=Sam");
    expect(await screen.findByRole("header", { name: "Sam" })).toBeOnTheScreen();
    expect(screen.getByText("2 visits together")).toBeOnTheScreen();
    expect(screen.getByText("Corner Cup")).toBeOnTheScreen();
    expect(screen.getByText("Noodle Arch")).toBeOnTheScreen();
    expect(screen.queryByText("Pasta Corner")).toBeNull();
  });

  it("counts a visit once when it has the same name twice", () => {
    const visit = {
      id: "visit",
      visitedOn: "2026-03-02",
      score: 7,
      dishes: [],
      dishRatings: [],
      people: ["Sam", "sam"],
      noteShared: false,
      photos: [],
      lists: [],
    };
    const place: Place = {
      id: "place",
      name: "Corner Cup",
      kind: "Coffee",
      sharesName: false,
      score: 7,
      visits: [visit],
    };
    expect(visitsWith([{ visit, place }], "Sam")).toHaveLength(1);
    expect(peopleIn([place])).toEqual([{ name: "Sam", visits: 1 }]);
  });

  it("says so when there are no visits left", async () => {
    visited("Corner Cup", "2026-03-02", ["Sam"]);
    await open("/with?name=Sam");
    expect(await screen.findByText("1 visit together")).toBeOnTheScreen();
    await act(async () => deleteVisit(idOf("SELECT id FROM visits")));
    expect(await screen.findByText("No visits with Sam in your diary.")).toBeOnTheScreen();
    await press("Back");
    expect(screen).toHavePathname("/");
  });

  it("opens the place of a visit", async () => {
    visited("Corner Cup", "2026-03-02", ["Sam"]);
    await open("/with?name=Sam");
    await fireEvent.press(await screen.findByText("Corner Cup"));
    expect(screen).toHavePathname(`/place/${idOf("SELECT id FROM places")}`);
  });
});
