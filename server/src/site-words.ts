import { verdicts } from "./site-look.ts";
import { film, phone, rim, soon, topOf } from "./site-page.ts";
import type { SitePage } from "./site-page.ts";

// What the website says. It must stay true: docs/spec.md says what the app does, and
// docs/privacy-promises.md what it never shares.

const ways = (all: Array<[string, string]>) =>
	`<ul class="ways">${all.map(([name, words]) => `<li><h3>${name}</h3><p>${words}</p></li>`).join("")}</ul>`;
const questions = (all: Array<[string, string]>) => `<section class="ask in">
<h2>Questions</h2>
${all.map(([ask, answer], index) => `<details${index === 0 ? " open" : ""}><summary>${ask}</summary><p>${answer}</p></details>`).join("\n")}
</section>`;
const facts = (
	title: string,
	all: Array<[string, string]>,
) => `<section class="mist"><div class="in">
<h2>${title}</h2>
<div class="facts">${all.map(([name, words]) => `<div><h3>${name}</h3><p>${words}</p></div>`).join("")}</div>
</div></section>`;

const [verdict, more] = verdicts[8] ?? ["", ""];
const wherePicture =
	"Where should I eat? Four Indian restaurants in Leeds for three people, each with a reason";
const surprisePicture = "An invitation that says “Ana, dinner is a secret”, with three clues";
const orderPicture = "Order this: black daal and lamb biryani, because you loved them before";

