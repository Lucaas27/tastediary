import assert from "node:assert/strict";
import { test } from "node:test";
import type { Links } from "../../app/src/link-format.ts";
import { squareAt } from "../../app/src/squares.ts";
import { build, buildRows } from "../src/build.ts";
import { linksFile, squareNumber } from "../src/links-file.ts";
import { sameLinks } from "../src/same-links.ts";
import { cleanRow } from "../src/place.ts";
import { clean, place } from "./fixtures.ts";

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

// The old entry is alone in the square to the west. The one that replaced it has the website.
const oldId = "00000000-0000-4000-9000-000000000001";
const west = { id: oldId, longitude: -2.2415, latitude: 53.4809 };
const joined = clean({ longitude: -2.241, replaces: [west] });
const joinedWith = (own: Links, others: Parameters<typeof cleanRow>[0][] = []) =>
  buildRows([cleanRow(joined, own), ...others.map((one) => cleanRow(one, website))], "r");

test("links also has each old ID, in the square where it was", () => {
  const built = joinedWith(website);
  assert.notEqual(squareAt(west), squareAt(joined));
  assert.equal(built.rows.size, 1);
  assert.equal(built.links.index.length, 24); // two squares and the end
  assert.equal(built.links.index.readUInt32LE(0), squareNumber(squareAt(west)));
  assert.equal(
    built.links.lines.toString(),
    `${oldId}["example.com"]\n${joined.id}["example.com"]\n`,
  );
  assert.ok(sameLinks(built.links, built.rows));
  assert.equal(built.about.links!.website, 1);
});

test("an old ID stands among the places of its square, by ID", () => {
  // With an ID after the old one, and in the square where that was.
  const neighbour = clean({ ...west, id: "00000000-0000-4000-9000-000000000002" });
  const before = clean({ longitude: west.longitude });
  const built = joinedWith(website, [neighbour, before]);
  const ids = built.links.lines
    .toString()
    .split("\n")
    .map((line) => line.split("[")[0]);
  assert.deepEqual(ids, [before.id, oldId, neighbour.id, joined.id, ""]);
  assert.ok(sameLinks(built.links, built.rows));
});

test("its check notices an old ID that is missing, too many, in another square or with other links", () => {
  const { rows: right, links: whole } = joinedWith(website);
  const plain = buildRows([cleanRow({ ...joined, replaces: [] }, website)], "r");
  assert.ok(!sameLinks(plain.links, right));
  assert.ok(!sameLinks(whole, plain.rows));

  const east = { ...west, longitude: joined.longitude };
  const elsewhere = buildRows([cleanRow({ ...joined, replaces: [east] }, website)], "r");
  assert.ok(sameLinks(elsewhere.links, elsewhere.rows));
  assert.ok(!sameLinks(elsewhere.links, right));
  assert.ok(!sameLinks(whole, elsewhere.rows));

  const text = whole.lines.toString().replace("example.com", "example.org");
  assert.ok(!sameLinks({ ...whole, lines: Buffer.from(text) }, right));
});

test("a joined place without links has no lines at all", () => {
  const { rows: right, links: none } = joinedWith({});
  assert.equal(none.lines.length, 0);
  assert.equal(none.index.length, 8);
  assert.ok(sameLinks(none, right));
});

test("a menu on the site itself is still right for the old ID", () => {
  const { links: own } = joinedWith({ ...website, menu: "https://example.com/menu" });
  assert.ok(own.lines.toString().startsWith(`${oldId}["example.com","/menu"]\n`));
});
