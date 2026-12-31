// The map squares that UK place files are split into, and what a file holds. The phone and
// the job that builds the files (`place-data/`) both use this, so they can't disagree.
// It must not import anything: Node runs it as it is.

/** Standard web map tiles at this zoom are about 3 km across in the UK. */
const zoom = 13;
const across = 2 ** zoom;

export type Position = { longitude: number; latitude: number };

/** One place in a file. New fields may only be added to the end, for phones with an older app. */
export type PlaceRow = [
  id: string,
  name: string,
  kind: string,
  address: string,
  longitude: number,
  latitude: number,
  confidence: number,
  /** A key of `foods`. `null` or left out when nobody knows, and in files from before December 2026. */
  food?: string | null,
  /**
   * "Sweets and desserts" when `kind` is "Bakery", or "Drinks" when it is "Coffee". `null` or left out
   * when `kind` says it all. Not in files from before 2027.
   */
  exactKind?: string | null,
  links?: PackedLinks | null,
  /**
   * The entries for the same place that this one replaced. Left out when there are none. Not in files
   * from before 2027.
   */
  replaces?: Replaced[],
];

/** An entry that is gone, and where it was. Someone may have saved the place under this ID. */
export type Replaced = [id: string, longitude: number, latitude: number];

/**
 * The links of a place, short, because every phone nearby downloads them. "" stands for one that is
 * missing before one that isn't. `app/src/link-format.ts` writes and reads them.
 */
export type PackedLinks = [
  /** Without "https://". One that has no https keeps its "http://". */
  website?: string,
  /** The same, or from the first "/" on when it is on the website's own site. */
  menu?: string,
  /** Always "". Older files have a phone number here, which nothing reads any more. */
  unused?: string,
  /** "@name" on Instagram. Without the "@", in older files, it is a Facebook page, which is left out. */
  instagram?: string,
];

/**
 * The kinds of food a place can be known for, and what to call them. The ids are in published
 * files, so never rename one. A newer file may hold an id this version of the app doesn't know.
 */
export const foods = {
  african: "African",
  bangladeshi: "Bangladeshi",
  barbecue: "Barbecue",
  brazilian: "Brazilian",
  breakfast: "Breakfast and brunch",
  british: "British",
  burgers: "Burgers",
  caribbean: "Caribbean",
  chicken: "Chicken",
  chinese: "Chinese",
  desserts: "Desserts",
  fish_and_chips: "Fish and chips",
  french: "French",
  greek: "Greek",
  ice_cream: "Ice cream",
  indian: "Indian",
  italian: "Italian",
  japanese: "Japanese",
  kebabs: "Kebabs",
  korean: "Korean",
  lebanese: "Lebanese",
  mediterranean: "Mediterranean",
  mexican: "Mexican",
  middle_eastern: "Middle Eastern",
  nepalese: "Nepalese",
  pakistani: "Pakistani",
  pizza: "Pizza",
  portuguese: "Portuguese",
  ramen: "Ramen and noodles",
  sandwiches: "Sandwiches",
  seafood: "Seafood",
  spanish: "Spanish",
  sri_lankan: "Sri Lankan",
  steak: "Steak",
  sushi: "Sushi",
  tapas: "Tapas",
  thai: "Thai",
  turkish: "Turkish",
  vegan: "Vegan",
  vegetarian: "Vegetarian",
  vietnamese: "Vietnamese",
} as const;

export type Food = keyof typeof foods;

export type SquareFile = { places: PlaceRow[] };

function column({ longitude }: Position) {
  return Math.floor(((longitude + 180) / 360) * across);
}

function row({ latitude }: Position) {
  const angle = (latitude * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2) * across);
}

/** The name of the square a position is in, like "4041-2650": its column, then its row. */
export const squareAt = (position: Position) => `${column(position)}-${row(position)}`;

/** The square a position is in, then the eight that touch it. */
export function squaresAround(position: Position) {
  const x = column(position);
  const y = row(position);
  const steps = [0, -1, 1];
  return steps.flatMap((down) => steps.map((right) => `${x + right}-${y + down}`));
}
