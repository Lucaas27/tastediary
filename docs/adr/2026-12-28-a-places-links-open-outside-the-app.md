# A place's links open outside the app, and showing them downloads nothing

## Decision

- The page of a place, and the place chosen on a map, show up to four buttons. So do a place in a shared or public list, a visit that someone shared, and an idea from "Where should I eat?": Menu, Website, Call and one social link. They come from the place's row in the squares that are on the phone, found by its Overture ID.
- **They open in the person's own browser, phone or app,** never in a page over TasteDiary. Our own pages, and a link that someone saved themselves, still open over it.
- **Opening a place never downloads its square.** Until a search or a map brings the square to the phone, there are no buttons. They appear as soon as it arrives, also while the place is on the screen.
- A map brings squares only when it is close enough to tell places apart. Zoomed out, a place in the diary has buttons only if its square is on the phone already.
- **After the update of 28 December 2026 the phone asks once, at the next search or map, whether there are newer files,** instead of waiting up to a day. The request names no area. Its old squares stay until newer ones arrive.
- The phone checks each link again before it shows a button: only `http` or `https`, without a name or password before the site, and only digits in a phone number. See `app/src/place-links.ts`.
- No link is saved with a visit or in an account, and none comes from what someone else wrote in a list. Their entry only says which place it is.
- The pages of a surprise dinner have no buttons. The guest may be holding the phone.

## Why

Strangers wrote these links, and some have no `https`. The person's own browser shows the address, warns about a bad one, and has their own blockers and sign-ins. A page over TasteDiary looks as if we stand behind it.

Asking for a square when a page opens would tell our server the area of a place that someone looks at in their diary, wherever they are. Today it hears of an area when they look for a place there: in a search, on a map, near their photos or in "Where should I eat?". A place that was just saved already has its square, so little is lost.

## Rejected

- **Saving the links with the place.** They go out of date, and the monthly check could no longer take a dead one away.
- **Hiding Call where the phone can't call.** The number is still of use there, to call from another phone.

## The cost

A place saved before the files had links, or in a town that the phone has let go of, has no buttons until someone searches or opens the map close up there.

Lists feel this most. A list from another town has no buttons at all on a phone that never looked at that town. The phone keeps 100 squares, which is about eleven areas of 9 km across. An idea has them nearly always, because finding ideas brings the squares around. One from a list or a score more than about 4 km from the middle can lack them.

A new version of the files reaches a phone within about a day, as `docs/place-data.md` says. Until then links can be missing or old.
