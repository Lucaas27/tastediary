import { DuckDBInstance } from "@duckdb/node-api";
import { mkdir, rm } from "node:fs/promises";
import type { Country } from "./countries.ts";
import type { Found } from "./types.ts";

// The categories of `also-food.ts` in place-data. Takeaways and cake shops that Overture files
// outside food and drink. Only the last category counts.
export const takeaways = [
  "pizza_delivery_service",
  "food_delivery_service",
  "patisserie_cake_shop",
];

/** The name of Overture's newest release, like 2026-12-16.0. */
export async function latestRelease() {
  const response = await fetch("https://stac.overturemaps.org/catalog.json");
  if (!response.ok) throw new Error(`Overture's catalogue answered ${response.status}`);
  const { latest } = (await response.json()) as { latest?: unknown };
  if (typeof latest !== "string" || !isRelease(latest)) {
    throw new Error("Overture's catalogue doesn't name its latest release");
  }
  return latest;
}

// A release goes into the SQL below, so nothing but a release name may pass.
const isRelease = (text: string) => /^\d{4}-\d\d-\d\d\.\d+$/.test(text);

const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/**
 * The query for one country. It needs a table `known` of IDs, which are read whatever their score.
 * Closed places are read too, so that each gets an answer and a reason.
 */
export function queryFor(country: Country, release: string, source?: string) {
  if (!isRelease(release)) throw new Error(`Not a release of Overture: ${release}`);
  const from = source ?? `s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/*`;
  const { west, east, south, north } = country.box;
  const added = country.addsTakeaways
    ? `OR taxonomy.hierarchy[-1] IN (${takeaways.map(quoted).join(", ")})`
    : "";
  return `
    SELECT
      id,
      names.primary AS name,
      taxonomy.hierarchy AS categories,
      addresses[1].freeform AS street,
      addresses[1].locality AS town,
      addresses[1].postcode AS postcode,
      bbox.xmin AS longitude,
      bbox.ymin AS latitude,
      confidence,
      operating_status AS status,
      websites,
      socials,
      phones,
      list_sort(list_distinct([s.dataset FOR s IN sources IF s.dataset NOT LIKE 'Overture%'])) AS sources
    FROM read_parquet(${quoted(from)})
    WHERE bbox.xmin BETWEEN ${west} AND ${east}
      AND bbox.ymin BETWEEN ${south} AND ${north}
      AND addresses[1].country = ${quoted(country.code)}
      AND (taxonomy.hierarchy[1] = 'food_and_drink' ${added})
      AND (confidence >= 0.5 OR id IN (SELECT id FROM known))
      AND trim(names.primary) <> ''
    ORDER BY id`;
}

type Lists = "categories" | "websites" | "socials" | "phones" | "sources";
type Row = Omit<Found, Lists> & Record<Lists, (string | null)[] | null>;

const listed = (list: (string | null)[] | null) => (list ?? []).filter((one) => one !== null);

/**
 * Reads one country's part of a release. It is public, so there is no key. `source` is what
 * `read_parquet` opens, instead of the release. `temporary` is a folder of its own, which it takes away.
 */
export async function collect(
  country: Country,
  release: string,
  known: Set<string>,
  temporary: string,
  source?: string,
): Promise<Found[]> {
  const query = queryFor(country, release, source);
  // A run that was killed leaves its files behind.
  await rm(temporary, { recursive: true, force: true });
  // DuckDB doesn't make the folders above its own.
  await mkdir(temporary, { recursive: true });
  // Room for Node beside it in its container, and for Dagster in the other one. What doesn't fit goes to disk.
  const database = await DuckDBInstance.create(":memory:", {
    memory_limit: "1500MB",
    temp_directory: temporary,
  });
  const connection = await database.connect();
  try {
    if (!source) await connection.run("INSTALL httpfs; LOAD httpfs; SET s3_region = 'us-west-2';");
    // The IDs come from files, so they go in as values and never as text in a query.
    await connection.run("CREATE TABLE known (id VARCHAR)");
    const appender = await connection.createAppender("known");
    for (const id of known) {
      appender.appendVarchar(id);
      appender.endRow();
    }
    appender.closeSync();
    // In pieces, because all rows twice in memory is the most that a whole run needs.
    const found: Found[] = [];
    for await (const rows of (await connection.stream(query)).yieldRowObjectJson()) {
      for (const row of rows as unknown as Row[]) {
        found.push({
          ...row,
          categories: listed(row.categories),
          websites: listed(row.websites),
          socials: listed(row.socials),
          phones: listed(row.phones),
          sources: listed(row.sources),
        });
      }
    }
    return found;
  } finally {
    connection.closeSync();
    database.closeSync();
    await rm(temporary, { recursive: true, force: true });
  }
}
