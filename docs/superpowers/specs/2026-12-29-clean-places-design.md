# Clean places, ready for the world

**Status:** approved by Lucas on 29 December 2026, with Dagster. Step 1's cleaning, publisher and app are built, and Lucas said yes to the rules on 31 December 2026. The rest of the VPS isn't built.

## Why

TasteDiary should one day know places all over the world. Two things stand in the way:

- **The list isn't clean.** Closed places, things that aren't places to eat, and places listed twice all bother Lucas. Every new country would bring more of them.
- **Cloudflare's free limits are shared by all of Lucas's apps.** Today's small files would become about 500,000 uploads a month for the world, and each phone asks for many of them.

So: clean the list first, in a job that stands apart from the app and runs on Lucas's own server (the VPS). Cloudflare only hands out the finished files.

## The order

| Step | What | Needs an app update |
|---|---|---|
| 1 | The cleaning job on the VPS, and a clean UK. Phones ask for a new version once a day | For once a day, and for places that were joined |
| 2 | Sweden, through the same job, in today's files | No |
| 3 | Fewer, larger files | Yes |
| 4 | More countries, one at a time | No |

Lucas chose this order on 29 December 2026. Sweden must be out before his trip in February 2027. Steps 3 and 4 have no date.

**Not in this:** adding places that Overture lacks, a "this place has closed" button in the app, n8n, Kafka, a live search service, prices and towns in Sweden (they are in [the Sweden design](2026-12-29-sweden-design.md)), and places offline.

**What would make this a failure:** real places that disappear, a month in which phones get worse data than before, or the key that changes what phones get on a machine that opens strangers' pages.

## What we know

Measured on 29 December 2026 in Overture's release of 16 December. "Kept" is what today's rules let through.

| | UK | Sweden |
|---|---|---|
| Places kept | 389,944 | 48,504 |
| Left out already, marked as closed for good | 13,276 | 2,461 |
| Overture's own score below 0.6 | 29,471 (8%) | 5,508 (11%) |
| Same name within about 100 m | 2,937 | 479 |
| Name ends like a company's, such as "Ltd" or "AB" | 3,544 | 1,187 |
| Score below 0.6, one source, no website or social page | 10,902 | 1,997 |

- In 45 random names with a score below 0.7, about 1 in 15 in the UK and 1 in 10 in Sweden wasn't a place to eat. Above 0.9 there were almost none.
- **Nobody knows how many have closed.** Step 1 starts by measuring it.
- The hygiene register had only 57%, 75% and 14% of OpenStreetMap's places in our three test areas. So a place that isn't in it may well be open.
- The world has about 9.9 million places. That is a sample, not a count.

## How it fits together

```
VPS                                              GitHub                    Cloudflare
 collect ─ tidy ─ evidence ─ join ─ decide        build the app's files     hands them out
    │                 ▲                           check, then publish
    └── memory ◄──────┤                                 ▲
                 website check                          │
                 (walled off)            clean list ────┘
```

1. **Collect:** read Overture's newest release, one country at a time: everything with a score of at least 0.5, as today, and every place that we knew already, whatever its score is now.
2. **Tidy:** names, addresses and kinds, as `place.ts` does today.
3. **Evidence:** what the website, the hygiene register and last month say about each place.
4. **Join:** put double entries together.
5. **Decide:** shown, search only, or removed. Always with a reason.
6. **Hand over:** one compressed file for each country, the *clean list*.
7. **Publish:** a short job on GitHub reads the clean lists, builds the files that phones get, checks them, and switches to them.

### Three parts that share no code

| Part | Where the code lives | Where it runs | Knows about |
|---|---|---|---|
| The cleaning job | A new folder, `place-cleaner/`, an npm project of its own | VPS | Overture, evidence, rules. Nothing about the app |
| The publisher | `place-data/`, which loses what moves out | GitHub | The clean list, and the app's files |
| The app and server | `app/`, `server/` | Phones, Cloudflare | Only the finished files |

