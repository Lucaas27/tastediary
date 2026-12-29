import { expect, it } from "vite-plus/test";
import { request } from "./people.ts";

it("shows the privacy policy to anyone, and runs nothing", async () => {
	const response = await request("GET", "/privacy");
	const html = await response.text();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
	expect(html).toContain("<h1>Privacy in TasteDiary</h1>");
	expect(html).toContain("mailto:hello@tastediary.app");
	// Cloudflare may not swap that address for a script, which this page wouldn't run.
	expect(response.headers.get("Cache-Control")).toContain("no-transform");
	const nonce = /<style nonce="([\w-]{43})">/.exec(html)?.[1];
	expect(response.headers.get("Content-Security-Policy")).toBe(
		`default-src 'none'; style-src 'nonce-${nonce}'; ` +
			"base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	);
	expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
	expect(html).not.toMatch(/<script|<link|\ssrc=/);
});

// What the page says must be what the code does. docs/privacy-promises.md names the code for each.
it.each([
	"Your diary is private unless you put a visit in a list you share, tag someone at your table, or find your best of a dish with them. They also see your average for each place, and your top three places unless you turn that off.",
	"<strong>People at your table.</strong> Someone is at your table once you’ve both said yes to sharing visits and scores. We keep who they are, their names in your diary, and scores you hide. If you say that a name in your diary is someone’s account, we keep that too, and only you see it. Also who is tagged in each visit, who said they weren’t there, which of your visits are the same one, and who you find your best of a dish with. Unused invites are kept as scrambled codes for 14 days, and a no to a request for 30 days, or longer until the other person takes the request back. An invite or request can be for a list too, so we keep which one. We also keep a random ID for each one, so your phone knows who said yes to it. We count the account codes you try each day, to stop guessing, and delete the count within two days.",
	"<strong>People at your table</strong> see the visits you tag them in: place, day, score, dishes and how you rated them, photos, and who was there. So does everyone else tagged in that visit. If you add how it was to a visit you’re tagged in, everyone named there sees that too. Anyone who isn’t at your table is counted, not named. They also see your name, photo, account code and average score for each place. A new score can show you went there lately. You both agree first, and you can hide a score or stop at any time. Hiding a score doesn’t hide a visit you tagged them in. If you invite someone from a visit, they see that visit once they say yes. If an invite is for a list too, the app says so first, and one yes covers both.",
	"<strong>Anyone who has your account code</strong> can ask to share a table with you. They see nothing about you unless you say yes, and we don’t tell them whether the code was right. If you ask someone by their code, they see your name and account code.",
	"When you open a place you want to try, it sends the middle of the town nearest to that place, to find scores from people you share with.",
	"So are account codes you scan, and no picture is kept.",
	"<strong>Your top three places</strong> show on your profile to people at your table, unless you turn that off in Settings. They see each place’s name, address and kind, and your average score. These come from your whole diary, so one may be a place you haven’t shared. Places you added by hand and scores you hide are left out.",
	"<strong>Your best of a dish.</strong> If you find your best ramen, or another dish, with people at your table, the ones who chose you too see your order: each place’s name, address, kind and spot on the map, and where it came. They never see the price, the day or your score there because of it. You can stop at any time. Places you added by hand and scores you hide are left out.",
	"dishes and how you rated them, which place was best for a dish, prices",
	"<strong>Your profile.</strong> The name you choose, a photo if you add one, whether your top three places show, and a code we make up for your account. The code tells you apart from others with the same name.",
	"<strong>Only you</strong> see your prices, and notes you haven’t chosen to share. Who you were with and how you rated dishes stay private too, unless you tag someone at your table, or add how it was to a visit someone tagged you in.",
	"Those name a person, and a list if it’s about one. They never say what was said or where you ate.",
	"<strong>Sharing scores:</strong> until either of you stops. Scores leave the other person’s phone within a week.",
	"<strong>The Terms and Conditions.</strong> When you accepted them, and which version.",
	"that we stopped you from sharing and when, if we did.",
	"it also keeps a copy of what others could see of the visit or profile, with its photos.",
	"They wait for the first three days of a new account.",
	"once two people have reported that visit, and your own photo once two people have reported you, until a person has looked.",
	"you can choose to add details of the problem: what kind it was, and where in the app’s code.",
	"If you comment or react on a public list, your name and photo show with it.",
	"can see the same in a public list. They see the month of each visit, not the day. If you joined",
	"The month you joined shows on your profile in public lists.",
	"and places you want to try, with the link to where you saw them.",
	"Links you saved with a place stay private to you.",
	"comments, reactions, and the places to try you say you’re interested in.",
	"If you say no to an invitation, we keep that until the list’s owner takes the invitation back, and don’t tell them.",
	"They also see the places to try you put there, and which ones you say you’re interested in. Nobody outside the list sees either.",
	"An unused invitation link is kept as a scrambled code, works for one person once, and expires after 14 days. A list can have up to 20 unused links.",
	"<strong>Planned visits.</strong> The place, the day and time, and who you’re going with. If you send someone a link, anyone with it can see the place, day, time and your name, but not who else is going. The link stops working a week after the day. A plan stays in your diary until you log that visit or remove it.",
	"<strong>Surprise dinners.</strong> If you plan one, we keep your guest’s name, the place, when and where you’ll meet, your clues and their guesses. Anyone with the link can see these and your name, but the place only from dinner time. The link stops working a week after the dinner, and we delete everything within a day of that.",
	"<strong>Notifications.</strong> If you say yes when your iPhone asks, a code from Apple that lets us reach your phone. We delete it when you switch them all off in TasteDiary or sign out.",
	"and delivers notifications if you allow them.",
	"We keep counts for the current UTC day so one person can send you up to 20 notifications, and everyone together up to 60. Counts from earlier days are deleted.",
	"The model of each device you’re signed in on, such as iPhone 17, the version of the app on it, and the day it was last used. This lets you see them in Settings and sign them out, and tells us which versions are still in use. We delete it when you sign out, or after a year without use.",
	"It also tells you when a place you want to try is near. That is worked out on your phone.",
	"<strong>Microphone.</strong> Your iPhone listens only after you tap the microphone, and turns speech into words itself. We never get a recording.",
	"<strong>Logging by voice.</strong> If you turn it on, we get the words you say, and the names of places near you or the place you chose. Nearby names show roughly where you are. AI on Cloudflare, which may be outside the UK, reads them to fill in the form. We don’t keep them, and they aren’t used to train AI. Names from your diary aren’t sent unless you say them. We count your uses each day to stop misuse, and delete the count within two days.",
	"<strong>What should I order?</strong> If you use it, we get the words on the menu and a short summary of your taste: what you like, how you rated dishes and kinds of food, and what you fancy today. AI on Cloudflare, which may be outside the UK, reads them to suggest dishes. We don’t keep them, and they aren’t used to train AI. The photo stays on your iPhone. We count your uses each day to stop misuse, and delete the count within two days.",
	"<strong>What you never eat</strong> is sent too, if you tell us. It can hint at your health or religion, so it’s optional, and you can change or delete it at any time.",
	"You can change these at any time in your iPhone’s settings.",
	"When you look for public lists or somewhere to eat, the app sends us the middle of your nearest town, or of one you choose, never where you are.",
	"When you add photos to a visit, your phone reads when and where they were taken, to fill in the day and list places nearby. For that list, it asks our server for an area about 3 km across, never the exact spot.",
	"<strong>Because you said yes:</strong> your location, camera, microphone and photos, logging by voice, and What should I order?",
	"<strong>Phones signed in to an account you delete:</strong> up to a year.",
	"a scrambled code of how you signed in stays after you delete your account, with your account code, why we banned you and the day you left, until we lift the ban. We use it only to stop a new account and to answer you if you ask about the ban.",
	"The copy of a visit or profile goes within a day of us dealing with the report.",
	"<strong>Child sexual abuse: if we have to report it to the National Crime Agency, we keep it, what we know about the account, and what it did in the two weeks before, for a year, even if the account is deleted.</strong> The law requires this. We keep the reference of the report for five years.",
	"If someone reports that a child may be in danger, we keep a copy of what was reported and the account’s details for up to 7 days, even if the account is deleted, so that we can look into it.",
	"<strong>Because the law tells us to:</strong> reporting the sexual abuse of children, and answering the authorities.",
	"You can download your diary yourself, with its photos, in Settings.",
	"Cloudflare keeps records of traffic to our server, with the address asked for and your internet address, for up to 31 days.",
	"<strong>GitHub</strong> makes a safety copy of our database each night. One of its computers holds the copy, without photos, for a few minutes, puts it in Cloudflare’s storage and deletes it. This may happen outside the UK.",
	"We’ll confirm that we have your complaint within 30 days, and usually much sooner. We’ll look into it and tell you what we found.",
	"it asks our server for an area about 3 km across, never your exact position. We keep no record of which one.",
	"When you accept the Terms and Conditions, you also say that you’re 13 or over.",
	"When you share a photo, or add one to your profile, a computer checks it for nudity and sexual content before other people can see it. Google does the check, and it may take place outside the UK. If a photo is flagged, the app hides it from everyone, including you. We keep it in your account, and you can ask us once to look again. The check can make mistakes. We also check photos you shared before this began. People can still see those until they are checked.",
	"<strong>Google</strong> also checks photos you share, and your profile photo. We send only the photo, not your name. Google doesn’t store it or use it to train its systems.",
	"If we stopped you from sharing, why, until when, and a short note about it. We delete these with your account.",
	"The result of the check on each photo, whether you asked us to look again, and what we decided and when.",
	"A computer decides two things about you by itself. One is the photo check below. The other is whether your photos wait before everyone can see them in public lists.",
	"The people in your lists still see them once they’ve been checked.",
	"and keep people safe. We also count how people use TasteDiary, such as how many come back each week, how many visits they log and how many share a list. A computer does the counting, and we see only the totals, never who. We don’t use them for anything else.",
	"<strong>Because we have a fair reason to:</strong> dealing with reports, stopping misuse, fixing errors, showing the map, answering messages and counting how people use the app.",
])("promises: %s", async (sentence) => {
	expect(await (await request("GET", "/privacy")).text()).toContain(sentence);
});

it("no longer says that no computer makes decisions", async () => {
	expect(await (await request("GET", "/privacy")).text()).not.toContain("No computer");
});
