import type { PlaceInfo } from "../src/places";
import type { PlaceRow } from "../src/squares";
import { squareAt, squaresAround } from "../src/squares";

const here = { longitude: -2.2374, latitude: 53.4809 };
/** One thousandth of a degree north is about 111 metres. */
const north = (thousandths: number) => ({ ...here, latitude: here.latitude + thousandths / 1000 });

let made = 0;
const row = (name: string, at = here, confidence = 0.9, address = "1 Example St"): PlaceRow => [
  `made-up-${++made}`,
  name,
  "Coffee",
  address,
  at.longitude,
  at.latitude,
  confidence,
];

// The server, made up: what is current, what each square holds, and whether there is signal.
let version = "v1";
let online = true;
let squares: Record<string, PlaceRow[]> = {};
const asked: string[] = [];
const servers = new Set<string>();
let answer: (path: string) => unknown;

/** A fresh copy of the module, as after installing the app. */
let phone: typeof import("../src/uk-places");

beforeEach(() => {
  version = "v1";
  online = true;
  squares = {};
  asked.length = 0;
  answer = (path) =>
    path === "current" ? { version } : { places: squares[path.split("/")[1]!] ?? [] };
  jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const [server, path] = String(url).split("/places/") as [string, string];
    servers.add(server);
    asked.push(path);
    if (!online) throw new Error("no signal");
    return { ok: true, json: async () => answer(path) } as Response;
  });
  jest.isolateModules(() => {
    phone = require("../src/uk-places");
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const fill = (...places: PlaceRow[]) => {
  for (const place of places) {
    const name = squareAt({ longitude: place[4], latitude: place[5] });
    (squares[name] ??= []).push(place);
  }
};
const names = (text: string, near = here) =>
  phone.searchUkPlaces(text, near).map(({ name }) => name);

it("matches the standard web map's grid", () => {
  // Checked by hand against the published formula for zoom 13.
  expect(squareAt({ longitude: 0, latitude: 0 })).toBe("4096-4096");
  expect(squareAt({ longitude: -0.1278, latitude: 51.5074 })).toBe("4093-2724");
});

it("looks in the square you're in and the eight around it", () => {
  const around = squaresAround({ longitude: -0.1278, latitude: 51.5074 });
  expect(new Set(around).size).toBe(9);
  expect(around[0]).toBe("4093-2724");
  expect(around).toEqual(expect.arrayContaining(["4092-2723", "4094-2725"]));
});

it("finds a place just over the edge of the next square", async () => {
  const next = { ...here, longitude: here.longitude + 360 / 8192 };
  expect(squareAt(next)).not.toBe(squareAt(here));
  fill(row("Next door", next));
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 0, noSignal: false });
  expect(names("next")).toEqual(["Next door"]);
});

it("still searches without signal once an area is saved, and downloads it only once", async () => {
  fill(row("Test Café"));
  await phone.savePlacesAround(here);
  expect(asked).toHaveLength(10);
  online = false;
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 0, noSignal: false });
  expect(asked).toHaveLength(10);
  expect(names("test cafe")).toEqual(["Test Café"]);
});

it("says what is missing when there has never been signal", async () => {
  online = false;
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 9, noSignal: true });
  expect(names("")).toEqual([]);
});

it("forgets the area used longest ago once it holds enough", async () => {
  const town = (index: number) => ({ longitude: -5 + index / 2, latitude: 52.5 });
  fill(...Array.from({ length: 12 }, (_, index) => row(`Town ${index}`, town(index))));
  for (let index = 0; index < 11; index++) await phone.savePlacesAround(town(index));
  // Using the first again makes the second the oldest.
  await phone.savePlacesAround(town(0));
  await phone.savePlacesAround(town(11));
  expect(names("", town(0))).toEqual(["Town 0"]);
  expect(names("", town(1))).toEqual([]);
  expect(names("", town(11))).toEqual(["Town 11"]);
});

it("tells a broken server from no signal", async () => {
  jest.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 500 } as Response);
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 9, noSignal: false });
});

it("picks up the squares that failed the next time", async () => {
  fill(row("Test Café"));
  const good = answer;
  answer = (path) => {
    if (path.endsWith(squareAt(here))) throw new Error("dropped");
    return good(path);
  };
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 1, noSignal: false });
  answer = good;
  asked.length = 0;
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 0, noSignal: false });
  expect(asked).toEqual([`v1/${squareAt(here)}`]);
  expect(names("test")).toEqual(["Test Café"]);
});

