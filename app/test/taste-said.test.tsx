import { sortTaste } from "../src/taste-said";

const none = { loves: [], notKeen: [], neverEats: [] };

it.each([
  [
    "I love curry and crispy things, I’m not keen on mushrooms, and I never eat pork.",
    {
      loves: ["curry", "crispy things"],
      notKeen: ["mushrooms"],
      neverEats: ["pork"],
    },
  ],
  // Dictation often leaves the commas out.
  [
    "I love ramen I'm not a big fan of olives and I don't eat meat or fish",
    { loves: ["ramen"], notKeen: ["olives"], neverEats: ["meat", "fish"] },
  ],
  [
    "Um I really like my nan's lasagne, Thai food and fish and chips. I hate coriander",
    {
      loves: ["my nan's lasagne", "Thai food", "fish and chips"],
      notKeen: ["coriander"],
    },
  ],
  [
    "I'm vegetarian and I love pizza",
    { loves: ["pizza"], neverEats: ["meat", "fish", "shellfish"] },
  ],
  ["I can't eat anything with nuts", { neverEats: ["nuts"] }],
  // The rules for what is never eaten understand this one.
  ["I never eat meat except chicken", { neverEats: ["meat except chicken"] }],
  [
    "I don't eat meat apart from chicken and turkey",
    { neverEats: ["meat apart from chicken and turkey"] },
  ],
  ["I can't have dairy", { neverEats: ["dairy"] }],
  ["My favourite food is curry", { loves: ["curry"] }],
  ["I love curry crispy things and ramen", { loves: ["curry", "crispy things", "ramen"] }],
  ["I'm not keen on anything too spicy", { notKeen: ["anything too spicy"] }],
  ["I love Mushroom and curries", { loves: ["mushrooms", "curry"] }],
])("sorts “%s”", (words, expected) => {
  expect(sortTaste([words])).toEqual({ ...none, ...expected });
});

// It is better to leave something out than to put it in the wrong place. The choices open either way.
it.each([
  ["I love curry, no mushrooms, something light", { loves: ["curry"] }],
  ["I love everything except mushrooms, olives and fish", none],
  ["I love curry but not korma or vindaloo", { loves: ["curry"] }],
  ["My wife never eats pork and my kids never eat fish", none],
  ["I love ramen and my wife loves sushi", { loves: ["ramen"] }],
  ["I never eat pork and my wife does", { neverEats: ["pork"] }],
  ["I never used to like olives but I love them now", none],
  ["I don't eat pork but I eat beef", { neverEats: ["pork"] }],
  ["I'm not vegetarian", none],
  ["I don't eat meat on Fridays", none],
  ["I don't eat much meat", none],
  ["I never eat enough vegetables", none],
  ["I don't really eat mushrooms", none],
  ["I only eat halal", none],
  ["Can I have the bill please", none],
  ["", none],
])("leaves out what isn't clear in “%s”", (words, expected) => {
  expect(sortTaste([words])).toEqual({ ...none, ...expected });
});

it("tries the other recogniser's words when the first ones say nothing", () => {
  expect(sortTaste(["Isle of curry", "I love curry"]).loves).toEqual(["curry"]);
  expect(sortTaste([])).toEqual(none);
});

// Each of these is what the owner's phone heard.
it("sorts what was said in one breath", () => {
  const said =
    "I love crispy pork chicken wings, today, I’m not keen on vegetables and I never eat vegetable vegetarian stuff";
  expect(sortTaste([said])).toEqual({
    loves: ["crispy pork", "chicken wings"],
    notKeen: ["vegetables"],
    neverEats: ["vegetables"],
  });
});

const lovesOf = (words: string) => sortTaste([`I love ${words}`]).loves;

it.each([
  ["crispy pork chicken wings", ["crispy pork", "chicken wings"]],
  [
    "crispy pork chicken wings ramen pizza curry",
    ["crispy pork", "chicken wings", "ramen", "pizza", "curry"],
  ],
  ["chicken beef lamb", ["chicken", "beef", "lamb"]],
  ["pork belly chicken wings", ["pork belly", "chicken wings"]],
  ["ramen spicy noodles", ["ramen", "spicy noodles"]],
  ["burgers pizza", ["burgers", "pizza"]],
  ["mushrooms olives", ["mushrooms", "olives"]],
  ["Thai food Indian food", ["Thai food", "Indian food"]],
  ["pizza chicken curry", ["pizza", "chicken curry"]],
  ["fish and chips chicken wings", ["fish and chips", "chicken wings"]],
])("splits “%s”", (words, expected) => {
  expect(lovesOf(words)).toEqual(expected);
});

it.each([
  "chicken curry",
  "Thai curry",
  "Thai green curry",
  "mushroom risotto",
  "seafood pasta",
  "chicken noodle soup",
  "chicken fried rice",
  "egg fried rice",
  "pork belly ramen",
  "chicken breast curry",
  "beef burgers",
  "steak pie",
  "tuna steak",
  "garlic prawns",
  "chilli beef",
  "Korean fried chicken",
  "fried chicken burgers",
  "crispy chicken wings",
  "curry chicken",
  "curry ramen",
  "cheese pizza",
  "pasta salad",
  "duck pancakes",
  "chicken prawn curry",
  "smoked salmon",
  "chicken tikka masala",
  "sweet and sour chicken",
  "salt and pepper chicken wings",
  "my nan's lasagne",
])("keeps “%s” whole", (words) => {
  expect(lovesOf(words)).toEqual([words]);
});

it.each([
  "today",
  "tonight",
  "right now",
  "at the moment",
  "these days",
  "this week",
  "yeah",
  "you know",
  "stuff like that",
])("never takes “%s” for a food", (words) => {
  expect(lovesOf(`ramen, ${words}`)).toEqual(["ramen"]);
  expect(lovesOf(`ramen ${words}`)).toEqual(["ramen"]);
  expect(lovesOf(words)).toEqual([]);
});

it("drops a vague word from the end, unless it says something there", () => {
  expect(lovesOf("noodle stuff, crispy stuff, chicken things, fried stuff and Thai stuff")).toEqual(
    ["noodles", "crispy things", "chicken", "fried things", "Thai food"],
  );
});

it("doesn't make a rule of what is only for now", () => {
  expect(sortTaste(["I don't fancy fish tonight"])).toEqual(none);
  expect(sortTaste(["I can't have shellfish at the moment"])).toEqual(none);
  expect(sortTaste(["I never eat pork, today"]).neverEats).toEqual(["pork"]);
});

// The rules read "vegetarian" as what someone is, and would leave out all meat.
it.each(["vegetarian food", "vegan stuff", "halal", "meat except halal"])(
  "never takes “never eats %s” for the opposite",
  (words) => {
    expect(sortTaste([`I never eat ${words}`]).neverEats).toEqual([]);
  },
);

it("splits what is never eaten, because the two together would find nothing", () => {
  expect(sortTaste(["I don't eat meat fish dairy"]).neverEats).toEqual(["meat", "fish", "dairy"]);
});
