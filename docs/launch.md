# Before launch

Everything that must happen before people the owner doesn't know can use TasteDiary, in the order to do it. Tick a line here when it is done. Later parts wait for earlier ones.

## 1. The app and the server can take strangers

- [x] A change to `main` needs a pull request with passing checks, and goes to a test server first.
- [x] Someone is told when the server is down, and [the runbook](runbook.md) says what to do.
- [x] The database is copied every night.
- [x] Old versions of the app can be asked to update. See [Old versions](old-versions.md).
- [x] The app says when something went wrong, and when nothing has been saved for days.
- [x] People can report, block, download their diary and delete their account, and they accept the Terms and Conditions before anything public.
- [x] A command tests the main path and the update from the last release on a simulated iPhone. See [TestFlight](testflight.md#before-each-build).
- [ ] Measure how the app copes with a very large diary, and fix what is too slow.
- [ ] Choose the Cloudflare plan for launch.
- [ ] The owner goes through their own checklist for the accounts behind the service.
- [ ] Switch on the checks of shared photos, together with the privacy page that names them. See "Switching it on" in [Reports](safety.md#switching-it-on).
- [ ] Try those checks with lawful pictures of adults that should be hidden, and of swimwear and bare arms that shouldn't.
- [x] Set up the private page for reports. See "Setting up the page" in [Reports](safety.md#setting-up-the-page).
- [ ] Decide who looks after reports and problems when the owner can't.

## 2. Tried on a real iPhone

A simulated one can't prove these.

- [ ] Scanning an account code from another phone, and the question about the camera before it.
- [ ] The camera on a real menu, and "Open in Maps" with Google Maps.
- [ ] The Update button on the page for old versions.
- [ ] Every screen added since version 1.23, in dark and light.
- [ ] Saving a place by sharing it from another app, and the line about places near you.
- [ ] An invitation link opens the app by itself. See "Trying a link" in [Our own address](our-own-address.md).
- [ ] The page of a surprise dinner in Safari on an iPhone, with VoiceOver and with the largest text, before and after dinner time.
- [ ] The link to a planned visit, from one phone to another: it opens in the app, and in Safari on a phone without it. The alert at 11.00 the next morning opens the form.
- [ ] Logging a visit by voice: the question about the microphone, Apple's download, live words, a phone call, headphones, and music that carries on afterwards. A simulated iPhone can't listen.
- [ ] Every main screen with VoiceOver.
- [ ] A photo sent to the account has lost its location. The rest of the checklist is in [Privacy promises](privacy-promises.md).

## 3. The name, and who is responsible

Everything with the name in it waits for the first line: the address, the store page and any company.

- [ ] Search the UK trade mark register for the name. See "Still open" in [the spec](spec.md).
- [ ] Decide whether a company replaces the owner's name as the one responsible.
- [ ] Settle the legal side of keeping strangers' information and showing what they write, and have a lawyer read the Terms and Conditions and the privacy policy.
- [x] Buy the final address and move the service to it: `tastediary.app`. The old address must keep working for older versions of the app.

## 4. The doors

- [ ] Open Google sign-in to everyone. First check what Google asks for today, such as a home page and a privacy policy at our own address.
- [x] The invitation page offers the app in the App Store (`server/src/join-page.ts`).
- [ ] Make the Update button open the App Store. See "At launch" in [Old versions](old-versions.md).
- [ ] Read every sentence of the privacy policy again. Each must still be true.

## 5. The App Store

- [ ] The store page: screenshots with made-up data only, age rating, support address, and that the app covers only the UK and the iPhone.
- [ ] Apple's privacy answers, which must match the privacy policy, and the question about encryption.
- [ ] After the next upload, read Apple's emails for a "missing API declaration". If they name one, add it to `privacyManifests` in `app/app.json`.
- [ ] Send the build for review, with a way for Apple to sign in and try sharing.
- [x] The web page that explains the app: `tastediary.app`.
- [x] On the website, the App Store badge is a link, and nothing says "coming soon".
- [ ] When the app is out, check that the badge opens it. "Where should I eat?" and "Surprise dinner" must work in the app by then, because the website describes both.
- [ ] On the website, replace the picture of "Surprise dinner" with the app's real screen. Today's comes from the approved design. "Where should I eat?" already shows the real one.
- [x] Send `www.tastediary.app` to `tastediary.app`, in Cloudflare. It is a redirect rule, and a `www` record that only the rule uses.
- [x] Add `tastediary.app` to Google Search Console, and give it `https://tastediary.app/sitemap.xml`. Keep the `google-site-verification` record in Cloudflare, or Google forgets that the site is ours.
