import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";
import { db } from "../src/db";
import { oftenWith, visitsWith } from "../src/people";
import { deleteVisit, peopleIn, type Place, reloadPlaces, saveVisit } from "../src/places";
import { ThemeProvider } from "../src/theme";
import { spokenCheck } from "../src/ui/check-tag";
import { PeopleSheet } from "../src/ui/people-sheet";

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
    expect(visitsWith([{ visit, place }], ["Sam"])).toHaveLength(1);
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

describe("opening it from a name", () => {
  const search = async (text: string) => {
    await open("/search");
    await fireEvent.changeText(await screen.findByLabelText("Search your diary"), text);
  };
  const openPlace = async () => open(`/place/${idOf("SELECT id FROM places")}`);

  it("goes straight there from a visit with one person", async () => {
    visited("Corner Cup", "2026-03-02", ["Sam"]);
    await openPlace();
    await press("With Sam");
    expect(screen).toHavePathname("/with");
    expect(await screen.findByRole("header", { name: "Sam" })).toBeOnTheScreen();
  });

  it("asks which one when several people were there", async () => {
    visited("Corner Cup", "2026-03-02", ["Priya", "Alex"]);
    await openPlace();
    await press("With Priya and Alex");
    await press("Alex, 1 visit together");
    expect(await screen.findByRole("header", { name: "Alex" })).toBeOnTheScreen();
    expect(screen.queryByText("Who was there")).toBeNull();
  });

  it("works for a name with letters that addresses use", async () => {
    visited("Corner Cup", "2026-03-02", ["Zoë / Mum 50% 🍜"]);
    await openPlace();
    await press("With Zoë / Mum 50% 🍜");
    expect(await screen.findByRole("header", { name: "Zoë / Mum 50% 🍜" })).toBeOnTheScreen();
    expect(screen.getByText("1 visit together")).toBeOnTheScreen();
  });

  it.each(["Sam %41", "Kit 50%20", "100%"])(
    "isn't misled by a code in the name %j",
    async (name) => {
      visited("Corner Cup", "2026-03-02", [name]);
      await openPlace();
      await press(`With ${name}`);
      expect(await screen.findByRole("header", { name })).toBeOnTheScreen();
      expect(screen.getByText("1 visit together")).toBeOnTheScreen();
    },
  );

  it("goes there from the person you go out with most", async () => {
    for (const day of [1, 2, 3, 4, 5]) visited("Corner Cup", `2026-03-0${day}`, ["Sam"]);
    await open("/taste");
    await fireEvent.press(await screen.findByLabelText("Most often with Sam, 5 visits"));
    expect(screen).toHavePathname("/with");
  });

  it("finds people in the search, the ones you see most first", async () => {
    visited("Corner Cup", "2026-03-02", ["Samantha", "Priya"]);
    visited("Noodle Arch", "2026-03-01", ["Sam"]);
    visited("Pasta Corner", "2026-02-01", ["Sam"]);
    await search("sa");
    expect(await screen.findByRole("header", { name: "People" })).toBeOnTheScreen();
    const found = screen.getAllByRole("button", { name: /together$/ });
    expect(found.map((one) => one.props.accessibilityLabel)).toEqual([
      "Sam, 2 visits together",
      "Samantha, 1 visit together",
    ]);
    await fireEvent.press(found[0]!);
    expect(screen).toHavePathname("/with");
  });

  it("offers someone's page when a question is about one person", async () => {
    visited("Corner Cup", "2026-03-02", ["Sam"]);
    visited("Noodle Arch", "2026-03-01", ["Sam", "Priya"]);
    await search("When did I go out with Sam?");
    await fireEvent(screen.getByLabelText("Search your diary"), "submitEditing", {
      nativeEvent: { text: "When did I go out with Sam?" },
    });
    await press("Sam, 2 visits together");
    expect(screen).toHavePathname("/with");
  });

  it("offers it when their name is written in two ways", async () => {
    visited("Corner Cup", "2026-03-02", ["Sam"]);
    visited("Noodle Arch", "2026-03-01", ["sam"]);
    await search("When did I go out with Sam?");
    await fireEvent(screen.getByLabelText("Search your diary"), "submitEditing", {
      nativeEvent: { text: "When did I go out with Sam?" },
    });
    expect(await screen.findByLabelText("Sam, 2 visits together")).toBeOnTheScreen();
  });
});

