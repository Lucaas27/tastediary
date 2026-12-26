import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

// Makes the two files behind "Where you've been": the shapes of countries, and the dots that draw the
// UK and the world. Run by hand, and only if a border changes. See "Countries" in docs/place-data.md.

/** Longitude and latitude of each corner. */
export type Ring = [longitude: number, latitude: number][];
export type Country = { name: string; rings: Ring[] };
/** `dots` has x, then y, then in the world the number of the country, over and over. */
export type Picture = {
  /** Where the left and top edges are, from 0 to 1 across the web's usual map of the world. */
  west: number;
  north: number;
  /** How wide the whole world would be. */
  scale: number;
  width: number;
  height: number;
  dots: number[];
};

const inFull: Record<string, string> = {
  "Antigua and Barb.": "Antigua and Barbuda",
  "Bosnia and Herz.": "Bosnia and Herzegovina",
  "Br. Indian Ocean Ter.": "British Indian Ocean Territory",
  "British Virgin Is.": "British Virgin Islands",
  "Cayman Is.": "Cayman Islands",
  "Central African Rep.": "Central African Republic",
  "Cook Is.": "Cook Islands",
  "Dem. Rep. Congo": "DR Congo",
  "Dominican Rep.": "Dominican Republic",
  "Eq. Guinea": "Equatorial Guinea",
  "Faeroe Is.": "Faroe Islands",
  "Falkland Is.": "Falkland Islands",
  "Fr. Polynesia": "French Polynesia",
  "Fr. S. Antarctic Lands": "French Southern Lands",
  "Heard I. and McDonald Is.": "Heard and McDonald Islands",
  "Indian Ocean Ter.": "Indian Ocean Territories",
  Macao: "Macau",
  "Marshall Is.": "Marshall Islands",
  "N. Cyprus": "Cyprus",
  "N. Mariana Is.": "Northern Mariana Islands",
  "Pitcairn Is.": "Pitcairn Islands",
  "S. Geo. and the Is.": "South Georgia",
  "S. Sudan": "South Sudan",
  "Solomon Is.": "Solomon Islands",
  "St. Kitts and Nevis": "St Kitts and Nevis",
  "St. Pierre and Miquelon": "St Pierre and Miquelon",
  "St. Vin. and Gren.": "St Vincent and the Grenadines",
  "Turks and Caicos Is.": "Turks and Caicos Islands",
  "U.S. Virgin Is.": "US Virgin Islands",
  "United States of America": "United States",
  "W. Sahara": "Western Sahara",
  "Wallis and Futuna Is.": "Wallis and Futuna",
};
const plainName = (name: string) => inFull[name] ?? name.replace(/^St\. /, "St ");
/** A dot across the world's edge would be a line across the picture. */
const leftOut = new Set(["Antarctica", "Ashmore and Cartier Is.", "Siachen Glacier"]);

export function countriesFrom(world: Topology): Country[] {
  const shapes = feature(world, world.objects.countries as GeometryCollection<{ name: string }>);
  const byName = new Map<string, Ring[]>();
  for (const { geometry, properties } of shapes.features) {
    if (leftOut.has(properties.name)) continue;
    const parts =
      geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : geometry.type === "Polygon"
          ? [geometry.coordinates]
          : [];
    const name = plainName(properties.name);
    byName.set(name, [...(byName.get(name) ?? []), ...(parts.flat() as Ring[])]);
  }
  return [...byName].map(([name, rings]) => ({ name, rings }));
}

/** Holes count too, because a line to the edge crosses both their sides. */
export function isInside({ rings }: Country, longitude: number, latitude: number) {
  let inside = false;
  for (const ring of rings) {
    for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
      const [x1, y1] = ring[a]!;
      const [x2, y2] = ring[b]!;
      if (y1 > latitude === y2 > latitude) continue;
      if (longitude < ((x2 - x1) * (latitude - y1)) / (y2 - y1) + x1) inside = !inside;
    }
  }
  return inside;
}

const across = (longitude: number) => (longitude + 180) / 360;
const down = (latitude: number) =>
  0.5 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / (2 * Math.PI);
const rounded = (value: number) => Math.round(value * 10) / 10;

/** Rows of dots, each half a dot along from the last, wherever there is land. */
export function dotsOf(
  countries: Country[],
  edges: { west: number; east: number; north: number; south: number },
  { width, gap, withCountry }: { width: number; gap: number; withCountry: boolean },
): Picture {
  const west = across(edges.west);
  const north = down(edges.north);
  const scale = width / (across(edges.east) - west);
  const height = rounded((down(edges.south) - north) * scale);
  const dots: number[] = [];
  let row = 0;
  for (let y = gap / 2; y < height; y += gap * Math.sqrt(0.75), row++) {
    const latitude =
      (Math.atan(Math.sinh((0.5 - (y / scale + north)) * 2 * Math.PI)) * 180) / Math.PI;
    for (let x = row % 2 === 0 ? gap / 2 : gap; x < width; x += gap) {
      const longitude = (x / scale + west) * 360 - 180;
      const country = countries.findIndex((one) => isInside(one, longitude, latitude));
      if (country < 0) continue;
      dots.push(rounded(x), rounded(y));
      if (withCountry) dots.push(country);
    }
  }
  return { west, north, scale, width, height, dots };
}

/** Each corner as steps of about a kilometre from the last, which takes far less room. */
export const steps = (ring: Ring) => {
  let [lastX, lastY] = [0, 0];
  return ring.flatMap(([longitude, latitude]) => {
    const [x, y] = [Math.round(longitude * 100), Math.round(latitude * 100)];
    const step = [x - lastX, y - lastY];
    [lastX, lastY] = [x, y];
    return step[0] === 0 && step[1] === 0 ? [] : step;
  });
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = createRequire(import.meta.url).resolve("world-atlas/countries-50m.json");
  const countries = countriesFrom(JSON.parse(readFileSync(file, "utf8")) as Topology);
  const uk = countries.filter(({ name }) => ["United Kingdom", "Isle of Man"].includes(name));
  if (countries.length < 200 || uk.length !== 2) throw new Error("That can't be right");
  const pictures = {
    uk: dotsOf(
      uk,
      { west: -8.3, east: 1.9, north: 60.95, south: 49.6 },
      { width: 240, gap: 4.4, withCountry: false },
    ),
    world: dotsOf(
      countries,
      { west: -170, east: 180, north: 76, south: -56 },
      { width: 353, gap: 3.8, withCountry: true },
    ),
  };
  const write = (name: string, text: string) =>
    writeFileSync(new URL(`../../app/src/${name}.json`, import.meta.url), `${text}\n`);
  write("map-dots", JSON.stringify(pictures));
  const lines = countries.map(({ name, rings }) =>
    JSON.stringify([name, rings.map(steps).filter((ring) => ring.length > 6)]),
  );
  write("countries", `[\n${lines.join(",\n")}\n]`);
  console.log(`${countries.length} countries`);
}
