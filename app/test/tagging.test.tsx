import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Apple from "expo-apple-authentication";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { signIn } from "../src/account";
import { db } from "../src/db";
import { reloadPlaces, saveVisit } from "../src/places";
import { readRecords } from "../src/records";
import { refreshSharing } from "../src/sharing";
import { signOutAndClear } from "../src/sync";
import { whoSees } from "../src/tagging";

// Jest gives no ID otherwise.
jest.mock("expo-crypto", () => jest.requireActual("node:crypto"));

const both = { mine: true, theirs: true };
const sharer = (id: string, name: string, more: object = {}) => ({
  id,
  name: `${name} Reed`,
  code: null,
  photo: null,
  names: [name],
  meals: both,
  agreement: `key-${id}`,
  ...more,
});
const ana = sharer("ana", "Ana", { names: ["Ana", "Annie"] });
const tom = sharer("tom", "Tom");
const kim = sharer("kim", "Kim", { meals: { mine: true, theirs: false }, agreement: null });
const tag = (name: string, { id, agreement } = ana) => ({ id, name, agreement });

beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  jest.spyOn(globalThis, "fetch").mockImplementation(async (address) => {
    const path = String(address).replace(/^https:\/\/[^/]+/, "");
    const profile = { id: "alex", name: "Alex", photo: null, signIns: ["apple"] };
    if (path === "/sign-in/code") return Response.json({ code: "one-time" });
    if (path === "/sign-in") return Response.json({ key: "secret-key", profile });
    if (path === "/sign-out") return new Response(null, { status: 204 });
    if (path === "/lists") return Response.json({ lists: [], invitations: [] });
    if (path === "/sharing")
      return Response.json({
        people: [ana, tom, kim],
        requests: [],
        asked: [],
        links: 0,
        hidden: [],
      });
    throw new Error("no signal");
  });
  jest.mocked(Apple.signInAsync).mockResolvedValue({ identityToken: "token" } as never);
  await act(async () => void (await signIn("apple")));
  await act(refreshSharing);
});
afterEach(async () => {
  await act(signOutAndClear);
  jest.restoreAllMocks();
});

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));
const saved = () => readRecords().visits.find(({ visitedOn }) => visitedOn !== "2020-01-01")!;
const place = { name: "Test Café", kind: "Coffee" as const };

/** A new visit's form, with these people picked. */
async function openNew(...people: string[]) {
  saveVisit({ place, score: 6, visitedOn: "2020-01-01" });
  await renderRouter("./src/app", {
    initialUrl: `/log?placeId=${readRecords().places[0]!.id}`,
  });
  await press("8");
  await pick(...people);
}
async function pick(...people: string[]) {
  await press(/^With,/);
  for (const name of people) {
    const field = screen.getByLabelText("Find or add a name");
    await fireEvent.changeText(field, name);
    await fireEvent(field, "submitEditing", { nativeEvent: { text: name } });
  }
  await press("Done");
}
async function openSaved(people: string[], more: object = {}) {
  saveVisit({ place, score: 6, visitedOn: "2026-12-01", people, ...more });
  await renderRouter("./src/app", { initialUrl: `/visit/${saved().id}` });
}

it("shows a new visit to those on it who share meals, and says so before it is saved", async () => {
  await openNew("Ana", "Tom", "Grandma", "Kim");
  expect(
    screen.getByText("Ana and Tom will see this meal. Only you see the other names."),
  ).toBeOnTheScreen();
  await press("Save visit");
  expect(saved().people).toEqual(["Ana", "Tom", "Grandma", "Kim"]);
  expect(saved().sharedWith).toEqual([tag("Ana"), tag("Tom", tom)]);
});

it("says it while picking people too, and says nothing new when nobody shares meals", async () => {
  await openNew("Grandma");
  expect(screen.queryByText(/will see this meal/)).toBeNull();
  await press(/^With,/);
  expect(screen.getByText("Only you can see these names.")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Find or add a name"), "Annie");
  await press(/^Add “Annie”|^Ana,/);
  expect(
    screen.getAllByText("Ana will see this meal. Only you see Grandma’s name.").length,
  ).toBeGreaterThan(0);
});

it("stops showing it to someone who is taken off", async () => {
  await openSaved(["Ana", "Tom"], { tagged: [tag("Ana"), tag("Tom", tom)] });
  await press(/^With,/);
  await press("Remove Ana");
  await press("Done");
  expect(screen.getByText("Tom will see this meal.")).toBeOnTheScreen();
  await press("Save changes");
  expect(saved().sharedWith).toEqual([tag("Tom", tom)]);
});

it("never shares an earlier meal because something else about it changed", async () => {
  await openSaved(["Ana"]);
  expect(screen.queryByText(/will see this meal/)).toBeNull();
  await pick("Tom");
  expect(screen.getByText("Tom will see this meal. Only you see Ana’s name.")).toBeOnTheScreen();
  await press("Save changes");
  expect(saved().sharedWith).toEqual([tag("Tom", tom)]);
});

it("can share a note with those tagged, without any list", async () => {
  await openNew("Ana");
  await fireEvent.changeText(screen.getByLabelText("Note for future me"), "Sit by the window");
  const share = () => screen.queryByRole("switch", { name: "Share this note" });
  expect(share()).not.toBeChecked();
  await fireEvent(share()!, "valueChange", true);
  expect(screen.getByText("Ana can read it")).toBeOnTheScreen();
  await press("Save visit");
  expect(saved()).toMatchObject({ noteShared: true, note: "Sit by the window" });

  await act(async () => router.push(`/visit/${saved().id}`));
  await press(/^With,/);
  await press("Remove Ana");
  await press("Done");
  expect(share()).toBeNull();
  await press("Save changes");
  expect(saved().noteShared).toBeUndefined();
});

describe("who sees a visit", () => {
  const people = [ana, tom, kim] as never;
  it("tags every name that someone has, and counts them once", () => {
    expect(whoSees(["Annie", " ana "], people)).toMatchObject({
      names: ["Ana"],
      others: [],
      tagged: [tag("Annie"), tag("ana")],
    });
  });

  it("doesn't count a tag from before two people stopped and agreed again", () => {
    const before = { people: ["Ana"], sharedWith: [{ ...tag("Ana"), agreement: "old" }] };
    expect(whoSees(["Ana"], people, before)).toEqual({ names: [], others: ["Ana"], tagged: [] });
  });

  it("names three, counts the rest, and tags 20 at most", () => {
    const many = Array.from({ length: 25 }, (_, index) => sharer(`${index}`, `P${index}`));
    const found = whoSees(
      many.map(({ names }) => names[0]!),
      many as never,
    );
    expect(found.tagged).toHaveLength(20);
    expect(found.names).toHaveLength(20);
    expect(found.others).toHaveLength(5);
  });
});
