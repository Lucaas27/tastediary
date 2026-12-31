# Place files can come from clean lists, checked away from the machine that makes them

## Decision

- `place-cleaner/` makes a clean list for each country on the VPS. `place-data/` can build the phones' files from these lists instead of from Overture. **This is off** until the repository variable `CLEAN_LISTS` is `yes`. Without it, the monthly job works as before.
- **The VPS can only offer a list.** The publisher reads it as if a stranger wrote it: one wrong line refuses the whole list. The key that publishes to phones stays in GitHub.
- **Each country is checked by itself.** One with a problem goes out with its last published list, and the others with their new one. If a country has no last list to fall back on, nothing is published.
- **We keep a copy of each list that goes out,** in the `places` bucket, where the VPS can't reach. The next list is compared with that copy.
- **A list stops** when it is missing, more than seven days old or badly formed, when too much changed since the copy, or when it fails the checks that today's build has. `docs/place-data.md` has the limits.
- A person can accept a big drop or many changed names and websites. Nothing lets a missing well-known place, an old list or a badly formed one through.
- Corrections in `place-cleaner/corrections.json` are put on the list again when publishing, so a place can go without waiting for the next list.

## Why

The VPS opens pages that strangers wrote. Whoever got into it could keep every place and change only where its links lead. So what it hands over is checked where it has no key, against a copy that it can't change. And one bad country shouldn't keep new places from all the others.

## What it can't do

- A few changed names or links pass the checks, because an ordinary month changes some too.
- The limits are guesses until two real lists can be compared.
- A country that keeps its last list gets no news from Overture that month.
- A country with no copy stops everything. When a second country is added, its first list must be good before anything else goes out.

## Rejected

- **Trusting the VPS, or letting it publish.** One break-in there would reach every phone.
- **Holding back every country when one fails.** A problem in one country says nothing about the others.
- **Comparing with a copy that the VPS keeps.** Whoever changed the list could change the copy too.
