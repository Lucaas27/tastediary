// Only types from the app: the server's test runs this file where the app's packages aren't installed.
import type { PlaceRow } from "../../app/src/squares.ts";

/**
 * The links of every place in the UK, once more and on their own. Our server reads them for the places in
 * a list, and opening the squares themselves takes it too long in the middle of London. Phones never get it.
 *
 * `lines` has one line for each place with links: its ID, then its `PackedLinks` as JSON. The places of a
 * square are together, in the order of their IDs. An entry that such a place replaced has a line too, with
 * the same links, in the square where it was: someone's list may still have its ID and position.
 *
 * `index` says where: for each square its number and where its lines start, and last the end of them all.
 * Each is 4 bytes, the smallest first. The squares are in the order of their numbers.
 * `server/src/links-file.ts` reads both.
 */
export type LinksFile = { index: Buffer; lines: Buffer };

/** A row of the map after the other, so that a town takes few reads. "4045-2650" is a column and a row. */
export function squareNumber(name: string) {
  const [column = 0, row = 0] = name.split("-").map(Number);
  return row * 8192 + column;
}

/** An entry that a place replaced: the square where it was, and the links that the place has now. */
export type OldEntry = { square: string; id: string; links: NonNullable<PlaceRow[9]> };

export function linksFile(rows: Map<string, PlaceRow[]>, old: OldEntry[] = []): LinksFile {
  const lines = new Map<number, { id: string; links: string }[]>();
  const add = (square: string, id: string, links: string) => {
    const number = squareNumber(square);
    const others = lines.get(number);
    if (others) others.push({ id, links });
    else lines.set(number, [{ id, links }]);
  };
  for (const [name, places] of rows) {
    for (const row of places) {
      if (row[9]) add(name, row[0], JSON.stringify(row[9]));
    }
  }
  for (const { square, id, links } of old) add(square, id, JSON.stringify(links));
  const squares = [...lines]
    .map(([number, own]) => ({
      number,
      text: own
        .toSorted((a, b) => (a.id < b.id ? -1 : 1))
        .map(({ id, links }) => `${id}${links}\n`)
        .join(""),
    }))
    .toSorted((a, b) => a.number - b.number);
  const index = Buffer.alloc((squares.length + 1) * 8);
  const parts: Buffer[] = [];
  let end = 0;
  for (const [at, { number, text }] of squares.entries()) {
    index.writeUInt32LE(number, at * 8);
    index.writeUInt32LE(end, at * 8 + 4);
    const part = Buffer.from(text);
    parts.push(part);
    end += part.length;
  }
  index.writeUInt32LE(0xffffffff, squares.length * 8);
  index.writeUInt32LE(end, squares.length * 8 + 4);
  return { index, lines: Buffer.concat(parts) };
}
