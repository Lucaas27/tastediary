# The website comes from the same server

## Decision

- The live server also shows the website: `/`, `/where-should-i-eat` and `/surprise-dinner`, with `robots.txt` and `sitemap.xml`. The words are in `server/src/site-words.ts`, the look in `server/src/site-look.ts`.
- **The server writes the pages. Cloudflare serves their pictures and font** from `server/public/site/`, without running our code. Those requests are free, and don't count against the server's limits.
- **The video goes through our code**, in `server/src/site-film.ts`. Safari only plays a video from a server that can send part of a file, and Cloudflare's static files can't.
- Each file has a piece of its content's hash in its name, so a browser can keep it for a year. `node site/name-files.ts`, inside `server/`, gives the names, and the check fails if one is out of date.
- **Searches find it only at `tastediary.app`.** At any other address, such as the test server's, each page says `noindex`. All of them name `tastediary.app` as the real one.
- It sets no cookie, counts nobody and loads nothing from another company.
- **It is light or dark as the phone is**, until someone presses the button at the top. That choice stays in their own browser (`look`), goes again when it is the same as the phone, and never reaches us.
- **The App Store badge is Apple's own file**, unchanged, as [their rules](https://developer.apple.com/app-store/marketing/guidelines/) ask. Until the app is out it isn't a link. Only the questions and the description say that it is coming.
- **The app's screens show real food in the two shared lists.** The photos are from Unsplash, whose [licence](https://unsplash.com/license) allows it for free and asks for no credit: [ramen](https://unsplash.com/photos/a-bowl-of-ramen-with-pork-eggs-and-green-onions-bfzAPllbqb0), [fish and chips](https://unsplash.com/photos/fried-fish-and-chips-with-peas-and-peas-sJXihj5JoA0), [cinnamon buns](https://unsplash.com/photos/brown-bread-on-silver-foil-V6LEV6CBVLw), and three coffees: [one](https://unsplash.com/photos/a-cup-of-coffee-with-latte-art-on-a-saucer-5nYLHK68TLM), [two](https://unsplash.com/photos/blue-ceramic-cup-with-cappuccino-on-blue-saucer-vZS5xNQ8iHc), [three](https://unsplash.com/photos/white-ceramic-cup-with-saucer-on-brown-wooden-table-3n3mPoGko8g). The places and people are made up.
- **A phone can refuse to start the video.** Safari does in Low Power Mode, until someone taps the page. Then a play button shows, and a tap anywhere starts it.
- It must be whole without its script, and still for people who ask for less motion.

## Why

`tastediary.app` already belongs to this server. The app and the links to lists use it. A website from anywhere else would need something in front that sends each request to the right place, and that could then break the app.

People open the page once, often on a phone in a street. What it loads before they scroll stays under 150 KB. The video is fetched only when someone gets near it.

## Rejected

- **A separate site.** It can't break the app's server, but it needs that router in front of every request.
- **Everything through our code.** One rule fewer, but each picture would count as a request to the app's server.
- **A moving picture, such as a GIF.** It would be many times larger than the video for the same seconds, and can't be paused. The video starts by itself, repeats and has no sound, so it looks like one.

## What it costs

- A mistake in the website ships with the app's server. The tests and the test server stand in between.
- The words can promise something the app doesn't do. Change them with the feature.
