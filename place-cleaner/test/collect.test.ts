import { DuckDBInstance } from "@duckdb/node-api";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { collect, queryFor } from "../src/collect.ts";
import { countries } from "../src/countries.ts";

let folder: string;
before(async () => (folder = await mkdtemp(join(tmpdir(), "collect-"))));
after(() => rm(folder, { recursive: true }));

type Made = {
  id: string;
  name?: string;
  category?: string;
  last?: string;
  country?: string;
  score?: number;
  status?: string | null;
  longitude?: number;
  phones?: (string | null)[] | null;
  datasets?: string[];
};

// A value as SQL writes it. Only this file's made-up values go through it.
const sql = (value: unknown): string => {
  if (value === null) return "NULL";
  if (Array.isArray(value)) return `[${value.map(sql).join(", ")}]`;
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  if (typeof value !== "object") return String(value);
  return `{${Object.entries(value)
    .map(([key, one]) => `'${key}': ${sql(one)}`)
    .join(", ")}}`;
};

let files = 0;

/** A Parquet file shaped like Overture's places, with only the columns that we read. */
async function parquet(rows: Made[]) {
  const database = await DuckDBInstance.create();
  const connection = await database.connect();
  await connection.run(`CREATE TABLE places (
    id VARCHAR,
    names STRUCT("primary" VARCHAR),
    taxonomy STRUCT(hierarchy VARCHAR[]),
    addresses STRUCT(freeform VARCHAR, locality VARCHAR, postcode VARCHAR, country VARCHAR)[],
    bbox STRUCT(xmin DOUBLE, ymin DOUBLE),
    confidence DOUBLE,
    operating_status VARCHAR,
    websites VARCHAR[],
    socials VARCHAR[],
    phones VARCHAR[],
    sources STRUCT(dataset VARCHAR)[]
  )`);
  for (const row of rows) {
    const values = [
      row.id,
      { primary: row.name ?? "Test Café" },
      { hierarchy: [row.category ?? "food_and_drink", row.last ?? "cafe"] },
      [
        {
          freeform: "1 Example Street",
          locality: "Manchester",
          postcode: "M1 1AA",
          country: row.country ?? "GB",
        },
      ],
      { xmin: row.longitude ?? -2.2374, ymin: 53.4809 },
      row.score ?? 0.9,
      row.status === undefined ? "open" : row.status,
      ["https://cafe.example"],
      null,
      row.phones === undefined ? ["+441610000000"] : row.phones,
      (row.datasets ?? ["meta"]).map((dataset) => ({ dataset })),
    ];
    await connection.run(`INSERT INTO places VALUES (${values.map(sql).join(", ")})`);
  }
  const path = join(folder, `${++files}.parquet`);
  await connection.run(`COPY places TO ${sql(path)} (FORMAT parquet)`);
  connection.closeSync();
  database.closeSync();
  return path;
}

const read = async (rows: Made[], known = new Set<string>(), country = countries.GB!) =>
  collect(country, "2026-12-16.0", known, join(folder, "duckdb"), await parquet(rows));

const ids = async (...args: Parameters<typeof read>) => (await read(...args)).map(({ id }) => id);

test("takes food and drink with a score of at least 0.5", async () => {
  assert.deepEqual(
    await ids([
      { id: "a", score: 0.5 },
      { id: "b", score: 0.49 },
    ]),
    ["a"],
  );
});

test("takes a place we knew, whatever its score and although it closed", async () => {
  const rows = [
    { id: "a", score: 0.2 },
    { id: "b", score: 0.9, status: "permanently_closed" },
  ];
  assert.deepEqual(await ids(rows, new Set(["a", "b"])), ["a", "b"]);
});

test("takes a closed place we didn't know, so that it gets a reason", async () => {
  assert.deepEqual(await ids([{ id: "a", status: "permanently_closed" }]), ["a"]);
});

test("leaves out other countries, other categories and places without a name", async () => {
  assert.deepEqual(
    await ids([
      { id: "a", country: "FR" },
      { id: "b", category: "shopping" },
      { id: "c", name: " " },
      { id: "d", longitude: 2.35 },
    ]),
    [],
  );
});

test("takes a known ID only while it is still this country's food and drink", async () => {
  const rows = [
    { id: "a", country: "FR" },
    { id: "b", category: "shopping" },
  ];
  assert.deepEqual(await ids(rows, new Set(["a", "b"])), []);
});

test("takes the added takeaway categories only where the country adds them", async () => {
  const rows = [
    { id: "a", category: "shopping", last: "patisserie_cake_shop" },
    { id: "b", category: "services_and_business", last: "pizza_delivery_service" },
    { id: "c", category: "services_and_business", last: "food_delivery_service" },
    { id: "d", category: "shopping", last: "custom_cakes_shop" },
  ];
  assert.deepEqual(await ids(rows), ["a", "b", "c"]);
  assert.deepEqual(await ids(rows, new Set(), { ...countries.GB!, addsTakeaways: false }), []);
});

test("gives the status, phones and the datasets other than Overture's own", async () => {
  const [first, second] = await read([
    {
      id: "a",
      status: "temporarily_closed",
      phones: ["+441610000001", null],
      datasets: ["meta", "Overture", "Microsoft", "meta", "Overture-signals"],
    },
    { id: "b", status: null, phones: null, datasets: ["Overture"] },
  ]);
  assert.equal(first?.status, "temporarily_closed");
  assert.deepEqual(first?.phones, ["+441610000001"]);
  assert.deepEqual(first?.sources, ["Microsoft", "meta"]);
  assert.equal(second?.status, null);
  assert.deepEqual(second?.phones, []);
  assert.deepEqual(second?.socials, []);
  assert.deepEqual(second?.sources, []);
});

test("refuses a release that isn't one", () => {
  assert.throws(() => queryFor(countries.GB!, "2026-12-16.0'; DROP"));
});