it("moves to newer places a day later, and keeps the old ones until then", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
  fill(row("Closed since"));
  await phone.savePlacesAround(here);
  expect(names("")).toEqual(["Closed since"]);

  version = "v2";
  squares = {};
  fill(row("Newly opened"));
  asked.length = 0;
  jest.setSystemTime(new Date("2026-12-24T11:59:00Z"));
  await phone.savePlacesAround(here);
  expect(asked).toEqual([]);
  expect(names("")).toEqual(["Closed since"]);

  jest.setSystemTime(new Date("2026-12-24T12:01:00Z"));
  online = false;
  await phone.savePlacesAround(here);
  expect(names("")).toEqual(["Closed since"]);

  online = true;
  await phone.savePlacesAround(here);
  expect(names("")).toEqual(["Newly opened"]);
});

it("asks again at the next search after a try that failed, and only then waits a day", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
  fill(row("Test Café"));
  await phone.savePlacesAround(here);
  jest.setSystemTime(new Date("2026-12-24T12:01:00Z"));
  asked.length = 0;
  const good = answer;

  online = false;
  await phone.savePlacesAround(here);
  expect(asked).toEqual(["current"]);

  online = true;
  jest.mocked(globalThis.fetch).mockImplementationOnce(async (url) => {
    asked.push(String(url).split("/places/")[1]!);
    return { ok: false, status: 500 } as Response;
  });
  await phone.savePlacesAround(here);
  expect(asked).toEqual(["current", "current"]);

  answer = () => ({ hello: "please sign in" });
  await phone.savePlacesAround(here);
  expect(asked).toEqual(["current", "current", "current"]);

  answer = good;
  await phone.savePlacesAround(here);
  expect(asked).toEqual(["current", "current", "current", "current"]);
  jest.setSystemTime(new Date("2026-12-25T12:00:00Z"));
  await phone.savePlacesAround(here);
  expect(asked).toHaveLength(4);
  expect(names("")).toEqual(["Test Café"]);
});

it("asks for the newest places at once after an update, and keeps the old ones until they come", async () => {
  const { DatabaseSync } = jest.requireActual("node:sqlite");
  const real = new DatabaseSync(":memory:");
  const sqlite = jest.requireMock<typeof import("expo-sqlite")>("expo-sqlite");
  jest.spyOn(sqlite, "openDatabaseSync").mockReturnValue({
    execSync: (sql: string) => real.exec(sql),
    runSync: (sql: string, values: string[] = []) => real.prepare(sql).run(...values),
    getAllSync: (sql: string, values: string[] = []) => real.prepare(sql).all(...values),
  } as never);
  const start = () =>
    jest.isolateModules(() => {
      phone = require("../src/uk-places");
    });
  start();
  fill(row("From before"));
  await phone.savePlacesAround(here);
  // As the version before left it.
  real.exec("PRAGMA user_version = 1");
  version = "v2";
  squares = {};
  fill(row("With links"));
  online = false;
  start();
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 0, noSignal: false });
  expect(names("")).toEqual(["From before"]);
  online = true;
  await phone.savePlacesAround(here);
  expect(names("")).toEqual(["With links"]);
  // Only once: from then on, once a day as before.
  asked.length = 0;
  start();
  await phone.savePlacesAround(here);
  expect(asked).toEqual([]);
});

it("asks once for a square that is already on its way, as when the map moves on", async () => {
  const next = { ...here, longitude: here.longitude + 360 / 8192 };
  fill(row("Test Café"), row("Next door", next));
  const both = await Promise.all([phone.savePlacesAround(here), phone.savePlacesAround(next)]);
  expect(both).toEqual([
    { missing: 0, noSignal: false },
    { missing: 0, noSignal: false },
  ]);
  // Which version is current, the nine squares around the first, and the three that only the second needs.
  expect(asked).toHaveLength(13);
  expect(new Set(asked).size).toBe(13);
  expect(names("test")).toEqual(["Test Café"]);
  expect(names("next", next)).toEqual(["Next door"]);
});

