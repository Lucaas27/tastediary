# A place's website opens over the app, and its buttons never tell us which place it is

## Decision

- The page of a place shows up to three buttons: Menu, Website and Instagram. So do the place chosen on a map, a place in a shared or public list, a visit that someone shared, and an idea from "Where should I eat?". They come from the place's row in the squares that are on the phone, found by its Overture ID. For a list or a shared visit, our server can give them too.
- **Menu and Website open over TasteDiary,** in the iPhone's own page (`SFSafariViewController`, through `openPage` in `app/src/link.ts`). It shows the site's name, a way to close it and one to open Safari. Changed on 28 December 2026: before, they opened in the person's own browser. Never use a web view of our own for them.
- **Instagram opens outside,** in its own app if it is there, because that is where people are signed in.
- **Maps stands last in the same row,** and opens the place in a maps app outside ours. Changed on 29 December 2026: before, it was a button of its own. It is there without any links too, on a place's page, under the diary map and on an idea. Lists, shared visits and the map that picks an area don't have it.
- **There is no Call or Facebook button.** Changed on 28 December 2026, after a day with both, because Lucas asked for them to go. The place files no longer get phone numbers or Facebook pages, and the app leaves out those in older files. The help lines in the app and on the help page still call.
- **Opening a place never downloads its square.** Until a search or a map brings the square to the phone, there are no buttons. They appear as soon as it arrives, also while the place is on the screen.
- **For a shared list, a public list and shared visits, our server sends the links of all the places in it.** The phone asks after it has the list, and only says which list it is. For shared visits it asks about all of them at once. So we never hear which place someone opens. See `server/src/place-links.ts` and `app/src/shared-links.ts`.
  - The same people can ask as can read the list, by the same rules.
  - The links come only from our own place files. An ID and a position in a list were written by a person, so an ID counts only if that exact place is in the square of that position. Made-up ones give nothing.
  - The phone keeps them in memory only. What is on the phone comes first. If the answer fails, or the server is older, the page is as it was without them.
- A map brings squares only when it is close enough to tell places apart. Zoomed out, a place in the diary has buttons only if its square is on the phone already.
- **After the update of 28 December 2026 the phone asks once, at the next search or map, whether there are newer files,** instead of waiting. The request names no area. Its old squares stay until newer ones arrive.
- The phone checks each link again before it shows a button: only `http` or `https`, without a name or password before the site. See `app/src/place-links.ts`.
- No link is saved with a visit or in an account, and none comes from what someone else wrote in a list. Their entry only says which place it is.
- The pages of a surprise dinner have no buttons. The guest may be holding the phone.

## Why

Lucas asked for pages inside the app: someone who only looks at a menu shouldn't have to find their way back. The approved design had it so too.

Strangers wrote these links, and some have no `https`. That is why they opened outside at first. The iPhone's own page keeps most of what that was for: it shows the site's name, and Safari's own warning about a known bad one. It runs apart from the app, so we can't read the page, what someone types there or where they go next. Their sign-ins in Safari are missing, and nothing says that a page has no `https`. On a simulated iPhone, a page without `https` and a PDF both opened, and a site that doesn't exist showed Safari's own message.

Asking for a square when a page opens would tell our server the area of a place that someone looks at in their diary, wherever they are. Today it hears of an area when they look for a place there: in a search, on a map, near their photos or in "Where should I eat?". A place that was just saved already has its square, so little is lost.

## Rejected

- **A web view of our own.** The app could then read the page and what someone does there, and nothing would show the real address.
- **Sending the links with the list itself.** Opening place files would make every list slower, and one bad file could stop it.
- **Asking about the one shared visit that is open.** We would hear which one someone looks at.
- **Saving the links with the place.** They go out of date, and the monthly check could no longer take a dead one away.

## The cost

A place saved before the files had links, or in a town that the phone has let go of, has no buttons until someone searches or opens the map close up there.

The phone keeps 100 squares, which is about eleven areas of 9 km across. An idea has its buttons nearly always, because finding ideas brings the squares around. One from a list or a score more than about 4 km from the middle can lack them.

The server's free plan gives each request 10 ms to compute. Opening a square in the middle of London takes most of that, so the job also writes all links once more in one file, which the server reads parts of. See [Links for the server](../place-data.md#links-for-the-server). A request reads at most six parts of up to 512 KB and looks for at most 500 places. The phone asks again for the rest, up to 2,000 places in a list. No part of the country is left out.

We tried it on 28 December 2026 with the files of a dry run, in Cloudflare's own program on a Mac with an M4. The times leave out signing in and the database. Cloudflare's machines are slower, and we haven't measured there:

| A list with | Requests | Reads in all | Read in all | Longest request |
|---|---|---|---|---|
| 22 places in and around Boston | 1 | 4 | 0.1 MB | 0.2 ms |
| 82 around the middle of Manchester | 1 | 5 | 0.5 MB | 0.5 ms |
| 199 around the middle of London | 1 | 7 | 2 MB | 2.1 ms |
| 1,000 all over the UK | 17 | 136 | 25 MB | 2.9 ms |

**A version of the place files from before this has no such file.** The server then opens the squares themselves, as it did at first: at most 40 of a list, eight in a request, and none over 200 KB. So places around Soho, Holborn and Shoreditch have buttons only when the phone has their square. This also goes for going back to such a version.

We didn't write one file of links for each square. That would double the uploads of each version, from about 15,000 to 30,000, instead of adding two.

A new version of the files reaches a phone within about two hours of use, as `docs/place-data.md` says. Until then links can be missing or old.