const homePage: SitePage & { path: string } = {
	path: "/",
	title: "TasteDiary: a diary of everywhere you eat and drink",
	description:
		"Remember every restaurant, café and pub worth going back to: what you had, what you thought, and where to eat next. Coming soon to iPhone.",
	body: `<header class="hero">
<svg class="rings" viewBox="0 0 1000 700" preserveAspectRatio="xMidYMax slice" fill="none" stroke-opacity=".13" stroke-width="1.5" aria-hidden="true"><circle cx="500" cy="-900" r="1360"/><circle cx="500" cy="-900" r="1230"/><circle cx="500" cy="-900" r="1100"/></svg>
${topOf("/")}
<div class="in pitch">
<div class="words"><h1>Remember everywhere worth going back to</h1><p class="lead">TasteDiary is a diary for the places you eat and drink: what you had, what you thought, and where to go next.</p>${soon}</div>
${phone("two", "A shared list in TasteDiary, with both people’s scores for Golden Ramen", true)}
</div>
${rim}
</header>
<main>
<div class="dial" id="dial">${verdicts.map((_, index) => `<b aria-hidden="true">${index + 1}</b>`).join("")}<div class="cup" aria-hidden="true"><i>9</i></div><input type="range" min="1" max="10" step="1" value="9" autocomplete="off" aria-label="Give a place a score" disabled></div>
<p class="verdict" id="verdict" aria-live="polite"><strong>${verdict}</strong><span>${more}</span></p>

<section class="why in">
<h2>You’ve had this conversation</h2>
<dl>
<div><dt>“What was that ramen place called?”</dt><dd>It’s in your diary, with the date, your photos and who you were with. Search by place, dish or person.</dd></div>
<div><dt>“Did we like it?”</dt><dd>You gave it 9. You loved the gyoza, and wrote yourself a note to ask for the corner table.</dd></div>
<div><dt>“So where shall we go?”</dt><dd>Somewhere you loved, or somewhere you’ve been meaning to try. Your own record, not strangers’ reviews.</dd></div>
</dl>
</section>

<section class="row in quiet">
${film("Logging a visit by voice: the form is filled in with Noodle Yard, a score of 9, two dishes, the price and a note")}
<div><h2>Log a visit before the bill comes</h2><p class="lead">A place and a score is all it needs. It takes less than 20 seconds.</p>
${ways([
	["Say it", "“Noodle Yard with Ana. Loved the gyoza. Nine out of ten.” The form fills itself in."],
	["Start from your photos", "They already know the day, and which places were nearby."],
	["Rate each dish", "Loved it, OK, or not again. Next time, you’ll know what to order."],
])}</div>
</section>

<section class="navy"><div class="row in">
<div><h2>Where should I eat? Now there’s an answer</h2><p class="lead">Say who’s coming and what you fancy. TasteDiary picks from places you’ve loved, places you want to try, and places your friends rate.</p>
${ways([
	["It works for the whole group", "See who has been, who liked it, and who it’s new for."],
	["It tells you why", "Every idea comes with its reason, in one line."],
])}
<a class="more" href="/where-should-i-eat">How it picks a place</a></div>
${phone("where", wherePicture)}
</div>${rim}</section>

<section class="row in quiet">
<div class="last-on-phones">${phone("order", orderPicture)}</div>
<div><h2>Then ask what to order</h2><p class="lead">Point your iPhone at the menu. TasteDiary suggests dishes from what you’ve loved before, and says which ones you may want to skip.</p></div>
</section>

<section class="amber"><div class="row in">
<div><h2>Take someone to dinner without telling them where</h2><p class="lead">Send a sealed invitation. They get a clue a day, make their guesses, and find out on the night.</p>
<ol class="steps"><li><h3>You pick the place and write three clues</h3></li><li><h3>They open a link and start guessing, no app needed</h3></li><li><h3>The lid comes off when it’s time for dinner</h3></li></ol>
<a class="more" href="/surprise-dinner">How to plan a surprise dinner</a></div>
${phone("surprise", surprisePicture)}
</div></section>

<section class="row in quiet">
<div><h2>Keep a list with the people you eat with</h2><p class="lead">One for the two of you, or one for every flat white in town. See both scores side by side, and what you disagree on.</p></div>
${phone("group", "A shared list called Best flat whites, with two scores for each café")}
</section>

<section class="row in quiet">
<div class="last-on-phones">${phone("ask", "The answer to “What did I spend eating out in November?”: £92.50 over 4 visits, with each place and price")}</div>
<div><h2>Ask your diary</h2><p class="lead">“Where did I have that great ramen last spring?” “What did I spend eating out in November?” Type it or say it. Your iPhone finds the answer in your own visits, even without signal.</p></div>
</section>

<section class="taste in">
<div><h2>Find out what you really like</h2><p class="lead">The dishes you love, the places you keep going back to, and a map of everywhere you’ve been.</p></div>
${phone("map", "Where you’ve been: a map of the UK with the number of places in each town")}
${phone("table", "Your year as a table of plates, with bigger plates for the places you went to most")}
</section>

${facts("It’s your diary, so it stays yours", [
	["Private until you share it", "Only you see a visit, unless you put it in a list with others."],
	[
		"Some things are never shared",
		"Nobody else sees what you paid, who you were with or how you rated a dish.",
	],
	["Take it with you", "Download the whole diary, photos included, or delete it for good."],
])}

${questions([
	[
		"When can I get TasteDiary?",
		"It’s coming soon to iPhone, on the App Store. Android comes later.",
	],
	["Does it count calories?", "No. It’s about places and dishes you enjoyed, not nutrition."],
	[
		"Which places does it know?",
		"About 390,000 places to eat and drink across the UK. You can add any other place yourself, with a name and a pin on the map.",
	],
	[
		"Does it work without signal?",
		"Yes. Your visit is saved on your iPhone straight away, and goes to your account when you’re back online.",
	],
])}
</main>`,
};

