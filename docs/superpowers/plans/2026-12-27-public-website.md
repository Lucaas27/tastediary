# Public Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put TasteDiary's website at tastediary.app: a home page and two feature pages that load fast and can be found in searches.

**Architecture:** The Hono Worker in `server/` writes the pages, with styles and script inline under a nonce. Pictures and the font are Cloudflare static files from `server/public/site/`, which never reach the Worker. The video goes through the Worker, which answers `Range`.

**Tech Stack:** Hono 5, Cloudflare Workers static assets, Vite+ and Vitest. No new runtime dependency.

**Spec:** `docs/superpowers/specs/2026-12-27-public-website-design.md`

**Mockup to port:** `docs/review/mockups/website-home.html` in the main checkout (ignored by git). Its words, styles and script are approved: port them, don't redesign. It has its pictures inside it.

## Global Constraints

- Work on the branch `public-website`. Never push to `main`. Commit only with `aicommit "<instructions>, do not push" </dev/null`, type `feat(server)`, `docs` or `test`.
- Run `npm run check` before every commit.
- Never put `tastediary.app` in `domains` in `cloudflare.config.ts`. Never add a Wrangler config.
- Pictures show made-up data only. The repo is public.
- Say "Coming soon to iPhone". Say nothing about price. Don't mark any feature as coming.
- Before scrolling: 150 KB in all. HTML 20 KB gzipped. Font 45 KB. Lighthouse mobile performance ≥ 95, accessibility 100, SEO 100.
- No cookies, analytics, or requests to other hosts.

## Review Focus

1. Safari asks for `bytes=0-1`, then `bytes=N-`: each gets a 206 with a correct `Content-Range`, or the video never plays. (Task 2)
2. A search engine finds the test server or `workers.dev`: every page there says `noindex`. (Task 3)
3. Someone has Reduce Motion on, or scripts off: every word and picture is there, and nothing moves. (Task 4)
4. The app's own routes and `/.well-known/apple-app-site-association` answer as before, now that files are served too. (Task 1)
5. A link with a tracking ending (`/?fbclid=x`) or a final slash (`/surprise-dinner/`): the first shows the page with a clean canonical address, the second redirects to it. (Task 3)

## Files

| File | Holds |
|---|---|
| `server/public/_headers` | How long browsers keep `/site/*` |
| `server/public/site/` | Pictures, font and its licence, icons, `film/` with the video |
| `server/site/name-files.ts` | Puts a hash in each file's name and writes the list below |
| `server/src/site-files.ts` | Written by that script: `siteFiles`, from plain name to address |
| `server/src/site-film.ts` | `siteFilm`: the video, with `Range` |
| `server/src/site-look.ts` | `siteLook` (CSS) and `siteScript` |
| `server/src/site-page.ts` | `sitePage()`, `headersOfSite()`, `phone()`: head, header and footer that the pages share |
| `server/src/site-words.ts` | The body of each of the three pages |
| `server/src/site.ts` | `site`: the routes, `robots.txt`, `sitemap.xml` |

---

### Task 1: Static files

**Files:** Create `server/public/_headers`, `server/public/site/*`, `server/site/name-files.ts`, `server/src/site-files.ts`. Modify `server/cloudflare.config.ts`, `server/package.json`. Test: `server/test/site-files.test.ts`.

**Interfaces:** Produces `siteFiles: Record<SiteFile, string>`, for example `siteFiles["map-360.webp"] === "/site/map-360.1a2b3c4d.webp"`, and the binding `env.ASSETS`.

- [ ] **Step 1: Make the files.** From the mockup's originals, with `cwebp -q 80 -resize W 0`:
  - `two`, `where`, `order`, `surprise`, `group`, `map`, `table`, `film-still` at 360 and 720 wide.
  - `share.png`, 1200 × 630: logo, "Remember everywhere worth going back to", one phone.
  - `icon.svg` from `design/logo/`, `icon-180.png`, and `icon-512.png`.
  - `onest.woff2`: the Latin variable file from `@fontsource-variable/onest`, copied in with its OFL licence as `onest-licence.txt`. Don't add the package.
  - `film/voice.mp4`: 590 × 1282, no sound, ready to stream.

  Retake `two`, `order` and `group` in the real app with a made-up diary if a photo in them has no known licence.
- [ ] **Step 2: Write `name-files.ts`.** Run with `node site/name-files.ts`. It renames each file to `NAME.HASH.EXT`, HASH being the first 8 hex digits of its SHA-256, and writes `src/site-files.ts`. With `--check` it changes nothing, and fails if a name or the list is out of date. Add it to `check` in `package.json`.
- [ ] **Step 3: Write the failing test**

```ts
it.each(Object.values(siteFiles).filter((path) => !path.includes("/film/")))(
	"has %s", async (path) => {
		const response = await env.ASSETS.fetch(`https://tastediary.app${path}`);
		expect(response.status).toBe(200);
	});
