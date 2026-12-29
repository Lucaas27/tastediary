import { Hono } from "hono";
import { newKey } from "./keys.ts";
import { headersOf, look } from "./web-page.ts";

// What the monthly check of websites does, for the people whose websites it opens. Its name leads here
// (`userAgent` in place-data/src/safe-get.ts). Every sentence is a promise, so change it with the check.
// Lucas approves the words.

export const botPage = new Hono<{ Bindings: Cloudflare.Env }>();

botPage.get("/bot", (c) => {
	const nonce = newKey();
	return c.html(page(nonce), 200, headersOf(nonce));
});

const page = (nonce: string) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark light">
<title>About TasteDiaryBot</title>
<style nonce="${nonce}">
${look}
pre { margin: 0 0 12px; padding: 16px; border-radius: 18px; background: var(--card); font-size: 1em; white-space: pre-wrap; }
</style>
</head>
<body>
<main>
<h1>About TasteDiaryBot</h1>
<p><a href="/">TasteDiary</a> is an iPhone app for remembering the places you eat and drink. TasteDiaryBot checks that the links we show for restaurants, cafés and pubs still work.</p>

<h2>What it does</h2>
<p>Usually once a month, it opens the page we have for each place, and up to a few more to find its menu. A chain has a page for each branch, so there it opens more. On each website, it opens one page at a time, with a pause between them.</p>

<h2>What we keep</h2>
<p>Whether your website works, and if not, why and since when. We also keep its current address and the address of your menu. We use these for the Website and Menu buttons in the app, which open your own pages. The bot doesn’t keep a copy of your pages.</p>

<h2>How to stop it</h2>
<p>Add this to your robots.txt file:</p>
<pre><code>User-agent: TasteDiaryBot
Disallow: /</code></pre>
<p>The bot will stop opening your pages, but links we already have may stay in the app. To have them removed or corrected, write to <a href="mailto:hello@tastediary.app">hello@tastediary.app</a> from an address at your business.</p>

<h2>How to let it in</h2>
<p>If your website blocks bots, allow the name TasteDiaryBot and we can find your menu.</p>
</main>
</body>
</html>
`;
