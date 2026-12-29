import assert from "node:assert/strict";
import { test } from "node:test";
import { lanesOf, openAll } from "../src/lanes.ts";
import type { Look } from "../src/websites.ts";

const pages = (site: string, many: number) =>
  Array.from({ length: many }, (_, index) => `https://${site}/${index}`);
const siteWith = (site: string, many: number): [string, string[]] => [site, pages(site, many)];

test("starts with the lane that takes longest, and keeps a site in one lane", () => {
  const sites = [
    siteWith("small.example", 1),
    siteWith("big.example", 90),
    siteWith("mid.example", 9),
  ];
  const { lanes } = lanesOf(sites, (site) => site);
  assert.deepEqual(
    lanes.map((lane) => lane.length),
    [90, 9, 1],
  );
  assert.deepEqual(new Set(lanes[0]), new Set(pages("big.example", 90)));
});

test("gives one machine two lanes, and a big company's up to eight", () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => siteWith(`site${index}.example`, 1));
  for (const [count, most] of [
    [1, 1],
    [50, 2],
    [250, 4],
    [5000, 8],
  ] as const) {
    const { lanes, most: atOnce } = lanesOf(many(count), () => "93.184.216.34");
    assert.equal(lanes.length, most);
    assert.equal(lanes.flat().length, count);
    assert.ok(atOnce.get("93.184.216.34")! <= 8);
  }
});

test("shares a machine's sites out so that its lanes end together", () => {
  const sites = [40, 30, 20, 10].map((many) => siteWith(`site${many}.example`, many));
  const { lanes } = lanesOf(sites, () => "93.184.216.34");
  assert.deepEqual(
    lanes.map((lane) => lane.length),
    [50, 50],
  );
});

/** Opens lanes with made-up answers. Those in `failing` fail so many times. */
async function opened(
  lanes: string[][],
  failing: Record<string, number> = {},
  { patience = 20, minutes = 1, atOnce = 2 } = {},
) {
  const asked: { url: string; at: number }[] = [];
  const looks: Look[] = [];
  const deadline = Date.now() + minutes * 60_000;
  const counts = await openAll(lanes, {
    atOnce,
    patience,
    deadline,
    lastDeadline: deadline,
    write: (look) => looks.push(look),
    lookAt: async (url) => {
      const before = asked.filter((one) => one.url === url).length;
      asked.push({ url, at: Date.now() });
      await new Promise((resolve) => setTimeout(resolve, 3));
      return { url, found: before < (failing[url] ?? 0) ? "failed" : "works" };
    },
  });
  return {
    asked,
    looks,
    counts,
    found: Object.fromEntries(looks.map((one) => [one.url, one.found])),
  };
}

test("tries a failure once more, after a while, and writes one look for each website", async () => {
  const { asked, looks, found, counts } = await opened([["a", "b"], ["c"]], { a: 1, c: 9 });
  assert.deepEqual(found, { a: "works", b: "works", c: "failed" });
  assert.equal(looks.length, 3);
  assert.deepEqual(counts, { opened: 3, again: 2, unopened: 0 });
  for (const url of ["a", "c"]) {
    const [first, second, ...more] = asked.filter((one) => one.url === url);
    assert.ok(second!.at - first!.at >= 20);
    assert.equal(more.length, 0);
  }
});

test("tries again while other work goes on, also inside a long lane", async () => {
  const long = Array.from({ length: 40 }, (_, index) => `long${index}`);
  const { asked } = await opened([long], { long0: 1 }, { atOnce: 1 });
  const again = asked.findLastIndex(({ url }) => url === "long0");
  assert.ok(again > 1 && again < 40, `${again}`);
  const others = Array.from({ length: 40 }, (_, index) => [`other${index}`]);
  const { asked: all } = await opened([["first"], ...others], { first: 1 }, { atOnce: 1 });
  assert.ok(all.findLastIndex(({ url }) => url === "first") < 40);
});

test("says that it is unsure when there is no time left", async () => {
  const { asked, found, counts } = await opened([["a"], ["b"]], {}, { minutes: -1 });
  assert.equal(asked.length, 0);
  assert.deepEqual(found, { a: "unsure", b: "unsure" });
  assert.equal(counts.unopened, 2);
});
