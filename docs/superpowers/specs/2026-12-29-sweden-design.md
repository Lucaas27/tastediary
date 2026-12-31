# Sweden, and room for more countries

**Status:** waiting for Lucas to approve. Nothing is built. On 29 December 2026 he put cleaning the data first: [Clean places](2026-12-29-clean-places-design.md) now decides how Swedish places are collected, cleaned, checked and published. Where the two differ, that one counts. There are no packed files, and step 3 here waits. The screens are drawn in `docs/review/mockups/sweden.html`, which stays on Lucas's Mac.

## Why

Lucas goes to Sweden in February 2027 and wants to plan and log visits there as at home. Later, TasteDiary may cover more countries, so what we build now must make the next one cheap.

This is for people from the UK who travel. It isn't a Swedish version of the app.

## What people get

| Step | What | Needs an app update |
|---|---|---|
| 1 | Swedish places on the map, in search, and for logging and planning | No |
| 2 | Finding Swedish towns by name, and prices in krona | Yes |
| 3 | "Offline places": all of Sweden on the phone before the trip | Yes |

Each step works without the next. Steps 1 and 2 must be done before the trip. Step 3 may slip.

**Not in this:** other countries, Swedish words in the app, the App Store in Sweden, Swedish postcodes and streets, a map without signal, a Swedish map of dots beside the UK's on Taste, and Swedish menus.

## What we know

Counted on 29 December 2026, in Overture's release of 16 December, with the same rules as the UK:

| | UK | Sweden |
|---|---|---|
| Places | 391,406 | 48,517 |
| Squares with places | 14,987 | 6,194 |
| Size without links | about 20 MB | 3.0 MB |
| Largest square | 254 KB | 66 KB |
| Different websites | about 198,000 | 25,245 |

- Around the middle of Stockholm there are 5,612 places, Gothenburg 2,635, Malmö 1,755, Visby 289, Åre 97 and Kiruna 64.
- About 1,070 look like the same place listed twice.
- **Nobody has checked yet how good the Swedish list is.** Step 1 starts with that.

A sample of the whole world gave about 9.9 million places (9.3 to 10.4 million) in about 500,000 squares.

## Step 1: Swedish places

### Check the list first

Compare Overture with OpenStreetMap in central Stockholm, Gothenburg and one small town, as `docs/place-data.md` did for the UK. There, Overture had 78% and 84% of OpenStreetMap's places in the two towns. Also read 200 random Swedish names. Stop and ask Lucas if Overture has less than 65% in Stockholm or Gothenburg, or if more than 1 in 20 of the names isn't a place to eat or drink.

### One list of countries

The job gets one table, with a row for each country: its code, name, the box around it, towns to check, the fewest places to expect, whether to add the extra takeaways (`also-food.ts`), and whether to look for menus. The UK and Sweden are the first two.

- Overture is read one country at a time, so that memory doesn't grow with each one.
- Every check in `problems.ts` runs for each country by itself. A problem in one holds back that country only: it goes out with its last published list.
- For Sweden, the checks on kinds and foods only compare with the version before. Some foods have fewer than ten places there, so a food with none is fine. Sweden has no menus either, so the check that some place has a menu is only for the UK.
- The extra takeaways are only for the UK, because their rules read English names.

### Files

Sweden uses the same 3 km files as the UK, about 6,200 more. The packed files that stood here are dropped: [Clean places](2026-12-29-clean-places-design.md) brings fewer, larger files later, for all countries.

### Websites

The check opens each Swedish website too, because in the UK about 1 in 7 was dead. It doesn't look for menus there. It runs on Lucas's server, a part each day.

### Words

- "We only know places in the UK" becomes "We only know places in the UK and Sweden". It changes with step 2.
- The credits page, `credits.ts`, the health page and the page about the bot say "UK" in places. Check each.
- Overture's sources can differ by country. Before publishing, list the ones in the Swedish places, and add any licence that the credits lack.
- The website says "About 390,000 places across the UK". Add Sweden only once step 2 is in people's hands.

## Step 2: towns and krona

### Towns

