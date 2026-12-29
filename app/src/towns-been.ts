import { countryAt, home } from "./countries";
import type { Place } from "./places";
import type { Position } from "./squares";
import { cityAt } from "./towns";

/** A town, or a country, with the places there. */
export type Been = {
  /** A town's name has its county, because some towns share a name. */
  id: string;
  name: string;
  /** The middle of the places there. */
  position: Position;
  /** The best first. */
  places: [Place, ...Place[]];
};
export type CountryBeen = Been & {
  /** Its number among the dots of the world map. */
  index: number;
};

type Whereabouts = { country: ReturnType<typeof countryAt>; city?: ReturnType<typeof cityAt> };
/** Looking through every country and town takes a moment, and a place never moves by itself. */
const known = new Map<string, Whereabouts>();
export function whereIs(position: Position) {
  const key = `${position.longitude},${position.latitude}`;
  const before = known.get(key);
  if (before) return before;
  const country = countryAt(position);
  const found = { country, city: country?.name === home ? cityAt(position) : undefined };
  known.set(key, found);
  return found;
}

const middle = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

type Placed = Place & { position: Position };

/** The one with the most places first, then the one with the best. */
function gathered(groups: Map<string, { name: string; places: Placed[] }>) {
  return [...groups]
    .map(([id, { name, places }]): Been => {
      const at = places.map(({ position }) => position);
      return {
        id,
        name,
        position: {
          longitude: middle(at.map(({ longitude }) => longitude)),
          latitude: middle(at.map(({ latitude }) => latitude)),
        },
        places: places.sort((a, b) => b.score - a.score) as [Placed, ...Placed[]],
      };
    })
    .sort((a, b) => b.places.length - a.places.length || b.places[0].score - a.places[0].score);
}

/** Places by UK town, and by country. Those with no position are only counted. */
export function whereBeen(places: Place[]) {
  const towns = new Map<string, { name: string; places: Placed[] }>();
  const countries = new Map<string, { name: string; places: Placed[] }>();
  const numbers = new Map<string, number>();
  const add = (to: typeof towns, id: string, name: string, place: Placed) => {
    const group = to.get(id) ?? { name, places: [] };
    group.places.push(place);
    to.set(id, group);
  };
  let unplaced = 0;
  for (const place of places) {
    const { country, city } = place.position ? whereIs(place.position) : {};
    if (!country) {
      unplaced += 1;
      continue;
    }
    const placed = place as Placed;
    numbers.set(country.name, country.index);
    add(countries, country.name, country.name, placed);
    if (city) add(towns, `${city.name}, ${city.county}`, city.name, placed);
  }
  return {
    towns: gathered(towns),
    countries: gathered(countries).map((country): CountryBeen => ({
      ...country,
      index: numbers.get(country.id)!,
    })),
    unplaced,
  };
}

type Picture = {
  west: number;
  north: number;
  scale: number;
  width: number;
  height: number;
  dots: number[];
};
const pictures = () => require("./map-dots.json") as { uk: Picture; world: Picture };

/** Where somewhere is on a picture, which is drawn as every web map is. */
const spotOn = ({ west, north, scale }: Picture, { longitude, latitude }: Position) => ({
  x: ((longitude + 180) / 360 - west) * scale,
  y: (0.5 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / (2 * Math.PI) - north) * scale,
});

/** Many dots in one line, which is far quicker to draw than one by one. */
const asPath = (dots: { x: number; y: number }[]) =>
  dots.map(({ x, y }) => `M${x} ${y}h.01`).join("");

export type Circle = {
  /** The one with the most places first. */
  towns: [Been, ...Been[]];
  places: number;
  /** The middle of the circle on the picture. */
  x: number;
  y: number;
  size: number;
  /** Where its name goes. Without room, only the list below the map has it. */
  label?: { left: number; top: number; width: number };
};

const labelHeight = 20;
type Box = { left: number; top: number; right: number; bottom: number };
const touches = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** How far a town lights up the dots around it. */
const glow = 19;

