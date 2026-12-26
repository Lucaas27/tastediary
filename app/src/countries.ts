import type { Position } from "./squares";

// Which country a place is in, worked out on the phone. `place-data/src/world.ts` makes the file.

type Ring = Float64Array;
type Country = {
  /** Its place in the file, which the dots of the world map use too. */
  index: number;
  name: string;
  /** Longitude, then latitude, over and over. */
  rings: Ring[];
  west: number;
  south: number;
  east: number;
  north: number;
};
export type CountryName = Pick<Country, "index" | "name">;

export const home = "United Kingdom";

let all: Country[] | undefined;
/** The UK first, where most places are. Read only once someone looks at where they've been. */
function countries() {
  all ??= (require("./countries.json") as [string, number[][]][])
    .map(([name, rings], index) => shape(name, rings, index))
    .sort((a, b) => Number(b.name === home) - Number(a.name === home));
  return all;
}

/** In the file, each corner is a step from the last, in hundredths of a degree. */
function shape(name: string, steps: number[][], index: number): Country {
  let [west, south, east, north] = [180, 90, -180, -90];
  const rings = steps.map((ring) => {
    const corners = new Float64Array(ring.length);
    let [x, y] = [0, 0];
    for (let i = 0; i < ring.length; i += 2) {
      x += ring[i]!;
      y += ring[i + 1]!;
      corners[i] = x / 100;
      corners[i + 1] = y / 100;
      west = Math.min(west, x / 100);
      east = Math.max(east, x / 100);
      south = Math.min(south, y / 100);
      north = Math.max(north, y / 100);
    }
    return corners;
  });
  return { index, name, rings, west, south, east, north };
}

const isAround = (country: Country, { longitude, latitude }: Position, margin: number) =>
  longitude >= country.west - margin &&
  longitude <= country.east + margin &&
  latitude >= country.south - margin &&
  latitude <= country.north + margin;

/** Holes count too, because a line to the edge crosses both their sides. */
function isInside({ rings }: Country, { longitude, latitude }: Position) {
  let inside = false;
  for (const ring of rings) {
    for (let a = 0, b = ring.length - 2; a < ring.length; b = a, a += 2) {
      const [x1, y1, x2, y2] = [ring[a]!, ring[a + 1]!, ring[b]!, ring[b + 1]!];
      if (y1 > latitude === y2 > latitude) continue;
      if (longitude < ((x2 - x1) * (latitude - y1)) / (y2 - y1) + x1) inside = !inside;
    }
  }
  return inside;
}

/** In degrees, near enough to say which coast is the closest. */
function distance({ rings }: Country, { longitude, latitude }: Position) {
  const narrow = Math.cos((latitude * Math.PI) / 180);
  let least = Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 2) {
      const x = (ring[i]! - longitude) * narrow;
      const y = ring[i + 1]! - latitude;
      const squared = x * x + y * y;
      if (squared < least) least = squared;
    }
  }
  return Math.sqrt(least);
}

/** The shapes are a little rough, so a pier or a harbour can be this far out at sea, in degrees. */
const offshore = 0.5;

export function countryAt(position: Position): CountryName | undefined {
  const inside = countries().find(
    (country) => isAround(country, position, 0) && isInside(country, position),
  );
  if (inside) return inside;
  let nearest: { country: Country; away: number } | undefined;
  for (const country of countries()) {
    if (!isAround(country, position, 1)) continue;
    const away = distance(country, position);
    if (away < (nearest?.away ?? offshore)) nearest = { country, away };
  }
  return nearest?.country;
}
