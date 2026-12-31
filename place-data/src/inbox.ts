import { isUtf8 } from "node:buffer";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { md5, type Bucket } from "./bucket.ts";
import { readCleanList, type CleanList } from "./clean-list.ts";
import type { PublishedCountry } from "./countries.ts";

/** A clean list as it was handed over: still compressed, with its description beside it. */
export type ListFile = { list: Buffer; about: string };

/** Where new lists come from. Undefined when there is none. */
export type Inbox = { read(country: string): Promise<ListFile | undefined> };

/** FOLDER/GB/list.ndjson.gz and FOLDER/GB/about.json, as `place-cleaner/out` has them. */
export const folderInbox = (folder: string): Inbox => ({
  async read(country) {
    try {
      const [list, about] = await Promise.all([
        readFile(join(folder, country, "list.ndjson.gz")),
        readFile(join(folder, country, "about.json"), "utf8"),
      ]);
      return { list, about };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  },
});

/** Far more than any country needs. A small file can hold a list that would fill the whole memory. */
const longestList = 400 * 1024 * 1024;

export function openList(list: Buffer): string {
  let opened: Buffer | undefined;
  try {
    opened = gunzipSync(list, { maxOutputLength: longestList });
  } catch {
    // Said below, in the same words for all.
  }
  if (!opened || !isUtf8(opened)) {
    throw new Error("The list can't be opened: it is damaged, or far too large.");
  }
  return opened.toString();
}

// We keep each list that went out. The machine that makes them can't reach this bucket, so what the next
// one is compared with, and what goes out when that one is bad, is always what we checked ourselves.
const copyOf = (country: string, version: string) => {
  const name = `lists/${country}/${version}`;
  return { list: `${name}.ndjson`, about: `${name}.about.json` };
};

/**
 * `lists/GB/VERSION.ndjson` (stored compressed) and `lists/GB/VERSION.about.json`. Reads back both hashes.
 * Never writes over another list, because phones may have a version that came from it.
 */
export async function keepCopy(
  bucket: Bucket,
  country: string,
  version: string,
  { list, about }: ListFile,
): Promise<void> {
  const names = copyOf(country, version);
  const files = [
    { key: names.list, body: list, isCompressed: true },
    { key: names.about, body: Buffer.from(about), isCompressed: false },
  ];
  const stored = () => bucket.list(`lists/${country}/${version}.`);
  const before = await stored();
  if (files.some(({ key, body }) => before.has(key) && before.get(key) !== md5(body))) {
    throw new Error(`There is a copy of another list of ${country} for version ${version}`);
  }
  for (const { key, body, isCompressed } of files) await bucket.write(key, body, isCompressed);
  const after = await stored();
  if (files.some(({ key, body }) => after.get(key) !== md5(body))) {
    throw new Error(`The copy of the list of ${country} didn't arrive intact`);
  }
}

export async function readCopy(
  bucket: Bucket,
  country: PublishedCountry,
  version: string,
): Promise<CleanList> {
  const names = copyOf(country.code, version);
  const wrong = (what: string) =>
    new Error(`The copy of the list of ${country.code} for version ${version} ${what}`);
  const [text, about] = await Promise.all([bucket.read(names.list), bucket.read(names.about)]);
  if (text === undefined || about === undefined) throw wrong("isn't there");
  try {
    return readCleanList(text, about, country);
  } catch (error) {
    throw wrong(`can't be used. ${(error as Error).message}`);
  }
}
