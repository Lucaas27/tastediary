import type * as Correct from "../src/correct-kinds";
import type * as Database from "../src/db";
import type * as Outbox from "../src/outbox";
import type * as Places from "../src/places";
import { type PlaceRow, squareAt } from "../src/squares";
import type * as Settings from "../src/settings";
import type * as UkPlaces from "../src/uk-places";

const here = { longitude: -2.2374, latitude: 53.4809 };
const row = (id: string, kind: string, exactKind?: string): PlaceRow => [
  id,
  `Test ${id}`,
  kind,
  "1 Example St",
  here.longitude,
  here.latitude,
  0.9,
  null,
  exactKind,
];
const sweets = row("sweets", "Bakery", "Sweets and desserts");
const juice = row("juice", "Coffee", "Drinks");
const placeAt = (id: string, kind: Places.Kind, more: object = {}) => ({
  name: `Test ${id}`,
  kind,
  overtureId: id,
  position: here,
  ...more,
});

let phone: typeof Correct &
  typeof Database &
  typeof Outbox &
  typeof Places &
  typeof Settings &
  typeof UkPlaces;
let files: PlaceRow[];
let isOnline: boolean;
beforeEach(() => {
  files = [];
  isOnline = true;
  jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (!isOnline) throw new Error("no signal");
    const path = String(url);
    const places = path.endsWith(`/${squareAt(here)}`) ? files : [];
    return Response.json(path.endsWith("/current") ? { version: "v1" } : { places });
  });
  jest.isolateModules(() => {
    phone = {
      ...require("../src/correct-kinds"),
      ...require("../src/outbox"),
      ...require("../src/places"),
      ...require("../src/settings"),
      ...require("../src/uk-places"),
      ...require("../src/db"),
    };
  });
});
afterEach(() => jest.restoreAllMocks());

const saved = () =>
  phone.db
    .getAllSync<{ name: string; kind: string }>("SELECT name, kind FROM places ORDER BY name")
    .map(({ name, kind }) => `${name}: ${kind}`);
const unsent = () =>
  phone.db.getAllSync<{ id: string; changed_at: number }>("SELECT id, changed_at FROM unsent");
const allSent = () => phone.db.runSync("DELETE FROM unsent");

it("corrects a place saved before the app knew its kind, once", () => {
  phone.saveVisit({ place: placeAt("sweets", "Bakery"), score: 8 });
  phone.saveVisit({ place: placeAt("sweets", "Bakery"), score: 7 });
  phone.saveWant(placeAt("juice", "Coffee"));
  allSent();
  expect(phone.correctKinds([sweets, juice, row("other", "Bakery", "Sweets and desserts")])).toBe(
    2,
  );
  expect(saved()).toEqual(["Test juice: Drinks", "Test sweets: Sweets and desserts"]);
  // One change waits for each visit and want, however often the file comes.
  const waiting = unsent();
  expect(waiting).toHaveLength(3);
  expect(phone.correctKinds([sweets, juice])).toBe(0);
  expect(unsent()).toEqual(waiting);
});

it("leaves alone what someone chose, and what it can't know", () => {
  phone.saveVisit({ place: placeAt("sweets", "Restaurant"), score: 8 });
  phone.saveVisit({ place: placeAt("picked", "Bakery", { isKindChosen: true }), score: 8 });
  phone.saveVisit({ place: { name: "Test hand", kind: "Bakery" }, score: 8 });
  phone.saveVisit({ place: placeAt("buns", "Bakery"), score: 8 });
  allSent();
  const rows = [
    sweets,
    row("picked", "Bakery", "Sweets and desserts"),
    row("hand", "Bakery", "Sweets and desserts"),
    row("buns", "Bakery"),
  ];
  expect(phone.correctKinds(rows)).toBe(0);
  expect(saved()).toEqual([
    "Test buns: Bakery",
    "Test hand: Bakery",
    "Test picked: Bakery",
    "Test sweets: Restaurant",
  ]);
  expect(unsent()).toEqual([]);
});

it("doesn't turn back one that the person sets to Bakery again", () => {
  phone.saveVisit({ place: placeAt("sweets", "Bakery"), score: 8 });
  phone.correctKinds([sweets]);
  const [{ id }] = phone.db.getAllSync<{ id: string }>("SELECT id FROM places") as [{ id: string }];
  phone.changeKind(id, "Bakery");
  allSent();
  expect(phone.correctKinds([sweets])).toBe(0);
  expect(saved()).toEqual(["Test sweets: Bakery"]);
});

it("corrects many without signal, and each waits for the account once", () => {
  const many = Array.from({ length: 300 }, (_, index) => `shop-${index}`);
  phone.db.withTransactionSync(() => {
    for (const id of many) {
      phone.db.runSync(
        "INSERT INTO places (id, name, kind, overture_id) VALUES (?1, ?1, 'Bakery', ?1)",
        [id],
      );
      phone.db.runSync(
        "INSERT INTO visits (id, place_id, visited_on, score) VALUES (?1, ?1, '2026-01-01', 7)",
        [id],
      );
    }
  });
  phone.reloadPlaces();
  isOnline = false;
  const rows = many.map((id) => row(id, "Bakery", "Sweets and desserts"));
  expect(phone.correctKinds(rows)).toBe(300);
  expect(phone.correctKinds(rows)).toBe(0);
  expect(
    unsent()
      .map(({ id }) => id)
      .sort(),
  ).toEqual([...many].sort());
});

it("waits until the account has said what other phones chose", () => {
  phone.saveVisit({ place: placeAt("sweets", "Bakery"), score: 8 });
  phone.db.runSync("INSERT INTO account_here VALUES (1, 'sam', 0)");
  expect(phone.correctKinds([sweets])).toBe(0);
  phone.db.runSync("UPDATE account_here SET seen = 5");
  expect(phone.correctKinds([sweets])).toBe(1);
});

it("happens when a square arrives", async () => {
  phone.saveVisit({ place: placeAt("sweets", "Bakery"), score: 8 });
  files = [sweets];
  await phone.savePlacesAround(here);
  expect(saved()).toEqual(["Test sweets: Sweets and desserts"]);
});

it("happens once after the update for squares that are here already", async () => {
  files = [sweets, juice];
  await phone.savePlacesAround(here);
  isOnline = false;
  phone.saveVisit({ place: placeAt("sweets", "Bakery"), score: 8 });
  await phone.correctByOldSquares();
  expect(saved()).toEqual(["Test sweets: Sweets and desserts"]);
  expect(phone.readSetting("kinds-corrected")).toBe("yes");
  phone.saveVisit({ place: placeAt("juice", "Coffee"), score: 8 });
  await phone.correctByOldSquares();
  expect(saved()).toContain("Test juice: Coffee");
});

it("still finds places when the diary can't be opened", async () => {
  files = [sweets];
  jest.spyOn(phone.db, "getAllSync").mockImplementation(() => {
    throw new Error("closed");
  });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await phone.savePlacesAround(here)).toEqual({ missing: 0, noSignal: false });
  expect(phone.searchUkPlaces("test sweets", here)).toMatchObject([
    { kind: "Sweets and desserts" },
  ]);
});
