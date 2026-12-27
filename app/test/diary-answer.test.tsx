import { loadSmallAreas } from "../src/areas";
import { answerWords, closeLine, notesLine } from "../src/ask-words";
import { answerTo } from "../src/diary-answer";
import { examplesFrom } from "../src/diary-examples";
import { askedOf, readQuestion, without } from "../src/diary-question";
import { askedDiary, today } from "./fixtures/asked-diary";

const { entries } = askedDiary();
const leeds = { latitude: 53.7974, longitude: -1.5438 };
beforeAll(async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 27, 12), doNotFake: ["setTimeout"] });
  await loadSmallAreas();
});
afterAll(() => jest.useRealTimers());

async function say(...versions: string[]) {
  const { question } = await askedOf(versions, entries, today, leeds);
  const answer = answerTo(question!, entries);
  const { title, more } = answerWords(question!, answer);
  const notes = answer.inNotes.length > 0 ? [notesLine(answer.inNotes)] : [];
  return [title, ...more, ...notes, ...answer.close.map(closeLine)];
}

it.each<[string, string[]]>([
  [
    "Where did I have that great ramen last spring?",
    ["Noodle Yard, on 18 April. You gave it 9.", "2 visits to 2 places"],
  ],
  [
    "What did I spend eating out in November?",
    ["£92.50 over 4 visits", "1 more visit has no price, so it isn’t counted."],
  ],
  ["Where have I been with Ana?", ["Most recently Ramen Corner, on 3 May", "2 visits to 2 places"]],
  [
    "What should I not order again at Spice House?",
    ["Not again: Tarka daal and Plain naan", "2 visits"],
  ],
  [
    "Where did I have sushi with Tom?",
    [
      "No visit has both sushi and Tom.",
      "Sushi without Tom: 1 visit",
      "Tom without sushi: 3 visits",
    ],
  ],
  // The total never hides what it leaves out.
  [
    "what did i spend on wine in november",
    [
      "We didn’t understand “wine”.",
      "Without that: £92.50 over 4 visits",
      "1 more visit has no price, so it isn’t counted.",
    ],
  ],
  [
    "what did i spend in leeds in november",
    ["£44.50 over 3 visits", "1 visit has no location, so it isn’t counted."],
  ],
  ["what did i spend at daily loaf", ["That visit has no price."]],
  ["average spend at bean corner", ["£7.25 on average, over 2 visits"]],
  ["average score at spice house", ["6.5 on average, over 2 visits"]],
  [
    "how many places in york",
    ["3 places, over 4 visits", "1 visit has no location, so it isn’t counted."],
  ],
  ["where did i have tacos", ["No visit has tacos.", "Mentioned in a note: 1 visit"]],
  ["ramen in june", ["No visit fits all of this.", "Ramen on any date: 3 visits"]],
  ["vegan food", ["No visit has vegan food."]],
])("%s", async (text, words) => expect(await say(text)).toEqual(words));

it("takes the version of what was heard that it understands best", async () => {
  expect(
    await say("where did I have rah men with Anna", "where did I have ramen with Ana"),
  ).toEqual(["Ramen Corner, on 3 May. You gave it 8.", "1 visit"]);
});

it("finds more once a filter is taken off", () => {
  const question = readQuestion("ramen with ana", entries, today)!;
  expect(answerTo(question, entries).entries).toHaveLength(1);
  expect(answerTo(without(question, question.filters[1]!), entries).entries).toHaveLength(3);
});

it("offers only examples that the diary can answer", () => {
  expect(examplesFrom(entries, today)).toEqual([
    "Where did I have that great rib eye in November?",
    "What did I spend eating out in November?",
    "Where have I been with Tom?",
    "What should I not order again at Spice House?",
  ]);
  expect(examplesFrom([], today)).toEqual([]);
  const alone = entries.filter(({ visit }) => visit.id === "karahi");
  expect(examplesFrom(alone, today)).toEqual(["What did I spend eating out in November?"]);
});
