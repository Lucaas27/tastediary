# Your best dish is kept on its visits

## Decision

- "Your best ramen" is an order of places for one dish. It is about the dish, never the place's score.
- Where a place comes is an optional field on one of its visits, `bests`: `{ dish, at }`. The lowest `at` is the best. An entry without `at` is a "No thanks" to that dish.
- So the order goes to the account with the diary, works without signal, and is there on a new phone. Moving one place writes one visit: it gets a number between its neighbours.
- `dish` is a group, worked out in `app/src/dish-groups.ts`: all coffee, a kind of food such as ramen, or the words of one dish. It is saved in accounts, so what a group means never changes. A new one may be added.
- After a save, the app asks two questions at most: against the best, and then the middle of the rest. What is left open is guessed from your own dish rating, score and date. It asks once for each place.
- With friends, everyone keeps their own order. `best_with` says who chose whom for which dish. Two people see each other's only while both chose the other and both are at each other's table.
- They get the place and where it came. Never the dish as you wrote it, the day, a score or a price. Places added by hand, places whose score you hide and visits they reported are left out.
- The server gives an order only when asked. The phone never saves someone else's.

## Why

The diary already saves, exports, deletes and settles two phones. An order with a table of its own would need all of that again, and would still name visits that might be gone.

A friend's yes to sharing a table was for meals together and averages. An order is made from the whole diary, so it needs a yes of its own from each side.

## Rejected

- **Only on the phone.** It would be lost with the phone, and friends couldn't see it.
- **Working it out from scores.** A place's score is about the whole visit.
- **Asking until it is certain.** With eight places that takes four questions after a meal.
- **One order for all friends.** Someone would move what another person thought.

## The cost

- Deleting the visit with a "No thanks" lets the app offer that dish again.
- If two phones change the order without signal, each visit takes its latest change, so a place may end up one away from where you put it. Holding its row fixes that.
- An older version of the app passes the field on and shows nothing of it.
