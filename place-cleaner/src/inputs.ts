import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { WebsiteMemory } from "./evidence.ts";
import type { Remembered } from "./memory.ts";
import { download } from "./register.ts";

// What a run reads besides Overture and the memory. It stays the same during the run.

export type RegisterOptions = Parameters<typeof download>[1];

/** One hash for all files of ours in a folder, by their names and contents. */
export async function hashFiles(folder: string, names: string[]) {
  const hash = createHash("sha256");
  for (const name of names.toSorted()) {
    const file = await readFile(join(folder, name));
    hash.update(`${name} ${file.length}\n`).update(file);
  }
  return hash.digest("hex");
}

/** Downloads what is missing of the register. Returns a hash of its files, or nothing if it can't be read. */
export async function fetchRegister(
  folder: string,
  options: RegisterOptions,
  log: (line: string) => void,
) {
  try {
    const { entries, councils, failed, names, reasons } = await download(folder, options);
    log(`register: ${entries.length} businesses of ${councils.length} councils`);
    for (const council of failed) {
      log(`register: ${names.get(council)} can't be read: ${reasons.get(council)}`);
    }
  } catch (error) {
    log(`${error instanceof Error ? error.message : String(error)}. Going on without it.`);
    return undefined;
  }
  const files = (await readdir(folder)).filter((name) => /^(\d+\.xml|open-data\.html)$/.test(name));
  return hashFiles(folder, files);
}

/** The register as `fetchRegister` left it. It never asks the site, or it could differ from the run's key. */
export async function readRegister(
  folder: string,
  options: RegisterOptions,
  before: Map<string, Remembered>,
) {
  const { entries, councils, failed } = await download(folder, {
    ...options,
    get: () => Promise.reject(new Error("It isn't in the folder")),
    wait: async () => {},
  });
  return { entries, councils, failed: [...failed, ...vanished(councils, failed, before)] };
}

/** Councils that had places of ours and that the agency no longer lists. They count as failed. */
function vanished(councils: string[], failed: string[], before: Map<string, Remembered>) {
  const listed = new Set([...councils, ...failed]);
  const ours = new Set([...before.values()].flatMap(({ council }) => council ?? []));
  return [...ours].filter((council) => !listed.has(council));
}

export function readWebsites(text: string) {
  const websites: unknown = JSON.parse(text);
  if (typeof websites !== "object" || websites === null || Array.isArray(websites)) {
    throw new Error("Websites: the file must be an object of addresses");
  }
  return websites as WebsiteMemory;
}
