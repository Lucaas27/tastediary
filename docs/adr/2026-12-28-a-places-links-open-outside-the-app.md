# A place's links open outside the app, and opening a page downloads nothing

## Decision

- The page of a place shows up to four buttons: Menu, Website, Call and one social link. They come from the place's row in the squares that are on the phone, found by its Overture ID.
- **They open in the person's own browser, phone or app,** never in a page over TasteDiary. Our own pages, and a link that someone saved themselves, still open over it.
- **Opening a place never downloads its square.** Until a search or a map brings the square to the phone, the page has no buttons.
- The phone checks each link again before it shows a button: only `http` or `https`, without a name or password before the site, and only digits in a phone number. See `app/src/place-links.ts`.
- No link is saved with a visit or in an account.

## Why

Strangers wrote these links, and some have no `https`. The person's own browser shows the address, warns about a bad one, and has their own blockers and sign-ins. A page over TasteDiary looks as if we stand behind it.

Asking for a square when a page opens would tell our server the area of a place that someone looks at in their diary, wherever they are. Today it hears of an area when they look for a place there: in a search, on a map, near their photos or in "Where should I eat?". A place that was just saved already has its square, so little is lost.

## Rejected

- **Saving the links with the place.** They go out of date, and the monthly check could no longer take a dead one away.
- **Hiding Call where the phone can't call.** The number is still of use there, to call from another phone.

## The cost

A place saved before the files had links, or in a town that the phone has let go of, has no buttons until someone searches or opens the map there.