It stays in the same repository, so one pull request can change both sides of the hand-over and the same checks run on it. `place-cleaner/` must not import from `app/` or `place-data/`, and a test says so.

### The clean list

One compressed file for each country, with one JSON object on each line, and a small description beside it.

- **Each place:** ID, name, kind, food, address, position, website, menu, Instagram, `shown` or `search`, the reason, how sure we are from 0 to 1, and the IDs it `replaces`.
- **The description:** the format's number, the country, Overture's release, when it was made, the commit that made it, and counts of every decision and reason.
- Removed places aren't in it. They are in the job's memory, with their reason.
- The publisher refuses a format number that it doesn't know. Fields may be added. Changing what one means takes a new number.
- The publisher reads it as if a stranger wrote it, as it does with `looks.ndjson` today.

## Cleaning

### The three answers

| Answer | On the map and in "Where should I eat?" | In the search |
|---|---|---|
| Shown | Yes | Yes |
| Search only | No | Yes, lower down |
| Removed | No | No |

**Search only works in every version of the app without an update.** The map and "Where should I eat?" already leave out places with a score below 0.5 (`sureEnough` in `uk-places.ts` and `where-to-eat.ts`). Today the job lets none of those through. From now on it writes 0.4 for a place that is search only, and at least 0.5 for one that is shown.

Two things need the update of step 1. Until then, a search-only place can still be among the suggestions before someone types, and a near one can stand above a shown one further away. After it:

- Search-only places aren't suggested before someone types, and aren't guessed as the place someone is at (`seem-here.ts`). Saying a name by voice still finds them, like typing.
- Among names that fit equally well, shown ones come first.

**The rule for doubt:** removing needs proof. Without proof a doubtful place is search only, so someone standing in it can still log it.

### Double entries

Two entries are the same place only if all of these hold:

- They are within 100 m, and their names are the same once capitals, accents, company endings and "the" are gone, or one name is the other with the street or town added.
- They share something hard: the phone number, the exact page of a website that isn't a chain's front page, or the number and street.
- Nothing speaks against it, such as different numbers in the same street or different units.

What to do:

- **All three hold:** they become one. The entry that was in last month's list wins, so that IDs don't jump about. Otherwise it's the one with the most evidence. It takes over a website or an address that it lacks, and lists the other's ID in `replaces`.
- **Same name and place, but nothing hard:** both stay, and the less sure one is search only. Stations and food courts really do have two of the same.

This keeps to [places are matched by their ID, never by name](../../adr/2026-12-23-real-places-are-matched-by-id.md): nobody's visits are ever joined by a guess. The decision needs a new paragraph that says what the job may do with the public list.

**Someone who has saved a place whose entry was replaced** keeps their visit as it is. Until they update the app, its buttons for website and menu can disappear. In the update of step 1, the phone looks through `replaces`: the saved place gets its buttons back, has one pin instead of two, and is the one that a new visit goes to. The saved ID never changes.

**In lists, shared meals and scores,** the old ID keeps working too:

- The file that our server reads for links (`links`) also has the old IDs, each in the square where the old entry was. So `replaces` holds the old position beside the ID, and the check that compares that file with the squares must know about it.
- A friend's average for an old ID counts for the place that replaced it in "Where should I eat?". Two people's averages under different IDs are still never added up.

`replaces` goes into the files as an eleventh value of a row, left out when there is none. Older versions ignore it.

### Not a place to eat

- **Removed:** the name clearly says something else, such as a parcel shop, a car wash or an awards company, **and** nothing speaks for food. For food speak: a match in the hygiene register, a menu, a word for food in the name, or a narrow category such as "ramen restaurant".
- **Search only:** the name is a company's, or the only thing that says food is a wide category, and there is no other evidence.
- **Removed for privacy, the one exception to the rule for doubt:** what may be someone baking or cooking at home, because a pin could show where they live, also in the search. That is a cake maker, baker or caterer with no sign of a shop: no opening hours or "visit us" on its website, no match in the register with a public address, and no chain. The register leaves out the address of homes, so a match without one says it too. Today's rules in `also-food.ts` stay. A real small bakery that goes this way can be added by hand.
- Words are listed for each language. A country without a list of its own gets no removals by name, only search only.

