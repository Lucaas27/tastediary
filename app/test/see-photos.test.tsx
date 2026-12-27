import { act, fireEvent, screen } from "@testing-library/react-native";
import { File, Paths } from "expo-file-system";
import { renderRouter } from "expo-router/testing-library";
import { Dimensions } from "react-native";
import { db } from "../src/db";
import { fetchPhotos } from "../src/outbox";
import { reloadPlaces, saveVisit } from "../src/places";
import { saveSetting } from "../src/settings";
import { signOutAndClear } from "../src/sync";

const log = (score: number, visitedOn: string, ...names: string[]) =>
  saveVisit({
    place: { name: "Test Bakery", kind: "Bakery" },
    score,
    visitedOn,
    photos: names.map((name) => {
      const file = new File(Paths.cache, `${name}.jpg`);
      void file.write(name);
      return file.uri;
    }),
  });

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });

async function openPlace() {
  const [place] = db.getAllSync<{ id: string }>("SELECT id FROM places");
  await open(`/place/${place!.id}`);
}

const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));

const swipeTo = (index: number) =>
  fireEvent.scroll(screen.getByTestId("photos"), {
    nativeEvent: { contentOffset: { x: Dimensions.get("window").width * index, y: 0 } },
  });

const cardPhoto = () => screen.getByTestId("see-photos", { includeHiddenElements: true });

beforeEach(() => saveSetting("sign-in-offered", "yes"));
afterEach(() => act(signOutAndClear));

it("opens a visit's photos from its card in the diary, and goes through them", async () => {
  log(8, "2026-01-02", "one", "two");
  log(9, "2025-12-01", "other");
  await open("/");
  await fireEvent.press(screen.getAllByTestId("see-photos", { includeHiddenElements: true })[0]!);
  expect(screen).toHavePathname("/");
  expect(screen.getByText("1 of 2")).toBeOnTheScreen();
  await swipeTo(1);
  expect(screen.getByText("2 of 2")).toBeOnTheScreen();
  await press("Close");
  expect(screen.queryByTestId("photos")).toBeNull();
});

it("still opens the place from the words on the card", async () => {
  log(8, "2026-01-02", "one");
  await open("/");
  await fireEvent.press(screen.getAllByText("Test Bakery").at(-1)!);
  expect(screen).toHaveSegments(["place", "[id]"]);
  expect(screen.queryByTestId("photos")).toBeNull();
});

it("offers the photos to a screen reader, which hears the card as one thing", async () => {
  log(8, "2026-01-02", "one", "two");
  await open("/");
  await fireEvent(screen.getAllByText("Test Bakery").at(-1)!, "accessibilityAction", {
    nativeEvent: { actionName: "photos" },
  });
  expect(screen.getByText("1 of 2")).toBeOnTheScreen();
});

it("opens them from a day in the month", async () => {
  log(8, "2026-01-02", "one", "two");
  await act(async () => {
    db.runSync("UPDATE visits SET visited_on = date('now', 'localtime')");
    reloadPlaces();
  });
  await open("/");
  await press("Month");
  await fireEvent.press(cardPhoto());
  expect(screen.getByText("1 of 2")).toBeOnTheScreen();
});

it("opens the one you tap on the place's page, with only that visit's photos", async () => {
  log(8, "2025-03-02", "one", "two");
  log(9, "2025-02-01", "other");
  await openPlace();
  await fireEvent.press(screen.getByLabelText("Photo 2 from this visit"));
  expect(screen.getByText("2 of 2")).toBeOnTheScreen();
  expect(screen.getByText("Sunday, 2 March 2025")).toBeOnTheScreen();
});

it("opens every photo of the place from the top of its page", async () => {
  log(8, "2025-03-02", "one", "two");
  log(9, "2025-02-01", "other");
  await openPlace();
  await fireEvent.press(screen.getByLabelText("Photo 1 of 3"));
  await swipeTo(2);
  expect(screen.getByText("3 of 3")).toBeOnTheScreen();
  expect(screen.getByText("Sunday, 2 March 2025")).toBeOnTheScreen();
});

it("leaves out a photo that never reached this phone", async () => {
  log(8, "2025-03-02", "one", "two", "three");
  await act(async () => {
    const [first] = db.getAllSync<{ file: string }>("SELECT file FROM photos ORDER BY position");
    db.runSync("DELETE FROM photo_jobs");
    fetchPhotos([first!.file]);
    db.runSync("UPDATE photo_jobs SET missing_since = 1");
    reloadPlaces();
  });
  await openPlace();
  expect(screen.queryByRole("imagebutton", { name: /^Photo 1 from this visit/ })).toBeNull();
  await fireEvent.press(screen.getByLabelText("Photo 2 from this visit"));
  expect(screen.getByText("1 of 2")).toBeOnTheScreen();
});
