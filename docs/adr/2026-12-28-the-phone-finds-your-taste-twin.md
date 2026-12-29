# The phone finds your taste twin

## Decision

- Your taste twin is the one at your table whose average scores agree with yours most often. Agreeing means at most 1 point apart, as when comparing in a list. It takes five places that both scored, and agreeing on more than half of them. A tie goes to whoever shares more places with you.
- **The phone compares, and the server isn't told whom or what.** `GET /sharing/table-scores` gives the averages of everyone at your table for every real place, wherever it is. The question holds no place, town or name, and it is the same whoever your twin is.
- Nothing new is shared. These people see each other's average for each place already, once both agreed to a table. `sharesMeals` in `server/src/safety.ts` is the rule, so a block or a suspension ends it. Hidden scores and places added by hand are left out.
- The answer also names up to 50 places of 8 or more for each person, with the kind, the address and where it is. The phone has no names for places in towns it never looked at, and asking for them would say where to look.
- Someone who turned off their top three places has none of those names in it. The best of them are the same places, and would show on the same page.
- The phone keeps the averages like those around a town, for a week at most, and lets go of them when someone leaves the table. It never saves the names, as with the top three.
- Scores that wait for yours stay out, because `hidden-scores.ts` takes them out before anything is compared.
- Only you see your twin. Nothing tells the other person, and there is no notification.
- It is asked for once an hour at most: when Taste or the form for a visit opens. Your twin's page asks each time it opens.

## Why

`POST /sharing/scores` gives averages one town at a time, because "Where should I eat?" is about a town. Comparing two diaries that way would ask about every town someone has been to, which says far more about them than one question with no town in it.

The server has these averages, and gives them to the same people anyway. All that it learns is that a phone asked about its whole table.

## Rejected

- **The server finds the twin.** It would work out, and could log, whose taste is like whose. Hidden scores are also the phone's to know.
- **Asking town by town.** The questions would together say where someone goes.
- **Asking for one person.** It would say who the twin is.
- **Only what the phone has.** That is the last five towns and shared lists, so most twins would never be found, and the number of places would change with each search.
- **Asking the place files for the names.** Each file is an area of 3 km, so it would say where the twin's favourites are.
- **The averages without how many agree.** "Ana, 92%" can't be checked by anyone. "9 of 11 places" can.

## The cost

- The answer is larger than one for a town: about 70 KB before compression for someone with 1,000 places. Twenty people with 1,000 visits each cost under 60,000 rows read.
- The phone holds the averages of the whole table for up to a week, and not only of five towns.
- Without signal, your twin's page has no places that they loved.
- An older server doesn't know the question. The app then shows nothing of this.
