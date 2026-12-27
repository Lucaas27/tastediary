import { loadSmallAreas } from "../src/areas";
import { otherTown } from "../src/other-town";
import { checkPlace, findPlace } from "../src/phone-match";
import { isTownName } from "../src/spoken-town";
import { keptAside, nearby, people, workedOn } from "./fixtures/natural-visits.json";

type Visit = { heard: string[]; place: string | null; by: string; town?: string };
const manchester = { latitude: 53.481, longitude: -2.237 };

/** What the phone gets wrong, before and after the AI. */
async function mistakes({ heard, place, by, town }: Visit) {
  const moved = (await otherTown(heard, nearby, people, manchester))?.said.areas[0]?.name;
  if (moved !== town) return [`looks in ${moved}`];
  if (by === "town") return [];
  const found = findPlace(heard, nearby, isTownName);
  const kept = checkPlace(place, heard, nearby, isTownName);
  return [
    // It may leave to the AI what takes someone who understands it, but never be wrong.
    ...(found === place || (by !== "phone" && !found) ? [] : [`finds ${found}`]),
    ...(kept === place ? [] : [`makes ${kept} of the AI's ${place}`]),
  ];
}

beforeAll(loadSmallAreas);

describe("a visit told as people talk", () => {
  it.each((workedOn as Visit[]).map((visit) => [visit.heard[0]!, visit] as const))(
    "%s",
    async (_, visit) => expect(await mistakes(visit)).toEqual([]),
  );
});

describe("not tuned on", () => {
  it.each((keptAside as Visit[]).map((visit) => [visit.heard[0]!, visit] as const))(
    "%s",
    async (_, visit) => expect(await mistakes(visit)).toEqual([]),
  );
});
