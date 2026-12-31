# Where place data comes from

## How it reaches the phone

1. `.github/workflows/places.yml` runs on the 28th of each month, after Overture's monthly release, or by hand from the Actions tab.
2. A first job opens every website and looks for its menu, without any key. See [Links](#links). A second one does the rest.
3. `place-data/` reads the UK's food and drink places and writes one compressed file per map square. The squares are standard web map tiles at zoom 13, about 3 km across.
4. It stops, changing nothing, if the result looks wrong: too few places, places outside the UK, an empty town, kind, food or kind of link, files too big, or a sudden drop. GitHub then opens an issue for Lucas, which closes itself after a run that works.
5. It uploads everything as a new version, named by date and time, and reads the list back to check that every file arrived.
6. Last, it switches `current.json` to the new version. Older versions stay in the bucket, about 61 MB each, or 28 MB from before the [links for the server](#links-for-the-server).
7. The phone asks the server which version is current at most once a day, then downloads the squares around you. It does the same for the part of the map you look at. It never asks for a square it has, or for one already on its way. `app/src/uk-places.ts` keeps and searches them. A new version therefore reaches a phone at the first search or map about a day later: the phone asks again after 24 hours, and the server's answer may be kept for an hour. Versions of the app from before 2027 still ask once an hour.

To run it from a computer, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then use `npm run publish-places` in `place-data/`:

| Option | Use it to |
|---|---|
| `--dry-run` | Build and check only, and compare with the live version. The files go to `place-data/out`, and no key is needed. |
| `--websites looks.ndjson` | Use what `npm run check-websites` wrote there. Without it, the links stay as they were last time. In a dry run without it, every website is in, dead ones too. |
| `--again` | Publish an Overture release that is already live, after changing how files are built. |
| `--accept-drop` | Publish although there are far fewer places than before, once you know why. |
| `--use 2026-12-23-1015` | Go back to an older version. Phones follow within about a day, so a bad version stays on some of them until then. |

## From clean lists

The job can also build the files from the lists that `place-cleaner/` makes on the VPS, in place of Overture's own places. [Why it works this way](adr/2026-12-31-place-files-come-from-clean-lists.md).

**This is off.** It starts when the repository variable `CLEAN_LISTS` is `yes`, and nobody has set it. Before anyone does:

- The `places-inbox` bucket, which will take the lists, doesn't exist yet, and nothing in `places.yml` fetches them. With the variable set now, every list would be missing: nothing would be published, and an issue would open.
- The first list with joined places must wait until the app release that understands them is out.
- What the credits say we changed (`changes` in `place-data/src/credits.ts`, and the same words in the app) must also say that double places were joined and closed ones left out.
- Lucas says yes to the first clean version.

| Option of `publish-places` | Use it to |
|---|---|
| `--lists FOLDER` | Publish the lists in that folder: `FOLDER/GB/list.ndjson.gz` and `FOLDER/GB/about.json`, as `place-cleaner/out` has them. Not with `--websites`, because the cleaner has checked them. |
| `--same-lists` | Publish the last lists once more, with `place-cleaner/corrections.json` as it is now. Needs the bucket. |
| `--only GB` | With `--lists`: take a new list for this country only. The others keep their last one. |
| `--accept-drop` | Also let through the first list of a country, and places gone, hidden or joined. |
| `--accept-changes` | With `--lists`: publish although many places are new, or many names or links are others than last time. |
| `--again` | Publish a list that is already live. It must still be at most seven days old. |
| `--dry-run --out FOLDER` | Build and check only. The folder is emptied first, so it can't hold the lists. Without the bucket a list is compared with nothing, but it must still be fresh and well formed. |

From the Actions tab, the same are `same_lists`, `only`, `accept_drop`, `accept_changes` and `again`. `only` and `accept_changes` need the variable: without it the run stops and says so. There is no box for `--lists`: the variable does that, and also skips the job that opens websites.

`npm run compare-builds -- OLD NEW` compares the files of two dry runs, place by place.

### What stops a list

A list is read strictly, and one wrong line refuses all of it. It is also refused when it is missing, was made more than seven days ago, or was made before the one that is live. The other checks of step 4 above count for each country by itself, and so do these, against the last list that went out:

| Refused when | Let through by |
|---|---|
| It is the first list of the country | `--accept-drop` |
| More than 3% of shown places are gone | `--accept-drop` |
| More than 5% changed between shown and search only | `--accept-drop` |
| More than 1% of places were newly joined | `--accept-drop` |
| More than 5% of places weren't in the last list, so nobody can compare where their links lead | `--accept-changes` |
| More than 5% of names changed | `--accept-changes` |
| More than 5% of places with links lead to another site | `--accept-changes` |
| A place in `place-cleaner/test/well-known.json` is missing | Nothing. Mend the list, or that file |

- **A country with a problem keeps its last list,** and the others get their new one. The run then fails, so that an issue opens. It says `New list not published: GB` when it is a new issue.
- **A country that phones never had** is left out until its first list is good. It holds back nobody else.
- **Nothing is published** if the first clean list of all has a problem, if a copy is gone, if no country has a new list, or if something is wrong with the whole version, such as one ID twice.
- **Copies.** Each list that goes out is kept in the `places` bucket, as `lists/GB/VERSION.ndjson` (compressed) and `lists/GB/VERSION.about.json`. The next list is compared with it, and it goes out again when the next one is bad. `current.json` says under `countries` which copy each country uses.

In a row, a place that is only found by searching has the score 0.4, and a shown one at least 0.5. A place that replaced double entries has an eleventh value, `[[old ID, longitude, latitude], ...]`, so that a phone which saved an old one can find it. It is left out when there is none. Owners' wishes in `owners-wishes.ts` still count.

## Kinds of place

`toKind` in `place-data/src/place.ts` gives each place one of seven kinds. Versions of the app from before 2027 know only five, and show any other as "Restaurant". So the third value of a row keeps an old kind, and the ninth says the exact one when they differ:

| Third value | Ninth value | UK places |
|---|---|---|
| Bakery | Sweets and desserts | 10,991 |
| Coffee | Drinks | 2,172 |

`oldKindOf` in `place.ts` holds the pairs. The app will have the same ones, and a test should then compare them.

Overture files some takeaways and cake shops outside food and drink. `place-data/src/also-food.ts` adds some of these, by their narrowest category, and leaves out what we have already within 100 metres under the same name. Counts are from the release of 16 December 2026. On 28 December we read 200 random names of each of the first three:

| Overture's category | In Overture | We add | What we saw |
|---|---|---|---|
| `pizza_delivery_service` | 679 | 662 | All looked like places that sell pizza. |
| `food_delivery_service` | 3,418 | 675 | Nearly half are Evri parcel shops, and about a quarter of the rest sell milk, vegetable boxes or diet meals. So a name must say what it cooks, such as "tandoori". Of 200 of those, about 6 were junk. |
| `patisserie_cake_shop` | 780 | 125 | Too many look like people who bake at home, and a pin could show where they live. So only chains that are shops are in, such as Cake Box and Cooplands. |
| `custom_cakes_shop` | 2,190 | 0 | Left out for the same reason. |

Takeaways whose names say nothing about food, and cake shops that aren't chains, are therefore still missing. People can add them by hand.

## Links

A row's tenth value holds up to three links, as `PackedLinks` in `app/src/squares.ts` describes: a website, a menu and an Instagram page. Phone numbers and Facebook pages were in older versions, and the app leaves them out. The place of the phone number stays empty, so that older versions of the app still read the rest. Missing values at the end of a row are left out, and those in the middle are `null`. Older versions of the app ignore all of it. `app/src/link-format.ts` writes and reads them, for the job and the app alike. The app shows them as [buttons on a place's page](adr/2026-12-28-a-places-buttons-never-say-which-place.md).

### Links for the server

Each version has all of these links once more, in two files that phones never get. Our server reads them for [the places in a list](adr/2026-12-28-a-places-buttons-never-say-which-place.md), because opening whole squares takes it too long.

- `links` has a line for each place with links: its ID, then its tenth value as JSON. The squares are in rows from north to south, and the places in a square are in the order of their IDs. It isn't compressed, so that the server can read a part of it and find a place by halves. About 33 MB.
- `links-index` says where in `links` each square starts. About 0.1 MB.

In files from clean lists, an ID that a place replaced has a line too, with the same links, in the square where it was.

`place-data/src/links-file.ts` writes them and says exactly how, and `server/src/links-file.ts` reads them. Change both together, under a new name for the files, because published versions never change. Nothing is published if the links in them differ from those in the squares. Versions from before 29 December 2026 may lack them, and then the server opens the squares.

- **Only ordinary addresses:** `https` or `http`, with a real name, no password and no unusual port, and at most 300 characters. What only says where a click came from, such as `utm_source`, is cut off.
- A website that is really an Instagram page counts as that. One that is really a Facebook page is left out.

### The monthly check

`npm run check-websites` opens each website once, even if a whole chain shares it, and writes one line about each. `place-data/src/websites.ts` decides what that means:

| What it finds | What happens |
|---|---|
| A page | Shown, with its menu if there is one. A menu that was there but couldn't be opened stays as it was |
| Its own name no longer exists, or leads to a private address | Gone at once |
| An error or no answer, twice in one run, also for its `robots.txt` or for a site it leads to | Stays, until a check on a later day fails too |
| It turns programs down, or its `robots.txt` says no | Stays, with the last menu we knew |
| No time to open it | Stays as it was. A new one is shown, because its name exists |

- If more than 45% fail, or the check didn't come to its end, or it is more than a week old, it counts for nothing. The places then go out with the last good links, and the job fails, so that an issue opens. On the first run there are no links to keep, so nothing is published.
- **It says who it is:** TasteDiaryBot, with a link to `https://tastediary.app/bot` (`server/src/bot-page.ts`). That page tells owners what it does and how to stop it. Its sentences are promises, so change it with the check.
- **When an owner writes to us,** make sure that they write from an address at that business. Then add their site to `place-data/src/owners-wishes.ts`, to remove its links or put them right, and publish with `again` and `skip_websites`. That file is public, so never write who asked.
- It has at most 200 sites open at once, one page at a time on each. From one machine it opens 2 at once, or up to 8 where hundreds of sites share it, as at Wix.
- **More sites at once don't make it faster.** What takes longest is Wix's queue, and on a slow machine reading the pages. Each minute the log says how busy the program was. Above about 70%, try a lower `--at-once`.
- **The longest queues come first,** so that nothing is left to wait for at the end.
- **A website that fails is tried once more** after at least five minutes, while the others go on.
- **When a site has refused 20 pages in a row,** and none ever worked, its other pages count as refused without asking. Pages that fail never count towards that.
- A menu that many branches link to is opened once in each run.
- A name that gets no answer is asked for once more, more slowly. In the two runs of 28 December, 5% and 7% of websites had a name that timed out on GitHub's machines, and nobody then opened them. On a Mac it was 1 name in 1,000.
- `menuLinks` in `place-data/src/menu-link.ts` picks the menu, and the check opens it once to see that it is there:
  - **A link that says "menu"** is enough. It leaves out drinks, children's and Christmas menus, bookings, buttons, and a page with nothing on it but an error.
  - **Other words are a guess:** "Food", "Eat & drink", "À la carte" or "Order online", and "Menu" on another site. A guess counts only if its page shows at least eight prices, has "menu" in its title or, unless it is an order page, has a link to a menu that the front page hasn't. "Menu" on a site that only shows menus, such as `square.site`, counts too. It opens two guesses at most.
  - **A front page without links** is drawn by a program. It then tries `/menu`, once. Of 40 such sites in the samples below, 18 answered with a page that wasn't a menu, so the page must say that it is one where the front page doesn't. None of the 40 had one there, so this finds few.
- **Some chains turn every program down.** `place-data/src/chain-menus.ts` has the menus of 13, looked up by hand. A menu that the check finds itself comes first. Look at them again now and then: nothing notices when one moves.
- **One page deeper:** when a front page has no menu, it opens one more page of the site, if a link gives a good reason. `place-data/src/deeper.ts` has the rules:
  - A page about eating there, such as "Restaurant" or "Dine with us", or the page of a guess that it has just opened. A link there must be called a menu, and say nothing that could be another branch or room, as "Leeds menu" does.
  - The page of a branch, if only one link names the place's town, street or name. It counts only if it has the place's postcode and the front page doesn't.
  - Never for a website that several places share, unless they are all at one postcode, or for the chains in `chain-menus.ts`.
  - So it opens at most five pages for one website, besides each `robots.txt` and redirects. One that fails is opened once more.
- If the website leads to another name, that is often another business. It saves a menu only when the two names start with the same seven letters, or when the name is in the address of a page on a group's site. Then only what is below that page, or a file, counts.
- It stops after 180 minutes. Apart from the longest queues, websites come in a random order, so a run that ends early leaves out different ones each month.

### The trial

On 28 December 2026, from one Mac, with 30 sites open at once:

| | Boston | Manchester |
|---|---|---|
| Places | 411 | 10,466 |
| Different websites | 219 | 5,445 |
| Work | 132 (60%) | 3,201 (59%) |
| Turn programs down | 25 (11%) | 613 (11%) |
| Failed, twice in the run | 29 (13%) | 745 (14%) |
| Name no longer exists | 33 (15%) | 886 (16%) |
| Menus found | 51 | 1,248 |
| Places with a menu | 58 (14%) | 1,687 (16%) |
| Time | 1.9 minutes | 16.4 minutes |

- **Menus:** of 50 random ones, 47 were right (94%), with the rules nearly as they are now. The other three were a zip file, which is now left out, an empty page and a placeholder. We judged them by their title and words, not by eye. The counts in the table are from slightly looser rules: Boston again, with the rules as they are now, gave 43 menus instead of 51. What went were menus for drinks and children, and links to a front page. Expect about as large a fall in Manchester.
- **All of the UK:** about 198,000 websites took 125 minutes from GitHub on 28 December. As the check works now, a calculation from that run gave about two hours on a small server. It hasn't been tried.

### Menus we miss

On 28 December 2026 we took 400 random places with a website and no menu, in two samples of 200 from 120 squares all over the UK, and read their pages from a Mac:

| | First 200 | Second 200 |
|---|---|---|
| Website works | 114 | 129 |
| Menus found with the old rules | 15 | 10 |
| Menus found with the new rules | 24 | 19 |

- The rules were made with the first sample. As they were then, they found 19 in the second, 2 of them wrong. After mending that they find 19 again, and we saw none that is wrong, but the second sample is no longer an independent test.
- The old rules found 25 that the live files don't have. Probably those websites didn't answer GitHub's machines, or turned them down.
- Of 50 random places with a menu, 48 links led to one. One led to a page that said only "Error", and one to the children's menu.

What the 243 websites that worked had:

| | Websites | Share |
|---|---|---|
| A menu that we now find | 43 | 18% |
| A menu drawn by a program, or probably | 21 | 9% |
| A menu on the front page itself | 12 | 5% |
| A menu one page deeper, often behind the choice of a branch | 9 | 4% |
| A menu on a site with another name | 7 | 3% |
| A menu whose own site turns programs down | 3 | 1% |
| A menu in a picture, or behind an odd link | 3 | 1% |
| Only a shop or an order page that may be one | 5 | 2% |
| None that we saw: often another business, a name for sale or a casino | 140 | 58% |

The check has looked one page deeper since then. On the same day we tried that on 520 random websites that had worked and had no menu, from a Mac. Of the 464 that worked again it found a menu on 6 (1.3%), all right. The rules were mended with this same sample, after a page of kitchen furniture had passed for a menu, so expect a few mistakes. For the UK that means roughly 500 more menus, and anything from 200 to 1,100 is possible.

The other 157 can't be judged: 56 turned us down, and 101 were gone or broken. All this was judged from the text of the pages, not by eye.

## Kinds of food

When Overture knows more, it also has a kind of food, such as Indian or sushi. `foods` in `app/src/squares.ts` lists them, and `foodOf` in `place-data/src/place.ts` says which of Overture's categories lead to each. The food is the eighth value of a place's row.

In the 16 December 2026 release, 124,935 of 389,944 places (32%) have one:

| Where | Places | With a food | Of the restaurants and takeaways |
|---|---|---|---|
| UK | 389,944 | 32% | 57% |
| Central Manchester | 4,611 | 35% | 55% |
| Shrewsbury | 596 | 31% | 62% |
| Ludlow | 135 | 25% | 59% |
| Hawes, rural Yorkshire | 30 | 13% | 4 of 10 |

Each town is its middle square and the eight around it. The largest foods are Indian (17,254), Chinese (14,059), fish and chips (13,700) and pizza (13,241). The smallest are Sri Lankan (235) and Brazilian (251).

- A place has one food only, the narrowest: a sushi restaurant is Sushi, not Japanese too.
- Vague categories are left out, such as "Asian". So is "American", because many of those are chicken shops or Chinese takeaways.
- Overture's ramen category holds many general noodle bars, so the app says "Ramen and noodles".
- Halal, kosher and gluten-free are left out on purpose. Overture lists too few, and a mistake there matters more.

The job stops if fewer than a fifth of all places have a food, if any food has no places, or if one loses more than half of its places since the last version. Between the November and December releases, the biggest fall was 1%. The first version with foods has nothing to compare with, so only the first two checks apply to it.

## What the app must credit

Overture's places come from several sources, each with its own licence. All allow commercial use. The app has a credits page, `app/src/ui/credits.tsx`, reachable from the place search and the map's credit line. Settings should link to it too, once there are settings. It must have:

- "Places from Overture Maps Foundation, overturemaps.org", linked to Overture's [list of sources](https://docs.overturemaps.org/attribution/).
- "Copyright 2024 Foursquare Labs, Inc. All rights reserved", a link to Foursquare's [notice](https://opensource.foursquare.com/places-notice-txt/), and a copy of the [Apache 2.0 licence](https://www.apache.org/licenses/LICENSE-2.0).
- A line saying that we changed the data: we kept only UK food and drink places, shortened addresses and sorted them into our own kinds.
- A link to the [CDLA Permissive 2.0 licence](https://cdla.dev/permissive-2-0/), which covers Meta, BrightQuery, Microsoft and most of the others. AllThePlaces is CC0 and asks for nothing.
- From the first list that `place-cleaner/` makes: "Contains public sector information licensed under the Open Government Licence v3.0.", linked to the [licence](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). It is for the Food Standards Agency's hygiene register, which we only use to check places. The agency's [terms](https://ratings.food.gov.uk/terms-and-conditions) name the licence but no words of their own, so these are the licence's. They don't cover the agency's logo or the rating pictures, and the licence doesn't cover personal data, so never show or keep the name of a business at someone's home from it.

The wording and links also travel with every version, under `credits` in `current.json`. Change both together. Check Overture's list again now and then, because sources change. The map needs its own credit, to OpenFreeMap and OpenStreetMap.

## Towns

Browsing public lists needs a list of UK towns to choose from. `app/src/towns.json` comes with the app: about 4,000 towns, villages and London districts with at least 1,000 people, from [GeoNames](https://www.geonames.org/). Its licence, [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/), allows commercial use. The credits page must name GeoNames, link to the licence and say that we changed the data.

To bring it up to date, about once a year, download `cities500.zip` and `admin2Codes.txt` from `https://download.geonames.org/export/dump/` into a folder, unzip the first, then run `node src/towns.ts <folder>` in `place-data/`.

## Countries

"Where you've been" on the Taste page needs the shapes of countries. `place-data/src/world.ts` makes two files that come with the app: `app/src/countries.json`, which says what country a place is in, and `app/src/map-dots.json`, the dots that draw the UK and the world. The shapes are from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), through the `world-atlas` package. They are in the public domain and need no credit, but the credits page names them.

They only change when a border does. Then update `world-atlas` and run `node src/world.ts` in `place-data/`.

## Postcodes and smaller areas

The diary's map can go to a town, a smaller area or a postcode. `place-data/src/areas.ts` makes the files, which come with the app:

| File | What | From |
|---|---|---|
| `app/assets/postcodes.bin` | 1.7 million postcodes, packed as `app/src/postcode-pack.ts` explains | GeoNames |
| `app/src/postcode-districts.json` | The middle of each first half, such as M4 | GeoNames |
| `app/src/small-areas.json` | About 24,000 suburbs and villages that aren't in `towns.json` | OS Open Names |

GeoNames' postcodes have the same licence as its towns, and hold Royal Mail data. OS Open Names is under the [Open Government Licence](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Both allow commercial use. The credits page must show these lines, with the year of the data:

- "Contains OS data © Crown Copyright and database rights 2026."
- "Contains Royal Mail data © Royal Mail copyright and database right 2026."

Never add Northern Ireland's full postcodes, which start with BT: using them in a business needs a licence from Land and Property Services. The job leaves them out, and those of Jersey, Guernsey and the Isle of Man.

To bring them up to date, about once a year, unzip these into a folder each:

- `GB_full.csv.zip` and `GB.zip` from `https://download.geonames.org/export/zip/`.
- OS Open Names, as CSV, from `https://osdatahub.os.uk/downloads/open/OpenNames`.

Then run `node src/areas.ts <GB_full.txt> <GB.txt> <the Data folder of Open Names>` in `place-data/`, and change the years in the credits.

# Test results

Tested on 23 December 2026, using Overture's 16 December release, that day's food hygiene register and OpenStreetMap extracts. OpenStreetMap was used as the independent check: how many of its food and drink places does each source also have?

| Area | OpenStreetMap places | Overture | Hygiene register | Either one |
|---|---|---|---|---|
| Haggerston, London | 957 | 78% | 57% | 85% |
| Shrewsbury | 235 | 84% | 75% | 91% |
| Hawes, rural Yorkshire | 27 | 55% | 14% | 66% |

Overture counts use places it doesn't mark as permanently closed, with a confidence score of at least 0.5.

## What the results mean

- Overture is the best single source. Adding the register helps by 7 to 11 percentage points.
- Rural cover is weaker, so adding a place by hand must be easy.
- Overture is noisy. In London, 59% of its places matched neither other source (48% in Shrewsbury). Some are real places the others lack, and some are junk, such as an awards company listed as a restaurant. Search should rank by name, distance and confidence, and let people report a wrong place.
- 11% of the register's UK food places have no location, and more than 35% in some council areas. Those need a postcode lookup or are skipped.
- Split into 3 km map squares and compressed, all 389,944 places come to about 22 MB. Central Manchester with its neighbouring squares is about 240 KB, and the largest single square is 212 KB.
- Measured again on 27 December 2026 with the same release, before and after adding the kinds of food:

| Compressed size | Before | After | Change |
|---|---|---|---|
| All places | 19.7 MB | 20.3 MB | +2.6% |
| Largest square | 248 KB | 254 KB | +2.2% |
| Central Manchester with its neighbours | 213 KB | 218 KB | +2.4% |

- Measured again on 28 December 2026 with the same release, before and after adding exact kinds, the missing takeaways and links. The links outside Boston and Manchester are an estimate from what the trial found there:

| Compressed size | Before | With kinds and places | With links too | Change |
|---|---|---|---|---|
| All places | 20.3 MB | 20.4 MB | 28.3 MB | +39% |
| Largest square | 254 KB | 254 KB | 364 KB | +43% |
| Central Manchester with its neighbours | 219 KB | 220 KB | 308 KB | +41% |

## Limits of the test

- Matching was by similar name within 250 metres, so spelling differences count as misses.
- Three areas only, and nobody checked the places in person.
- OpenStreetMap has gaps and closed places too.

## Rejected

- **Google Places:** its rules don't allow saving names and addresses, and nearby search costs $32 per 1,000 after 5,000 free a month.
- **Foursquare directly:** needs an account and a token, and Overture already includes some of its places.
- **OpenStreetMap place data:** good quality, but share-alike rules would apply to our copy.
