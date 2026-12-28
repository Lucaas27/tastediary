import { loadSmallAreas } from "../src/areas";
import { askLabel } from "../src/ask-words";
import { answerTo } from "../src/diary-answer";
import { askedOf } from "../src/diary-question";
import { askedDiary, leeds, today, york } from "./fixtures/asked-diary";

const everyone = askedDiary();
beforeAll(loadSmallAreas);

/** "Ramen, 8 or more | tonkotsu miso", with "? wine" for what wasn't understood. */
async function ask(text: string, { entries, keyOf } = everyone) {
  const { question } = await askedOf([text], entries, today, leeds);
  if (!question) return "nothing";
  const { asks, filters, missed } = question;
  const labels = [
    askLabel(question) ?? (asks === "visits" ? undefined : asks),
    ...filters.map(({ label }) => label),
  ];
  const lost = missed.length > 0 ? ` ? ${missed.join(" ? ")}` : "";
  const found = answerTo(question, entries).entries.map(keyOf).join(" ");
  return `${labels.filter(Boolean).join(", ")}${lost} | ${found}`;
}

/** As people type them. The rules were changed until all of these came out right. */
const tuned: [string, string][] = [
  [
    "Where did I have that great ramen last spring?",
    "8 or more, Ramen, March to May 2026 | tonkotsu miso",
  ],
  [
    "What did I spend eating out in November?",
    "Price, November 2026 | ribs biryani karahi latte toastie",
  ],
  ["Where have I been with Ana?", "Ana | miso naan"],
  ["What should I not order again at Spice House?", "Not again, Spice House | biryani naan"],
  ["Where did I have sushi with Tom?", "Sushi, Tom | "],
  ["how much did i spend in november", "Price, November 2026 | ribs biryani karahi latte toastie"],
  ["ramen last spring", "Ramen, March to May 2026 | miso tonkotsu"],
  ["where was that amazing ramen", "8 or more, Ramen | tonkotsu miso"],
  ["when was i last at noodle yard", "Noodle Yard | tonkotsu cold"],
  ["when did i last have ramen", "Ramen | miso tonkotsu cold"],
  ["last time at spice house", "Spice House | biryani naan"],
  ["how many times have i been to spice house", "count, Spice House | biryani naan"],
  ["average score at the old lamp", "Average score, The Old Lamp | pie roast"],
  ["how much do i spend on average at bean corner", "Average price, Bean Corner | toast latte"],
  ["what did i spend with sam", "Price, Sam | ribs naan"],
  [
    "what did i spend this year",
    "Price, 2026 | toast pie ribs biryani karahi latte toastie roast sushi pizza miso tonkotsu cake naan",
  ],
  ["what did i spend last year", "Price, 2025 | cold"],
  ["spend in leeds in november", "Price, Leeds, November 2026 | biryani karahi latte"],
  ["ramen in york", "Ramen, York | miso"],
  ["what did i have in york with sam", "York, Sam | ribs"],
  ["where did i go last weekend", "19 to 20 December 2026 | pie"],
  ["what did i love at spice house", "Loved it, Spice House | biryani"],
  ["dishes i loved in autumn", "Loved it, September to November 2026 | ribs biryani latte roast"],
  ["what did i spend at spring", "Price, Spring | cake"],
  ["what did i spend in spring", "Price, March to May 2026 | miso tonkotsu cake"],
  ["where did i go with april", "April | pie"],
  ["where did i go in april", "April 2026 | tonkotsu cake"],
  ["where did i go last april", "April 2026 | tonkotsu cake"],
  [
    "how much did i spend on wine in leeds",
    "Price, Leeds ? wine | toast pie biryani karahi latte roast tonkotsu cake naan cold",
  ],
  [
    "how much did i spend on lunch in november",
    "Price, November 2026 ? lunch | ribs biryani karahi latte toastie",
  ],
  ["where did i go with bob", "nothing"],
  ["ramen with bob", "Ramen ? bob | miso tonkotsu cold"],
  ["ramen without tom", "Ramen ? without tom | miso tonkotsu cold"],
  ["ramen or sushi", "Ramen ? or sushi | miso tonkotsu cold"],
  ["what did i spend on ramen and sushi", "Price, Ramen ? and sushi | miso tonkotsu cold"],
  ["wher did i hav ramen", "Ramen | miso tonkotsu cold"],
  ["what did i spend in novmber", "Price, November 2026 | ribs biryani karahi latte toastie"],
  ["when was i at noodel yard", "Noodle Yard | tonkotsu cold"],
  ["pizza with tom", "Pizza, Tom | pizza"],
  ["pubs in leeds", "Pub or bar, Leeds | pie roast"],
  ["what indian food have i had", "Indian | biryani karahi naan"],
  ["where did i have a biryani", "Biryani | biryani"],
  ["what did i give 9 or more", "9 or more | ribs tonkotsu"],
  [
    "where did i spend over £20",
    "Price ? over £20 | toast pie ribs biryani karahi latte toastie roast sushi pizza miso tonkotsu cake naan cold",
  ],
  ["how much was the rib eye", "Price, Rib eye | ribs"],
  ["what did i order at oak gril", "Oak Grill | ribs pizza"],
  ["anything with chicken", "Chicken | biryani"],
  ["everywhere i went with tom this year", "Tom, 2026 | roast pizza"],
  ["how much on coffees in december", "Price, Coffee, December 2026 | toast"],
  ["roast dinner", "Roast | roast"],
  [
    "how much did sams birthday cost",
    "Price ? sams ? birthday | toast pie ribs biryani karahi latte toastie roast sushi pizza miso tonkotsu cake naan cold",
  ],
  [
    "what did i spend on fridays",
    "Price ? fridays | toast pie ribs biryani karahi latte toastie roast sushi pizza miso tonkotsu cake naan cold",
  ],
  [
    "what did i spend on a sunday",
    "Price ? sunday | toast pie ribs biryani karahi latte toastie roast sushi pizza miso tonkotsu cake naan cold",
  ],
  ["what did tom pay at oak grill", "Price, Oak Grill ? tom | ribs pizza"],
  ["what did tom and i spend at oak grill", "Price, Tom, Oak Grill | pizza"],
  [
    "what did i spend in leeds and york",
    "Price, Leeds or York | toast pie ribs biryani karahi latte roast sushi pizza miso tonkotsu cake naan cold",
  ],
  ["where did i have the tarka dal", "Tarka dal | biryani"],
  ["how many ramens have i had", "count, Ramen | miso tonkotsu cold"],
  [
    "what did i spend in november and december",
    "Price, November to December 2026 | toast pie ribs biryani karahi latte toastie",
  ],
  ["cosy corner", "nothing"],
];
/** Written at the same time and never tuned on. */
const kept: [string, string][] = [
  ["whats the best ramen ive had", "Ramen | tonkotsu miso cold"],
  ["who did i have sushi with", "Sushi ? who | sushi"],
  ["flat white", "Flat white | toast latte"],
  ["how much have i spent on coffee this month", "Price, Coffee, December 2026 | toast"],
  ["did i like the steak pie at the old lamp", "Steak pie, The Old Lamp | pie"],
  ["where did we go with tom and priya", "Tom, Priya | roast"],
  ["what was that place with the great roast in october", "8 or more, Roast, October 2026 | roast"],
  ["what did i eat yesterday", "26 December 2026 | "],
  ["what did i have on christmas eve", "nothing"],
  ["total spent with ana", "Price, Ana | miso naan"],
  ["how many places have i been to in york", "places, York | ribs sushi pizza miso"],
  ["ramen since may", "Ramen, Since 1 May 2026 | miso"],
  ["what did i spend between may and august", "Price, May to August 2026 | sushi pizza miso"],
  ["ramen in 2025", "Ramen, 2025 | cold"],
  ["november 2025", "November 2025 | cold"],
  ["what did i have last november", "November 2026 | ribs biryani karahi latte toastie"],
  ["what did i spend in november last year", "Price, November 2025 | cold"],
  ["bad pizza", "4 or less, Pizza | pizza"],
  ["never order again", "Not again | biryani pizza naan"],
  ["whats my average rating for ramen", "Average score, Ramen | miso tonkotsu cold"],
  ["how much did oak grill cost", "Price, Oak Grill | ribs pizza"],
  ["resturants in york", "Restaurant, York | ribs sushi pizza miso"],
  ["cheapest ramen", "Ramen ? cheapest | miso tonkotsu cold"],
  ["sushi in the summer", "Sushi, June to August 2026 | sushi"],
  ["where did mum and i go", "Mum | cake"],
  ["where did i take mum in spring", "Mum, March to May 2026 ? take | cake"],
  ["bakeries ive been to", "Bakery | toastie"],
  [
    "what did i spend in the last 3 months",
    "Price, Since 27 September 2026 | toast pie ribs biryani karahi latte toastie roast",
  ],
  ["spent last month", "Price, November 2026 | ribs biryani karahi latte toastie"],
  ["what did i spend last week", "Price, 14 to 20 December 2026 | pie"],
  [
    "what did i spend each month",
    "Price ? each month | toast pie ribs biryani karahi latte toastie roast sushi pizza miso tonkotsu cake naan cold",
  ],
  ["did i have sushi before june", "Sushi ? before june | sushi"],
  ["what have i had thats not ramen", "nothing"],
  ["loved ramen", "Loved it, Ramen | miso tonkotsu"],
  ["how often do i go to bean corner", "count, Bean Corner | toast latte"],
  ["what did i spend last time i was at spice house", "Price, Latest visit, Spice House | biryani"],
  ["tacos", "Tacos | "],
];