const wherePage: SitePage & { path: string } = {
	path: "/where-should-i-eat",
	title: "Where should I eat? Ideas from places you trust, TasteDiary",
	description:
		"Can’t decide where to eat? TasteDiary picks from places you’ve loved, places you want to try and places your friends rate, and says why.",
	body: `<header class="navy">
${topOf("/where-should-i-eat")}
<div class="row in">
<div><h1>Where should I eat?</h1><p class="lead">Ask TasteDiary. It picks from places you’ve loved, places you want to try, and places your friends rate.</p>${soon}</div>
${phone("where", wherePicture, true)}
</div>${rim}
</header>
<main>
<section class="why in">
<h2>Every idea says why</h2>
<dl>
<div><dt>Somewhere you loved</dt><dd>“You gave it 9, and haven’t been since June.” The good ones you’ve forgotten come back.</dd></div>
<div><dt>Somewhere you’ve been meaning to go</dt><dd>“Ana gave it 8.5, and you want to try it.” Your list of places to try finally gets used.</dd></div>
<div><dt>Somewhere new</dt><dd>“You love ramen. Nobody has reviewed this place here yet.” It says so when it’s a guess.</dd></div>
</dl>
</section>

${facts("“I don’t mind, you choose”", [
	[
		"Say who’s eating",
		"Pick people you share a list with. It uses only what they’ve shared with you.",
	],
	[
		"See who it’s new for",
		"Who has been, who liked it, and who hasn’t tried it yet, for each place.",
	],
	[
		"Or say it all at once",
		"“Somewhere for me, Ana and Sam in Leeds, and we fancy a curry.” It fills in the rest.",
	],
])}

<section class="row in quiet">
<div class="last-on-phones">${phone("order", orderPicture)}</div>
<div><h2>You’re there. What should you order?</h2><p class="lead">Point your iPhone at the menu. TasteDiary suggests dishes from what you’ve loved before, and says which ones you may want to skip.</p><p class="note">It isn’t allergy advice. Always ask the staff.</p></div>
</section>

${questions([
	[
		"What if my diary is empty?",
		"The first ideas come from lists that people have made public. They get more personal as you log visits.",
	],
	[
		"Where does it work?",
		"Near you, or in any town in the UK that you choose. TasteDiary knows about 390,000 places to eat and drink.",
	],
	["Does it know if a place is open?", "No. Check in Maps before you go."],
	[
		"When can I get it?",
		"TasteDiary is coming soon to iPhone, on the App Store. Android comes later.",
	],
])}
</main>`,
};

const surprisePage: SitePage & { path: string } = {
	path: "/surprise-dinner",
	title: "Plan a surprise dinner with clues, TasteDiary",
	description:
		"Take someone to dinner without telling them where. Send a sealed invitation with a clue a day, let them guess, and reveal the place on the night.",
	body: `<header class="amber">
${topOf("/surprise-dinner")}
<div class="row in">
<div><h1>Plan a surprise dinner</h1><p class="lead">Take someone out without telling them where. They get a sealed invitation, a clue a day, and the answer on the night.</p>${soon}</div>
${phone("surprise", surprisePicture, true)}
</div>
</header>
<main>
<section class="row in quiet">
<div><h2>Three clues, and no spoilers</h2><p class="lead">“You’ll need both hands.” “Don’t wear white.” “It’s loud, in a good way.” Good clues make the week as much fun as the dinner.</p></div>
<ol class="steps">
<li><h3>Pick the place</h3><p>One you’ve loved, or one you’ve both been meaning to try. Say when, and where you’ll meet.</p></li>
<li><h3>Write the clues</h3><p>One a day. Stuck? Say what kind of food it is, and TasteDiary suggests some.</p></li>
<li><h3>Send the link</h3><p>They open it in a browser. They don’t need the app.</p></li>
<li><h3>Lift the lid</h3><p>The place shows when it’s time for dinner, and not before.</p></li>
</ol>
</section>

${facts("Before you send it", [
	["Check what they can’t eat", "A surprise is only nice if they can order something."],
	["Book the table yourself", "TasteDiary keeps the secret, but it doesn’t book."],
	["Meet somewhere else", "Choose a meeting point, so that the address gives nothing away."],
])}

${questions([
	[
		"Do they need TasteDiary?",
		"No. The invitation is a link that opens in any browser. With the app, there can be an extra clue.",
	],
	["How long does the link work?", "Until a week after the dinner."],
	[
		"Who can plan one?",
		"Anyone with TasteDiary. It’s coming soon to iPhone, on the App Store. Android comes later.",
	],
])}
</main>`,
};

export const sitePages = [homePage, wherePage, surprisePage];

export const missingPage: SitePage = {
	title: "This page isn’t here, TasteDiary",
	description: "There is nothing at this address of TasteDiary.",
	body: `<header class="navy">
${topOf()}
<div class="missing in"><h1>This page isn’t here</h1><p class="lead">The address may have a typing mistake, or the page has gone.</p><a class="soon" href="/">Go to the home page</a></div>
</header>
<main></main>`,
};