/**
 * The whole UK in the middle of a picture this wide, lit up around each town, with a circle for each.
 * Towns too close to tell apart share one.
 */
export function drawUk(towns: Been[], width: number) {
  const { uk } = pictures();
  const left = (width - uk.width) / 2;
  const circles: Circle[] = [];
  const spots = towns.map(({ position }) => {
    const { x, y } = spotOn(uk, position);
    return { x: x + left, y };
  });
  towns.forEach((town, index) => {
    const { x, y } = spots[index]!;
    const size = sizeFor(town.places.length);
    const near = circles.find(
      (circle) => Math.hypot(circle.x - x, circle.y - y) < (circle.size + size) / 2,
    );
    if (!near) {
      circles.push({ towns: [town], places: town.places.length, x, y, size });
      return;
    }
    near.towns.push(town);
    near.places += town.places.length;
    near.size = sizeFor(near.places);
  });
  const land: { x: number; y: number }[] = [];
  const lit: { x: number; y: number }[] = [];
  for (let i = 0; i < uk.dots.length; i += 2) {
    const dot = { x: uk.dots[i]! + left, y: uk.dots[i + 1]! };
    const isLit = spots.some(({ x, y }) => Math.hypot(x - dot.x, y - dot.y) < glow);
    (isLit ? lit : land).push(dot);
  }
  placeLabels(circles, width, uk.height);
  return { height: uk.height, land: asPath(land), lit: asPath(lit), circles };
}

function placeLabels(circles: Circle[], width: number, height: number) {
  const taken: Box[] = circles.map(({ x, y, size }) => ({
    left: x - size / 2,
    top: y - size / 2,
    right: x + size / 2,
    bottom: y + size / 2,
  }));
  for (const circle of circles) {
    const { x, y, size } = circle;
    // A little wider than the letters are.
    const wide = circleName(circle).length * 8 + 6;
    const away = size / 2 + 5;
    const sides = [
      { left: x + away, top: y - labelHeight / 2 },
      { left: x - away - wide, top: y - labelHeight / 2 },
    ];
    // The side nearest the sea, where the name is easier to read.
    if (x < width / 2 + 20) sides.reverse();
    const spot = [
      ...sides,
      { left: x - wide / 2, top: y + away - 2 },
      { left: x - wide / 2, top: y - away - labelHeight + 2 },
    ].find(({ left, top }) => {
      const box = { left, top, right: left + wide, bottom: top + labelHeight };
      return (
        left >= 0 &&
        top >= 0 &&
        box.right <= width &&
        box.bottom <= height &&
        !taken.some((other) => touches(box, other))
      );
    });
    if (!spot) continue;
    circle.label = { ...spot, width: wide };
    taken.push({ ...spot, right: spot.left + wide, bottom: spot.top + labelHeight });
  }
}

const sizeFor = (places: number) => Math.min(44, Math.round(21 + Math.sqrt(places) * 3));

/** "Manchester", or "Manchester +2" for a circle that others share. */
export const circleName = ({ towns: [first, ...others] }: Circle) =>
  others.length > 0 ? `${first.name} +${others.length}` : first.name;

/** The whole world, with every country you've been to lit up. */
export function drawWorld(countries: CountryBeen[]) {
  const { world } = pictures();
  const been = new Set(countries.map(({ index }) => index));
  const all: { x: number; y: number; country: number }[] = [];
  for (let i = 0; i < world.dots.length; i += 3) {
    all.push({ x: world.dots[i]!, y: world.dots[i + 1]!, country: world.dots[i + 2]! });
  }
  const lit = new Set(all.filter(({ country }) => been.has(country)));
  const drawn = new Set([...lit].map(({ country }) => country));
  for (const { index, position } of countries) {
    if (drawn.has(index)) continue;
    // Too small for a dot of its own, like Malta, so it gets one where it is.
    lit.add({ ...spotOn(world, position), country: index });
  }
  return {
    width: world.width,
    height: world.height,
    land: asPath(all.filter((dot) => !lit.has(dot))),
    lit: asPath([...lit]),
  };
}
