export type Position = { longitude: number; latitude: number };

/** As Overture has it. */
export type Found = Position & {
  id: string;
  name: string;
  categories: string[];
  street: string | null;
  town: string | null;
  postcode: string | null;
  confidence: number;
  status: "open" | "permanently_closed" | "temporarily_closed" | null;
  websites: string[];
  socials: string[];
  phones: string[];
  /** Different datasets, without "Overture" itself. */
  sources: string[];
};

export type Tidied = Position & {
  id: string;
  name: string;
  kind: string;
  food?: string;
  address: string;
  street: string;
  postcode: string;
  categories: string[];
  confidence: number;
  status: Found["status"];
  sources: number;
  website?: string;
  instagram?: string;
  hasSocial: boolean;
  phone?: string;
};

export type Evidence = {
  /** "unread" when that council's file, or the whole register, is missing this time. */
  register: "public" | "home" | "lost" | "never" | "unread";
  /** With "unread": what it said when it was last read. "public" too if it still has the entry that matched. */
  lastRegister?: "public" | "lost" | "never";
  /** It had good evidence last time. */
  wasGood?: true;
  /** Its register entry without an address is of a restaurant, café or pub, and not of a caterer or shop. */
  isPremises?: true;
  /** Another business in the register has this door now, and Overture lists it too. */
  isReplacedAtDoor: boolean;
  website: "works" | "dead" | "refused" | "unknown" | "none";
  saysClosed: boolean;
  saysShop: boolean;
  /** It names the place or its postcode. */
  isAboutPlace: boolean;
  menu?: string;
  /** Overture's releases in a row without it. 0 when it is there. */
  missing: number;
  /** A branch of a chain, by its name and website: see `isBranch` in `evidence.ts`. */
  isChain: boolean;
};

export type Answer = "shown" | "search" | "removed";
export type Reason =
  | "fine"
  | "good-evidence"
  | "overture-closed"
  | "website-closed"
  | "left-register"
  | "replaced-at-door"
  | "closed-for-now"
  | "maybe-closed"
  | "one-weak-source"
  | "low-score"
  | "gone-from-overture"
  | "not-food"
  | "maybe-not-food"
  | "maybe-home"
  | "double"
  | "maybe-double"
  | "by-hand";
export type Decision = { answer: Answer; reason: Reason; sure: number };
export type Old = Position & { id: string };
export type Cleaned = Tidied & Decision & { menu?: string; replaces: Old[] };
