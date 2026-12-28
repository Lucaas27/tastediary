import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { db } from "../src/db";
import { type Entry, type Place, reloadPlaces, saveVisit, today, type Visit } from "../src/places";
import { countryAt } from "../src/countries";
import { layTable } from "../src/table";
import { firstPeriod, tasteOf, yearsOf } from "../src/taste";
import { drawUk, drawWorld, whereBeen } from "../src/towns-been";
import { cityAt } from "../src/towns";

const manchester = { longitude: -2.24, latitude: 53.48 };
const london = { longitude: -0.12, latitude: 51.5 };
const lisbon = { longitude: -9.14, latitude: 38.72 };
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const open = (initialUrl = "/taste") => renderRouter("./src/app", { initialUrl });

/** Entries as the diary has them, the latest first. */
function diary(...all: [name: string, visit: Partial<Visit>, place?: Partial<Place>][]): Entry[] {
  const places = new Map<string, Place>();
  const entries = all.map(([name, more, about]) => {
    const visit: Visit = {
      id: `${name} ${more.visitedOn}`,
      visitedOn: "2026-05-01",
      score: 7,
      dishes: [],
      dishRatings: [],
      people: [],
      noteShared: false,
      photos: [],
      lists: [],
      ...more,
    };
    const known = places.get(name);
    if (known) {
      known.visits.push(visit);
      return { visit, place: known };
    }
    const place: Place = {
      id: name,
      name,
      kind: "Coffee",
      sharesName: false,
      score: visit.score,
      visits: [visit],
      ...about,
    };
    places.set(name, place);
    return { visit, place };
  });
  return entries;
}

describe("what a diary says", () => {
  it("counts only the visits of the year, and what was new in it", () => {
    const entries = diary(
      ["Corner Cup", { visitedOn: "2026-03-02", score: 9, people: ["Sam"] }],
      ["Noodle Arch", { visitedOn: "2026-02-01", score: 8.5, people: ["sam", "Priya"] }],
      ["Corner Cup", { visitedOn: "2026-01-05", score: 8 }],
      ["Corner Cup", { visitedOn: "2025-12-30", score: 2, people: ["Mum", "Priya"] }],
    );
    const taste = tasteOf(entries, "2026");
    expect(taste).toMatchObject({ visits: 3, average: 8.5, newPlaces: 1 });
    expect(taste.mostVisited).toMatchObject({ place: { name: "Corner Cup" }, visits: 2 });
    expect(taste.mostWith).toEqual({ name: "Sam", visits: 2 });
    const all = tasteOf(entries, "all");
    expect(all).toMatchObject({ visits: 4, newPlaces: 2 });
    expect(yearsOf(entries)).toEqual(["2026", "2025"]);
    // Neither year has enough by itself.
    expect(firstPeriod(entries)).toBe("all");
  });

  it("knows the dishes still loved, by how often you had them", () => {
    const loved = (dish: string) => [{ dish, rating: "loved" as const }];
    const entries = diary(
      ["Arch", { visitedOn: "2026-04-01", dishes: ["Ramen", "ramen"] }],
      ["Arch", { visitedOn: "2026-03-01", dishes: ["Ramen"], dishRatings: loved("Ramen") }],
      [
        "Cup",
        {
          visitedOn: "2026-02-02",
          dishes: ["Mocha"],
          dishRatings: [{ dish: "Mocha", rating: "ok" }],
        },
      ],
      ["Cup", { visitedOn: "2026-02-01", dishes: ["Mocha"], dishRatings: loved("Mocha") }],
      ["Loaf", { dishes: ["Croissant"], dishRatings: loved("croissant"), photos: ["a.jpg"] }],
    );
    const dishes = tasteOf(entries, "2026").loved;
    expect(dishes.map(({ name, times, photo }) => [name, times, photo])).toEqual([
      ["ramen", 2, undefined],
      ["Croissant", 1, "a.jpg"],
    ]);
  });

  it("lays the table by visits, then score, each place with its best photo", () => {
    const entries = diary(
      ["Once", { visitedOn: "2026-04-01", score: 6 }],
      ["Often", { visitedOn: "2026-03-01", score: 9, photos: [] }],
      ["Often", { visitedOn: "2026-02-02", score: 5, photos: ["poor.jpg"] }],
      ["Often", { visitedOn: "2026-02-01", score: 8, photos: ["good.jpg", "more.jpg"] }],
      ["Better", { visitedOn: "2026-01-01", score: 7 }],
      ["Often", { visitedOn: "2025-01-01", score: 10, photos: ["before.jpg"] }],
    );
    const { table } = tasteOf(entries, "2026");
    expect(table.map(({ place, ...plate }) => [place.name, plate])).toEqual([
      ["Often", { visits: 3, last: "2026-03-01", photo: "good.jpg" }],
      ["Better", { visits: 1, last: "2026-01-01", photo: undefined }],
      ["Once", { visits: 1, last: "2026-04-01", photo: undefined }],
    ]);
  });
});

