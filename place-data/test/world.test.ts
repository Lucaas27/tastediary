import assert from "node:assert/strict";
import { it } from "node:test";
import { type Country, dotsOf, isInside, steps } from "../src/world.ts";

const square = (name: string, west: number, south: number, size: number): Country => ({
  name,
  rings: [
    [
      [west, south],
      [west + size, south],
      [west + size, south + size],
      [west, south + size],
      [west, south],
    ],
  ],
});

it("knows what is inside, and not in a hole", () => {
  const land = square("Land", 0, 0, 10);
  const withLake = { ...land, rings: [...land.rings, ...square("Lake", 4, 4, 2).rings] };
  assert.equal(isInside(withLake, 2, 2), true);
  assert.equal(isInside(withLake, 5, 5), false);
  assert.equal(isInside(withLake, 11, 5), false);
});

it("puts dots only on land, each with its country", () => {
  const countries = [square("Left", 0, 0, 4), square("Right", 6, 0, 4)];
  const { dots, width, height } = dotsOf(
    countries,
    { west: 0, east: 10, north: 4, south: 0 },
    { width: 100, gap: 5, withCountry: true },
  );
  assert.equal(width, 100);
  assert.ok(height > 39 && height < 41);
  for (let i = 0; i < dots.length; i += 3) {
    const [x, , country] = dots.slice(i, i + 3) as [number, number, number];
    assert.equal(country, x < 50 ? 0 : 1);
    assert.ok(x <= 40 || x >= 60);
  }
});

it("saves each corner as a step from the last", () => {
  assert.deepEqual(
    steps([
      [1, 2],
      [1.5, 2],
      [1.501, 2],
      [1, 1],
    ]),
    [100, 200, 50, 0, -50, -100],
  );
});
