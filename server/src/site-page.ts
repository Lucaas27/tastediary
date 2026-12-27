import { siteFiles } from "./site-files.ts";
import { lookScript, siteLook, siteScript } from "./site-look.ts";

/** Where the website lives. Search engines are told that no other address counts. */
export const home = "https://tastediary.app";

/** Only our own pictures, font and video, and the one script and style with this nonce. */
export const headersOfSite = (nonce: string, isPublic: boolean): Record<string, string> => ({
	"Content-Security-Policy": [
		"default-src 'none'",
		"img-src 'self'",
		"media-src 'self'",
		"font-src 'self'",
		// For Lighthouse, which reads robots.txt from inside the page.
		"connect-src 'self'",
		`style-src 'nonce-${nonce}'`,
		`script-src 'nonce-${nonce}'`,
		"base-uri 'none'",
		"form-action 'none'",
		"frame-ancestors 'none'",
	].join("; "),
	// "no-transform", or Cloudflare could hide the email address behind a script that can't run here.
	"Cache-Control": "no-cache, no-transform",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"X-Content-Type-Options": "nosniff",
	// The test server and workers.dev show the same pages, and searches should find only ours.
	...(!isPublic && { "X-Robots-Tag": "noindex" }),
});

/** Each picture's two widths, and its height at the larger one. */
const pictures = {
	two: [360, 720, 1566],
	group: [360, 720, 1566],
	map: [360, 720, 1566],
	table: [360, 720, 1566],
	where: [360, 720, 1564],
	surprise: [360, 720, 1521],
	order: [360, 414, 900],
	ask: [360, 720, 1566],
	"film-still": [360, 590, 1285],
} as const;
export type Picture = keyof typeof pictures;

const files: Record<string, string> = siteFiles;
const image = (name: Picture, alt: string, isFirst: boolean) => {
	const [small, large, height] = pictures[name];
	const file = (width: number) => files[`${name}-${width}.webp`];
	return `<img src="${file(large)}" srcset="${file(small)} ${small}w, ${file(large)} ${large}w" sizes="${isFirst ? "(max-width: 480px) 74vw, 358px" : "(max-width: 410px) 74vw, 302px"}" width="${large}" height="${height}" alt="${alt}" ${isFirst ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
};

/** A screen of the app in its frame. The first one of a page loads at once, the others when needed. */
export const phone = (name: Picture, alt: string, isFirst = false) =>
	`<figure class="phone">${image(name, alt, isFirst)}</figure>`;

/** Its picture stays under the video until that plays, and is all there is without the script. */
export const film = (alt: string) =>
	`<figure class="phone film">${image("film-still", alt, false)}<video data-src="${siteFiles["film/voice.mp4"]}" width="590" height="1282" preload="none" muted loop playsinline></video><button type="button" class="play" aria-label="Play the video" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></button></figure>`;

/**
 * Apple's own badge, which nobody may redraw. The address works from the day that Apple publishes the app.
 * https://developer.apple.com/app-store/marketing/guidelines/
 */
export const badge = `<p class="store"><a href="https://apps.apple.com/gb/app/id6851257019"><img src="${siteFiles["app-store.svg"]}" width="197" height="66" alt="Download on the App Store"></a></p>`;
/** The curve of a saucer's rim, where one colour meets the page. */
export const rim =
	'<svg class="under" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 200 100 0V100H0Z"/></svg>';

const sun =
	'<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"/></svg>';
const moon =
	'<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2z"/></svg>';

const features = [
	["/where-should-i-eat", "Where should I eat?"],
	["/surprise-dinner", "Surprise dinner"],
] as const;

export const topOf = (path?: string) => `<div class="in top">
<a class="brand" href="/"><img src="${siteFiles["icon.svg"]}" width="40" height="40" alt="">TasteDiary</a>
<nav aria-label="Main">${features.map(([to, name]) => `<a href="${to}"${to === path ? ' aria-current="page"' : ""}>${name}</a>`).join("")}</nav>
<button type="button" class="look" aria-label="Change the colours" hidden>${sun}${moon}</button>
</div>`;

const about = JSON.stringify({
	"@context": "https://schema.org",
	"@graph": [
		{ "@type": "WebSite", name: "TasteDiary", url: `${home}/` },
		{
			"@type": "Organization",
			name: "TasteDiary",
			url: `${home}/`,
			logo: home + siteFiles["icon-512.png"],
		},
	],
});

/** Without a path, it is for an address that isn't there, so it has none of its own to give. */
export type SitePage = { path?: string; title: string; description: string; body: string };

export const sitePage = ({ path, title, description, body, nonce }: SitePage & { nonce: string }) =>
	`<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${
	path === undefined
		? ""
		: `<link rel="canonical" href="${home}${path}">
<meta property="og:url" content="${home}${path}">`
}
<link rel="preload" href="${siteFiles["onest.woff2"]}" as="font" type="font/woff2" crossorigin>
<link rel="icon" href="${siteFiles["icon.svg"]}" type="image/svg+xml">
<link rel="icon" href="${siteFiles["icon-512.png"]}" type="image/png" sizes="512x512">
<link rel="apple-touch-icon" href="${siteFiles["icon-180.png"]}">
<meta name="color-scheme" content="light dark">
<meta property="og:type" content="website">
<meta property="og:site_name" content="TasteDiary">
<meta property="og:locale" content="en_GB">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${home}${siteFiles["share.jpg"]}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="TasteDiary: remember everywhere worth going back to">
<meta name="twitter:card" content="summary_large_image">
${path === "/" ? `<script type="application/ld+json">${about}</script>` : ""}
<style nonce="${nonce}">
${siteLook}
</style>
<script nonce="${nonce}">${lookScript}</script>
</head>
<body>
${body}
<div class="end">
<svg class="lip" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 200 100 0Z"/></svg>
<div class="big"><h2>The next good one deserves writing down</h2>${badge}</div>
<footer class="in"><nav aria-label="More"><a href="/">Home</a>${features.map(([to, name]) => `<a href="${to}">${name}</a>`).join("")}<a href="/help">Help and safety</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="mailto:hello@tastediary.app">hello@tastediary.app</a></nav></footer>
</div>
<script nonce="${nonce}">
${siteScript}
</script>
</body>
</html>
`;
