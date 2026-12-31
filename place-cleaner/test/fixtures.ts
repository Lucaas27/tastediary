import { DuckDBInstance } from "@duckdb/node-api";
import { writeFile } from "node:fs/promises";
import type { Evidence, Found, Tidied } from "../src/types.ts";

// Made-up places only. By default each is a fine café.

let made = 0;

export const found = (changes: Partial<Found> = {}): Found => ({
  id: `made-up-${++made}`,
  name: "Test Café",
  categories: ["food_and_drink", "casual_eatery", "cafe"],
  street: "1 Example Street",
  town: "Manchester",
  postcode: "M1 1AA",
  longitude: -2.2374,
  latitude: 53.4809,
  confidence: 0.9,
  status: "open",
  websites: ["https://cafe.example"],
  socials: [],
  phones: ["+441610000000"],
  sources: ["Microsoft", "meta"],
  ...changes,
});

export const tidied = (changes: Partial<Tidied> = {}): Tidied => ({
  id: `made-up-${++made}`,
  name: "Test Café",
  kind: "Coffee",
  address: "1 Example Street, Manchester M1 1AA",
  street: "1 Example Street",
  postcode: "M1 1AA",
  longitude: -2.2374,
  latitude: 53.4809,
  categories: ["food_and_drink", "casual_eatery", "cafe"],
  confidence: 0.9,
  status: "open",
  sources: 2,
  website: "https://cafe.example",
  hasSocial: false,
  phone: "+441610000000",
  ...changes,
});

export const evidence = (changes: Partial<Evidence> = {}): Evidence => ({
  register: "public",
  isReplacedAtDoor: false,
  website: "works",
  saysClosed: false,
  saysShop: false,
  isAboutPlace: true,
  missing: 0,
  isChain: false,
  ...changes,
});

/** A Parquet file shaped like Overture's places, with only the columns that we read. */
export async function writeParquet(path: string, places: Found[]) {
  const rows = places.map((place) => ({
    id: place.id,
    names: { primary: place.name },
    taxonomy: { hierarchy: place.categories },
    addresses: [
      {
        freeform: place.street,
        locality: place.town,
        postcode: place.postcode,
        country: "GB",
      },
    ],
    bbox: { xmin: place.longitude, ymin: place.latitude },
    confidence: place.confidence,
    operating_status: place.status,
    websites: place.websites,
    socials: place.socials,
    phones: place.phones,
    sources: place.sources.map((dataset) => ({ dataset })),
  }));
  await writeFile(`${path}.json`, rows.map((row) => JSON.stringify(row)).join("\n"));
  const database = await DuckDBInstance.create();
  const connection = await database.connect();
  // Named types, because DuckDB can't tell them from a column that is empty everywhere.
  await connection.run(
    `COPY (SELECT * FROM read_json($from, format = 'newline_delimited', columns = {
      id: 'VARCHAR',
      names: 'STRUCT("primary" VARCHAR)',
      taxonomy: 'STRUCT(hierarchy VARCHAR[])',
      addresses: 'STRUCT(freeform VARCHAR, locality VARCHAR, postcode VARCHAR, country VARCHAR)[]',
      bbox: 'STRUCT(xmin DOUBLE, ymin DOUBLE)',
      confidence: 'DOUBLE',
      operating_status: 'VARCHAR',
      websites: 'VARCHAR[]',
      socials: 'VARCHAR[]',
      phones: 'VARCHAR[]',
      sources: 'STRUCT(dataset VARCHAR)[]'
    })) TO '${path}' (FORMAT parquet)`,
    { from: `${path}.json` },
  );
  connection.closeSync();
  database.closeSync();
}