- Swedish towns of at least 1,000 people come from GeoNames, by the same job as the UK's. Each town now says its country.
- The detail line says "Sweden", or the county and Sweden when two towns share a name.
- **Both names work:** Göteborg and Gothenburg. "Goteborg" without the dots does too. GeoNames lists other names, but most are noise, so we keep the English ones by hand.
- They work wherever UK towns do: the map's search, "Where should I eat?", public lists, and a town that someone says.
- With the search still empty, the big UK towns come first, as now.
- "Where you've been" doesn't change: Sweden already lights up on the world map.

### Prices

**What people see**

- The place decides the currency. In Sweden the price starts with "kr", and in the UK nothing changes.
- "kr" is a small menu with "Swedish krona" and "British pound", for a place in Sweden only. Changing it keeps the number.
- Below it: "About £14". On the place's page: "185 kr (about £14)".
- An old price in pounds on a visit in Sweden stays in pounds.
- "Ask your diary" adds up pounds. When a converted price is in the sum, it says "about".
- "Download my diary" shows both.
- A place without a position, or in any other country, uses pounds as now.

**What is saved**

`pricePence` stays, and always holds pounds. So older versions of the app and every sum keep working. A visit gets one new field beside it:

```
paid: { amount: 18500, currency: "SEK", pence: 1376, rateDay: "2027-02-12" }
```

- `amount` is in hundredths, like pence. `rateDay` is the day of the rate that was used.
- **It counts only while `paid.pence` equals `pricePence`.** If someone changes the price on an older phone, the two differ, and the krona are ignored. This is the same idea as `exactKind`.
- It is left out when there is none. The server replaces the whole visit, so leaving it out removes it. Older versions of the app pass it on untouched.
- It joins the lists in `records.ts`. A database step at the end of `db.ts` adds the column and asks for the whole diary again.
- It is as private as the price: nobody else ever gets it. A test must show that lists and shared meals leave it out.

**The rate**

- The European Central Bank publishes rates on working days. Krona and pounds are both against the euro, so we divide one by the other. On 28 December 2026, £1 was 13.45 kr.
- The app comes with the rates of each day since 2015, about 20 KB. So there is always a rate, even on the first day without signal, and for old photos.
- The live server fetches the last 90 days once a day and keeps them in one file. The phone asks for that file, at most once a day, when a visit abroad is logged or waits for a better rate. The file has every currency we know, and the request says nothing about the visit.
- A visit uses the rate of its day, or the last one before it. After that it stays fixed.
- It is worked out again when the day or price of the visit changes.
- **One exception:** when the rate is from more than four days before the visit, as after days without signal, the phone that saved it remembers to do it once more when a nearer rate arrives. No other phone does, so it can't undo an edit made elsewhere. Weekends and most holidays are shorter than that, so nearly every price is settled at once.
- If the bank can't be reached, the last file stays, and nothing else stops.
- The bank must be named as the source, with a note that we worked out pounds from its rates. It goes on the credits page and in `docs/outside-services.md`. Read its [conditions](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html) in full before building. We have only seen a summary.

**Where else prices come in**

- **Scanning a menu:** at a Swedish place, prices are krona. It must also read "185 kr", "185:-", "185 SEK", and a plain "185" at the end of a line, which today's rules refuse on purpose. That last one is only for Sweden. Try it on photos of ten real Swedish menus, and leave it out if it often takes other numbers for prices.
- **"What should I order?":** shows krona when the place, or else the phone, is in Sweden. The server uses prices to tell dishes from headings, so they must be sent. The request gets an optional currency, and the server writes "185 kr" instead of pounds. It refuses fields it doesn't know, so this part goes live before the app does.
- **By voice:** at a Swedish place, the number is krona, unless the person said "pounds" or "quid". The AI is told that prices are in pounds, and might split or convert "185 kronor". So when the words on the phone have a number next to "kronor", "kr" or "crowns", that number wins over the AI's. Any other price said at a Swedish place is marked to check. Try it with at most five sentences. If it still goes wrong, leave the price empty.

### Matching

Swedish addresses put the number last: "Hagagatan 42". `doorOf` in `uk-places.ts` expects it first, so it must accept both. Otherwise a place that is listed twice shows twice.