describe("the table", () => {
  it.each([
    ["one place", [4]],
    ["all the same", [1, 1, 1, 1, 1, 1, 1, 1]],
    ["one favourite", [40, 1, 1, 1, 1, 1, 1, 1]],
    ["many favourites", [9, 9, 9, 9, 9, 9, 9, 1]],
    ["a few", [4, 3, 2]],
  ])("has room for every plate with %s", (_, visits) => {
    for (const width of [280, 353, 400]) {
      const { plates, height } = layTable(
        visits.map((times) => ({ visits: times })),
        width,
      );
      expect(plates).toHaveLength(visits.length);
      expect(height).toBeLessThan(520);
      plates.forEach(({ x, y, radius }, index) => {
        // Big enough for a finger.
        expect(radius).toBeGreaterThanOrEqual(22);
        expect(x - radius).toBeGreaterThanOrEqual(-0.01);
        expect(x + radius).toBeLessThanOrEqual(width + 0.01);
        expect(y - radius).toBeGreaterThanOrEqual(-0.01);
        expect(y + radius).toBeLessThanOrEqual(height + 0.01);
        for (const other of plates.slice(index + 1)) {
          expect(Math.hypot(other.x - x, other.y - y)).toBeGreaterThan(other.radius + radius);
        }
      });
    }
  });
});

