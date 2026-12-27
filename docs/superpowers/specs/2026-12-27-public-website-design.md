# The public website

## What it is for

People who have never heard of TasteDiary find it in a search or through a link, see within seconds why they would want it, and know where to get it. Until the app is in the App Store, that means "Coming soon to iPhone". The approved look and words are the mockup of 27 December 2026.

**Goals:** found in searches, fast on a phone with a weak signal, honest about what the app does.

**Not now:** an email list, prices, a blog, analytics, cookies, Android beyond "Android later", other languages.

**It would be a failure if** it slowed the app's server down, showed a real person's diary, or broke a promise on the privacy page.

## Pages

| Address | For | Title |
|---|---|---|
| `/` | Everything the app does | TasteDiary: a diary of everywhere you eat and drink |
| `/where-should-i-eat` | People searching for that question | Where should I eat? Ideas from places you trust, TasteDiary |
| `/surprise-dinner` | People planning a surprise | Plan a surprise dinner with clues, TasteDiary |

All three link to each other, and to `/help`, `/privacy` and `/terms`. "Where should I eat?" and "Surprise dinner" aren't marked as coming, as the owner decided. Both must work in the app before the App Store link replaces "Coming soon to iPhone".

## Being found

- Each page has its own title, description, main heading, canonical address on `https://tastediary.app`, and a picture for when it is shared.
- `/robots.txt` and `/sitemap.xml` name the three pages.
- The home page tells search engines the site's name and logo as structured data. It gives no price or star rating, because there are none.
- Only `tastediary.app` may appear in searches. The test server and `workers.dev` say `noindex` on every page.
- The words are in the page itself, not added by a script.

## Being fast

| What | Limit |
|---|---|
| Everything a phone fetches before scrolling | 150 KB |
| The page itself, compressed | 20 KB |
| The font, one file | 45 KB |
| Lighthouse on a phone, performance | 95 or more |
| Lighthouse, accessibility and SEO | 100 |

- Styles and the small script are inside the page. There is no framework, and nothing comes from another company.
- Pictures are WebP in two sizes. Those below the first screen load as someone scrolls to them.
- The voice video (1.4 MB) isn't fetched until it is about to be seen. A still picture holds its place.
- Pictures, font and video are kept by the browser for a year. Their names change when they do.

## Approaches

1. **Pages from the existing server, files from Cloudflare's static files (chosen).** The Worker writes the pages, as it does `/help`, so it can say `noindex` on the test server. Pictures and font never reach the Worker, so they are free and don't count against its limits. One deploy, one address.
2. **Everything from the Worker.** Simplest rules, but each picture would count as a request to the app's server.
3. **A separate site.** Can't break the app's server, but `tastediary.app` already belongs to that server, so it would need a router in front of every request the app makes.

The video goes through the Worker. Safari only plays a video from a server that can send part of a file, and Cloudflare's static files can't.

## Calls I made

- `workers.dev` shows the pages too, with `noindex`, so that a change can be tried on the test server.
- Static files also answer on `reports.tastediary.app`. They are public pictures, and that name is behind its own sign-in, so nothing is let out.
- "Where should I eat?" and "Surprise dinner" use pictures of the approved designs until the app has the screens. The rest are from the real app with a made-up diary.
- `www.tastediary.app` doesn't exist today. Sending it to `tastediary.app` is a step by hand in Cloudflare, which needs the owner's yes.
- The privacy page already covers what Cloudflare records about visits. The website adds no cookies and no counting, so that page doesn't change.
