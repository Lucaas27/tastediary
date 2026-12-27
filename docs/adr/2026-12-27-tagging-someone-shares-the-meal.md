# Tagging someone shares the meal

## Decision

- Tagging someone you share meals with shows them that visit. There is no switch, and the app says who will see it before it is saved. To keep a meal from someone, leave them off it.
- Sharing meals takes a yes of its own from both. People who already share scores are asked again, and an app from before meals only ever says yes to scores.
- When both have said yes, the server gives them one key. A tag names the person, the name in the diary and that key. It counts only while all three still fit. Stopping deletes the key, so agreeing again later doesn't bring old meals back.
- The visit in the diary is where a tag lives, in `sharedWith`. `meal_people` is worked out from it each time it is saved, as `list_entries` is from its lists.
- `maySeeMeal` in `server/src/safety.ts` is the one rule for who sees a meal. It includes `areApart`, so a block or a suspension always wins.
- Those there see the place, day, score, dishes and how each was rated, photos, and a note its author chose to share. Never the price. What lists show doesn't change.
- Guests are named to each other when both share meals with the author, even if they don't with each other. Everyone else is only counted.
- Someone can say that they weren't there. The meal goes from their app at once, and they can't be tagged on that visit again.

## Why

People asked for one Ana everywhere, who also sees the meals she was at. Two people at the same table know what was eaten and who was there, so this tells them little that is new. It is still a lot more than an average, so nobody gets it from a yes that was about scores.

An older app can take a name off a visit without knowing of the tag. Comparing the name as well means that taking Ana off always stops showing her the meal.

## Rejected

- **A switch on each visit to hide it.** It makes every meal a question, and forgetting it once shows what was meant to be private.
- **Matching names on the server.** It would then need everyone's names for each other, and could show a meal to the wrong Ana.
- **Naming guests who don't share meals with the author.** They never agreed to be in anyone's app.

## The cost

- Everyone who shares scores has to say yes once more.
- A meal that someone saw may still be on their phone until it next reaches the server.
