# Kinds of place that match Overture better

**Status:** waiting for Lucas to approve. Nothing is built.

## Why

Fudge Kitchen shows as "Bakery". Overture calls it a `candy_store`; our own table turns that into "Bakery". It isn't alone: about 4 in 10 of our bakeries mostly sell sweets, chocolate, desserts or ice cream.

## The kinds

Seven, up from five. "Coffee" keeps its name and holds only coffee.

| Kind | What it holds | UK places |
|---|---|---|
| Coffee | Coffee shops, cafés, tea rooms | about 68,500 |
| Restaurant | As now | about 152,000 |
| Pub or bar | As now | about 86,600 |
| Bakery | Bakeries, bagels, pies, cupcakes, and cake shops we leave out today | about 17,900, plus up to 780 |
| **Sweets and desserts** (new) | Sweets, chocolate, fudge, desserts, ice cream, frozen yoghurt, doughnuts | about 11,000 |
| **Drinks** (new) | Juice, smoothies, bubble tea | about 2,200 |
| Takeaway | As now, and delivery takeaways we leave out today | about 51,800, plus up to 4,100 |

Counts are from Overture's release of 16 December 2026.

Cupcake shops (about 1,000) stay under "Bakery", so that all cake is in one place.

## Places missing from search

Overture files these outside food and drink, so we never read them. I looked at a random sample of up to 40 names from each.

| Overture's category | Places | Decision |
|---|---|---|
| `pizza_delivery_service` | 679 | Add as Takeaway, with the food "pizza". Nearly all real. |
| `food_delivery_service` | 3,418 | Add as Takeaway, after filtering. Mostly real, with some post offices, parcel lockers, hauliers and meal-box firms. |
| `patisserie_cake_shop` | 780 | Add as Bakery, after filtering. Mostly real, with some post offices and a cleaning firm. |
| `custom_cakes_shop` | 2,190 | Leave out. Many look like people baking to order at home, and a map pin could show where they live. |

The filter drops names that say something else, such as "Post Office", "Locker", "Haulage" and "Cleaning". Before publishing, check 200 random names from what is left. If more than 1 in 20 is junk, leave that category out. A place already in our files under the same name and spot is not added twice.

Gift shops stay out, so Fudge Kitchen in Bath would still be missing. Overture calls it a `gift_shop`, along with 12,000 others. People can add it by hand.

## Older versions of the app

This decides how it is built. An older version that meets a kind it doesn't know does one of two things:

- **In a place file,** it shows "Restaurant". Fudge Kitchen would go from wrong to more wrong.
- **In a diary or shared list,** it can't read the entry. That visit would be missing from an older phone or a friend's list until they update.

So the old field never gets a new kind. It keeps the nearest old one, and a new optional field, `exactKind`, says the real one:

| `kind`, which every version reads | `exactKind`, which new versions read |
|---|---|
| Bakery | Sweets and desserts |
| Coffee | Drinks |

- Older versions carry on showing "Bakery" and "Coffee", as today. Nobody has to update.
- `exactKind` counts only when it belongs with `kind`. If someone changes the place to "Restaurant" on an older phone, the old `exactKind` is ignored.
- New versions always write `exactKind`, even when it equals `kind`. Otherwise, changing "Sweets and desserts" back to "Bakery" couldn't be told apart from an older version's silence.
- One gap: picking "Bakery" on an older phone for a place that is already "Sweets and desserts" changes nothing on newer ones.

### Where the field goes

- **Place files:** a new last value in each row, after the food. Older versions ignore it. When there is no food, that slot is empty (`null`), which they already treat as none.
- **Accounts:** a new optional field on a visit's or want's place. It joins the lists in `records.ts`, and a database step at the end of `db.ts` asks for the whole diary again, as `CLAUDE.md` requires.
- **Shared lists, public lists, reports and shared meals:** the server names each field it passes on, so it must name this one too. It says nothing more private than `kind` does.
- **Filtering public lists:** the server compares `kind` today. It must compare the exact kind, and still answer older versions that ask for "Bakery" with everything they would show as a bakery.
- **Surprises:** the server sends both fields, and the page guests open gets two new drawings.

## Places already saved

A saved Fudge Kitchen is "Bakery" in your diary, and new place files alone won't change that.

When the phone has the place's file, it corrects a saved place once, if all of these are true:

- It came from Overture.
- It has no `exactKind` yet.
- Its saved kind is what our files used to give it. If you chose something else, that stays.

The correction syncs like any other change (`noteChange`). A place you added by hand is never changed.

## What people see

- Both new kinds appear wherever kinds do: the picker, the map's buttons and pins, public lists, "Where should I eat?", Taste, voice and "Ask your diary".
- Each needs an icon, a colour that people who are colour blind can tell apart, a map pin and a drawing. Those need Lucas's approval as pictures, in dark and light, before they go in.
- "Where should I eat?" already offers the food "Desserts". With the new kind beside it, that would be the same thing twice, so the kind replaces it there. "Ice cream" stays, because it is narrower.
- Someone who says "sweets", "chocolate" or "dessert" gets the first new kind; "juice", "smoothie" or "bubble tea" gets the second. "Cake" still means Bakery.
- Someone who says "a drink" or "drinks" still gets "Pub or bar", as today, because that is what people usually mean.

## Order of work

1. **Server:** pass on `exactKind` and filter by it. Safe alone, because nothing sends it yet.
2. **App:** the two kinds, reading and writing both fields, and correcting saved places.
3. **Place files:** the new value, then the missing takeaways and cake shops. Run with `--again` and, once, `--accept-drop`: Bakery falls by about 38%, and the job stops at 30%.

Steps 2 and 3 can go live in either order. Each is its own pull request. New kinds appear once a phone has both.

## How we'll know it works

- Tests feed the new place files, diary entries and list entries to the reading code of today's version, which must still show "Bakery" and "Coffee" and drop nothing.
- Tests cover changing a kind on an old phone, then a new one, and the other way round.
- `npm run test:upgrade` proves the database step on a simulated iPhone.
- Fudge Kitchen in York, Cambridge, Windsor, Canterbury and Edinburgh shows "Sweets and desserts".

## Other ways considered

| Way | Why not |
|---|---|
| Rename "Bakery" to "Bakery or dessert" | Far less work, but filters still mix bread with fudge, and Lucas wants them apart. |
| Put the new kinds straight in `kind` | Simplest, but older versions lose visits. |
| The same, after making everyone update | Avoids the second field, but locks people out over a label. `docs/old-versions.md` says to prefer not to. |
| Show Overture's categories as they are | There are well over a hundred, too many for buttons and pins. |

## Not part of this

- New kinds for breweries, delis or butchers.
- Showing the narrower category, such as "Fudge shop", on a place's page.
- Correcting places that Overture itself has wrong, such as Fudge Kitchen in Folkestone, which it calls a restaurant.