/** Written after the rules, and never tuned on. */
const later: [string, string][] = [
  ["where did i go on friday", "25 December 2026 | "],
  ["what did me and ana spend", "Price, Ana | miso naan"],
  ["when did i go to the old lamp with tom", "The Old Lamp, Tom | roast"],
  ["which cafe has the best flat white", "Coffee, Flat white | toast latte"],
  ["burger with sam", "Burger, Sam | "],
  ["how much did me and tom spend at oak grill", "Price, Tom, Oak Grill | pizza"],
  ["what did i think of the gyoza", "Gyoza ? think | tonkotsu"],
  ["did i like noodle yard", "Noodle Yard | tonkotsu cold"],
  ["amazing food in york this summer", "8 or more, York, June to August 2026 | "],
  ["what did i spend in march", "Price, March 2026 | "],
  ["last 2 visits to noodle yard", "Noodle Yard ? last 2 | tonkotsu cold"],
  ["where did i eat in manchester", "Manchester | "],
  ["what did i spend with ana and sam", "Price, Ana, Sam | naan"],
  ["things i didnt like in york", "Not again, York | pizza"],
  ["what did we have on 21 november", "21 November 2026 | biryani"],
  ["yesterdays lunch", "26 December 2026 ? lunch | "],
  ["miso ramen", "Miso ramen | miso cold"],
  ["where was i on valentines day", "nothing"],
  ["what was that sushi place called", "Sushi | sushi"],
  [
    "best meal of 2026",
    "2026 | ribs tonkotsu biryani roast miso pie toast latte sushi toastie karahi cake naan pizza",
  ],
];

