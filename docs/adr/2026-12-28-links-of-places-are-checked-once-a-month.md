# Links of places are checked once a month, away from any key

## Decision

- A place's row in the place files can hold a website, a menu and an Instagram page. Until 28 December 2026 it could hold a phone number and a Facebook page too. They come tenth and last, after the exact kind. `PackedLinks` in `app/src/squares.ts` says what each value means, and `app/src/link-format.ts` writes and reads them.
- **A website goes in only once somebody looked at it.** The monthly job opens each one, and looks for a link to a menu on that page. It keeps the link, never the menu.
- **A wrong menu is worse than none.** A link that doesn't say "menu" counts only if its page shows one. See `docs/place-data.md`.
- **A website goes when its name no longer exists, or after it fails on two different days.** One that only turns programs down stays.
- What we know about each website is in `websites.json` in the `places` bucket, beside the versions. Only the job can read it.
- **GitHub opens the websites, on one machine.** Lucas chose this on 28 December 2026, after a day with a small server of ours. Its terms keep its machines for building, testing and publishing a project. This makes files that we publish, but it is a known risk: GitHub could object, and it also holds our code, builds and deploys. Don't split the check over several machines.
- **The check is a job of its own, on a machine that never gets a key.** The next job reads what it found as if a stranger wrote it, and downloads it outside the folder with our code. The two share no cache, and a check that didn't finish counts for nothing.
- If the check fails or runs out of time, the places still go out with the last good links.
- **It looks at most one page deeper for a menu,** and only when a link gives a good reason. It takes a branch's menu only from a page with that place's postcode.
- The check is polite: it follows `robots.txt`, opens one page at a time on each site, with a second between them, and calls itself TasteDiaryBot. `https://tastediary.app/bot` says what it does and how to stop it.

## Why

About a quarter of the websites in Overture are dead, and most of those have a name that nobody owns any more. A button that leads nowhere, or to whoever bought the name, is worse than none.

Anyone can put a website in Overture's sources, so the check opens pages that strangers chose. A page could try to reach a private address, never end, or attack the program that reads it. The check refuses private addresses, after redirects too, and stops at 1 MB and 20 seconds. If something still got through, it would find no key and could at most lie about links, which must still be ordinary web addresses.

## What it can't do

- A place that closed and whose name was sold to someone else still has a website that works. We only leave out its menu when the address now leads to another name.
- Menus that a site shows without a link, or only with a program in the page, aren't found. The one exception is a menu at `/menu`, which it tries when a front page has no links at all.
- The check runs from GitHub's machines in other countries. A website that only answers in the UK looks dead, and goes after two months.

## Rejected

- **Opening the websites from a small server of ours.** It worked, and it kept this away from GitHub's terms, but it is one more machine to look after. On the same 149 websites, 84 worked from there and 82 from GitHub.
- **Running a browser to see menus that a program draws.** In a sample, it would have found a menu on up to 9% of the websites that work, but it takes many times as long for each page.
- **Opening more sites at once.** It doesn't end sooner, because one company's machines still get at most eight requests at once. On a slow server answers would wait so long that good websites look dead.
- **A Menu button for a menu on the front page.** It would open the same page as Website.

- **Checking on the phone when someone opens a place.** It would tell each website that someone looked at the place.
- **Checking on our server.** It has a daily limit that people need, and would keep a record of what someone looked at.
- **The check and the upload in one job, with the key only in the last step.** A page that broke out of the first step could wait for the second.
- **Showing the menu itself.** It belongs to the place, and goes out of date.
- **Showing every website that we haven't looked at.** A quarter would be dead.
