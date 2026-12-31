# Places are cleaned, with three answers

**Status:** built, but the rules wait for Lucas's yes. Until then, a first list goes out with `--rules today`, which changes nothing about which places people see.

## Decision

- **A job of our own cleans Overture's places** before they reach a phone. It gives each place one of three answers, always with a reason: shown, search only, or removed. [Cleaning the list of places](../place-cleaner.md) explains how.
- **Removing needs proof.** A doubtful place is search only: off the map, but someone standing in it can still log it.
- **A possible home is the one exception.** It is removed without proof, because a pin could show where somebody lives.
- **A worse answer needs two of Overture's releases** that say so for the same reason. Closed for good, joined, and corrected by hand count at once. The first clean list doesn't wait, so it needs a person's yes.
- **A correction by hand wins over every rule.** It never says who asked.
- **A register that can't be read takes nothing away.** A place is lost from it only when its very own entry is gone.

## What differs from the design

[The design](../superpowers/specs/2026-12-29-clean-places-design.md) came first. These were chosen while building, after looking up real places:

- **Another business at the door never removes a place.** It is search only. The design removed it when it had no working website. But two can share a door, and of 62 that we looked up with a dead website, 4 were open.
- **A delivery service whose name doesn't say what it cooks is search only.** Before, it wasn't in the list at all.
- **A bakery that the register doesn't have, with no working website, is search only.** The design removed it as a possible home. Of 50 that we looked up, 12 were ordinary shops. Lucas chose this way out before we started, in case there were more than 10.
- **A restaurant, café or pub that matches a home by name alone is search only,** if it has a street address and a high score. This is 45 places. It is less strict about privacy than the design.
- **A score of exactly 0.77 counts as no score.** Overture gives it to everything that only Foursquare has. With a phone number and an address, but no match in the register, such a place is search only.
- **A dead website counts up to a score of 0.8,** not 0.6, if only one source has the place and the register doesn't. It never removes a place by itself.
- **Another name beside a surer place, with the same phone number or web page, is search only.** The two are never joined for that.
- **An entry that is closed for good loses to an open one of the same place,** even if the closed one was shown last month. Otherwise the open one would disappear with it. The ID then changes, and the old one goes in `replaces`.
- **A council that is no longer listed doesn't count as one that failed.** Otherwise one merger of councils would stop us from finding homes for good. Its places don't count as gone either.
- **The places that we looked up aren't in the repository.** The plan was to add them without the homes, but the gaps would give the homes away.

## What it does

In the UK, 319,060 places are shown, 68,190 are search only and 21,056 are removed. Today 391,406 are shown.

It misses three of its targets: too many removed places are open (20 of 200, 19 of them possible homes), too many shown ones aren't food (9 of 200), and Haggerston loses 2.3 points of OpenStreetMap's places on the map instead of at most 2. [How good it is](../place-cleaner.md#how-good-it-is) has all the numbers.

## Why

Before cleaning, about 1 in 10 places on the list had closed, and about 1 in 30 wasn't a place to eat. But no single sign proves that a place has closed. Someone who can't find a place that is open is worse off than someone who finds a closed one in the search. So most doubtful places leave only the map.

One bad month at Overture or in the register must never empty a town. That is why answers wait, and why a source that fails says nothing.

## Rejected

- **Two answers, kept or removed.** Every doubt would then either stay on the map or make a real place impossible to find.
- **A dead website, or no match in the register, as proof by itself.** Too many such places are open.
- **Removing every place with another business at its door.** Two can share a door. Of those without a website that we looked up, 52 had closed and 7 were open.
- **Everything that only Foursquare has as search only.** As many of those were open as closed.
- **Putting all possible homes in the search.** Someone's address would then still be one search away.
- **More rounds of mending the rules.** There were two. Each one fits the rules more to the places we looked up, and says less about the others.

## Settled on 31 December 2026

Lucas left these to us, and can change them:

- **Vans, stalls and mobile caterers that the register has at a private address stay removed.** 15 of the 19 open places among the possible homes are such ones. Their pin could be somebody's home.
- **The bakery rule stays,** although it takes open shops off the map. Without it, Haggerston would lose 1.7 points instead of 2.3.
- **The 45 restaurants, cafés and pubs** that match a home by name stay search only.

## Questions for Lucas

1. **Are these rules good enough to publish,** with three targets missed?
2. **A place on the map that turns out to be a possible home** stays there for one release more, like any other worse answer. Should it go at once?
