import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "../src/build.ts";
import { linksFile, sameLinks, squareNumber } from "../src/links-file.ts";
import { place } from "./fixtures.ts";

const website = { website: "https://example.com/" };
const { rows, links } = build(
  [
    place({ id: "b", latitude: 55 }),
    place({ id: "c" }),
    place({ id: "a" }),
    place({ id: "none" }),
    place({ id: "alone", latitude: 57 }),
  ],
  "r",
  ({ id }) =>
    id === "none" || id === "alone"
      ? {}
      : { ...website, instagram: "https://www.instagram.com/example" },
);

test("holds a line for each place with links, by square and then by ID", () => {
  const packed = '["example.com","","","@example"]';
  assert.equal(links.lines.toString(), `b${packed}\na${packed}\nc${packed}\n`);
  // Two squares and the end. The one without links isn't there.
  assert.equal(links.index.length, 24);
  const [north] = [...rows].find(([, places]) => places[0]![0] === "b")!;
  assert.equal(links.index.readUInt32LE(0), squareNumber(north));
  assert.equal(links.index.readUInt32LE(20), links.lines.length);
  assert.ok(sameLinks(links, rows));
});

test("copes with letters that take more than one byte", () => {
  const own = build([place()], "r", () => ({ website: "https://example.com/caf\u00e9" }));
  assert.ok(sameLinks(own.links, own.rows));
  assert.ok(own.links.lines.length > own.links.lines.toString().length);
});

test("notices links that differ, are missing, or are in the wrong place", () => {
  const change = (from: string, to: string) => ({
    ...links,
    lines: Buffer.from(links.lines.toString().replace(from, to)),
  });
  assert.ok(!sameLinks(change("example.com", "evilsite.com".slice(1)), rows));
  assert.ok(!sameLinks(change("c[", "a["), rows));
  assert.ok(!sameLinks(change("\n", " "), rows));
  assert.ok(!sameLinks({ ...links, lines: links.lines.subarray(0, -5) }, rows));
  assert.ok(!sameLinks(linksFile(new Map([...rows].slice(1))), rows));
  const moved = Buffer.from(links.index);
  moved.writeUInt32LE(moved.readUInt32LE(0) + 1, 0);
  assert.ok(!sameLinks({ ...links, index: moved }, rows));
  assert.ok(!sameLinks(links, new Map([...rows].slice(1))));
});
