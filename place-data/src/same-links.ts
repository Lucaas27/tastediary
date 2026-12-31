import { squareAt, type PlaceRow } from "../../app/src/squares.ts";
import { squareNumber, type LinksFile } from "./links-file.ts";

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