it.each(tuned)("%s", async (text, answer) => expect(await ask(text)).toBe(answer));
describe("not tuned on", () => {
  it.each(later)("%s", async (text, answer) => expect(await ask(text)).toBe(answer));
  it.each(kept)("%s", async (text, answer) => expect(await ask(text)).toBe(answer));
});

describe("leaves out what it was told to leave out", () => {
  const all =
    "toast pie ribs biryani karahi latte toastie roast sushi pizza miso tonkotsu cake naan cold";
  it.each([
    ["What did I spend other than at Oak Grill?", "other than at Oak Grill"],
    ["what did i spend on food but not coffee", "but not coffee"],
    ["what did i spend not including takeaways", "not including takeaways"],
    ["what did i spend not counting oak grill", "not counting oak grill"],
    ["what did i spend except ana and tom", "except ana and tom"],
    ["what did i spend except with ana, tom and sam", "except with ana, tom and sam"],
    ["what did i spend apart from sushi and ramen", "apart from sushi and ramen"],
    ["what did i spend excluding leeds", "excluding leeds"],
    ["what did i spend outside leeds", "outside leeds"],
    ["what did i spend besides november", "besides november"],
    ["what did i spend without the ramen with ana", "without the ramen with ana"],
    ["what did i spend that isn't coffee", "isn't coffee"],
    ["what did i spend minus coffee", "minus coffee"],
    ["what did i spend on everything bar coffee", "bar coffee"],
    ["what did i spend exept at oak grill", "exept at oak grill"],
    ["what did i spend with coffee excluded", "coffee excluded"],
    [
      "what did i spend not counting what i had at oak grill",
      "not counting what i had at oak grill",
    ],
    ["apart from oak grill, what did i spend", "apart from oak grill"],
  ])("%s", async (text, missed) => expect(await ask(text)).toBe(`Price ? ${missed} | ${all}`));
  it.each([
    [
      "Apart from coffee, what did I spend in November?",
      "Price, November 2026 ? Apart from coffee | ribs biryani karahi latte toastie",
    ],
    ["ramen in 2026 but not with ana", "Ramen, 2026 ? but not with ana | miso tonkotsu"],
    ["what did i spend in 2025, minus december", "Price, 2025 ? minus december | cold"],
    ["what other ramen have i had", "Ramen ? other | miso tonkotsu cold"],
    ["what have i never had with ana", "nothing"],
  ])("%s", async (text, answer) => expect(await ask(text)).toBe(answer));
});