### Closed

**Removed** when one of these is true:

- Overture marks it as closed for good, as now.
- Its own website says that it has closed for good. The website check looks for a short list of plain sentences on the pages it opens anyway.
- The hygiene register had it, it has been gone from there for two releases, and its website doesn't work either. This needs a history, so it starts to count about three months after step 1.
- The register now has a business with another name at the same number and street, Overture has that one too, and the old one has no working website.

**Search only** when one of these is true:

- Overture says that it is closed for a while.
- The register has lost it, but its website works.
- Its website is dead, Overture's score is below 0.6, and nothing else speaks for it.
- Score below 0.6, one source, and no website, social page or register.

Never being in the register proves nothing, and a dead website alone proves nothing. Outside the UK there is no register yet, so fewer closed places will go. That is a known limit, not something to guess around.

### Gone from Overture, or scored lower

A place that we knew doesn't vanish because its score fell below 0.5 or a release left it out:

- **Its score fell:** the rules above decide, as for any other. Without anything that speaks for it, it is search only.
- **Missing from one release:** it stays as it was.
- **Missing from two:** if a new entry is the same place by the rules for double entries, the new one replaces it. Otherwise it is search only.
- **Missing from six,** with no working website and no register: removed.

### What makes us surer

A match in the hygiene register, or a website that works and names the place or its postcode, lifts a shown place to at least 0.9. So it comes earlier in the search and keeps its room on a crowded map.

### Corrections by hand

A file, like today's `owners-wishes.ts`: an ID, and "show", "search only", "remove", or a new name or link. It wins over every rule. The repository is public, so it never says who asked. It replaces `owners-wishes.ts`.

It is plain data, not code, and the publisher reads it too. So when an owner asks us to take something away, it goes out at once with the last published lists, without waiting for the VPS.

### Memory

A database file on the VPS, kept from month to month. For each place: when we first and last saw it, its evidence, last month's answer and reason, and what it was joined to. It takes over `websites.json`, so nothing learned so far is lost. There is nothing about people in it.

**An answer that got worse needs the same evidence in two of Overture's releases,** unless the proof is Overture's own mark, the website's own words or a correction by hand. Running twice on one release counts once. Where a rule above already asks for two, that isn't doubled. So one bad month can't empty a town. The first clean version is the exception: its checks are the hand-read samples and Lucas's yes.

## Evidence

### Websites

The check moves from GitHub to the VPS, with its rules as they are in `docs/place-data.md`. Two things change:

- **It runs all month, a part each day,** instead of once for two hours. A failed website is tried again on a later day, so a dead one goes within days, not after two months. New websites come first, so that they are ready by publishing day. Each website is still opened about once a month, except to try again.
- **It looks for "we have closed".** So the page about the bot must say so first: it now says that we keep whether the website works. Lucas approves the words.

GitHub's terms, which are a known risk today, no longer matter for this. For the world it would be about 50 hours a month, or under two hours a day.

### The hygiene register

The Food Standards Agency publishes the whole register daily, one file for each council, without a key. The job downloads it once a month and matches by name with position or postcode. We only use it as evidence: no place comes from it, and no hygiene rating is shown.

