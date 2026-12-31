import { squareAt, type PlaceRow } from "../../app/src/squares.ts";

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

export function linksFile(rows: Map<string, PlaceRow[]>): LinksFile {
  const lines = new Map<number, { id: string; links: string }[]>();
  const add = (square: string, id: string, links: string) => {
    const number = squareNumber(square);
    const others = lines.get(number);
    if (others) others.push({ id, links });
    else lines.set(number, [{ id, links }]);
  };
  for (const [name, places] of rows) {
    for (const row of places) {
      if (!row[9]) continue;
      const links = JSON.stringify(row[9]);
      add(name, row[0], links);
      for (const [id, longitude, latitude] of row[10] ?? []) {
        add(squareAt({ longitude, latitude }), id, links);
      }
    }
  }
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

/**
 * Whether it holds the links that are in the squares, each where the server looks for it, and no more. It
 * works out by itself what should be there. Sharing that with `linksFile` would prove nothing.
 */
export function sameLinks({ index, lines }: LinksFile, rows: Map<string, PlaceRow[]>) {
  const places = new Map([...rows].map(([name, all]) => [squareNumber(name), all]));
  const withLinks = [...rows.values()].flat().filter((row) => row[9]);
  // Each old entry as a row of its own, as if it were still in the square where it was.
  const old = withLinks.flatMap((row) =>
    (row[10] ?? []).map(([id, longitude, latitude]) => ({
      id,
      links: row[9],
      square: squareNumber(squareAt({ longitude, latitude })),
    })),
  );
  const oldIn = Map.groupBy(old, ({ square }) => square);
  let found = 0;
  let before = -1;
  for (let at = 0; at + 8 < index.length; at += 8) {
    const number = index.readUInt32LE(at);
    const own = new Map(places.get(number)?.map((row) => [row[0], row[9]]));
    for (const { id, links } of oldIn.get(number) ?? []) own.set(id, links);
    const text = lines.toString("utf8", index.readUInt32LE(at + 4), index.readUInt32LE(at + 12));
    if (number <= before || !text.endsWith("\n")) return false;
    before = number;
    let last = "";
    for (const line of text.slice(0, -1).split("\n")) {
      const split = line.indexOf("[");
      const id = line.slice(0, split);
      const links = own.get(id);
      if (!links || id <= last || JSON.stringify(links) !== line.slice(split)) return false;
      last = id;
      found++;
    }
  }
  return (
    found === withLinks.length + old.length && index.readUInt32LE(index.length - 4) === lines.length
  );
}