describe("a town and a place with its name", () => {
  const diary = askedDiary(
    {
      cafe: ["York Cafe", "Coffee", york],
      grill: ["Oak Grill", "Restaurant", york],
      noodles: ["Noodle Yard", "Restaurant", leeds],
      soho: ["Headingley Kitchen", "Restaurant", leeds],
    },
    {
      cafe: { place: "cafe", on: "2026-12-01", score: 7, pence: 500 },
      grill: { place: "grill", on: "2026-11-01", score: 7, pence: 2000 },
      noodles: { place: "noodles", on: "2026-10-01", score: 7, pence: 1000 },
      kitchen: { place: "soho", on: "2026-09-01", score: 7, pence: 1000 },
    },
  );
  it.each([
    ["What did I spend in York?", "Price, York | cafe grill"],
    ["what did i spend near york", "Price, York ? near | cafe grill"],
    ["what did i spend around york", "Price, York ? around | cafe grill"],
    ["how many times have i been to york", "count, York | cafe grill"],
    ["what did i spend in york cafe", "Price, York Cafe | cafe"],
    ["what did i spend at york cafe in york", "Price, York Cafe, York | cafe"],
    ["what did i spend at york", "Price, York Cafe | cafe"],
    ["what did i spend in headingley", "Price, Headingley | "],
  ])("%s", async (text, answer) => expect(await ask(text, diary)).toBe(answer));
});

describe("foods that sound alike", () => {
  const diary = askedDiary(
    { oak: ["Oak Grill", "Restaurant", york] },
    {
      peas: { place: "oak", on: "2026-12-01", score: 7, dishes: { "Mushy peas": undefined } },
      pear: { place: "oak", on: "2026-11-01", score: 7, dishes: { "Pear tart": undefined } },
      chilli: {
        place: "oak",
        on: "2026-10-01",
        score: 7,
        dishes: { "Chilli con carne": undefined },
      },
      daal: { place: "oak", on: "2026-09-01", score: 7, dishes: { "Tarka daal": undefined } },
    },
  );
  it.each([
    ["where did i have pear", "Pear | pear"],
    ["where did i have peas", "Peas | peas"],
    ["where did i have dal", "Dal | daal"],
    ["where did i have corn", "nothing"],
  ])("%s", async (text, answer) => expect(await ask(text, diary)).toBe(answer));
});

describe("sweet shops and juice bars", () => {
  const diary = askedDiary(
    {
      sweets: ["Test Fudge Co", "Sweets and desserts", york],
      juice: ["Test Squeeze", "Drinks", york],
      bar: ["Test Tap", "Pub or bar", york],
    },
    {
      fudge: { place: "sweets", on: "2026-12-01", score: 7, pence: 500 },
      juice: { place: "juice", on: "2026-11-01", score: 7, pence: 400 },
      pint: { place: "bar", on: "2026-10-01", score: 7, pence: 600 },
    },
  );
  it.each([
    ["sweet shops in york", "Sweets and desserts, York | fudge"],
    ["what did i spend at dessert places", "Price, Sweets and desserts | fudge"],
    ["sweets and desserts", "Sweets and desserts | fudge"],
    ["juice bars", "Drinks | juice"],
    ["how many juice bars have i been to", "places, Drinks | juice"],
    ["bubble tea shops in york", "Drinks, York | juice"],
    ["bars in york", "Pub or bar, York | pint"],
  ])("%s", async (text, answer) => expect(await ask(text, diary)).toBe(answer));
});

describe("words in another script", () => {
  const diary = askedDiary(
    { oak: ["Oak Grill", "Restaurant", york], ryu: ["龍麺", "Restaurant", leeds] },
    {
      misaki: { place: "oak", on: "2026-12-01", score: 7, people: ["美咲"], pence: 1000 },
      ivan: { place: "ryu", on: "2026-11-01", score: 7, people: ["Иван", "Ana"], pence: 1000 },
    },
  );
  it.each([
    ["What did I spend with 美咲?", "Price, 美咲 | misaki"],
    ["What did I spend with 健太?", "Price ? 健太 | misaki ivan"],
    ["what did i spend with иван", "Price, Иван | ivan"],
    ["what did i spend at 龍麺", "Price, 龍麺 | ivan"],
    ["what did i spend with Ana美咲", "Price ? Ana美咲 | misaki ivan"],
    ["what did i spend on 🍜", "Price ? 🍜 | misaki ivan"],
  ])("%s", async (text, answer) => expect(await ask(text, diary)).toBe(answer));
});
