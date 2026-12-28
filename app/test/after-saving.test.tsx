import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { AccessibilityInfo, StyleSheet } from "react-native";
import { afterSaving, closeSaved } from "../src/after-saving";
import { db } from "../src/db";
import { type Entry, type Place, reloadPlaces, saveVisit, type Visit } from "../src/places";
import { readRecords } from "../src/records";
import type { Sharer } from "../src/sharing";
import { whenNoSheet } from "../src/ui/sheet";

const leeds = { longitude: -1.5491, latitude: 53.8008 };
const alsoLeeds = { longitude: -1.541, latitude: 53.797 };
const manchester = { longitude: -2.2426, latitude: 53.4808 };
const lisbon = { longitude: -9.14, latitude: 38.72 };
/** Hills far from any town, though the nearest one still has a name. */
const wilds = { longitude: -4.6, latitude: 57.05 };

type Some = Partial<Visit> & { at?: string; position?: Place["position"] };
const today = "2026-12-28";
let made = 0;

/** Visits as the diary has them, the latest first. Each is to a place of its own, unless `at` says which. */
function diary(...all: Some[]): Entry[] {
  const places = new Map<string, Place>();
  return all.map(({ at = `Place ${++made}`, position = manchester, ...more }) => {
    const visit: Visit = {
      id: `visit ${++made}`,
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
    const known = places.get(at);
    known?.visits.push(visit);
    const place: Place = known ?? {
      id: at,
      name: at,
      kind: "Coffee",
      sharesName: false,
      score: visit.score,
      visits: [visit],
      position,
    };
    places.set(at, place);
    return { visit, place };
  });
}
const many = (count: number, more: Some = {}) => Array.from({ length: count }, () => more);
const now: Some = { id: "new", visitedOn: today };
const words = (entries: Entry[], sharers: Sharer[] = []) =>
  afterSaving(entries, "new", today, sharers)?.words;

it("counts the visit when there is nothing rarer to say", () => {
  expect(words(diary(now))).toBe("Visit 1 in your diary");
  expect(words(diary(now, ...many(42)))).toBe("Visit 43 in your diary");
});

it("has the photo, the place and what they had", () => {
  const [entry, ...others] = diary(
    { ...now, at: "Test Bar", score: 8.5, dishes: ["Ramen", "Tea"], photos: ["a.jpg", "b.jpg"] },
    ...many(2),
  );
  expect(afterSaving([entry!, ...others], "new", today)).toEqual({
    id: "new",
    words: "Visit 3 in your diary",
    score: 8.5,
    kind: "Coffee",
    place: "Test Bar",
    dish: "Ramen",
    photo: "a.jpg",
  });
  expect(afterSaving(others, "new", today)).toBeUndefined();
});

it("says no fact of a visit below 5", () => {
  expect(words(diary({ ...now, score: 4.9 }, ...many(99)))).toBe("Saved to your diary");
  expect(words(diary({ ...now, score: 5 }, ...many(99)))).toBe("Your 100th visit");
});

describe("a round number of visits", () => {
  it.each([10, 25, 50, 100, 150, 1000])("says so at %i", (count) => {
    expect(words(diary(now, ...many(count - 1)))).toBe(`Your ${count}th visit`);
  });

  it.each([5, 20, 75, 101])("only counts at %i", (count) => {
    expect(words(diary(now, ...many(count - 1)))).toBe(`Visit ${count} in your diary`);
  });

  it("is about the latest visit, not one before others", () => {
    const earlier = { ...now, visitedOn: "2026-04-01" };
    expect(words(diary(...many(3), earlier, ...many(6)))).toBe("Visit 10 in your diary");
    // Yesterday’s dinner is still the tenth when nothing came after it.
    expect(words(diary({ ...now, visitedOn: "2026-12-27" }, ...many(9)))).toBe("Your 10th visit");
  });
});

describe("the highest score this year", () => {
  const best = "Your highest score this year";

  it("beats at least five others", () => {
    expect(words(diary({ ...now, score: 9 }, ...many(5)))).toBe(best);
    expect(words(diary({ ...now, score: 9 }, ...many(4)))).toBe("Visit 5 in your diary");
  });

  it("isn't a tie", () => {
    const entries = diary({ ...now, score: 9 }, ...many(5), { score: 9 });
    expect(words(entries)).toBe("Visit 7 in your diary");
  });

  it("looks only at visits of this year", () => {
    const before = { visitedOn: "2025-11-01", score: 10 };
    expect(words(diary({ ...now, score: 9 }, ...many(5), before))).toBe(best);
    expect(words(diary({ ...now, score: 9 }, ...many(4), ...many(3, before)))).toBe(
      "Visit 8 in your diary",
    );
  });

  it("can be on an earlier day of this year, but not of another", () => {
    const [later, older] = [{ visitedOn: "2026-06-01" }, { visitedOn: "2025-02-01" }];
    expect(words(diary(...many(6, later), { ...now, visitedOn: "2026-01-02", score: 9 }))).toBe(
      best,
    );
    expect(
      words(diary(...many(6, later), { ...now, visitedOn: "2025-03-01", score: 9 }, older)),
    ).toBe("Visit 8 in your diary");
  });
});

describe("a round number of meals with someone", () => {
  const withSam = { people: ["Sam"] };

  it("says who, however the name was typed", () => {
    const entries = diary({ ...now, people: ["Sam"] }, ...many(9, { people: ["sam "] }), {});
    expect(words(entries)).toBe("Your 10th meal with Sam");
  });

  it("only counts at other numbers", () => {
    expect(words(diary({ ...now, ...withSam }, ...many(10, withSam)))).toBe(
      "Visit 11 in your diary",
    );
  });

  it("names the one with the most, and all names of one person count", () => {
    const people = ["Priya", "Sam"];
    const entries = diary({ ...now, people }, ...many(9, { people }), ...many(15, withSam), {});
    expect(words(entries)).toBe("Your 25th meal with Sam");
    const sharer = { id: "1", name: "Samuel", names: ["Sam", "Sammy"] } as Sharer;
    const both = diary({ ...now, ...withSam }, ...many(9, { people: ["Sammy"] }), {});
    expect(words(both, [sharer])).toMatch(/^Your 10th meal with /);
  });

  it("doesn't say so of a meal before others with them", () => {
    const earlier = { ...now, ...withSam, visitedOn: "2026-04-01" };
    expect(words(diary(withSam, earlier, ...many(8, withSam), {}))).toBe("Visit 11 in your diary");
    // Later visits without them change nothing.
    expect(words(diary({}, earlier, ...many(9, withSam)))).toBe("Your 10th meal with Sam");
  });
});

describe("the first visit in a town", () => {
  const first = "Your first visit in Leeds";

  it("says so once", () => {
    expect(words(diary({ ...now, position: leeds }, ...many(2)))).toBe(first);
    expect(words(diary({ ...now, position: leeds }, {}, { position: alsoLeeds }))).toBe(
      "Visit 3 in your diary",
    );
    expect(words(diary({ ...now, position: leeds, at: "A" }, {}, { at: "A" }))).toBe(
      "Visit 3 in your diary",
    );
  });

  it("holds for an earlier day only when nothing there came later either", () => {
    const earlier = { ...now, position: leeds, visitedOn: "2026-01-01" };
    expect(words(diary({}, earlier))).toBe(first);
    expect(words(diary({ position: alsoLeeds }, earlier))).toBe("Visit 2 in your diary");
  });

  it("says nothing of a town that isn't known", () => {
    const [entry, other] = diary({ ...now, position: leeds }, {});
    delete entry!.place.position;
    expect(words([entry!, other!])).toBe("Visit 2 in your diary");
    expect(words(diary({ ...now, position: lisbon }, {}))).toBe("Visit 2 in your diary");
    expect(words(diary({ ...now, position: wilds }, {}))).toBe("Visit 2 in your diary");
  });

  it("says nothing when another place has no position, as it may be there too", () => {
    const [entry, other] = diary({ ...now, position: leeds }, {});
    delete other!.place.position;
    expect(words([entry!, other!])).toBe("Visit 2 in your diary");
  });

  it("isn't said of the very first visit, which may be where they live", () => {
    expect(words(diary({ ...now, position: leeds }))).toBe("Visit 1 in your diary");
  });
});

it("says only the rarest of several", () => {
  const sam = { people: ["Sam"] };
  const all = { ...now, ...sam, score: 9, position: leeds };
  expect(words(diary(all, ...many(9, sam)))).toBe("Your 10th visit");
  expect(words(diary(all, ...many(9, sam), {}))).toBe("Your highest score this year");
  expect(words(diary({ ...all, score: 7 }, ...many(9, sam), {}))).toBe("Your 10th meal with Sam");
});

describe("the card", () => {
  const press = async (name: string) =>
    fireEvent.press(await screen.findByRole("button", { name }));
  const cafe = { name: "Test Café", kind: "Coffee" as const };
  const said = "8 out of 10. Visit 2 in your diary. Test Café";
  const card = () => screen.queryByLabelText(said);
  const placeId = () => readRecords().places[0]!.id;
  /** Lets the form go and the card come. */
  const wait = (time = 1000) => act(async () => jest.advanceTimersByTimeAsync(time));
  async function saveFrom(address: string) {
    await renderRouter("./src/app", { initialUrl: address });
    await act(async () => router.push(`/log?placeId=${placeId()}`));
    await press("8");
    await press("Save visit");
  }

  beforeEach(() => {
    jest.useFakeTimers();
    db.execSync("DELETE FROM visits; DELETE FROM wants; DELETE FROM places;");
    reloadPlaces();
    saveVisit({ place: cafe, score: 6, visitedOn: "2026-01-02" });
  });
  afterEach(async () => {
    await act(async () => closeSaved());
    jest.useRealTimers();
  });

  it("comes over the diary once the form has gone, and Done closes it", async () => {
    await saveFrom("/");
    expect(card()).toBeNull();
    await wait();
    expect(screen).toHavePathname("/");
    expect(card()).toBeOnTheScreen();
    expect(
      within(card()!).getByTestId("still drawing of Coffee", { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    await press("Done");
    await wait();
    expect(card()).toBeNull();
  });

  it("comes over a place's page, and a tap outside closes it", async () => {
    await saveFrom(`/place/${placeId()}`);
    await wait();
    expect(screen).toHavePathname(`/place/${placeId()}`);
    expect(card()).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("outside", { includeHiddenElements: true }));
    await wait();
    expect(card()).toBeNull();
  });

  it("closes with VoiceOver's gesture, and when another screen opens", async () => {
    await saveFrom("/");
    await wait();
    const [panel] = screen.root!.queryAll(({ props }) => props.accessibilityViewIsModal === true);
    await fireEvent(panel!, "accessibilityEscape");
    await wait();
    expect(card()).toBeNull();
    await act(async () => router.push(`/log?placeId=${placeId()}`));
    await press("8");
    await press("Save visit");
    await wait();
    const next = "8 out of 10. Visit 3 in your diary. Test Café";
    expect(screen.getByLabelText(next)).toBeOnTheScreen();
    await act(async () => router.push("/settings"));
    await wait();
    expect(screen.queryByLabelText(next)).toBeNull();
  });

  it("doesn't come after changing a visit", async () => {
    const [visit] = readRecords().visits;
    await renderRouter("./src/app", { initialUrl: "/" });
    await act(async () => router.push(`/visit/${visit!.id}`));
    await press("6.5");
    await press("Save changes");
    await wait();
    expect(screen.queryByLabelText(/in your diary/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("holds back what the iPhone asks until it has closed", async () => {
    const ask = jest.fn();
    await saveFrom("/");
    whenNoSheet(ask);
    await wait(3000);
    expect(ask).not.toHaveBeenCalled();
    await press("Done");
    await wait(3000);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("is full and in place at once with Reduce Motion on", async () => {
    const reduce = (isOn: boolean) =>
      act(async () => {
        for (const [name, listener] of jest.mocked(AccessibilityInfo.addEventListener).mock.calls) {
          if (name === "reduceMotionChanged") (listener as (isOn: boolean) => void)(isOn);
        }
      });
    await saveFrom("/");
    await reduce(true);
    await wait(700);
    const cup = screen.getByTestId("empty part", { includeHiddenElements: true });
    const [{ translateY }] = StyleSheet.flatten(cup.props.style).transform;
    // Out of sight above the coffee, which is 63 points high.
    expect(translateY).toBeLessThan(-63);
    await press("Done");
    expect(card()).toBeNull();
    await reduce(false);
  });
});
