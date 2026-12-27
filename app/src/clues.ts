import { isListOf } from "./records";
import { readSetting, saveSetting } from "./settings";

// Ready-made clues for a surprise dinner. We wrote them, so they work without signal and are sent
// nowhere until someone makes the link. Each must make sense straight away, point to the food, and be
// true of nearly any such place. None may name a place.

type Four = [first: string[], second: string[], third: string[], extra: string[]];

export const clueKinds = [
  "Noodles",
  "Pizza",
  "Curry",
  "Burgers",
  "Sushi",
  "Something else",
] as const;
export type ClueKind = (typeof clueKinds)[number];

/** For each box in the form, the ones that suit it. The first two are from the approved mockup. */
export const readyClues: Record<ClueKind, Four> = {
  Noodles: [
    ["You’ll need both hands", "Two sticks will help", "Get ready to twirl"],
    ["Don’t wear white", "Napkins are your friend", "Watch out for splashes"],
    ["It’s loud, in a good way", "Slurping is a compliment", "Long ones are said to bring luck"],
    ["You can drink what’s left", "Your glasses may steam up", "In broth or fried? You choose"],
  ],
  Pizza: [
    ["No cutlery needed", "It arrives in a circle", "It’s cut like a cake"],
    ["Fight for the last slice", "Think triangles", "Choose your toppings"],
    ["Crusts are not optional", "It’s hotter than it looks", "Yes or no to pineapple?"],
    ["Good cold for breakfast too", "Cheese will stretch", "Straight from a very hot oven"],
  ],
  Curry: [
    ["Bring a big appetite", "You’ll want to scoop", "Mild, medium or hot?"],
    ["Keep water close", "How brave are you?", "Rice or bread? Have both"],
    ["Your coat will remember", "Mild is allowed", "You’ll smell the spices first"],
    ["The bread is half the fun", "There may be mango", "Yoghurt puts out the fire"],
  ],
  Burgers: [
    ["It needs a firm grip", "Two hands, no shame", "You’ll need to open wide"],
    ["It comes in layers", "Taller than your mouth", "Something crispy on the side"],
    ["Expect sauce on your chin", "Ask for extra napkins", "Say yes to the cheese"],
    ["Someone will steal your chips", "Pickles, yes or no?", "A bun holds it all together"],
  ],
  Sushi: [
    ["Small bites, big flavour", "One mouthful at a time", "Almost too pretty to eat"],
    ["Mind the green stuff", "Dip it, don’t drown it", "Chopsticks or fingers, both are fine"],
    ["Rice is involved", "Nothing needs cutting", "Some of it comes rolled up"],
    ["The chef has sharp knives", "Soy sauce at the ready", "The pink stuff is ginger"],
  ],
  "Something else": [
    ["Come hungry", "Skip the afternoon snack", "No cooking for you that day"],
    ["You haven’t been here before", "I think you’ll love it", "I can’t wait to take you here"],
    ["Save room for pudding", "Wear something comfy", "You’ll want to try mine too"],
    ["I picked it for the pudding", "It made me think of you", "I already know what I’m having"],
  ],
};

/** The ready-made ones that this phone has sent, the latest last. */
function sent() {
  try {
    const saved: unknown = JSON.parse(readSetting("surprise-clues") ?? "[]");
    return isListOf(saved, (one): one is string => typeof one === "string") ? saved : [];
  } catch {
    return [];
  }
}

/** One for each box: the first that was never sent, or else the one sent longest ago. */
export function suggestClues(kind: ClueKind) {
  const before = sent();
  return readyClues[kind].map(
    (ideas) => [...ideas].sort((a, b) => before.indexOf(a) - before.indexOf(b))[0] ?? "",
  );
}

/** Another one for this box, and the first again after the last. */
export function anotherClue(kind: ClueKind, box: number, now: string) {
  const ideas = readyClues[kind][box] ?? [];
  return ideas[(ideas.indexOf(now) + 1) % ideas.length] ?? now;
}

const all = new Set(Object.values(readyClues).flat(2));

/** So that the next surprise starts with others. Only our own words are kept, never someone's. */
export function noteCluesSent(clues: string[]) {
  const ours = clues.filter((clue) => all.has(clue));
  const others = sent().filter((clue) => !ours.includes(clue));
  saveSetting("surprise-clues", JSON.stringify([...others, ...ours]));
}
