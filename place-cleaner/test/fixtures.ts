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
