import { Hono } from "hono";
import { newKey } from "./keys.ts";

// The privacy policy, which the app's Settings open. Every sentence is a promise, and some name what
// the code does: what is shared, what is logged, how long things last. When one of those changes,
// change it here too, with the date at the top. docs/privacy-promises.md says what each one rests on.
// Lucas approves the words.

export const privacyPage = new Hono<{ Bindings: Cloudflare.Env }>();

privacyPage.get("/privacy", (c) => {
	const nonce = newKey();
	return c.html(page(nonce), 200, {
		"Content-Security-Policy": [
			"default-src 'none'",
			`style-src 'nonce-${nonce}'`,
			"base-uri 'none'",
			"form-action 'none'",
			"frame-ancestors 'none'",
		].join("; "),
		// "no-transform", or Cloudflare could hide the email address behind a script that can't run here.
		"Cache-Control": "no-cache, no-transform",
		"Referrer-Policy": "no-referrer",
		"X-Content-Type-Options": "nosniff",
		// It names a person, so searches for them shouldn't bring it up.
		"X-Robots-Tag": "noindex",
	});
});

const page = (nonce: string) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark light">
<title>Privacy in TasteDiary</title>
<style nonce="${nonce}">
:root { --background: #171b27; --ink: #f3f5fb; --muted: #a9b1c6; --accent: #aebbff; --line: #2c3347; }
@media (prefers-color-scheme: light) {
	:root { --background: #ffffff; --ink: #171c2b; --muted: #59627a; --accent: #3b4cc0; --line: #dfe3ec; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--background); color: var(--ink); font: 1.0625rem/1.55 system-ui, sans-serif; }
main { max-width: 40rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
h1 { margin: 0 0 .25rem; font-size: 1.875rem; line-height: 1.2; }
h2 { margin: 2.25rem 0 .5rem; font-size: 1.25rem; line-height: 1.3; }
p { margin: 0 0 .75rem; }
ul { margin: 0 0 .75rem; padding-left: 1.25rem; }
li { margin-bottom: .4rem; }
a { color: var(--accent); }
a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.date { color: var(--muted); }
.short { margin-top: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid var(--line); }
</style>
</head>
<body>
<main>
<h1>Privacy in TasteDiary</h1>
<p class="date">Last changed on 28 December 2026</p>

<div class="short">
<ul>
<li>Your diary is private unless you put a visit in a list you share, tag someone at your table, or find your best of a dish with them. They also see your average for each place, and your top three places unless you turn that off.</li>
<li>There are no ads and no tracking, and we don’t sell what you write.</li>
<li>We don’t store where you are.</li>
<li>You can delete your account, and everything in it, in Settings.</li>
</ul>
</div>

<h2>Who we are</h2>
<p>TasteDiary is made by Lucas Gomes in the United Kingdom, who is responsible for your information. For anything about privacy, write to <a href="mailto:hello@tastediary.app">hello@tastediary.app</a>.</p>

<h2>Without an account</h2>
<p>You can keep a diary without an account. It stays on your phone and we never receive it. If your phone makes its own backups, such as to iCloud, your diary may be in them.</p>

<h2>What we keep if you have an account</h2>
<ul>
<li><strong>How you sign in.</strong> Apple or Google gives us a code that stands for you. We don’t ask for your email address or keep it, and we never see your password.</li>
<li><strong>Your profile.</strong> The name you choose, a photo if you add one, whether your top three places show, and a code we make up for your account. The code tells you apart from others with the same name.</li>
<li><strong>The Terms and Conditions.</strong> When you accepted them, and which version.</li>
<li><strong>Your devices.</strong> The model of each device you’re signed in on, such as iPhone 17, the version of the app on it, and the day it was last used. This lets you see them in Settings and sign them out, and tells us which versions are still in use. We delete it when you sign out, or after a year without use.</li>
<li><strong>Your diary.</strong> Places, dates, scores, dishes and how you rated them, which place was best for a dish, prices, notes, photos, who you were with, and places you want to try, with the link to where you saw them.</li>
<li><strong>Your lists.</strong> Who is in them, invitations, comments, reactions, and the places to try you say you’re interested in. If you say no to an invitation, we keep that until the list’s owner takes the invitation back, and don’t tell them. An unused invitation link is kept as a scrambled code, works for one person once, and expires after 14 days. A list can have up to 20 unused links.</li>
<li><strong>People at your table.</strong> Someone is at your table once you’ve both said yes to sharing visits and scores. We keep who they are, their names in your diary, and scores you hide. If you say that a name in your diary is someone’s account, we keep that too, and only you see it. Also who is tagged in each visit, who said they weren’t there, which of your visits are the same one, and who you find your best of a dish with. Unused invites are kept as scrambled codes for 14 days, and a no to a request for 30 days, or longer until the other person takes the request back. An invite or request can be for a list too, so we keep which one. We also keep a random ID for each one, so your phone knows who said yes to it. We count the account codes you try each day, to stop guessing, and delete the count within two days.</li>
<li><strong>Planned visits.</strong> The place, the day and time, and who you’re going with. If you send someone a link, anyone with it can see the place, day, time and your name, but not who else is going. The link stops working a week after the day. A plan stays in your diary until you log that visit or remove it.</li>
<li><strong>Surprise dinners.</strong> If you plan one, we keep your guest’s name, the place, when and where you’ll meet, your clues and their guesses. Anyone with the link can see these and your name, but the place only from dinner time. The link stops working a week after the dinner, and we delete everything within a day of that.</li>
<li><strong>Notifications.</strong> If you say yes when your iPhone asks, a code from Apple that lets us reach your phone. We delete it when you switch them all off in TasteDiary or sign out. We keep counts for the current UTC day so one person can send you up to 20 notifications, and everyone together up to 60. Counts from earlier days are deleted.</li>
<li><strong>Safety.</strong> Who you’ve blocked, what you report, and that we stopped you from sharing and when, if we did. If we stopped you from sharing, why, until when, and a short note about it. We delete these with your account. A report keeps a copy of the words you reported. If it’s about a visit or a person, it also keeps a copy of what others could see of the visit or profile, with its photos. The result of the check on each photo, whether you asked us to look again, and what we decided and when.</li>
</ul>
<p>We use these to save your diary, show it on your phones, share what you choose to share, and keep people safe. We also count how people use TasteDiary, such as how many come back each week, how many visits they log and how many share a list. A computer does the counting, and we see only the totals, never who. We don’t use them for anything else. A computer decides two things about you by itself. One is the photo check below. The other is whether your photos wait before everyone can see them in public lists. They wait for the first three days of a new account. A visit’s photos also wait once two people have reported that visit, and your own photo once two people have reported you, until a person has looked. The people in your lists still see them once they’ve been checked.</p>
<p>When you share a photo, or add one to your profile, a computer checks it for nudity and sexual content before other people can see it. Google does the check, and it may take place outside the UK. If a photo is flagged, the app hides it from everyone, including you. We keep it in your account, and you can ask us once to look again. The check can make mistakes. We also check photos you shared before this began. People can still see those until they are checked.</p>
<p>Think before you write private things about other people, such as their health. You don’t need to give full names.</p>

<h2>When you write to us</h2>
<p>Contact us, in Settings, sends us your message, your email address, and the versions of the app and of your iPhone. If something went wrong in the app, you can choose to add details of the problem: what kind it was, and where in the app’s code. You see them before you send them. We use all this only to answer you and to fix problems. It reaches us as an email, and our server keeps no copy.</p>

<h2>Who can see it</h2>
<ul>
<li><strong>Only you</strong> see your prices, and notes you haven’t chosen to share. Who you were with and how you rated dishes stay private too, unless you tag someone at your table, or add how it was to a visit someone tagged you in. Links you saved with a place stay private to you.</li>
<li><strong>People in a list with you</strong> see your name, photo and account code, the visits you put there, and your comments and reactions. A visit shows its place, day, score, dishes and photos. They also see the places to try you put there, and which ones you say you’re interested in. Nobody outside the list sees either.</li>
<li><strong>People at your table</strong> see the visits you tag them in: place, day, score, dishes and how you rated them, photos, and who was there. So does everyone else tagged in that visit. If you add how it was to a visit you’re tagged in, everyone named there sees that too. Anyone who isn’t at your table is counted, not named. They also see your name, photo, account code and average score for each place. A new score can show you went there lately. You both agree first, and you can hide a score or stop at any time. Hiding a score doesn’t hide a visit you tagged them in. If you invite someone from a visit, they see that visit once they say yes. If an invite is for a list too, the app says so first, and one yes covers both.</li>
<li><strong>Anyone who has your account code</strong> can ask to share a table with you. They see nothing about you unless you say yes, and we don’t tell them whether the code was right. If you ask someone by their code, they see your name and account code.</li>
<li><strong>Your top three places</strong> show on your profile to people at your table, unless you turn that off in Settings. They see each place’s name, address and kind, and your average score. These come from your whole diary, so one may be a place you haven’t shared. Places you added by hand and scores you hide are left out.</li>
<li><strong>Your best of a dish.</strong> If you find your best ramen, or another dish, with people at your table, the ones who chose you too see your order: each place’s name, address, kind and spot on the map, and where it came. They never see the price, the day or your score there because of it. You can stop at any time. Places you added by hand and scores you hide are left out.</li>
<li><strong>Anyone with an account</strong> can see the same in a public list. They see the month of each visit, not the day. If you joined someone else’s list that is public, your visits show there only if you agree. Your scores there also count in a place’s average, which shows no names and needs at least three people. If you comment or react on a public list, your name and photo show with it. The month you joined shows on your profile in public lists.</li>
<li><strong>We</strong> look at someone’s entries only to act on a report, fix a problem they ask us about, or if the law requires it.</li>
</ul>

<h2>Your phone</h2>
<ul>
<li><strong>Location.</strong> If you allow it, the app uses your location to show places near you. To do that it asks our server for an area about 3 km across, never your exact position. We keep no record of which one. When you look for public lists or somewhere to eat, the app sends us the middle of your nearest town, or of one you choose, never where you are. When you open a place you want to try, it sends the middle of the town nearest to that place, to find scores from people you share with. It also tells you when a place you want to try is near. That is worked out on your phone.</li>
<li><strong>Photos and camera.</strong> The app gets only the photos you choose or take. When you add photos to a visit, your phone reads when and where they were taken, to fill in the day and list places nearby. For that list, it asks our server for an area about 3 km across, never the exact spot. It removes hidden details, such as where a photo was taken, before saving it. Photos of menus are read on your phone and never sent. So are account codes you scan, and no picture is kept.</li>
<li><strong>Microphone.</strong> Your iPhone listens only after you tap the microphone, and turns speech into words itself. We never get a recording.</li>
<li><strong>Logging by voice.</strong> If you turn it on, we get the words you say, and the names of places near you or the place you chose. Nearby names show roughly where you are. AI on Cloudflare, which may be outside the UK, reads them to fill in the form. We don’t keep them, and they aren’t used to train AI. Names from your diary aren’t sent unless you say them. We count your uses each day to stop misuse, and delete the count within two days.</li>
<li><strong>What should I order?</strong> If you use it, we get the words on the menu and a short summary of your taste: what you like, how you rated dishes and kinds of food, and what you fancy today. AI on Cloudflare, which may be outside the UK, reads them to suggest dishes. We don’t keep them, and they aren’t used to train AI. The photo stays on your iPhone. We count your uses each day to stop misuse, and delete the count within two days.</li>
<li><strong>What you never eat</strong> is sent too, if you tell us. It can hint at your health or religion, so it’s optional, and you can change or delete it at any time.</li>
</ul>
<p>You can change these at any time in your iPhone’s settings.</p>

<h2>Companies that help us</h2>
<ul>
<li><strong>Cloudflare</strong> runs our server and stores accounts, diaries and photos, in western Europe. It also passes on the messages you send us. Cloudflare keeps records of traffic to our server, with the address asked for and your internet address, for up to 31 days. It works around the world, so some information may be handled outside the UK, under contract terms that UK law accepts for this. See <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare’s privacy policy</a>.</li>
<li><strong>GitHub</strong> makes a safety copy of our database each night. One of its computers holds the copy, without photos, for a few minutes, puts it in Cloudflare’s storage and deletes it. This may happen outside the UK.</li>
<li><strong>OpenFreeMap</strong> sends the map to your phone. It can see your internet address and which area of the map you look at, but not who you are. See <a href="https://openfreemap.org/privacy/">OpenFreeMap’s privacy policy</a>.</li>
<li><strong>Apple and Google</strong> handle signing in, if you use them, under their own privacy policies. Apple also runs the inbox that receives your messages to us, and delivers notifications if you allow them. Those name a person, and a list if it’s about one. They never say what was said or where you ate.</li>
<li><strong>Google</strong> also checks photos you share, and your profile photo. We send only the photo, not your name. Google doesn’t store it or use it to train its systems.</li>
</ul>
<p>We share your information with nobody else, unless the law requires it.</p>

<h2>How long we keep it</h2>
<ul>
<li><strong>Your account and diary:</strong> until you delete them. Deleting your account removes your diary, photos, lists, comments and reactions from our server straight away.</li>
<li><strong>Sharing scores:</strong> until either of you stops. Scores leave the other person’s phone within a week.</li>
<li><strong>Phones signed in to an account you delete:</strong> up to a year. We keep a scrambled code for each, only so that it can erase its copy of your diary.</li>
<li><strong>That we stopped you from sharing:</strong> until we lift it or you delete your account. If we banned you, a scrambled code of how you signed in stays after you delete your account, with your account code, why we banned you and the day you left, until we lift the ban. We use it only to stop a new account and to answer you if you ask about the ban.</li>
<li><strong>Safety copies of the database:</strong> what you delete can stay in these for up to 30 days, in case something breaks. Then it’s gone.</li>
<li><strong>Reports:</strong> until the account they are about is deleted. If you delete yours, your name is taken off the reports you sent. The copy of a visit or profile goes within a day of us dealing with the report.</li>
<li><strong>Child sexual abuse: if we have to report it to the National Crime Agency, we keep it, what we know about the account, and what it did in the two weeks before, for a year, even if the account is deleted.</strong> The law requires this. We keep the reference of the report for five years.</li>
<li>If someone reports that a child may be in danger, we keep a copy of what was reported and the account’s details for up to 7 days, even if the account is deleted, so that we can look into it.</li>
<li><strong>Records of errors on our server:</strong> up to 7 days.</li>
<li><strong>Messages you send us:</strong> up to a year after the last one.</li>
</ul>
<p>To delete your account, open Settings in the app and choose Delete account. If you can’t open the app, write to us.</p>

<h2>Your right to object</h2>
<p>You can object to anything we do with your information for safety or to keep the app running. Write to us, and we’ll stop unless we have a strong reason not to, which we’ll explain.</p>

<h2>Your other rights</h2>
<p>You can download your diary yourself, with its photos, in Settings. You can also ask us for a copy of your information, to correct it, to delete it, to limit how we use it, or to give it to you in a form you can take elsewhere. It’s free, and we’ll answer within a month.</p>
<p><strong>If you’re unhappy with how we handle your information</strong>, write to us with Contact us in Settings, or at <a href="mailto:hello@tastediary.app">hello@tastediary.app</a>. We’ll confirm that we have your complaint within 30 days, and usually much sooner. We’ll look into it and tell you what we found. You can also <a href="https://ico.org.uk/make-a-complaint/">complain to the Information Commission’s Office</a>, which looks after privacy in the UK.</p>

<h2>Why the law lets us</h2>
<ul>
<li><strong>To give you what you signed up for:</strong> your account, diary and lists. Without this information, we can’t offer an account.</li>
<li><strong>Because you said yes:</strong> your location, camera, microphone and photos, logging by voice, and What should I order? You can change your mind at any time.</li>
<li><strong>Because we have a fair reason to:</strong> dealing with reports, stopping misuse, fixing errors, showing the map, answering messages and counting how people use the app.</li>
<li><strong>Because the law tells us to:</strong> reporting the sexual abuse of children, and answering the authorities.</li>
</ul>

<h2>Children</h2>
<p>TasteDiary isn’t for anyone under 13. When you accept the Terms and Conditions, you also say that you’re 13 or over. We don’t ask for your age or date of birth. If you think a child has an account, write to us and we’ll delete it.</p>

<h2>Changes</h2>
<p>If we change this page, we’ll change the date at the top. If a change matters to you, we’ll tell you in the app before it happens.</p>
</main>
</body>
</html>
`;
