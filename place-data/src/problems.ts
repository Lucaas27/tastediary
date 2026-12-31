import { foods, squaresAround } from "../../app/src/squares.ts";
import type { Build, Version } from "./build.ts";
import { countries } from "./countries.ts";
import type { Links } from "../../app/src/link-format.ts";
import { sameLinks } from "./links-file.ts";
import { kinds } from "./place.ts";

const megabyte = 1024 * 1024;
const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

/**
 * Everything that makes a build unsafe to publish. Empty means it can go out. In a dry run whose websites
 * nobody checked, `isChecked` is false: then nobody has looked for menus either. The build must have the
 * places of one country only.
 */
export function problems(
  { about, rows, files, links: linksFile }: Build,
  current?: Version,
  acceptDrop = false,
  isChecked = true,
  { name, box, towns, fewest, expected } = countries.GB!,
) {
  const found: string[] = [];
  const all = [...rows.values()].flat();

  if (about.places < fewest) found.push(`Only ${about.places} places. Expected ${expected}.`);
  if (new Set(all.map(([id]) => id)).size !== all.length) found.push("Some places appear twice.");

  const outside = all.filter(
    ([, , , , longitude, latitude]) =>
      !(longitude >= box.west && longitude <= box.east) ||
      !(latitude >= box.south && latitude <= box.north),
  );
  if (outside.length > 0) found.push(`${outside.length} places are outside ${name}.`);

  const unnamed = all.filter(([id, called]) => !id || !called).length;
  if (unnamed > 0) found.push(`${unnamed} places have no name or ID.`);

  const bare = all.filter(([, , , address]) => !address).length;
  if (bare > all.length * 0.05) found.push(`${bare} places have no address.`);

  for (const [town, position] of Object.entries(towns)) {
    const near = squaresAround(position).flatMap((square) => rows.get(square) ?? []).length;
    if (near < 20) found.push(`Only ${near} places in and around ${town}.`);
  }

  found.push(...tooLarge(files));

  if (!sameLinks(linksFile, rows)) {
    found.push("The links for the server differ from those in the squares.");
  }

  for (const kind of kinds) {
    if (!about.kinds[kind]) found.push(`No places of the kind "${kind}".`);
  }

  const counts = about.foods ?? {};
  const fed = sum(Object.values(counts));
  if (fed < about.places * 0.2) {
    found.push(`Only ${fed} places say what food they serve. Expected about a quarter of them.`);
  }
  for (const food of Object.keys(foods)) {
    if (!counts[food]) found.push(`No places with the food "${food}".`);
  }

  // Even without a version before it: a check of websites that went wrong must never empty them.
  const links = Object.entries(about.links ?? {}).filter(([link]) => isChecked || link !== "menu");
  for (const [link, count] of links) if (count === 0) found.push(`No places with a ${link}.`);
  const websites = about.links?.website ?? 0;
  if (websites > 0 && websites < about.places * 0.3) {
    found.push(`Only ${websites} places have a website. Expected about half of them.`);
  }

  if (current && !acceptDrop) {
    if (about.places < current.places * 0.9) {
      found.push(`Places fell from ${current.places} to ${about.places}.`);
    }
    if (about.squares < current.squares * 0.9) {
      found.push(`Squares fell from ${current.squares} to ${about.squares}.`);
    }
    // Overture sometimes renames its categories, which would quietly empty one of our kinds.
    for (const [kind, before] of Object.entries(current.kinds)) {
      const after = about.kinds[kind] ?? 0;
      if (after < before * 0.7) found.push(`"${kind}" fell from ${before} to ${after}.`);
    }
    // Some foods have only a few hundred places, so they may change more than a kind does.
    for (const [food, before] of Object.entries(current.foods ?? {})) {
      const after = counts[food] ?? 0;
      if (after < before * 0.5) found.push(`The food "${food}" fell from ${before} to ${after}.`);
    }
    for (const [link, after] of links) {
      const before = current.links?.[link as keyof Links] ?? 0;
      if (after < before * 0.8) {
        found.push(`Places with a ${link} fell from ${before} to ${after}.`);
      }
    }
  }
  return found;
}

/** What is too much for a phone to download. */
export function tooLarge(files: Build["files"]) {
  const found: string[] = [];
  const sizes = [...files.values()].map((file) => file.length);
  const total = sum(sizes);
  const largest = sizes.reduce((most, size) => Math.max(most, size), 0);
  if (total > 60 * megabyte) found.push(`${Math.round(total / megabyte)} MB in all is too much.`);
  if (largest > megabyte) found.push("The largest square is over 1 MB, too slow on poor signal.");
  return found;
}