## Step 3: Offline places

**This waits.** It was drawn for packed files, so it must be thought through again once the larger files exist.

- A new row in Settings, "Offline places", opens a page with one country, Sweden: "Download", then a progress bar with "Cancel", then "Remove".
- The phone downloads the country's packs from a new address, `/places/<version>/packs/SE-1`, and unpacks them a few squares at a time so that the app doesn't freeze.
- These squares don't count towards the 100 that the phone keeps, and only "Remove" or signing out deletes them. They stay out of backups, and must not be in a folder that iOS may empty.
- **Updates:** when there is a new version, the phone fetches it on Wi-Fi with the app open. The old copy works until the new one is complete. For a place in a downloaded country, the phone never swaps single squares.
- The page says that the map itself still needs signal. OpenFreeMap draws it, and we don't store it.
- Our server learns only that someone downloaded a country, and keeps no record of it.
- The UK isn't offered. It would be about 28 MB, and about 70 MB once unpacked.
- **Try the unpacking first**, on an older iPhone. It is the only part that might not work as drawn. If it takes more than 15 seconds, come back to Lucas.

## Limits people may notice

- **Times are UK times.** A plan shows the time you typed, so 19:30 in Stockholm reads 19:30. Its reminder the next morning comes at noon there instead of 11:00. A surprise dinner's clues open by UK time, an hour later on Swedish clocks than typed. Not changed here, because Lucas's trip doesn't need it. Fix it before offering surprise dinners abroad.
- The pounds differ a little from what a bank charges.

## Approaches

| Way | For | Against |
|---|---|---|
| Packed files, plus a download for each country (Lucas chose this first, and dropped it on 29 December 2026) | Few uploads, works offline, private, and one set of files does both | Two reads for each square instead of one |
| A file for each square, as now | Nothing to build | 500,000 uploads a month for the world |
| Only a download for each country | Simplest to hand out | Everyone at home would need 28 MB each month |
| Places in our database | Searches a whole country by name | Costs more, needs signal, and shows us what people look for |
| Apple's place search | Worldwide, nothing to store | Its terms don't let us keep results or show them on our map |
| Google Places | Worldwide, nothing to store | The same, and $32 for 1,000 searches after 5,000 free a month |
| Mapbox search | Worldwide, nothing to store | Places only with a Mapbox map, and results can't be kept |
| Geoapify, which serves OpenStreetMap's places | Worldwide, no monthly job or packs. Its FAQ allows keeping results and using them on our map. 3,000 credits a day are free, and 20 places cost one | Needs signal, another company learns the area someone looks at, and nobody has compared its places with Overture's abroad. The next plan is $59 a month |

### Prices

For prices, Lucas chose krona and pounds together, over pounds only (loses what the menu said) and krona only (splits every sum).

## Rules it must keep

- Older versions of the app keep working with every step.
- Steps 1 and 2 each start with a change to the server that is safe alone.
- Read these before starting: [place files as whole versions](../../adr/2026-12-23-place-files-are-published-as-whole-versions.md), [places are files](../../adr/2026-12-23-places-are-files-not-database-rows.md), [towns and postcodes on the phone](../../adr/2026-12-24-the-phone-finds-towns-and-postcodes-by-itself.md).
- Write a new decision for prices abroad, and correct "we cover the UK" in the one about Overture.
- Check `docs/privacy-promises.md` before steps 2 and 3. We expect no change to the privacy page. If one is needed, Lucas must agree first.
- Each TestFlight build needs Lucas's yes.

## How we'll know it works

- **Step 1:** today's TestFlight version finds places in Stockholm, Visby and Kiruna without an update, and Manchester looks the same as before.
- **Step 2:** tests change a price on an old version and then a new one, and the other way round. `npm run test:upgrade` proves the database step.
- **Step 2:** a visit logged without signal shows pounds at once, and the better rate later.
- **Step 3:** with the phone in flight mode, a place in Göteborg can be found, planned and logged.
- Each changed screen is looked at in dark, light and the largest text.

## Left to the builder

Names of files and functions.