it("ignores an answer that isn't ours, such as a Wi-Fi sign-in page", async () => {
  fill(row("Test Café"));
  await phone.savePlacesAround(here);
  answer = () => ({ hello: "please sign in" });
  const away = { longitude: -0.1278, latitude: 51.5074 };
  expect(await phone.savePlacesAround(away)).toEqual({ missing: 9, noSignal: false });
  expect(names("test")).toEqual(["Test Café"]);
});

it("forgets the areas used longest ago, so the copy can't grow for ever", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
  fill(row("Test Café"));
  await phone.savePlacesAround(here);
  for (let town = 1; town <= 12; town++) {
    jest.advanceTimersByTime(60_000);
    await phone.savePlacesAround({ longitude: -2.2374 + town / 4, latitude: 52 });
  }
  expect(names("test")).toEqual([]);
});

describe("ranking", () => {
  const search = async (text: string, ...places: PlaceRow[]) => {
    fill(...places);
    await phone.savePlacesAround(here);
    return names(text);
  };

  it("puts a better name match first at the same distance", async () => {
    expect(
      await search("anchor", row("The Old Anchor"), row("Anchor Tap"), row("Anchor"), row("Bell")),
    ).toEqual(["Anchor", "Anchor Tap", "The Old Anchor"]);
  });

  it("puts the nearest branch of a chain first", async () => {
    const result = await search(
      "chain",
      row("Chain", north(9), 0.9, "Far St"),
      row("Chain", north(1), 0.9, "Near St"),
    );
    expect(result).toHaveLength(2);
    expect(phone.searchUkPlaces("chain", here)[0]).toMatchObject({ address: "Near St" });
    expect(phone.searchUkPlaces("chain", here)[0]!.metresAway).toBeCloseTo(111, 0);
  });

  it("puts a doubtful place below a certain one next door", async () => {
    expect(
      await search("", row("Awards company", here, 0.5), row("Real café", north(0.3), 0.98)),
    ).toEqual(["Real café", "Awards company"]);
  });

  it("suggests no doubtful place before anyone types, and finds it by its name", async () => {
    await search("", row("Doubtful", here, 0.4), row("Real café", north(5), 0.5));
    expect(names("")).toEqual(["Real café"]);
    expect(names("doubtful")).toEqual(["Doubtful"]);
    expect(phone.ukPlacesToSay(here, 40).map(({ name }) => name)).toEqual([
      "Doubtful",
      "Real café",
    ]);
    expect(phone.ukPlacesToSay(here, 1)).toHaveLength(1);
  });

  it("puts shown places first among names that fit equally well, however far", async () => {
    await search("chain", row("Chain", here, 0.4, "Near"), row("Chain", north(20), 0.5, "Far"));
    expect(phone.searchUkPlaces("chain", here).map(({ address }) => address)).toEqual([
      "Far",
      "Near",
    ]);
  });

  it("still puts a doubtful place with the exact name before a shown one that only has the word", async () => {
    expect(
      await search("anchor", row("Anchor", here, 0.4), row("The Old Anchor", here, 0.9)),
    ).toEqual(["Anchor", "The Old Anchor"]);
  });

  it("cuts the list only after shown places have come first", async () => {
    await search("chain", row("Chain", here, 0.4, "Near"), row("Chain", north(20), 0.5, "Far"));
    expect(phone.searchUkPlaces("chain", here, 1).map(({ address }) => address)).toEqual(["Far"]);
  });

  it("lists every place near a spot, or only the shown ones", async () => {
    await search("", row("Doubtful", here, 0.4), row("Real café", north(1), 0.5));
    const near = (onlyShown?: boolean) =>
      phone.ukPlacesNear(here, 300, onlyShown).map(({ name }) => name);
    expect(near()).toEqual(["Doubtful", "Real café"]);
    expect(near(true)).toEqual(["Real café"]);
  });

  it.each([
    ["cafe", "Le Café"],
    ["nandos", "Nando's"],
    ["Nando’s", "Nandos"],
    ["crown and anchor", "The Crown & Anchor"],
    ["the crown", "Crown"],
    ["anch crow", "Crown & Anchor"],
    ["mcdonalds", "Mc Donald's"],
  ])("finds %j as %j", async (text, name) => {
    expect(await search(text, row(name), row("Something else"))).toEqual([name]);
  });

  it("uses the address to tell two branches apart", async () => {
    await search("", row("Chain", here, 0.9, "1 High St"), row("Chain", here, 0.9, "2 Low Rd"));
    expect(phone.searchUkPlaces("chain low", here).map(({ address }) => address)).toEqual([
      "2 Low Rd",
    ]);
  });

  it("returns no more than it was asked for", async () => {
    await search("", ...Array.from({ length: 30 }, () => row("Test Café")));
    expect(phone.searchUkPlaces("", here)).toHaveLength(20);
    expect(phone.searchUkPlaces("", here, 5)).toHaveLength(5);
  });
});