describe("saying who was there", () => {
  const field = () => screen.getByLabelText("Find or add a name");
  const type = async (text: string) => fireEvent.changeText(field(), text);
  /** Twelve people, each on as many visits as their number. */
  const twelve = () => {
    for (let visit = 1; visit <= 12; visit++) {
      const there = Array.from({ length: 13 - visit }, (_, index) => `Person ${index + visit}`);
      visited("Corner Cup", `2026-01-${String(visit).padStart(2, "0")}`, there);
    }
  };
  const openSheet = async () => {
    await openForm();
    await press("With, Add people");
  };
  const openForm = async () => {
    await open(`/place/${idOf("SELECT id FROM places")}`);
    await press("Log a visit");
    await press("8");
  };

  it("offers the ten most often with you, without those already picked", () => {
    const people = Array.from({ length: 12 }, (_, index) => ({
      name: `Person ${index + 1}`,
      visits: index + 1,
    }));
    expect(oftenWith(people, ["person 12"]).map(({ name }) => name)).toEqual(
      [11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((number) => `Person ${number}`),
    );
  });

  it("finds anyone by typing, and adds them with a tap", async () => {
    twelve();
    await openSheet();
    expect(screen.getByRole("button", { name: "Person 12" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Person 1" })).toBeNull();
    await type("person 1");
    await press("Person 1, 1 visit together");
    expect(screen.getByRole("button", { name: "Remove Person 1" })).toBeOnTheScreen();
    expect(field().props.value).toBe("");
  });

  it("offers the most recent first among people you see as often", () => {
    const people = ["Kit", "Alex", "Sam"].map((name) => ({ name, visits: name === "Sam" ? 2 : 1 }));
    expect(oftenWith(people, []).map(({ name }) => name)).toEqual(["Sam", "Kit", "Alex"]);
  });

  it("shows the exact name first, however many others have those letters", async () => {
    visited("Corner Cup", "2026-01-01", ["Al"]);
    for (const day of [2, 3]) {
      const others = ["Alex", "Alice", "Alan", "Alba", "Albert", "Alfie"];
      visited("Corner Cup", `2026-01-0${day}`, others);
    }
    await openSheet();
    await type("al");
    const found = screen.getAllByRole("button", { name: /^Al/ });
    expect(found[0]!.props.accessibilityLabel).toBe("Al, 1 visit together");
    expect(found).toHaveLength(6);
  });

  it("says aloud who was added", async () => {
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    visited("Corner Cup", "2026-03-02", ["Sam"]);
    await openSheet();
    await press("Sam");
    expect(say).toHaveBeenCalledWith("Added Sam");
  });

  it("adds a new name, and takes one away", async () => {
    visited("Corner Cup", "2026-03-02", ["Sam"]);
    await openSheet();
    await type("Kit");
    await press("Add “Kit”");
    await press("Remove Kit");
    expect(screen.queryByRole("button", { name: "Remove Kit" })).toBeNull();
    // Not for a name that is already there, however it's written.
    await type("SAM");
    expect(screen.queryByRole("button", { name: /^Add “/ })).toBeNull();
  });

  it("adds what was typed when it closes, as the diary writes it", async () => {
    visited("Corner Cup", "2026-03-02", ["Alex"]);
    await openSheet();
    await type(" alex ");
    // The dimmed space outside the sheet, which screen readers can't reach.
    await fireEvent.press(
      screen.getAllByLabelText("Close", { includeHiddenElements: true }).at(-1)!,
    );
    expect(await screen.findByRole("button", { name: "With, Alex" })).toBeOnTheScreen();
  });

  it("marks a name that was only heard", async () => {
    function Heard() {
      const [people, setPeople] = useState(["Sam"]);
      return (
        <ThemeProvider>
          <PeopleSheet
            people={people}
            toCheck={["Sam"]}
            onPeople={setPeople}
            onClose={() => undefined}
          />
        </ThemeProvider>
      );
    }
    await renderRouter({ index: Heard }, { initialUrl: "/" });
    expect(screen.getByRole("button", { name: `Remove Sam, ${spokenCheck}` })).toBeOnTheScreen();
  });
});