describe("towns", () => {
  const at = (name: string, position?: Place["position"], score = 7) =>
    diary([name, { score }, { position }])[0]!.place;

  it("says London for all of London", () => {
    expect(cityAt({ longitude: -0.136, latitude: 51.513 })?.name).toBe("London");
    expect(cityAt({ longitude: -2.231, latitude: 53.417 })?.name).toBe("Manchester");
    expect(cityAt({ longitude: -3.1, latitude: 54.45 })?.name).toBe("Ambleside");
  });

  it.each([
    ["United Kingdom", london],
    // On the beach, on a pier, and close to other countries.
    ["United Kingdom", { longitude: -0.137, latitude: 50.815 }],
    ["United Kingdom", { longitude: 0.72, latitude: 51.516 }],
    ["United Kingdom", { longitude: 1.313, latitude: 51.126 }],
    ["United Kingdom", { longitude: -6.34, latitude: 54.175 }],
    ["United Kingdom", { longitude: -1.145, latitude: 60.155 }],
    ["France", { longitude: 1.858, latitude: 50.951 }],
    ["Ireland", { longitude: -6.26, latitude: 53.35 }],
    ["Portugal", lisbon],
    ["Isle of Man", { longitude: -4.48, latitude: 54.15 }],
    ["San Marino", { longitude: 12.46, latitude: 43.94 }],
    ["Singapore", { longitude: 103.85, latitude: 1.285 }],
    ["United States", { longitude: -74.006, latitude: 40.713 }],
    ["New Zealand", { longitude: 174.763, latitude: -36.848 }],
    [undefined, { longitude: -30, latitude: 40 }],
  ])("knows %s", (name, position) => {
    expect(countryAt(position)?.name).toBe(name);
  });

  it("puts places in their towns and countries, the one with the most first", () => {
    const { towns, countries, unplaced } = whereBeen([
      at("Soho", london),
      at("Fine", manchester, 6),
      at("Best", manchester, 9),
      at("Abroad", lisbon),
      at("By hand"),
    ]);
    const named = (all: typeof towns) =>
      all.map(({ name, places }) => [name, places.map((place) => place.name)]);
    expect(named(towns)).toEqual([
      ["Manchester", ["Best", "Fine"]],
      ["London", ["Soho"]],
    ]);
    expect(named(countries)).toEqual([
      ["United Kingdom", ["Best", "Soho", "Fine"]],
      ["Portugal", ["Abroad"]],
    ]);
    expect(unplaced).toBe(1);
  });

  it("draws the whole UK, and joins towns too close to tell apart", () => {
    const width = 353;
    const { towns } = whereBeen([
      at("A", manchester),
      at("B", manchester),
      at("C", { longitude: -2.16, latitude: 53.41 }),
      at("D", { longitude: -2.978, latitude: 53.411 }),
      at("E", london),
      at("F", { longitude: -5.537, latitude: 50.118 }),
      at("G", { longitude: -1.145, latitude: 60.155 }),
    ]);
    const { circles, height, lit, land } = drawUk(towns, width);
    expect(circles.reduce((sum, { places }) => sum + places, 0)).toBe(7);
    expect(circles.length).toBeLessThan(towns.length);
    for (const { x, y, size } of circles) {
      expect(x - size / 2).toBeGreaterThanOrEqual(0);
      expect(x + size / 2).toBeLessThanOrEqual(width);
      expect(y - size / 2).toBeGreaterThanOrEqual(0);
      expect(y + size / 2).toBeLessThanOrEqual(height);
    }
    // However few towns there are, the rest of the country is still there.
    expect(drawUk([], width).land).toHaveLength(land.length + lit.length);
  });

  it("lights up a country, even one too small for a dot", () => {
    const dots = (places: Place[]) =>
      drawWorld(whereBeen(places).countries).lit.split("M").length - 1;
    expect(dots([])).toBe(0);
    expect(dots([at("A", { longitude: 103.85, latitude: 1.285 })])).toBe(1);
    expect(dots([at("A", { longitude: -74.006, latitude: 40.713 })])).toBeGreaterThan(50);
  });
});