it("asks at the address where nobody keeps a record of the area, in a build for people", async () => {
  servers.clear();
  const real = __DEV__;
  Object.assign(globalThis, { __DEV__: false });
  try {
    jest.isolateModules(() => {
      phone = require("../src/uk-places");
    });
  } finally {
    Object.assign(globalThis, { __DEV__: real });
  }
  await phone.savePlacesAround(here);
  expect([...servers]).toEqual(["https://tastediary.lucasggomees.workers.dev"]);
});

it("lets a group of equal matches keep its own spots among the others", async () => {
  fill(
    row("Anchor Mill Doubtful", here, 0.4),
    // It fits less well, by its address, and comes between them because it is near.
    row("Old Anchor", north(9), 0.9, "1 Mill St"),
    row("Old Anchor Mill", north(22), 0.6),
    row("The Anchor Mill Far", north(24), 0.4),
  );
  await phone.savePlacesAround(here);
  // Without the two groups: Doubtful, Old Anchor, and then the ones further away.
  expect(names("mill anchor")).toEqual([
    "Old Anchor Mill",
    "Old Anchor",
    "Anchor Mill Doubtful",
    "The Anchor Mill Far",
  ]);
});

describe("a place that replaced another entry", () => {
  const as = (id: string, [, ...rest]: PlaceRow) => [id, ...rest] as PlaceRow;
  const replacing = (one: PlaceRow, ...ids: string[]) =>
    [
      ...one.slice(0, 7),
      null,
      null,
      null,
      ids.map((id) => [id, here.longitude, here.latitude]),
    ] as unknown as PlaceRow;

  it("says which, and what makes no sense there is ignored", () => {
    const read = (end: unknown) =>
      phone.replacedIn([...row("Any"), null, null, null, end] as unknown as PlaceRow);
    expect(
      [undefined, null, "x", [], [["a", 1, 2]], [["a", 1, 2], 7, [8], ["b"]]].map(read),
    ).toEqual([[], [], [], [], ["a"], ["a", "b"]]);
    expect(phone.replacedIn(row("Short"))).toEqual([]);
  });

  it("is the only one to show while the next square is older and still has the other", async () => {
    const next = { ...here, longitude: here.longitude + 360 / 8192 };
    fill(as("old-id", row("Old name", next)), row("Next door", next));
    fill(replacing(as("new-id", row("New name")), "old-id"));
    await phone.savePlacesAround(here);
    expect(names("").sort()).toEqual(["New name", "Next door"]);
    expect(names("old name")).toEqual([]);
    expect(phone.ukPlacesNear(here, 10_000)).toHaveLength(2);
    const { rows, isAll } = await phone.allPlacesAround(here, 1000);
    expect([rows.map(([id]) => id).includes("old-id"), rows.length, isAll]).toEqual([
      false,
      2,
      true,
    ]);
  });

  it("stays when a file says that it replaced itself, or two say so of each other", async () => {
    fill(replacing(as("self", row("Self")), "self"));
    fill(replacing(as("a", row("One")), "b"), replacing(as("b", row("Two")), "a"));
    await phone.savePlacesAround(here);
    expect(names("").sort()).toEqual(["One", "Self", "Two"]);
  });

  it("tells each of its IDs the others, once its square is here", async () => {
    const ids = (overtureId?: string) => phone.idsOnPhone({ overtureId, position: here });
    expect([ids("old-id"), ids()]).toEqual([["old-id"], []]);
    fill(replacing(as("new-id", row("New name")), "old-id", "older-id"));
    await phone.savePlacesAround(here);
    expect(ids("old-id").sort()).toEqual(["new-id", "old-id", "older-id"]);
    expect(ids("new-id").sort()).toEqual(["new-id", "old-id", "older-id"]);
    expect(ids("other")).toEqual(["other"]);
    const theirs: PlaceInfo = { name: "Theirs", kind: "Coffee", position: here };
    expect(phone.withOtherIds({ ...theirs, overtureId: "old-id" }).replaces).toEqual([
      "new-id",
      "older-id",
    ]);
    // One that has none, or knows them already, is the same object.
    for (const one of [
      theirs,
      { ...theirs, overtureId: "other" },
      { ...theirs, overtureId: "new-id", replaces: ["old-id", "older-id"] },
    ])
      expect(phone.withOtherIds(one)).toBe(one);
  });

  /** Opens the app, with the squares that it had if it is given them, and gives those that it has. */
  function openApp(before?: unknown) {
    let has: unknown;
    jest.isolateModules(() => {
      const sqlite = require("expo-sqlite");
      const open = sqlite.openDatabaseSync;
      sqlite.openDatabaseSync = (name: string) => {
        if (name !== "uk-places.db") return open(name);
        has = before ?? open(name);
        return has;
      };
      phone = require("../src/uk-places");
      sqlite.openDatabaseSync = open;
    });
    return has;
  }
  const bigSquares = () => {
    for (const [index, across] of [-1, 0, 1].entries())
      for (const up of [-1, 0, 1]) {
        const at = {
          longitude: here.longitude + (across * 360) / 8192,
          latitude: here.latitude + up * 0.026,
        };
        fill(...Array.from({ length: 5000 }, (_, one) => row(`Café ${one}`, at)));
        // Only the squares in one column have a place that replaced others.
        if (index === 0) fill(replacing(as(`new-${up}`, row("New", at)), `old-${up}`));
      }
  };
  /** How many whole squares are read while something happens. */
  const reads = (act: () => void) => {
    const parse = jest.spyOn(JSON, "parse");
    act();
    const all = parse.mock.calls.filter(([text]) => text.length > 100_000).length;
    parse.mockRestore();
    return all;
  };

  it("knows the IDs of a hundred places at once, also after the app was closed", async () => {
    const squaresHere = openApp();
    bigSquares();
    await phone.savePlacesAround(here);
    const askAll = () => {
      for (let one = 0; one < 100; one += 1)
        phone.idsOnPhone({ overtureId: `made-up-${one}`, position: here });
      expect(phone.idsOnPhone({ overtureId: "old-1", position: here })).toEqual(["old-1", "new-1"]);
    };
    expect(reads(askAll)).toBe(0);
    openApp(squaresHere);
    expect(reads(askAll)).toBeLessThanOrEqual(3);
    const from = performance.now();
    askAll();
    // Far more than it takes, so that a busy computer passes too.
    expect(performance.now() - from).toBeLessThan(100);
  });

  it("forgets what a square said once a newer one is saved, and only then", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
    fill(replacing(as("new-id", row("New name")), "old-id"));
    await phone.savePlacesAround(here);
    const ids = () => phone.idsOnPhone({ overtureId: "old-id", position: here });
    expect(ids()).toEqual(["old-id", "new-id"]);
    const before = phone.arrivalsNow();

    version = "v2";
    squares = {};
    fill(as("new-id", row("New name")));
    jest.setSystemTime(new Date("2026-12-24T12:01:00Z"));
    const good = answer;
    answer = (path) => {
      if (path !== "current") throw new Error("dropped");
      return good(path);
    };
    await phone.savePlacesAround(here);
    // Nothing came, so no screen has to look again.
    expect([phone.arrivalsNow(), ids()]).toEqual([before, ["old-id", "new-id"]]);
    answer = good;
    await phone.savePlacesAround(here);
    expect([phone.arrivalsNow(), ids()]).toEqual([before + 1, ["old-id"]]);
  });

  it("gives its row for the old ID, unless that still has a row", async () => {
    fill(replacing(as("new-id", row("New name")), "old-id"));
    await phone.savePlacesAround(here);
    const find = (overtureId: string) => phone.rowOnPhone({ overtureId, position: here })?.[1];
    expect([find("old-id"), find("new-id"), find("New name")]).toEqual([
      "New name",
      "New name",
      undefined,
    ]);
    const next = { ...here, longitude: here.longitude + 360 / 8192 };
    fill(as("old-id", row("Old name", next)));
    await phone.savePlacesAround({ ...here, longitude: here.longitude + 360 / 4096 });
    version = "v2";
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 48 * 60 * 60 * 1000);
    await phone.savePlacesAround(here);
    expect(find("old-id")).toBe("Old name");
  });
});
