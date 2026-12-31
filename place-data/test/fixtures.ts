import { gunzipSync } from "node:zlib";
import { md5, type Bucket } from "../src/bucket.ts";
import type { CleanPlace } from "../src/clean-list.ts";
import type { OverturePlace } from "../src/place.ts";

let made = 0;

export const place = (changes: Partial<OverturePlace> = {}): OverturePlace => ({
  id: `made-up-${++made}`,
  name: "Test Café",
  categories: ["food_and_drink", "casual_eatery", "cafe"],
  street: "1 Example Street",
  town: "Manchester",
  postcode: "M1 1AA",
  longitude: -2.2374,
  latitude: 53.4809,
  confidence: 0.9,
  websites: null,
  socials: null,
  ...changes,
});

let cleaned = 0;

/** One line of a clean list: a café that is shown, with an ID shaped as Overture's are. */
export const clean = (changes: Partial<CleanPlace> = {}): CleanPlace => ({
  id: `00000000-0000-4000-8000-${String(++cleaned).padStart(12, "0")}`,
  name: "Test Café",
  kind: "Coffee",
  address: "1 Example Street, Manchester",
  longitude: -2.2374,
  latitude: 53.4809,
  answer: "shown",
  reason: "fine",
  sure: 0.9,
  replaces: [],
  ...changes,
});

/** A list and its description as `place-cleaner/` writes them. `changes` are to the description. */
export function listFile(places: CleanPlace[], changes: object = {}) {
  const lines = places.map(({ replaces, ...line }) =>
    JSON.stringify({ ...line, ...(replaces.length > 0 && { replaces }) }),
  );
  const count = (wanted: string) => places.filter(({ answer }) => answer === wanted).length;
  const about = {
    format: 1,
    country: "GB",
    release: "2026-12-16.0",
    made: "2026-12-28T04:00:00.000Z",
    commit: "0123abc",
    places: places.length,
    answers: { shown: count("shown"), search: count("search"), removed: 0 },
    ...changes,
  };
  return { text: lines.map((line) => `${line}\n`).join(""), about: JSON.stringify(about) };
}

/** A bucket in memory. As with the real one, reading opens what was stored compressed. */
export function fakeBucket() {
  const files = new Map<string, Buffer>();
  const compressed = new Set<string>();
  const written: string[] = [];
  const bucket: Bucket = {
    read: async (key) => {
      const file = files.get(key);
      return (file && compressed.has(key) ? gunzipSync(file) : file)?.toString();
    },
    write: async (key, body, isCompressed) => {
      written.push(key);
      files.set(key, body);
      if (isCompressed) compressed.add(key);
      else compressed.delete(key);
    },
    list: async (prefix) =>
      new Map([...files].filter(([key]) => key.startsWith(prefix)).map(([k, v]) => [k, md5(v)])),
  };
  return { bucket, files, written };
}
