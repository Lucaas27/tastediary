import type { Rating } from "../../src/dish-ratings";
import type { Entry, Kind, Place, Visit } from "../../src/places";

// A made-up diary to ask about. The keys of visits are what the tests expect back.

export const today = "2026-12-27";
export const leeds = { latitude: 53.7974, longitude: -1.5438 };
export const york = { latitude: 53.959, longitude: -1.0815 };

export type Where = [name: string, kind: Kind, position?: typeof leeds, address?: string];
const allPlaces: Record<string, Where> = {
  yard: ["Noodle Yard", "Restaurant", leeds, "4 Mill Street, Leeds"],
  corner: ["Ramen Corner", "Restaurant", york, "1 High Street, York"],
  spice: ["Spice House", "Restaurant", leeds],
  oak: ["Oak Grill", "Restaurant", york],
  curry: ["Corner Curry", "Takeaway", leeds],
  bean: ["Bean Corner", "Coffee", leeds],
  loaf: ["Daily Loaf", "Bakery"],
  wave: ["Blue Wave", "Restaurant", york],
  lamp: ["The Old Lamp", "Pub or bar", leeds],
  spring: ["Spring", "Coffee", leeds],
};
export type Told = {
  place: string;
  on: string;
  score: number;
  dishes?: Record<string, Rating | undefined>;
  people?: string[];
  pence?: number;
  note?: string;
};
const allVisits: Record<string, Told> = {
  toast: {
    place: "bean",
    on: "2026-12-24",
    score: 7,
    dishes: { "Flat white": undefined, Toast: "ok" },
    pence: 850,
  },
  pie: {
    place: "lamp",
    on: "2026-12-19",
    score: 7.5,
    dishes: { "Steak pie": "loved" },
    people: ["April"],
    pence: 1650,
  },
  ribs: {
    place: "oak",
    on: "2026-11-28",
    score: 9.2,
    dishes: { "Rib eye": "loved" },
    people: ["Sam"],
    pence: 4800,
  },
  biryani: {
    place: "spice",
    on: "2026-11-21",
    score: 8,
    dishes: { "Chicken biryani": "loved", "Tarka daal": "not-again" },
    pence: 2450,
  },
  karahi: {
    place: "curry",
    on: "2026-11-12",
    score: 6,
    dishes: { "Lamb karahi": undefined },
    pence: 1400,
  },
  latte: {
    place: "bean",
    on: "2026-11-03",
    score: 7,
    dishes: { "Flat white": "loved", Toast: undefined },
    pence: 600,
  },
  toastie: { place: "loaf", on: "2026-11-02", score: 6.5, dishes: { "Cheese toastie": undefined } },
  roast: {
    place: "lamp",
    on: "2026-10-11",
    score: 8,
    dishes: { "Sunday roast": "loved" },
    people: ["Tom", "Priya"],
    pence: 3200,
  },
  sushi: {
    place: "wave",
    on: "2026-08-09",
    score: 7,
    dishes: { "Salmon sushi": "ok", "Miso soup": undefined },
    pence: 2200,
  },
  pizza: {
    place: "oak",
    on: "2026-07-14",
    score: 4,
    dishes: { "Pepperoni pizza": "not-again" },
    people: ["Tom"],
    pence: 1300,
  },
  miso: {
    place: "corner",
    on: "2026-05-03",
    score: 8,
    dishes: { "Miso ramen": "loved" },
    people: ["Ana"],
    pence: 1500,
  },
  tonkotsu: {
    place: "yard",
    on: "2026-04-18",
    score: 9,
    dishes: { "Tonkotsu ramen": "loved", Gyoza: undefined },
    pence: 1850,
  },
  cake: {
    place: "spring",
    on: "2026-04-02",
    score: 6,
    dishes: { "Carrot cake": undefined },
    people: ["Mum"],
    pence: 750,
  },
  naan: {
    place: "spice",
    on: "2026-02-14",
    score: 5,
    dishes: { "Plain naan": "not-again", "Lamb bhuna": "ok" },
    people: ["Ana", "Sam"],
    pence: 3900,
  },
  cold: {
    place: "yard",
    on: "2025-11-15",
    score: 5,
    dishes: { "Miso ramen": undefined },
    people: ["Tom"],
    pence: 1200,
    note: "Wished for tacos",
  },
};
/** Changes when the diary does, as the real one does. */
export function askedDiary(places = allPlaces, visits = allVisits) {
  const made = new Map<string, Place>();
  const keys = new Map<Entry, string>();
  const entries = Object.entries(visits).map(([key, told]) => {
    const [name, kind, position, address] = places[told.place]!;
    const dishes = told.dishes ?? {};
    const visit: Visit = {
      id: key,
      visitedOn: told.on,
      score: told.score,
      dishes: Object.keys(dishes),
      dishRatings: Object.entries(dishes).flatMap(([dish, rating]) =>
        rating ? [{ dish, rating }] : [],
      ),
      people: told.people ?? [],
      pricePence: told.pence,
      note: told.note,
      noteShared: false,
      photos: [],
      lists: [],
    };
    const place = made.get(told.place) ?? {
      id: told.place,
      name,
      kind,
      position,
      address,
      sharesName: false,
      score: told.score,
      visits: [visit],
    };
    if (made.has(told.place)) place.visits.push(visit);
    made.set(told.place, place);
    const entry = { visit, place };
    keys.set(entry, key);
    return entry;
  });
  return { entries, keyOf: (entry: Entry) => keys.get(entry)! };
}
