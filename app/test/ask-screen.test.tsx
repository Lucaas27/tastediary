import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { db } from "../src/db";
import { reloadPlaces, saveVisit, today } from "../src/places";

const mockListener = { stopAsync: jest.fn() };
jest.mock("expo", () => {
  const expo = jest.requireActual("expo");
  return {
    ...expo,
    requireOptionalNativeModule: (name: string) =>
      name === "VisitListener"
        ? {
            stateAsync: async () => ({ canListen: true, needsDownload: false }),
            startAsync: async () => "listening",
            stopAsync: () => mockListener.stopAsync(),
            cancelAsync: async () => undefined,
            addListener: () => ({ remove: () => undefined }),
          }
        : expo.requireOptionalNativeModule(name),
  };
});

const box = () => screen.getByLabelText("Search your diary");
const rows = () => screen.queryAllByRole("link").length;
const ask = async (text: string) => {
  await fireEvent.changeText(box(), text);
  await fireEvent(box(), "submitEditing");
};

beforeEach(async () => {
  db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
  reloadPlaces();
  const noodles = { name: "Noodle Yard", kind: "Restaurant" as const };
  saveVisit({
    place: noodles,
    score: 9,
    dishes: ["Miso ramen"],
    people: ["Ana"],
    pricePence: 1250,
  });
  saveVisit({
    place: { name: "Blue Wave", kind: "Restaurant" },
    score: 7,
    dishes: ["Salmon sushi"],
    dishRatings: [{ dish: "Salmon sushi", rating: "not-again" }],
    people: ["Tom"],
    note: "Not as good as the ramen",
  });
  await renderRouter("./src/app", { initialUrl: "/search" });
});

it("shows examples from the diary, and answers one that is tapped", async () => {
  await fireEvent.press(await screen.findByRole("button", { name: "Where have I been with Tom?" }));
  expect(await screen.findByText("Blue Wave, today. You gave it 7.")).toBeOnTheScreen();
  expect(box()).toHaveProp("value", "Where have I been with Tom?");
  expect(rows()).toBe(1);
  // Without its only filter there is no question left.
  await fireEvent.press(screen.getByRole("button", { name: "Remove Tom" }));
  expect(await screen.findByText(/Or ask:$/)).toBeOnTheScreen();
});

it("shows no examples for an empty diary", async () => {
  await act(async () => {
    db.execSync("DELETE FROM visits; DELETE FROM places;");
    reloadPlaces();
  });
  expect(await screen.findByText(/what you wrote\.$/)).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: /\?$/ })).toBeNull();
});

it("searches as you type, and answers only when asked", async () => {
  await fireEvent.changeText(box(), "what did i spend on ramen");
  expect(screen.getByText(/^Nothing in your diary matches/)).toBeOnTheScreen();
  expect(screen.getByText("To ask this as a question, tap Search.")).toBeOnTheScreen();
  await fireEvent(box(), "submitEditing");
  expect(await screen.findByText("£12.50 over 1 visit")).toBeOnTheScreen();
  expect(screen.getByText("£12.50")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Remove Ramen" }));
  expect(screen.getByText("1 more visit has no price, so it isn’t counted.")).toBeOnTheScreen();
  expect(screen.getByText("No price")).toBeOnTheScreen();
  // Typing again goes back to the search.
  await fireEvent.changeText(box(), "sushi");
  expect(screen.queryByText(/over/)).toBeNull();
  expect(rows()).toBe(1);
});

it("keeps the ordinary search for names alone, and for what it doesn't understand", async () => {
  await ask("ramen");
  expect(rows()).toBe(2);
  expect(screen.queryByRole("button", { name: "Remove Ramen" })).toBeNull();
  await ask("that cosy corner");
  expect(await screen.findByText(/^Nothing in your diary matches/)).toBeOnTheScreen();
  // It was asked already.
  expect(screen.queryByText(/tap Search/)).toBeNull();
});

it.each(["restaurant", "ramen ana", new Date().toLocaleString("en-GB", { month: "long" })])(
  "keeps the ordinary results for %s, which isn't put as a question",
  async (text) => {
    await act(async () => {
      saveVisit({
        place: { name: "Oak Grill", kind: "Restaurant" },
        score: 6,
        dishes: [],
        people: [],
        note: `A restaurant for ramen with Ana in ${text}`,
      });
    });
    await fireEvent.changeText(box(), text);
    const before = rows();
    expect(before).toBeGreaterThan(0);
    await fireEvent(box(), "submitEditing");
    await act(async () => undefined);
    expect(rows()).toBe(before);
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  },
);

it("always answers what is said, even a single word", async () => {
  mockListener.stopAsync.mockResolvedValue(["ramen"]);
  await fireEvent.press(await screen.findByRole("button", { name: "Say it instead" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Done" }));
  expect(await screen.findByRole("button", { name: "Remove Ramen" })).toBeOnTheScreen();
});

it("shows the closest visits when nothing fits", async () => {
  await ask("where did i have sushi with ana");
  expect(await screen.findByText("No visit has both sushi and Ana.")).toBeOnTheScreen();
  expect(screen.getByText("Sushi without Ana: 1 visit")).toBeOnTheScreen();
  expect(screen.getByText("Ana without sushi: 1 visit")).toBeOnTheScreen();
  expect(rows()).toBe(2);
});

it("answers a question that is said", async () => {
  mockListener.stopAsync.mockResolvedValue(["Where did I have that great ramen this year?"]);
  await fireEvent.press(await screen.findByRole("button", { name: "Say it instead" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Done" }));
  expect(await screen.findByText("Noodle Yard, today. You gave it 9.")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: `Remove ${today().slice(0, 4)}` })).toBeOnTheScreen();
});