describe("the page", () => {
  const year = today().slice(0, 4);
  const lastYear = String(Number(year) - 1);
  const cup = {
    name: "Corner Cup",
    kind: "Coffee" as const,
    overtureId: "cup",
    position: manchester,
  };
  const arch = { name: "Arch", kind: "Restaurant" as const, overtureId: "arch", position: london };

  beforeEach(() => {
    db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
    reloadPlaces();
  });

  it("asks for five visits before it says anything", async () => {
    const twoMore = () =>
      act(() => {
        saveVisit({ place: cup, score: 8 });
        saveVisit({ place: cup, score: 8 });
      });
    await open();
    expect(await screen.findByText("Five visits to go")).toBeOnTheScreen();
    await twoMore();
    expect(await screen.findByText("Three more visits to go")).toBeOnTheScreen();
    expect(screen.getByText("2 visits so far")).toBeOnTheScreen();
    await twoMore();
    expect(await screen.findByText("One more visit to go")).toBeOnTheScreen();
    // The one on the page, and not the one in the menu.
    await fireEvent.press(screen.getAllByRole("button", { name: "Log a visit" })[0]!);
    expect(screen).toHavePathname("/log");
  });

  it("is in the menu, and shows this year or all time", async () => {
    for (let day = 1; day <= 5; day++) {
      saveVisit({
        place: cup,
        score: 8,
        visitedOn: `${lastYear}-08-0${day}`,
        dishes: ["Mocha"],
        dishRatings: [{ dish: "Mocha", rating: "loved" }],
        people: ["Sam"],
      });
    }
    saveVisit({ place: arch, score: 5, visitedOn: `${year}-01-01` });
    await open("/");
    await fireEvent.press(screen.getByRole("tab", { name: "Your taste" }));
    expect(screen).toHavePathname("/taste");
    // This year has too little to say yet.
    expect(await button(lastYear)).toBeSelected();
    expect(screen.getByText("You give 8 on average")).toBeOnTheScreen();
    expect(screen.getByLabelText("Visits, 5")).toBeOnTheScreen();
    expect(screen.getByLabelText("New places, 1")).toBeOnTheScreen();
    expect(screen.getByLabelText("Mocha at Corner Cup, 5 times")).toBeOnTheScreen();
    expect(screen.getByLabelText("You go back most to Corner Cup, 5 visits")).toBeOnTheScreen();
    expect(screen.getByLabelText("You go out most to Coffee places, 5 visits")).toBeOnTheScreen();
    expect(screen.getByLabelText("Most often with Sam, 5 visits")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: `Your ${lastYear} plates` })).toBeOnTheScreen();
    expect(screen.getByText("5 visits to 1 place.")).toBeOnTheScreen();
    expect(screen.getByText("1 town, 1 place")).toBeOnTheScreen();

    await press("All time");
    expect(screen.getByText("You give 7.5 on average")).toBeOnTheScreen();
    expect(screen.getByLabelText("Places, 2")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "Your plates" })).toBeOnTheScreen();
    expect(screen.getByText("2 towns, 2 places")).toBeOnTheScreen();
  });

  it("says how often you had a dish you love only from the second time", async () => {
    for (let day = 1; day <= 5; day++) {
      const dish = day === 1 ? "Ramen" : "Gyoza";
      saveVisit({
        place: arch,
        score: 8,
        visitedOn: `${lastYear}-08-0${day}`,
        dishes: [dish],
        dishRatings: [{ dish, rating: "loved" }],
      });
    }
    await open();
    expect(await screen.findByLabelText("Gyoza at Arch, 4 times")).toBeOnTheScreen();
    expect(screen.getByLabelText("Ramen at Arch")).toBeOnTheScreen();
    expect(screen.queryByText("Once")).toBeNull();
  });

  it("shows eight plates, the one you tap below them, and every place on its own page", async () => {
    for (let index = 0; index < 10; index++) {
      const place = { ...cup, name: `Cup ${index}`, overtureId: `cup-${index}` };
      saveVisit({ place, score: 7.5 - index / 2, visitedOn: `${lastYear}-08-01` });
      if (index === 3) saveVisit({ place, score: 7, visitedOn: `${lastYear}-08-02` });
    }
    await open();
    expect(
      await screen.findByText("11 visits to 10 places. Here are the 8 you went to most."),
    ).toBeOnTheScreen();
    expect(await button("Cup 3, 2 visits")).toBeSelected();
    expect(await button("Cup 7, 1 visit")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Cup 8, 1 visit" })).toBeNull();
    await press("Cup 0, 1 visit");
    expect(screen.getByLabelText(/^Cup 0, 1 visit, on 1 Aug/)).toBeOnTheScreen();
    await press("See all 10 places");
    expect(screen).toHavePathname("/table");
    expect(
      await screen.findByRole("header", { name: `Your places in ${lastYear}` }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText(/^Cup 9, 1 visit, on 1 Aug/));
    expect(screen.getByRole("header", { name: "Cup 9" })).toBeOnTheScreen();
  });

  it("opens a town and a country on the map, every time", async () => {
    const bar = { ...cup, name: "Bar", overtureId: undefined, position: lisbon };
    for (let day = 1; day <= 5; day++) {
      saveVisit({ place: arch, score: 6, visitedOn: `${lastYear}-03-0${day}` });
    }
    saveVisit({ place: bar, score: 9, visitedOn: `${lastYear}-03-09` });
    const start = () => screen.getByTestId("camera").props.initialViewState;
    await open();
    expect(await screen.findByText("1 town, 1 place")).toBeOnTheScreen();
    await press(/^London, Arch/);
    expect(await button("Map")).toBeSelected();
    expect(start().center).toEqual([london.longitude, london.latitude]);

    await fireEvent.press(screen.getByRole("tab", { name: "Your taste" }));
    await press("World");
    expect(screen.getByText("2 countries, 2 places")).toBeOnTheScreen();
    await press(/^Portugal, Bar/);
    expect(start().center).toEqual([lisbon.longitude, lisbon.latitude]);

    // Going there by yourself opens it as it always does.
    await press("List");
    await press("Map");
    expect(start().bounds).toBeDefined();
  });
});
