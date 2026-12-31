/** Everything but `closed` is for a plain name, as `plainName` in `names.ts` writes it. */
type Words = {
  /** What a company has after its name. */
  company: RegExp;
  /** Says that it is something else. Only a removal if nothing speaks for food. */
  notFood: RegExp;
  /** Sells to shops or runs others, so nobody eats there. Only for the search, because it can be over a door. */
  trader: RegExp;
  /** Speaks for food. */
  food: RegExp;
  /** The whole of these is so common in names that it never stands for a street or town. */
  trade: RegExp;
  /** For the text of a website as it is, because the end of a sentence counts. */
  closed: RegExp;
  /** Someone who may cook or bake at home. */
  homeKitchen: RegExp;
  /** Categories that alone say too little. */
  wideCategories: string[];
};

/** Any of these as whole words, so that "bar" isn't in "barbers". */
const whole = (...any: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${any.join("|")})(?![\\p{L}\\p{N}])`, "u");

// A closed sentence must end here or give its reason. "Closed for good food" and "permanently closed on
// Mondays" say something else, and "closed our Leeds branch" is about another place.
const sentenceEnd = String.raw`(?=\s*(?:$|[.,!;:)\n–—-]|(?:and|after|as|due|because|since|following)\b))`;
const forGood = String.raw`(?:permanently closed|closed (?:our doors )?(?:permanently|for good))`;
const itself = String.raw`(?:this|the|our) (?:restaurant|caf[eé]|coffee shop|pub|bar|bakery|takeaway|shop|business)`;

export const words: Record<string, Words> = {
  en: {
    // Only what the law asks for. "Pizza Company" and "Restaurant Group" are parts of a name, "& Co" isn't.
    company: /(?: and (?:co|company)| uk| gb)*(?: (?:ltd|limited|plc|llp|cic))+$/,
    // Without words that are also names of bars, such as "garage", "pharmacy" and "laundry".
    notFood: whole(
      "(?<!old )post office",
      "delivery office",
      "parcel ?shops?",
      "parcels?",
      "lockers?",
      "couriers?",
      "haulage",
      "logistics",
      "removals",
      "self storage",
      "cleaning",
      "cleaners?",
      "laund(?:e)?rettes?",
      "car ?wash",
      "(?:car )?valeting",
      "car park",
      "(?:car|van) hire",
      "mot (?:centre|station|test(?:ing)?)",
      "tyres?",
      "taxis?",
      "minicabs?",
      "driving school",
      "awards?",
      "trophies",
      "estate agents?",
      "lettings?",
      "solicitors",
      "accountants?",
      "accountancy",
      "recruitment",
      "dentists?",
      "dental",
      "opticians?",
      "funeral",
      "barbers",
      "hairdress(?:ers?|ing)",
      "(?:hair|nail|beauty|tanning) (?:salon|studio|bar)",
      "tattoos?",
      "plumb(?:ers?|ing)",
      "electricians?",
      "roofing",
      "scaffolding",
      "phone repairs?",
      "vapes?",
      "cash ?(?:machine|point)",
      "podcasts?",
      "newsagents?",
      "mini ?market",
      // Chains of shops for frozen food.
      "(?<!of )iceland",
      "farmfoods",
    ),
    trader: whole(
      "wholesale(?:rs?)?",
      "distribut(?:ors?|ion)",
      "suppl(?:ies|iers?)",
      "importers?",
      "manufactur(?:ing|ers?)",
      "industries",
      "solutions",
      "group",
      "holdings?",
      "acquisitions?",
      "head office",
      "wine merchants?",
    ),
    food: whole(
      "restaurants?",
      "ristorante",
      "trattoria",
      "osteria",
      "bistro",
      "brasserie",
      "diner",
      "eatery",
      "caf[ef]s?",
      "caffe",
      "coffee",
      "espresso",
      "tea ?(?:rooms?|house|shop)",
      "canteen",
      "carvery",
      "buffet",
      "kitchen",
      "catering",
      "food",
      "foods",
      "take ?aways?",
      "(?<!(?:nail|brow|lash|beauty|hair|tanning|blow dry) )bar",
      "pub",
      "inn",
      "tavern",
      "brewery",
      "taproom",
      "bakery",
      "bakehouse",
      "bakers",
      "patisserie",
      "cakes?",
      "donuts?",
      "doughnuts?",
      "desserts?",
      "gelato",
      "ice cream",
      "waffles?",
      "pancakes?",
      "creperie",
      "deli",
      "delicatessen",
      "sandwich(?:es)?",
      "bagels?",
      "pies?",
      "pizz(?:as?|erias?)",
      "pasta",
      "kebabs?",
      "don?ner",
      "shawarma",
      "falafel",
      "grill",
      "steaks?",
      "steakhouse",
      "bbq",
      "barbecue",
      "burgers?",
      "burritos?",
      "tacos?",
      "taqueria",
      "tapas",
      "peri",
      "chicken",
      "wings",
      "jerk",
      "fish and chips",
      "fish bar",
      "chips",
      "chippy",
      "fryer",
      "seafood",
      "curry",
      "curries",
      "tandoori",
      "balti",
      "masala",
      "tikka",
      "biryani",
      "karahi",
      "dosa",
      "spices?",
      "noodles?",
      "ramen",
      "sushi",
      "wok",
      "dim sum",
      "bubble tea",
      "thai(?! massage)",
      "cantonese",
      "peking",
    ),
    trade:
      /^(?:express|house|lounge|corner|garden|palace|dragon|lotus|star|crown|royal|market|village|court|station)$/,
    closed: new RegExp(
      String.raw`\b(?:we(?:['’]ve| have|['’]re| are)|${itself} (?:has|is)) (?:(?:now|sadly) )*${forGood}${sentenceEnd}`,
      "i",
    ),
    // "Home from Home" is a name for a café. "Cakes by Someone" can be a shop, so it isn't here.
    homeKitchen: whole(
      "home kitchen",
      "home ?bakers?",
      "home cooks?",
      "(?<!(?:home|away) )from (?:my |our )?home",
    ),
    wideCategories: [
      "food_and_drink",
      "restaurant",
      "casual_eatery",
      "non_alcoholic_beverage_venue",
      "alcoholic_beverage_venue",
      // Above the few that Overture files outside food and drink.
      "lifestyle_services",
      "food_service",
      "food_delivery_service",
      "shopping",
      "food_and_beverage_store",
    ],
  },
};