It is under the Open Government Licence. The credits page needs a line for it. **Before building, read [its terms](https://ratings.food.gov.uk/terms-and-conditions) for the exact words**, because we only saw a summary.

Another country's register can become evidence in the same way later.

## On the VPS

Checked on 29 December 2026, without changing anything: 2 cores that are almost idle, 9 GB of free memory, 93 GB free on `/data`, but only 8.5 GB on the main disk. So everything lives under `/data`.

- **A user of its own** for the job, which can't read Lucas's files or his other programs.
- **The website check has a container of its own.** It can reach the internet, but no private address and not the cloud provider's own address for machine settings (`169.254.169.254`). It gets a list of websites and can write only what it found. Dagster and the cleaning run in others, and never open a website of a place.
- **Limits** on memory, processor and disk for all of them, so that Lucas's other programs don't slow down.
- **Dagster** starts the full run on the 26th of each month, and on demand. Overture's releases are out by then. A plain timer starts the website check each day.
- **The code** comes from `main` before each full run. The repository is public, so this needs no key.
- **Setting it up is a script in the repository.** If the machine is lost, the script and the copy of the memory bring it back. The job can also be started by hand there. **Nothing runs on Lucas's Mac.**

**Lucas must say yes before anything on the VPS changes:** the new user, the containers, the timer, the tunnel and the keys below.

### When a run fails

- **Each stage saves its result** for each country: collect, tidy, evidence, join, decide, hand over. The next stage reads only that. A run that failed starts again at the stage that failed, not from the beginning.
- **A saved result is used again only for the same release of Overture, the same code and the same corrections by hand.** If one of them changed, that country starts again from collecting, so a list is never half old and half new.
- **A result counts only once it is complete.** One that was cut off halfway is thrown away.
- **Each country runs by itself,** and can be run again alone. If one fails, the others carry on. Running one again changes nothing in another's results, list or memory.
- **The memory changes last,** in one go for each country, once its list is in the inbox. So a failed run, or the same one twice, never counts as another month.
- Saved results are deleted after the next month's run has worked.
- **To publish one country again,** the publisher is started by hand with that country's name. The others go out with their last published lists, and that doesn't count as a problem.

### Dagster

Lucas chose an ETL tool so that he can see the stages. [Dagster](https://docs.dagster.io/) shows them; the cleaning stays our own code.

- **Each stage is a dataset for each country:** collect, tidy, evidence, join, decide, hand over. Dagster shows its counts, its checks and when it last ran.
- **Its buttons follow [the rules for a failed run](#when-a-run-fails):** go on from the stage that failed, or run one country again alone.
- **A failed check stops the next stage,** so a bad list is never handed over.
- **It starts our own commands** and reads the counts that they write. The same commands work without it, so the job can be started by hand, and another tool could take over.
- **It doesn't get Docker's controls.** So it can't start the website check, and only reads the file that the check left.
- **Try it first** with the UK on the VPS. One guide asks for 4 GB of memory for a small setup, and the cleaning needs some too. If both don't fit in what is free, come back to Lucas.

**Seeing it from anywhere:** Dagster has no login of its own, and whoever opens it can start and stop runs. So it goes behind a Cloudflare Tunnel with Cloudflare's login (Access) in front:

- The tunnel only makes connections outwards, so no port on the VPS is opened. Dagster listens only inside the machine.
- Only Lucas's own email address may sign in. **The login is made before the address,** because until then an address on a tunnel is open to everyone.
- The tunnel itself also checks each request for that login (**Protect with Access**), so a mistake in one place doesn't open it.
- The address is on `lucasgomes.dev`, not `tastediary.app`.
- It goes past our Worker, so it uses none of the 100,000 daily requests. Before setting it up, check that the login costs nothing for one person.
- The tunnel has a key of its own on the VPS, which the website check never sees.

### The keys it has

A new bucket, `places-inbox`, takes the clean lists and a copy of the memory after each run. The VPS gets a key for that bucket alone. The website check never sees it.

The key that publishes to phones stays in GitHub's secrets, as today. So someone who takes over the VPS can only offer a list, and the publisher's checks look at it first. A few changed links could still slip through, as they could from a website check that was tricked today. The publisher therefore stops when more than 5% of the names, or of the sites that links lead to, changed since the last version, and it keeps checking that every link is an ordinary web address.

Today's decision says that the check runs on a machine that never gets a key. That becomes: in a container that never sees one.

### Publishing, and noticing when nothing comes

`places.yml` stays, without the website part. On the 28th it takes the clean lists out of the inbox, builds, checks and publishes. It needs minutes.

- **A list that is more than seven days old or missing counts as a problem in that country.** So a VPS that is off, or a run that never started, opens the same GitHub issue as any other failure. That check is outside the VPS, as it must be.
- **The publisher keeps a copy of each list that it published,** in the `places` bucket, where the VPS's key can't reach. A country with a problem goes out with that copy, and the others with their new list. If no country has a new list, nothing is published. Every check that compares with last month uses these copies.

## Checks before phones get anything

Today's checks in `problems.ts` stay and count for each country by itself. New ones:

- More than 3% of last month's shown places gone, or more than 5% changed between shown and search only: stop, unless Lucas accepts it. The first clean version is meant to change more, so it needs his yes.
- More than 1% of places joined in one month, after the first: stop.
- No ID in `replaces` is also a place of its own, and none is replaced twice.
- Every place has a known answer and reason.
- One of the 200 best-known test places, picked by hand in step 1, is missing: stop.

A problem in one country holds back that country only: it goes out with its last published list, and the issue names it.

## Step 1: a clean UK, and once a day

### How we'll know that it is clean

1. **Before any rule:** take 600 random UK places from today's list, 200 each with a score below 0.6, from 0.6 to 0.8, and above. Look each one up by hand, and note whether it is open, closed, not food, listed twice or impossible to tell. The builder does this, not Lucas. This says how bad it is today, and which evidence really points to closed places.
2. **Make the rules** with half of them. With the other half, see what the new list does with each place.
3. **Before publishing,** read 200 random places that our own rules removed, without those that Overture marks as closed, and 200 random shown ones.

| Must be true | Target |
|---|---|
| Removed places that were real and open | At most 4 of 200 |
| Shown places that aren't food | At most 2 of 200 |
| Shown places listed twice | At most 2 of 200 |
| Closed places in the half for judging that are now off the map | At least half. A guide, because there may be only 15 to 30 of them |
| OpenStreetMap's places that we have, in the three test areas | No more than 2 points lower than today |

If a target can't be met, Lucas hears the numbers and decides. He also sees 30 examples of what would go, before the first clean version is published.

### Once a day

The phone asks which version is current **at most once a day** instead of once an hour (`currentVersion` in `uk-places.ts`), and only when someone searches or uses a map, as now. A failed try doesn't count.

- **What it saves:** someone who uses places in two different hours of a day sends 60 of these a month now, and at most 30 then.
- **What it costs:** a new version, or going back from a bad one, takes about a day to reach everyone, not two hours. That is why the checks above matter more. The hour was chosen on 28 December 2026, and the decision about whole versions must say why it changed.
- It is one release with the parts about `replaces` and search-only places. The first list with joined places waits until that release is out.

### Moving over without a gap

1. The new job runs beside the old one, and its result is only compared. From that day GitHub's website check is skipped, and the old way keeps its last good links. So no website is opened by both.
2. The publisher learns to read the clean list. A dry run must show no difference beyond what the cleaning meant to change.
3. The old website part is taken out of `places.yml` after one month in which the new way worked.

## Step 2: Sweden

- Sweden is the second row in a table of countries: code, name, the box around it, towns to check, the fewest places to expect, words, and which evidence there is.
- It uses today's 3 km files: about 6,200 more, on top of 15,000. **No packed files.** The list doesn't need the app to change.
- Its websites are checked, but no menus are looked for.
- Swedish words for "not food" and for "closed" get a list of their own. Read 200 random Swedish names first.
- The targets of step 1 count here too, except that nobody knows the share of closed places. Look up 100 to measure it, and tell Lucas.
- **The privacy page changes first.** It promises "an area about 3 km across", twice. The same square is narrower further north: 3.0 km in London, 2.5 km in Stockholm and 1.8 km in Kiruna. So it becomes "an area about 2 km across or more", which stays true in step 3. `docs/privacy-promises.md` changes with it.
- The comparison with OpenStreetMap in Stockholm, Gothenburg and a small town, and the changes to words and credits, stay as in the Sweden design.
- **If Dagster or the inbox isn't ready by 31 January 2027,** the job is started by hand on the VPS, and Sweden goes out from there. If the VPS itself can't be used, GitHub runs the job by hand. The trip doesn't wait.
- **If the clean UK isn't approved by then,** Sweden goes first. The job can run a country with today's rules only, which the move in step 1 needs anyway. The UK goes out that way until its cleaning is ready.

## Step 3: fewer, larger files

Today a file covers a fixed square of about 3 km. Most hold only a few places. New files cover an area with **up to 2,000 places**: start with a large square, and split it in four until it holds few enough.

**Never smaller than today's 3 km square,** even with more places in it. A smaller one would say more about where someone is than we promise. Most areas become much larger, so we learn less than today.

Tried on the UK and Sweden, without links:

| | UK now | UK then | Sweden now | Sweden then |
|---|---|---|---|---|
| Files | 14,983 | 524 | 6,194 | 66 |
| Requests to load the area around a place | 9 | 3.0 | 9 | 2.0 |
| Largest file | 371 KB | 371 KB | under 93 KB | 115 KB |

These are from a test with fuller rows than the real files, so the sizes are a guide only. The world would be about 14,000 files instead of 500,000.

- **A small file lists the areas of a version.** The phone downloads it once for each version. It also says where there is nothing, so the phone no longer asks about the sea.
- The phone keeps what it keeps now, about eleven neighbourhoods, counted in places and not in squares.
- The search still looks at the same 9 km around someone. Only the way it arrives changes.
- `/places/<version>/<square>` keeps working for older versions of the app. While those are in use, UK and Swedish places go out in both shapes. Lucas decides when to ask old versions to update, which already exists.
- The links that our server reads (`links`, `links-index`) don't change here.
- **Try it first** on an older iPhone: opening a file of 2,000 places must not make the search or map stutter.

## Step 4: more countries

- The job reads and cleans **every** country each month, so we see how good each one is. Only countries that Lucas has let in are published.
- **To let one in:** its row in the table, its words, 200 names read, 100 places looked up, the targets of step 1, and Lucas's yes.
- Websites are checked for the countries that are in and for the next one, not for the whole world at once.
- New countries go out in the new files only.
- **Before the third country,** old versions need clearing away: a world version is about 1.5 GB, and 10 GB are free. Keep the newest three. The publishing key can't delete, on purpose, so this is a separate job that never touches the current version.
- **Before the world,** `links-index` must be read in parts. The server reads all of it now, which is fine for two countries.

## What Cloudflare has to do

For 1,000 people a month, if each looks at 10 areas and uses places in two different hours each day. Both numbers are guesses.

| | Today | After step 1 | After step 3 |
|---|---|---|---|
| Asking for the version | 60,000 | 30,000 | 30,000 |
| Files | 90,000 | 90,000 | about 31,000 |
| **Together** | **150,000** | **120,000** | **about 61,000** |

The free plan gives 100,000 requests a day to all of Lucas's apps together. Uploads for the UK and Sweden stay at about 2% of what is free each month. The VPS costs Cloudflare a few uploads a month.

## Privacy

- The VPS never hears from a phone, and gets nothing about people. It only knows public places.
- Phones still ask only our server, on the address where Cloudflare keeps no record of requests.
- Three texts change, each before what it describes: the page about the bot (step 1), the credits (step 1), and the privacy page (step 2). Read `docs/privacy-promises.md` before each step.

## Approaches

### Where the work is done

| Way | For | Against |
|---|---|---|
| **Cleaning on the VPS, publishing from GitHub** (our pick, from Lucas's wish to use the VPS) | No limit on time, strangers' pages far from code and keys, and a failure is noticed from outside | One more machine to look after |
| All of it on the VPS | One place | The key that changes what phones get would sit on the machine that opens strangers' pages. Nothing outside notices when it is off |
| All of it on GitHub | Nothing new | At most six hours for a job, and its terms are a risk already |
| Dagster around our own commands (Lucas chose an ETL tool, and this is our pick) | Shows stages, counts and checks. Goes on after a failure | One more program to update, and it needs memory |
| A plain timer | Nothing to look after | Only a log to look at |
| Airflow | Well proven | Heavier than one job a month needs |
| Kestra | The same idea, without Python | At least 4 GB of memory for itself, and it wants Docker's controls to run scripts |
| Kafka | Good for a constant stream of events | We have one batch a month |
| n8n | A picture of the steps, buttons | Our rules would be code inside its boxes, and it is another program with a login on that machine |

### How places reach phones

| Way | For | Against |
|---|---|---|
| **Files by number of places** (Lucas chose this, for step 3) | A third of the requests, 4% of the files, and says less about where someone is | An app update, and both shapes for a while |
| Today's squares | Nothing to build | About 500,000 files a month for the world |
| Packed files, as first planned for Sweden | Few uploads | As many requests as today, and two reads for each |
| One file for each country | Hardly any requests | About 27 MB for each phone in the UK each month |
| Straight from Cloudflare's storage | No requests to our server | Cloudflare would keep a record of the areas people look at |
| From the VPS | Almost no Cloudflare | New areas stop when it is off, and it would see where people look |
| Geoapify or another service | No job of our own | Another company learns where people look, and its places come from OpenStreetMap, whose share-alike rules we decided against |

## Rules it must keep

- Older versions of the app keep working with every step.
- Published files never change, and going back to an older version keeps working.
- Nothing in the app or its files is made up.
- New decisions to write: cleaning and its three answers, the job on the VPS with the inbox, once a day, and in step 3 the new files. The ones about [checking links](../../adr/2026-12-28-links-of-places-are-checked-once-a-month.md), [whole versions](../../adr/2026-12-23-place-files-are-published-as-whole-versions.md) and [matching by ID](../../adr/2026-12-23-real-places-are-matched-by-id.md) change.
- `docs/place-data.md`, `docs/outside-services.md` and `docs/runbook.md` learn about the VPS, the inbox and the register.
- Each TestFlight build needs Lucas's yes.

## How we'll know it works

- **Step 1:** the targets above. Switching the VPS off for a run opens an issue, and phones notice nothing. From inside the website container, Lucas's files, the keys, Dagster and private addresses can't be reached. Without Lucas's login, Dagster's address shows nothing.
- **Step 1:** a run that is stopped halfway carries on from its last finished stage, and gives the same list as one that wasn't stopped.
- **Step 2:** running Sweden again alone leaves the UK's list and memory exactly as they were.
- **Step 1:** today's TestFlight version finds a search-only place by name, and doesn't show it on the map.
- **Step 1:** a visit saved under a replaced ID keeps its score and photos, gets its buttons back, and takes the next visit.
- **Step 2:** today's TestFlight version finds places in Stockholm, Visby and Kiruna, and Manchester is unchanged.
- **Step 3:** the same places come back for 500 random spots from the old files and the new ones, built from one list.

## Left to the builder

**Our calls after a reviewer read this,** for Lucas to change if he disagrees: the limited key on the VPS, places missing from Overture, a country with a problem going out with its last list, no search-only places among suggestions, old IDs that keep working, and Sweden first if the UK is late.

Left open on purpose: the language and database of `place-cleaner/`, the names of files and fields, the exact words and sentences in the lists, how matching with the register is scored, how containers are built, how each stage saves its result, how the phone stores the new files, and how work is spread over the days of a month.