it("keeps the first screen small", async () => {
	const size = async (name: SiteFile) =>
		(await (await env.ASSETS.fetch(`https://tastediary.app${siteFiles[name]}`)).arrayBuffer()).byteLength;
	expect(await size("onest.woff2")).toBeLessThan(45_000);
	expect(await size("two-720.webp")).toBeLessThan(80_000);
});
```

  Run `npx vp test test/site-files.test.ts`. Expected: FAIL, `ASSETS` is undefined.
- [ ] **Step 4: Configure.** In `cloudflare.config.ts` add `assets: { htmlHandling: "none", notFoundHandling: "none", runWorkerFirst: ["/site/film/*"] }` and `ASSETS: bindings.assets()`. In `_headers`: `/site/*` gets `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff` and `X-Robots-Tag: noindex` only for the licence. Run the test again. Expected: PASS. If the test runner can't see `public/`, check the files with `npx cf dev` and `curl` instead, and move the size check into `name-files.ts --check`.
- [ ] **Step 5: Prove the app's routes didn't change.** `npm run check`, then `npm run build` and `npx cf deploy --prebuilt --dry-run`. Expected: all pass, and the dry run lists the assets. With `npx cf dev`, `/health` and `/.well-known/apple-app-site-association` answer as before, and an unknown path gives the 404 JSON.
- [ ] **Step 6: Commit** the files, with the spec and this plan.

### Task 2: The video

**Files:** Create `server/src/site-film.ts`. Modify `server/src/index.ts`, `server/test/routes.test.ts`. Test: `server/test/site-film.test.ts`.

**Interfaces:** Consumes `siteFiles["film/voice.mp4"]`, `env.ASSETS`. Produces `siteFilm: Hono<{ Bindings: Cloudflare.Env }>` with `GET /site/film/:name`.

- [ ] **Step 1: Write the failing tests** for these answers. SIZE is the length of the whole file.

| `Range` | Status | `Content-Range` | Length |
|---|---|---|---|
| none | 200 | none | SIZE |
| `bytes=0-1` | 206 | `bytes 0-1/SIZE` | 2 |
| `bytes=100-` | 206 | `bytes 100-(SIZE-1)/SIZE` | SIZE - 100 |
| `bytes=-50` | 206 | `bytes (SIZE-50)-(SIZE-1)/SIZE` | 50 |
| `bytes=0-99999999` | 206 | `bytes 0-(SIZE-1)/SIZE` | SIZE |
| `bytes=99999999-` | 416 | `bytes */SIZE` | 0 |
| `bytes=0-1,5-6` or nonsense | 200 | none | SIZE |

  Every 200 and 206 has `Accept-Ranges: bytes`, `Content-Type: video/mp4` and the one-year `Cache-Control`. An unknown name gives 404.
- [ ] **Step 2:** Run `npx vp test test/site-film.test.ts`. Expected: FAIL with 404.
- [ ] **Step 3:** Write `siteFilm`. Fetch the whole file from `ASSETS` without passing `Range` on, then slice it. Route it in `index.ts` before `accounts`. Add `GET /site/film/:name` to `open` in `routes.test.ts`.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS. Commit.

### Task 3: Pages that can be found

**Files:** Create `server/src/site-page.ts`, `server/src/site-words.ts`, `server/src/site.ts`. Modify `server/src/index.ts`, `server/test/routes.test.ts`. Test: `server/test/site.test.ts`.

**Interfaces:**
- Consumes `siteFiles`, `isOurOwn(c)`, `notTooManyPages`, `newKey()`.
- Produces `site: Hono<{ Bindings: Cloudflare.Env }>`, `sitePage(page: { path: string; title: string; description: string; body: string; nonce: string }): string`, `headersOfSite(nonce: string, isPublic: boolean): Record<string, string>`, and `phone(name: string, alt: string, isFirst?: boolean): string`, a `<figure>` with `srcset`, `sizes`, `width` and `height`.

- [ ] **Step 1: Write the failing tests.** For each of `/`, `/where-should-i-eat` and `/surprise-dinner`, asked for at `https://tastediary.app`:

```ts
expect(response.status).toBe(200);
expect(response.headers.get("X-Robots-Tag")).toBeNull();
expect(html.match(/<h1/g)).toHaveLength(1);
expect(html).toContain(`<link rel="canonical" href="https://tastediary.app${path}">`);
expect(title.length).toBeLessThanOrEqual(60);
expect(description.length).toBeGreaterThanOrEqual(70);
expect(description.length).toBeLessThanOrEqual(155);
expect(html).toMatch(/<meta property="og:image" content="https:\/\/tastediary\.app\/site\/share\.\w{8}\.png">/);
expect(html).toContain("Coming soon to iPhone");
expect(html).not.toMatch(/\sstyle=|\son\w+=|https?:\/\/(?!tastediary\.app|schema\.org|www\.w3\.org)/);
for (const picture of html.match(/<img[^>]*>/g) ?? []) {
	expect(picture).toMatch(/alt="[^"]+"/);
	expect(picture).toMatch(/width="\d+" height="\d+"/);
}
```

  And:
  - The three titles and descriptions all differ.
  - At `https://tastediary-staging.lucasggomees.workers.dev` each page has `X-Robots-Tag: noindex`.
  - `/?fbclid=x` has the canonical address `https://tastediary.app/`. `/surprise-dinner/` answers 301 to `/surprise-dinner`.
  - Only the first picture has `fetchpriority="high"`; every other has `loading="lazy"`. The video has `preload="none"` and a `poster`.
  - `/robots.txt` at `tastediary.app` allows everything and names the sitemap. `/sitemap.xml` lists exactly the three addresses.
  - The home page's `application/ld+json` parses, and holds a `WebSite` named TasteDiary and an `Organization` with a logo.
  - The gzipped home page is under 20,000 bytes (`CompressionStream`).
