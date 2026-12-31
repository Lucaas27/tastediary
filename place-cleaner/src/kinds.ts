// Copied from `place-data/src/place.ts`, which keeps its own until it reads our clean list. Old kinds, for
// versions of the app before 2027, are only its business.

const kindOf: Record<string, string> = {
  non_alcoholic_beverage_venue: "Coffee",
  cafe: "Coffee",
  smoothie_juice_bar: "Drinks",
  bubble_tea_shop: "Drinks",
  alcoholic_beverage_venue: "Pub or bar",
  gastropub: "Pub or bar",
  bakery: "Bakery",
  bagel_shop: "Bakery",
  patisserie_cake_shop: "Bakery",
  dessert_shop: "Sweets and desserts",
  candy_store: "Sweets and desserts",
  // Under desserts, but sold where bread and cakes are.
  cupcake_shop: "Bakery",
  pie_shop: "Bakery",
  fast_food_restaurant: "Takeaway",
  fish_and_chips_restaurant: "Takeaway",
  doner_kebab_restaurant: "Takeaway",
  sandwich_shop: "Takeaway",
  delicatessen: "Takeaway",
  food_truck_stand: "Takeaway",
  food_court: "Takeaway",
  food_delivery_service: "Takeaway",
};
const anythingElse = "Restaurant";

/** The narrowest category we know decides. People can change it in the app. */
export function toKind(categories: string[]): string {
  const known = categories.findLast((category) => Object.hasOwn(kindOf, category));
  return known ? kindOf[known]! : anythingElse;
}

// Overture's names for them. A narrower category counts too: a dim sum restaurant is Chinese.
// Vague ones are left out, such as "asian_restaurant". So is "american_restaurant", because many
// of those are really chicken shops or Chinese takeaways.
const foodOf: Record<string, string> = {
  african_restaurant: "african",
  bangladeshi_restaurant: "bangladeshi",
  barbecue_restaurant: "barbecue",
  brazilian_restaurant: "brazilian",
  breakfast_and_brunch_restaurant: "breakfast",
  british_restaurant: "british",
  scottish_restaurant: "british",
  welsh_restaurant: "british",
  burger_restaurant: "burgers",
  caribbean_restaurant: "caribbean",
  chicken_restaurant: "chicken",
  chicken_wings_restaurant: "chicken",
  rotisserie_chicken_restaurant: "chicken",
  chinese_restaurant: "chinese",
  dessert_shop: "desserts",
  // Under desserts, but most of the UK's sell savoury ones.
  pie_shop: "none",
  fish_and_chips_restaurant: "fish_and_chips",
  french_restaurant: "french",
  greek_restaurant: "greek",
  ice_cream_shop: "ice_cream",
  gelato_shop: "ice_cream",
  frozen_yogurt_shop: "ice_cream",
  indian_restaurant: "indian",
  italian_restaurant: "italian",
  japanese_restaurant: "japanese",
  doner_kebab_restaurant: "kebabs",
  korean_restaurant: "korean",
  lebanese_restaurant: "lebanese",
  mediterranean_restaurant: "mediterranean",
  mexican_restaurant: "mexican",
  taco_restaurant: "mexican",
  texmex_restaurant: "mexican",
  middle_eastern_restaurant: "middle_eastern",
  nepalese_restaurant: "nepalese",
  pakistani_restaurant: "pakistani",
  pizza_restaurant: "pizza",
  pizza_delivery_service: "pizza",
  portuguese_restaurant: "portuguese",
  ramen_restaurant: "ramen",
  sandwich_shop: "sandwiches",
  seafood_restaurant: "seafood",
  spanish_restaurant: "spanish",
  sri_lankan_restaurant: "sri_lankan",
  steakhouse: "steak",
  sushi_restaurant: "sushi",
  tapas_bar: "tapas",
  thai_restaurant: "thai",
  turkish_restaurant: "turkish",
  vegan_restaurant: "vegan",
  vegetarian_restaurant: "vegetarian",
  vietnamese_restaurant: "vietnamese",
};

/** The kind of food, or nothing when Overture only says something vague. */
export function toFood(categories: string[]): string | undefined {
  const known = categories.findLast((category) => Object.hasOwn(foodOf, category));
  const food = known && foodOf[known];
  return food && food !== "none" ? food : undefined;
}
