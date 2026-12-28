# What you add joins the meal

## Decision

- "Add how it was" makes an ordinary visit in the diary of whoever adds it. One optional field, `joins`, names the meal: whose, which visit, and the key the two have.
- Everyone named at that meal sees what was added: score, dishes and how each was, photos, and a note its author chose to share. That includes guests who don't share meals with each other.
- `maySeePart` in `server/src/safety.ts` is the one rule. It asks first whether you may see the meal, and then whether you may know that this person was there. A block, a suspension, a report or "I wasn't there" hides the part too.
- A visit is a meal or a part of one, never both. The first of two that join each other wins. A part counts only while its author is still at that meal, and is a meal of its own again afterwards.
- "I wasn't there" takes someone off the meal and off everything that others added to it.
- Two visits are never joined without a yes, also when they are to the same place on the same day.
- The meal is its author's. When they delete it or take a tag off, it ends for those people. What each added stays in their own diary.
- Tags on a joined visit stay as they are. The phone shows one meal, not two.

## Why

It counts in averages and Taste, and can be changed, exported and deleted, with no new code for any of that. Someone who leaves takes only their own part.

Keeping the tags means that an older app still shows what Ana added, as a meal of its own, and that taking it out of the meal loses nothing.

## Rejected

- **A meal that belongs to everyone, with a row of its own.** It needs rules for who may change or delete it, and older apps wouldn't know it.
- **Joining visits by itself when place and day match.** Two people can eat at the same place twice in a day, or on their own. It would also show a visit to people its author never chose.
- **Only the meal's author sees what was added.** The others at the table would see "Not yet" for someone who had answered.

## The cost

- Adding to a meal shows it to guests you may not know well. The form says so before you save.
- Someone tagged only in what a guest added can't join that, because it is part of a meal they can't see. `canJoin` tells their phone, without saying whose meal. What they add is a visit of its own.
- Two people who stop sharing still see what each added to someone else's meal. The question before stopping says so.
- If two people each have others joined to their own visit of the same meal, the two stay apart.