- [ ] **Step 2:** Run `npx vp test test/site.test.ts`. Expected: FAIL with 404.
- [ ] **Step 3: Write the pages.** Port the home page's words. Titles are in the spec. Headers: `default-src 'none'; img-src 'self'; media-src 'self'; font-src 'self'; style-src 'nonce-…'; script-src 'nonce-…'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `Cache-Control: no-cache, no-transform`, `nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin`. Preload the font. Give a page's structured data the nonce too. The video's address goes in `data-src`, and the script sets it when the video is within 200 px of the screen.

  The feature pages reuse the home page's section as their first screen, then:
  - **Where should I eat?** How it chooses (places you loved, want to try, or friends rate); eating with others (who has been, who it's new for); why each idea is there; then what to order.
  - **Surprise dinner.** The three steps; what the guest sees without the app; a clue a day; what happens on the night.

  Say only what `docs/spec.md` and the approved mockups `where-should-i-eat.html` and `surprise-dinner.html` say.
- [ ] **Step 4:** Route `site` in `index.ts`, with `notTooManyPages` on the three pages. Add them to `webPages`. Update both lists in `routes.test.ts`.
- [ ] **Step 5:** Run `npm run check`. Expected: PASS. Commit.

### Task 4: The look, and how it moves

**Files:** Create `server/src/site-look.ts`. Modify `server/src/site-page.ts`. Test: `server/test/site.test.ts`.

**Interfaces:** Produces `siteLook: string`, `siteScript: string`.

- [ ] **Step 1: Write the failing test:** the page's HTML has the verdict for 9 ("You’re going back.") without the script, `@media (prefers-reduced-motion: reduce)` is in the CSS, `font-display: swap` is in it, and the script holds no `innerHTML`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Port the mockup's CSS and script: the rim, the score cup, and the video that loops, pauses off screen and on a tap. Give the fallback font matching sizes (`size-adjust`), so that the words don't jump.
- [ ] **Step 4: Look at it** with `npx cf dev`, in Chrome at 360, 390, 768 and 1440 px, and in Safari on a simulated iPhone: no sideways scrolling, the video plays, the cup drags. Repeat with Reduce Motion on, and once with scripts off.
- [ ] **Step 5:** Run Lighthouse for a phone on all three pages: `npx lighthouse URL --form-factor=mobile`. Expected: performance ≥ 95, accessibility 100, first load ≤ 150 KB. SEO is measured once live, because everywhere else says `noindex`.
- [ ] **Step 6:** Run `npm run check`. Commit.

### Task 5: What the docs say, and the pull request

**Files:** Create `docs/adr/2026-12-27-the-website-comes-from-the-same-server.md`. Modify `docs/our-own-address.md`, `docs/architecture.md`, `docs/launch.md`, `docs/privacy-promises.md`, `CLAUDE.md`.

- [ ] **Step 1:** Write the ADR from the spec's Approaches, including why the video goes through the Worker.
- [ ] **Step 2:** Add the new addresses to the table in `our-own-address.md`: they say only that this internet address read the website. Name `server/public/` in `architecture.md` and `CLAUDE.md`. In `privacy-promises.md`, say that the website sets no cookie and counts nobody.
- [ ] **Step 3:** In `launch.md` §5, tick the web page, and add: "Replace 'Coming soon to iPhone' with the App Store link. 'Where should I eat?' and 'Surprise dinner' must work in the app by then." and "Replace the pictures of those two with the real screens."
- [ ] **Step 4:** Run `npm run check`. Commit. Push the branch and open the pull request, with screenshots at phone and desktop size from the `screenshots` branch.
- [ ] **Step 5: Try it on the test server** once its checks pass: the three pages, the video in Safari, `noindex`, `/health`.
- [ ] **Step 6: After the merge**, check on `tastediary.app`: 200 on the three pages without `noindex`, Lighthouse SEO 100, `/health` ok, and that an invitation link still opens.

## Steps that need the owner

- A yes to send `www.tastediary.app` to `tastediary.app` in Cloudflare.
- Google Search Console: add `tastediary.app` and send it the sitemap. It needs the owner's Google sign-in.
