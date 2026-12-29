# TasteDiary: product spec, first version

Status: approved by the owner on 23 December 2026. The part on sharing was rewritten on 24 December 2026, after the owner asked for lists that are public or for chosen people, with comments and reviews. "TasteDiary" is the working name, chosen by the owner the same day. It was "Our Usual" before.

## What it is

A beautiful, quick mobile app for logging the places you eat and drink, what you had and what you thought, so you can remember the good ones and decide where to go next.

**The promise:** log a visit in under 20 seconds, and pick your next place in under a minute.

**The loop:** go somewhere → log it → your favourites get better → open the app to choose the next one.

## Who it's for

People who enjoy eating and drinking out and want their own record, not strangers' reviews. It's complete for one person. Sharing with friends is optional, and reviews come only from people you invite. The first users are the owner and one other person.

## The first version

### 1. Diary (the first screen)

- Two tabs: **Been** and **Want to try**.
- Your latest visit, the first place by rating or "Where next?" fills the top of the screen, and the two tabs sit either side of its score. It is in the list below as well, with its photo.
- **Been** opens on **Latest**: every visit by date, newest first and grouped by month, each on its own card with its photo (or the drawing for its kind of place), what you had, who with and the note. Tap the photo to see all of that visit's, and the rest of the card to open the place.
- **Rating** shows each place once, with your best photo, score and last visit. The highest score comes first, and tapping it again puts the lowest first.
- **Month** is a calendar with your photos on the days you went out. A day with several visits shows how many. Tap a day to see its visits. The arrows or a swipe change the month, back to any month and up to a year ahead. A day with a [planned visit](#plan-a-visit) has a dashed amber line, and any day to come can be tapped to plan one. Places to try have no day, so that tab has no Month.
- **While the diary is empty,** "Choose past meals" is under the picture: see [Past meals](#past-meals). It goes with the first visit.
- **Search**, at the top right, finds visits and places to try by place, kind, dish, person or note. It ignores capitals and accents, and runs on the phone. Visits with a dish you loved that matches come first. People whose name matches are above them.
- **A person's page:** tap a name on a visit, in the search or on Taste to see every visit with them. It's worked out from the names on your visits, on the phone. Two people with the same name share a page. From there you can add them to your table: see [Your table](#your-table).
- **Ask your diary,** in the same search: "Where did I have that great ramen last spring?" is answered once you tap Search on the keyboard, tap an example or say it. The phone works out the dish or kind of food, place, person, town, dates, score, loved or not again, and spending, by rules. Nothing is sent, and it needs no connection or account. Each thing it understood is a filter that you can take off.
- The answer is one line, with the visits it comes from. A total says how many visits have no price or no location and aren't counted. When a part isn't understood, the answer says which part first. When nothing fits, it shows the visits that come closest.
- A season or month without a year is the latest one that is over or going on. "Last winter" is one that is over. The filter shows the real months. Up to four examples come from your own diary, and only those with an answer.
- Later: sort by nearest, and filter by kind and "good for".
- **Kinds:** coffee, restaurant, pub or bar, bakery, sweets and desserts, drinks such as juice, smoothies and bubble tea, and takeaway or street food. The app fills this in when it can, and you can change it. A place saved before sweets and drinks had their own kinds is corrected once, from our files of real places, unless you picked its kind.
- The menu at the bottom has Diary, Discover, Taste and Profile. **Discover** has two tabs, My lists and Public lists, and opens on the one you used last. An amber dot on it means something new in your lists. In the middle of the menu, a **+** logs a visit from any of the four.
- **Near you now:** if location is already allowed and somewhere you want to try is within about 15 minutes' walk, one line at the top of the diary says so and opens it. You can hide it for the day. It never asks for location, and there is no notification.
- A List / Month / Map switch sits at the top left of the diary. The map shows score pins, and a different pin for "want to try". Under it is the chosen place, with its last visit the buttons for it, and then the same [Menu, Website, Instagram and Maps links](#3-place-page) as on its page. The links show for any place you tap, also one that isn't in your diary, and without Maps in "Find it on the map" when you log a visit, add a place to try or plan a surprise.
- **Other places on the map:** the map opens where you are, if you allow location. Close up, it also shows the real places around, with their names. Tap one to log a visit there, save it to try or [plan a visit](#plan-a-visit). For one of yours, the buttons open its page and plan a visit. A row of buttons shows only one kind of place, yours and others alike, until you tap it again or leave the map.
- **Finding somewhere on the map:** type a town, an area, a postcode or a place's name, and the map goes there. A pin marks a full postcode. Towns and postcodes are found on the phone, without signal. The search in the list and calendar looks through your diary instead.

- **Save from any app:** share a page, a link or a name to TasteDiary from another app, and "Add a place to try" opens with it. A place shared from a maps app is already filled in when only one real place fits its name and its pin or address. Otherwise its name, or the title of the page, is in the search, and you pick the real place or add it by hand. Its page then has "Where I saw this", which opens the link. The app never opens it by itself, and only you see it. One exception: Google Maps shares a short link that names nothing, so your phone asks Google which place it is.

### 2. Log a visit

- **Needed:** the place and a score from 1 to 10. After a whole number you can add one decimal, such as 9.2.
- **Optional, on the same screen:** photos (up to 6), what you had (tap a dish that you, people in your lists, or at least two people in public lists had there before, tap it on a photo of the menu, or type it), how each dish was, price, the date, who you were with (find anyone by typing, or tap one of the ten people most often with you), and a note for future you.
- **Rating a dish:** tapping a dish asks "How was it?": Loved it, OK or Not again. You can also add it without a rating, and tapping outside adds nothing. A small symbol on the dish shows its rating. Its name opens the question again, and its × takes the dish off. "Tap a dish to rate it" shows only while one has no rating. Dishes added several at once from a menu aren't asked about one by one.
- The date starts as today. It can be any earlier day, never one still to come.
- People are only names, until you say whose account one is or you both agree to share a table. You type a name once, and it's offered again. The ten people most often with you come first, and typing finds anyone else. The app never reads your contacts.
- "Good for" tags (a date, a group, a quick bite, working, a special occasion) come later, with the filters.
- The app suggests places near you. You can also search by name, or add one by hand with a name and a pin.
- **Same again:** above those are up to two places you've been to three times or more, the nearest first. Each shows its score and what you had there last. A tap opens the form with that dish filled in, and never a score. Without your location, the places you were at last come first. They go while you type, and aren't there for a visit from photos, for [past meals](#past-meals), or once the visit has a dish. If you change the place, the dish goes too, unless you rated it or said it. Closing the form asks nothing until you have added something yourself.
- If the signal drops, the visit is kept on the phone and tried again later. Nothing shows for the first three days, because it nearly always mends itself. After that, a card on the profile says that it isn't backed up yet.
- An account holds up to 10,000 visits and places to try, and 5,000 photos. When it is full, the diary still works on the phone, and a card on the profile says what isn't backed up. One person can put up to 500 of them in a list.

#### After saving

- **A card** comes up from the bottom, over the screen the form returns to. It shows the visit's first photo, or the drawing for its kind of place, a cup that fills up with the score, one line, and the place with the first dish. Done or a tap outside closes it. It comes only after a new visit, never after changing one or after [past meals](#past-meals).
- **The line is one fact, and always true.** The rarest wins, in this order:
  1. "Your 100th visit": the 10th, 25th, 50th, and then every 50th.
  2. "Your highest score this year": above every other visit of this year, with at least five of those.
  3. "Your 10th meal with Sam": the same numbers as for visits.
  4. "Your first visit in Leeds": only for a UK town, when the place is within it and every other place in the diary has a position.
  5. Otherwise "Visit 43 in your diary".
- **When someone tagged you in it,** the card shows what they gave it in place of the fact, with your cup and theirs side by side: "You liked it more than Sam", "Sam liked it more than you", or "You two agree" when the scores are no more than 1 point apart. With several others the second cup is everyone's average, the line is "You liked it the most", "Everyone liked it more than you", "You all agree" or "Here’s what everyone thought", and each face has their score or "Not yet".
- **When your taste twin has scored the place,** and it is your first visit there, both cups show in the same way: "You and Ana agree again" or "You and Ana don’t agree", with both scores and on how many places you agree by now. It comes before the facts, at any score, but after what a tag shows.
- A visit written down after later ones is never a round number, because it wasn't the hundredth. The other facts hold in any order.
- A score below 5 says only "Saved to your diary".
- It rewards keeping a diary, never eating out more: no streaks, no points and no reminders. The phone works it out by itself, and nothing is sent or kept.
- With Reduce Motion on, the cup is simply full.
- **Your best of a dish** can take the place of the fact, and of your taste twin, because it needs an answer. See [Your best ramen](#your-best-ramen). When someone tagged you in it, what they gave it comes first, with "Next".
- **It says one thing only,** and the first of these that fits: what those who tagged you gave it, your best of a dish, your taste twin, the fact.

#### Your best ramen

Finds your best place for one dish, a visit at a time. It is about the dish, not the place's score.

- **The offer:** at the third place with a dish, the card says "That’s your third ramen", with "Find my best" and "No thanks". "No thanks" is for good. Closing the card is not an answer, so it comes again at the next new place. It is never offered for things like water, cola or bread.
- **The question:** from then on, the first time you have it at a new place, the card asks "Which ramen was better?" with both places. Tap one, or "Can’t choose". Two questions at most, and once for each place. It is about one dish at a time.
- **The answer:** "Your new best ramen" or "Your third best of 4", with "See all 4".
- **What counts as the same dish:** every ramen is a ramen. A latte, flat white, cappuccino, espresso and the like are all coffee, but a chai latte, a matcha latte and a coffee cake aren't. Someone who chooses "Flat white" in Taste compares only those.
- **Your order** starts from how you rated the dish, then your scores. Hold a row to move it. "Try next" has only places you added for it, or where someone in your lists or at your table had one, because the app can't know what a place serves.
- **With friends:** choose people at your table. Once they say yes too, "All of us" puts everyone's orders together, "Just me" is still your own, and "You haven’t tried" has the rest. Friends see each place and where it came, never the price, the day or your score. Places added by hand, and those whose score you hide, stay out.
- **Stopping** is in the menu of the page. The order goes, the visits stay, and the app doesn't offer that dish again.

#### From photos

- **Change area,** above the list of places, opens a map where you are, if you allow location, even when the list is near your photos or another town. It shows your own places and the real ones around. Tap one and **Choose this place** fills it in, with your photos still on the visit. Or type a town, a postcode or a place's name, or move the map, and **Look for places here** lists what is around its middle.
- **From photos,** at the foot of the place screen, opens the photo library. Pick up to six of one meal, and they are on the visit. With more, or with photos of several meals, it goes on to [Past meals](#past-meals). The day is filled in from the first photo that says it, marked "From your photos", and the list shows places near the first one that says where. You still pick the place, and can change the day.
- When no photo says where, the list stays near you. When none says a day, the visit is today.
- When you add a photo to a visit you have already begun, or one you are changing, and it is from another day, the form offers that day. It never changes it by itself.
- The phone reads this from the photo by itself. Where a photo was taken is never saved with the visit.

#### Past meals

- For logging several past meals in one go: "Choose past meals" in an empty diary, and later "From photos" on the form. It opens the iPhone's own picker for up to 30 photos. The app sees only those, and never asks for the whole library.
- The app sorts them into meals by day and place, the latest first. Someone goes through them one at a time, and a bar shows how far they are.
- **Each meal starts like any visit started from photos,** on the same "Log a visit" screen: a card with its photos and their day, and the places near them. When they don't say where, the search starts near you, and offers "Use my location" first if you haven't answered about that. Only the bar and Skip are extra, under the title. The photos are sorted already, so none can be added or removed here, and there is no microphone on this step.
- Then comes the same form as for any visit, with the day filled in and its microphone. A score is enough. **Save and next** saves it and goes on.
- What someone says fills in only the meal on the screen. Saving, skipping or closing it stops listening.
- **Skip** leaves a meal out. It asks first only when something was written about it.
- When the photos don't say the day, someone has to pick it. It is never taken for today.
- A visit holds six photos. When a meal has more, the card shows all of them with the first six ticked, and a tap swaps them for others.
- Closing halfway asks first. What was saved stays, and the other meals aren't kept.
- **One summary** at the end, instead of a card after each visit: how many visits, from which months, and a calendar with their photos. **See your diary** goes there, and **Add more photos** starts again.
- The iPhone's question about notifications comes at most once, after the summary. The visits count for the weekly reminder from the day they were saved, not the day of the meal.

#### By voice

- **Say it instead,** at the foot of the place screen, and a microphone beside Save visit. Your iPhone turns your speech into words by itself, and shows them while you speak. **Done** has an AI on our server turn the words into fields, and the form fills in. Nothing is saved until Save visit.
- It needs iOS 26 or later, an account and a yes, which is asked for on first use. A switch in Settings turns it off again, and signing out does too. Without an account the button says so and offers signing in. When the iPhone or the server can't do it, no microphone shows at all.
- The phone finds the place itself, by sound, among those near you and your own. If it isn't sure, it asks, with up to five to pick from. It also asks when two people in your diary fit a name.
- **Another town:** "Kiln House in Leeds" looks for it in Leeds, among all the places within a few kilometres of its middle and your own there. It understands towns, smaller areas and postcodes. One clear place opens the form. A chain asks which one. Without a name, or when none fits, the place screen opens with the search in that town, and the form fills in after you choose. A town in the name of a place or a dish, or a person called Chester, moves nothing. When photos also say where they were taken, whichever came last decides where the search looks. The next visit starts near you again.
- Speaking again only adds, or changes what you mention. It never clears anything, and what you type while an answer is on its way stays. A spoken note goes below a typed one. A dish without a spoken rating stays unrated, and a score that wasn't said stays empty.
- Whatever the AI or the phone is unsure of is marked "Check", until you look at it.
- It stops on Done, on a tap elsewhere, when you leave, on a phone call, when the app goes to the background, and after a minute. Music carries on afterwards. No sound is ever kept or sent.
- Only the words, the day and names of places are sent: the chosen or found place alone, or else up to 40 near you. From another town that you said, only the one that was found or chosen, never a list. The same goes for an area you chose on the map and for places near your photos. The people and dishes in your diary, what is on the form and where you are never are.
- Without signal, at a limit, on any error or after 10 seconds, the ordinary form opens with your words in the note and one line that says why.

### 3. Place page

- Photos, score and address.
- **"Log a visit" and "Plan"** at the bottom. With a plan ahead, "See your plan" opens it.
- Your first and last visit.
- **Menu, Website, Instagram and Maps** in one quiet row, without boxes. Of the first three, only what we know shows, and a place added by hand has none. Maps is always there, and opens Google Maps, or Apple Maps on a phone without it. In a list or a visit that someone shared, they show for places in other towns too. The page of a place to try has the same row. So have the place chosen on the map and an idea from "Where should I eat?" that isn't in your diary. A place in a shared or public list and a visit someone shared with you have it without Maps, and no row when we know none. The pages of a surprise dinner never have it. Menu and Website open over TasteDiary, with the site's name and a way to open Safari. Instagram and Maps open outside. The menu itself is never saved.
- **Order again** and **Not again**: your dishes there as small tags, by your latest rating of each, with "3×" for one you had more than once. Each starts with five, and "+2 more" opens the rest in the same place.
- **See all 14 dishes** opens every dish you had there, loved ones first, with your earlier ratings. It shows only when some dish isn't in the tags. Until you rate something, it is all there is.
- Each visit shows its dishes side by side, with a symbol for the rating. It starts with four, and "+4 more" opens the rest. Someone else's visit in a list does the same, without ratings. "More" never hides just one dish.
- A tap on a dish of any visit asks "How was it?", and saves the answer at once. A dashed circle marks a dish without a rating, and "Tap a dish to rate it" shows once.
- Every visit, newest first, on a timeline with the time between them: what you had, who with, price, note and photos.
- A tap on any photo here, or at the top of the page, opens it whole.
- In a shared list of two, both scores are shown side by side: "You 9, Sam 6". With three or more, the second one is the group's average. It includes your score, and each person counts once. A small badge on each says whose it is, because colour alone doesn't: the person's photo or initial, or a people icon for the average. Screen readers say it in words. This page also shows everyone's own score.
- If you haven't been to a place in a shared list, a "+" takes the place of your score, to add your review.
- A button to log another visit.
- Each visit can be changed: everything except its place.
- A visit can be deleted from the screen where you change it, after you confirm. It goes for good, with its photos. A place with no visits left comes off "Been".

### 4. Lists and sharing

**Lists**

- Everything you log goes in **My diary**, which only you ever see. A list is a choice of visits and places to try from it, such as "Us" or "Best flat whites". One visit can be in several lists, or in none.
- A visit is shared only when you put it in a list. The visit form offers your lists, and none is ticked for you. With more than five, it offers the three you used last, and a sheet to find any other by its name or by who is in it.
- **New list** makes one, in two places. It is the first row of **My lists**, or a button there until you have a list. It is also under your lists on the visit form, where a small panel asks for a name and whether it is for only you or people you choose. The new list is then ticked for that visit, and the rest of the form stays as it was. Without an account, the row on the form says that it needs one, and signing in leads back to the visit.
- **My lists**, under Discover, puts the ones with something new first, then those you used last. With more than ten, it has a search, and buttons for yours and those shared with you.

**Who can see a list.** Its owner chooses, and can change it at any time:

| Choice | Who can look | Who can take part |
|---|---|---|
| Only me | You | You |
| People I choose | People you invited, up to 10 | The same people |
| Public | Anyone signed in to the app | You and the people you invited |

- **Inviting someone new** works as for [your table](#your-table): by their account code, or with a link. The app makes the link, and you send it with WhatsApp, Messages or anything else on your phone. It works for one person, once, within 14 days. The app says how many links nobody has used yet, and can stop them all at once. Making the list "Only me", or removing someone, stops them too.
- **While making a list,** you can invite people straight away. The first invitation saves the list.
- **Opening the link:** they see who invited them and to which list, sign in if they haven't, then join or say no. On an iPhone with the app, the link opens it straight away. Without the app, the link opens a web page that says how to get it.
- **Your table first:** you pick people for a list from [your table](#your-table), with one tap. The invitation waits in their lists until they accept it or say no. The owner isn't told of a no: it shows as not answered until they take the invitation back. Someone who isn't there gets one invite for both. It says everything that you would both share, one yes covers both, and a no means neither. People already in a list stay in it.
- The app never reads your contacts, and nobody can look you up.
- **Public lists** are found by town and kind of place, under **Discover** in the menu. It opens on the town nearest to you, if location is allowed, or else on the one you chose last. They also show on your profile. Lists with places that several people have been to, and lists that people outside them reacted to, come first. Anyone signed in can look, save a place to try, comment and react. Only the owner and the people they invite can add visits.
- **People outside a public list see the month of each visit,** such as "December 2026", and never the day. The people in the list see the day.
- **Going public is each person's own choice.** The owner is asked first, and told how many shared notes anyone could then read. Everyone else in the list stays hidden, with their visits, name and photo, until they say yes. They can change their mind, and are asked again if the list is made public a second time. Someone invited to a list that is already public is told before they join that everyone will see what they add, so they aren't asked again.
- Everyone sees the comments and reactions on a public list, with the name and photo of whoever left them. What was said while the list was private stays between the people in it. So do places to try.
- When a list stops being public, what people outside it said there is hidden from everyone. It comes back if the list is public again.
- One person who isn't in the list can leave up to 20 comments on a visit.
- Making a list private, or removing someone, works straight away.
- **"Only me" pauses a list that others are in.** You see only what you put in it, and it goes from their phones. Everyone stays in it, and what they put in it comes back if you share it again.

**Doing it together.** People who take part in a list can:

- add their own visits and places to try
- review a place someone else added, starting from "I've been too", with the place already filled in
- comment on a visit, and react to it with one tap: 😋 🔥 😂 👀. Comments stay folded away until you tap the visit.
- decide together: tap the star, **Interested**, on any place to try that they would go to. Whoever adds a place counts as interested straight away, and can tap the star to take that back. "Want to try" can then show only the places both of two people are interested in. With more people it shows who and how many, most first. Only the people in the list see this, also when it is public, and nobody is notified.
- see how their tastes compare with one other person's: how many places they agree on, up to three biggest disagreements, and places the other loved (8 or more) that they haven't reviewed in the list, each with a button to save it to "Want to try". Two people agree when their scores are no more than 1 point apart. It takes three places that both reviewed, and uses only what is in that list. With several people, the row to choose from starts with whoever you share the most places with, and the page opens on them.
- see what's new from the others since they last looked.

You can change or delete only your own visits and comments. A list's owner can take any visit or comment out of the list. That is for good: whoever's visit it was can't put it back in that list.

**What others see:** the place, score, date, dishes and photos. **Never** what you paid. A visit's note is private too, unless you switch on **Share this note** for that visit. The switch shows once the visit has a note and is in a list, or has someone on it who will see it. In a list, nobody sees who you were with or how you rated a dish. Those [who were there](#your-table) do.

**Someone's profile:** tap a person to see their name, photo and the lists you're allowed to see. You can open the profile of anyone you share a list with, or whose public list you're looking at. If they show themselves in a public list, it also says the month they joined.

### Your table

Two people agree once to be at each other's table. When one tags the other in a visit, both see it. They also see each other's average score for every real place, and new ones as they go, but never for a place that was added by hand. Never prices, private notes, or a visit without the other on it.

- **Asking:** from "Your table", their page, or a visit while you log it. Someone in a list with you is asked with one tap. For anyone else you choose. "They have TasteDiary" takes their account code, typed or scanned, and the request waits in their app. "Send a link" is for someone without the app. It works for one person, once, within 14 days. The app never says who has an account: every code gets the same answer, "If that code is right, they’ll get your request", and you can try ten a day.
- **Your code** opens from the QR button on "Your table": your own to show, and a button to scan someone else's.
- **Inviting from a visit:** once they say yes, they see that visit. Earlier ones are asked about separately. After a no, nothing is shared, and you aren't told.
- **"Is this Char?"** "Who was there?" also finds people in your lists and at your table, with their photo, the list and their code. If the name is like one in your diary, it asks. A yes shows your earlier visits as theirs. Only you see that, nothing is shared, and their page can undo it.
- **Answering:** a request waits at the top of the lists. An invite or a request opens a page that says what both would see. "Not now" tells nobody. After a no, the same person can't reach them again for 30 days, and isn't told. For them the request still waits, even if they take it back and ask again.
- **Which names are theirs:** if names in your diary are like theirs, the app asks which ones are them, and you can pick several or none. It doesn't ask otherwise. You can change this later on their page, near the top. The other person never sees it.
- **One person everywhere:** all the names you picked count as one in the search, on Taste, when you say who was there, and on their page. Your visits keep what you typed.
- **People who shared only scores,** from before there was a table, are asked again on each other's page. They are at each other's table once both have said yes.
- **Tagging is sharing:** when you log a visit, one line says who will see it: "Ana and Tom will see this visit. Only you see Grandma’s name." There is no switch. To keep a visit from Ana, leave her off it. Changing an old visit never shares it with someone who was already on it. If voice or a surprise dinner only guessed a name that would see the visit, you look at who was there before you can save.
- **Earlier visits:** their page offers "Share 12 earlier visits with Ana?" None is picked at first.
- **Visits together,** on their page, has the visits you logged with them and the ones they tagged you in, the newest first. Theirs aren't in your diary, and don't count in your averages or Taste, until you add how it was.
- **The page of a visit that others see** has two cups: yours, and the other person's. With three scores or more, the second is everyone's average, yours included. Below is a face for everyone, with their score or "Not yet". Tap one to see only what they had, with their photos and a note if they shared it. "What everyone had" puts the same dish together, with who had it and how many loved it or wouldn't have it again: most people first, four dishes, then the rest. Everyone at the author's table is named. The rest are counted, as in "and 1 other".
- **Their score waits for yours:** on a visit someone tagged you in, everyone else's score, dish ratings and note are hidden until you save your own score. One "?" stands for all of them, under "What did Sam think?" or "What did everyone think?". Faces say "Has scored" or "Not yet", and what they had still shows. It holds everywhere the app has that score: their page, shared and public lists, comparing tastes, averages, "Where should I eat?", and their top three, which leaves the place out. There is no guessing and no button to skip it. The notification says "Sam added a visit with you. Say how it was, and see what Sam gave it." It never says the place or the score.
- **"Add how it was"** opens the form with the place, the day and who was there. What you save is a visit in your diary, joined to theirs: everyone named there sees it, and the form says so. It counts in your averages and Taste. The menu of that page can take it out again.
- **"Same visit?"** is asked when you also have a visit to the same place that day. Yes joins the two, and no isn't asked again on that phone. They are never joined without a yes.
- **"I wasn't there"** takes a visit out of your app for good. Its author can't tag you on it again. It can also be reported.
- **Hide my score,** in the menu of a real place's page, keeps your average there from everyone at your table. A visit in a shared list, or one they were tagged in, still shows its own score.
- **In "Where should I eat?"** the scores count as soon as you both agree. The server gives them by town, and isn't told who is eating. The phone keeps them for a week at most.
- **The page with everyone** opens from "See all" on your profile. Requests come first, then the people at your table, the people in a list with you ("Add"), and the names in your diary ("Invite"). Those most often with you come first. It searches by name or account code. A code shows beside the name, because two people can have the same one.
- **Top three places:** a profile shows the three places that person scored highest, from their whole diary, with the average score. Only people at their table see it, never people who are only in a list with them or share only scores, the other guests at a visit, or people who read a public list. Places added by hand and hidden scores are left out. It is on until you turn it off in Settings. Agreeing to a table says so, and so does a note on your profile, once, when you have someone at your table.
- **Stopping:** either of you can, at any time, in the menu of the other’s page. They stay in the lists you share, and the app offers to take them out of yours. Invites and requests that nobody has answered can be taken back, all together. Blocking someone stops it too. Up to 20 people.

### Where should I eat?

A button at the top of Discover. It needs no account, and no AI.

- Ideas show straight away: ten, and ten more each time. Each says whose score it is, or why it is there without one.
- Scores come only from you, the people at your table or who you share scores with, and those in a list with you, never from public lists.
- Places with a score come first, highest first, then places to try, then places nearby of a kind you like. At least one in three is new to you, if there is one. A place that you or the others scored below 6 isn't there.
- Change the area, who is eating, or the kind of place or food. You can pick people you share scores or a list with. It uses their average for each place, and otherwise what is in your lists.
- "Say it instead" fills those in from what you say. It says which names it doesn't know, and never guesses.
- A place you haven't been to opens a page to find it on a map, save it, plan a visit or log one.
- It never says that a place is good, open or right for a diet, and always says to check the opening times.

### What should I order?

Hidden until it is switched on. A button at the top of Discover.

- The first time, it explains what the AI reads.
- Each time it opens, it first asks what you love, aren't keen on and never eat, by voice. "Skip" goes on. "I'd rather tap" shows foods to tap instead, only for this time, with voice still there. What you told it before is ticked, and you can say or tap more. You check it before it is kept. The same page opens from "Your taste" and from Settings, where you can also delete it. It stays on your phone. An iPhone that can't listen starts with the foods to tap.
- Then it guesses the place, which you can change or leave out. Say what you fancy today if you like, and scan the menu or choose a photo of it.
- It suggests up to three dishes, says why from your diary, and names those to maybe skip. A dish you said "Not again" to counts against it only at that place. It says how many visits it is based on.
- It leaves out dishes that may have what you never eat. It never says that food is safe, halal or kosher, and always says to ask the staff.
- "Suggest something else" leaves out the dishes it already showed.
- "I'm having these" opens the diary with that meal at the top. Tap it to log it, with the place and the dishes filled in. It stays until you log it or dismiss it, and from the next day on it asks how it was.

### Plan a visit

Put a visit in the diary before you go, and invite someone.

- **It starts** at any place on the map, in your diary or not, at "Plan" on the page of a place to try, one you visited or an idea from "Where should I eat?", or at a day to come in the calendar, up to a year ahead. Planning somewhere new doesn't add it to "Want to try". From the calendar you choose the place, with your places to try first.
- You choose the place, the day, the time and who is going. It works without an account, and books nothing: "Book the table yourself."
- **"Save and invite Ana"** saves it, then opens the iPhone's share menu with a link. Sending a link needs an account. The link shows the place, the day, the time and your name, never who else is going, and works until a week after the day.
- **Ana** needs no account. She opens the link in the app, or in a browser without it, and "Add to my diary" gives her the plan too. Hers follows a change, and goes if you cancel before the day.
- **Until the day,** the diary has a line, "Kiln House with Ana on 7 January, 7.30pm", and the place has "See your plan" on the map and on its page. A tap changes or cancels the plan.
- **At 11.00 the next morning,** one alert asks "How was Kiln House?" It opens Log a visit with the place, the day and the people filled in. The phone sets it by itself, and it has its own switch in Settings.
- **For a week** the diary asks the same, with "Add your score" and "We didn’t go", which picks another day or removes the plan. After that only the calendar shows it: "Planned with Ana. How was it?" Nothing else brings it up.
- A place with a plan isn’t suggested in "It’s been a while" until that week is over.
- A plan never counts as a visit: not in scores, counts, Taste, your month or the weekly reminder. A visit there, on the day or in the week after, takes the plan's place, however you log it.
- An iPhone keeps 64 alerts for each app. All kinds share them, and the soonest win.

### Surprise dinner

Take someone to dinner without saying where. Hidden until it is switched on.

- **It starts** at "Plan a surprise" on the page of a place to try or one you visited, or in Discover, where you choose the place first. Planning needs an account.
- You say who it's for, the day, the time and where to meet, and write up to three clues and an extra one, which shows only in the app. "Suggest clues" fills them in for a kind of food, from ready-made ones in the app, with no AI.
- **"Make the link"** opens the iPhone's share sheet. Neither the message nor the link names the place. The code is given once and stays in this phone's keychain, so only this phone can share it again.
- **Until dinner,** the top of the diary has a line with the latest guess. That line, and the page it opens, never name the place, because the guest may see the phone. The page shares the link again, shows the guesses, and changes or deletes the surprise.
- **The guest** needs no account, and opens the link in the app or in a browser. They see who it is from, when and where to meet, how long is left, and a clue a day. The first is open from the start.
- They can guess once for each clue. You see their guesses, and so does anyone with the link.
- At dinner time the lid comes off: the place, its address and "Open in Maps". Before that, neither the page nor the guest's app can show it, because our server doesn't send it.
- **Alerts** are set by the phone itself, and our server hears nothing of them: a new clue, the lid coming off, and "How was last night's surprise?" at 11.00 the next morning, which opens Log a visit with the place, day and person filled in. They are on unless turned off in Settings, and the iPhone asks once. None names the place. A changed or deleted surprise corrects them the next time the app is opened.
- The link works for anyone who has it, until a week after the dinner. Then we delete everything about it. Signing out or deleting the account clears all of it from the phone.

### 5. Taste

What your diary says about you. The phone works it out from your own visits, and only you see it, unless you share the picture of a month or find your best of a dish with friends.

- It needs five visits. Before that, the page says how many are to go.
- It opens on the latest year with at least five visits. With visits in more than one year, you can pick another, or all time.
- **At the top:** the score you give on average, how many visits, and how many places were new to you.
- **Your month:** the row at the top, "Your December", opens the latest month that is over and had at least three visits. It is there before the fifth visit too, and never on the diary. A quiet month gets nothing, and the one before stays.
  - Your best visit leads, with its photo and score. Below are how many visits and new places, and up to three facts: a dish you loved, the places that were new to you, and who was with you most, if they were there more than once. What isn't true is left out.
  - **Share December** first shows a picture: up to four photos, the counts, the best score and its place. It never has the names of people, notes or prices. A place added by hand isn't named in it, because it may be called after someone. The phone makes the picture, and nothing is sent until you choose where.
- **Dishes you love:** up to three you marked as loved, those you had most often first. How often shows from the second time. A dish you have since rated lower isn't one of them. It is hidden while there are none.
- **It’s been a while:** one row, for a place you scored 8 or more on average and haven't visited for three months. A tap opens its page. There is a new one each Monday, and none comes back before all the others that fit have been shown. If you go back to this week's place, or stop it, the next one takes its turn. It is never a list, and hidden while nothing fits. It sends no notification.
  - **Stop suggesting this place,** in the menu at the top of the place's page, is for somewhere that closed, or that you've gone off. "Suggest this place again" takes it back. Only a place you scored 8 or more has it. This phone keeps the choice, so signing out forgets it.
- **Your taste twin:** the person at your table whose scores are closest to yours, with "You agree on 9 of 11 places". It counts the whole diary, whichever year is picked.
  - You agree when your averages for a place are no more than 1 point apart. It takes five places you’ve both scored, and agreeing on more than half. With three or four, and nobody else, it says "Could it be Ana?" and how many more it takes. With nobody close, there is no row.
  - A tap opens their page. At its top are up to ten places they loved (8 or more) that you haven’t been to, three at first, and up to three where you don’t agree. If they turned off their top three places, the places they loved aren’t there.
  - Only you see it, and the other person is never told. Scores that are hidden, or that wait for yours, don’t count.
- **Find your best:** the dishes whose best you are finding, such as "Ramen: Little Lantern is your best of 4", and who asks you to find one with them. "Choose another dish" starts one with any dish. What you have started shows before the fifth visit too. See [Your best ramen](#your-best-ramen).
- **Your habits:** the place you go back to most, the kind of place you go out to most, and who is with you most often. Tap a name to open that person's page.
- **Your 2026 plates:** a round plate with your best photo for each of the eight places you went to most, bigger the more you went. Its rim shows the kind of place. Places with as many visits go by score. Tap a plate to see the place below. With more than eight, a button opens a page with all of them.
- **Where you’ve been:** the whole UK or the whole world, drawn in dots by the app itself, so it needs no signal. The dots light up around each town, with a circle for how many places. Towns too close to tell apart share one. In the world, whole countries light up. Below are the towns or countries with the best place in each, five at first. One opens on the diary's map.
- A town is the biggest one whose area a place is in, so Soho counts as London. A place with no pin isn't on either map, and the page says how many there are.

### 6. Account and settings

- **One page to sign in or sign up,** with Apple or Google. There are no passwords. The first time, it makes an account; after that, it opens the one you have.
- **The Terms and Conditions** come first for a new account: one screen to accept them and say that you are 13 or over. Accounts from before them are asked once. Saying no keeps the diary and private lists as they are, and only stops things in public.
- **A new account** then asks what to call you, filled in from Apple or Google if they share it, and you can add a photo. Only you see them until you share a list.
- **Your profile** shows your name, photo and totals, your three best-scored places, your lists, and the four people at your table who are with you most. "See all" opens everyone: see [Your table](#your-table).
- **Someone else's profile** shows their photo, which a tap makes large, their top three places if you may see them, and the lists or visits you have together. Every face opens it, also the small ones on the score cups. On the page of a visit, a tap on a face shows what that person had, and their name below opens the profile. Another guest there who shares nothing else with you has no profile to open.
- **Settings,** a button on the profile, has your name and photo, dark mode, a switch for logging by voice, your taste for "What should I order?" once that is on, a switch for each kind of notification, all on at first, a way to download your diary, a form for writing to us, the Terms and Conditions, the privacy policy, a page of help and safety, the map and data credits, the app's version, the devices you're signed in on, with a way to sign out any of them, signing out and, at the foot of the page, deleting your account.
- **Notifications** are on until you turn them off, one switch for each kind. The iPhone asks for permission once: after you save a visit, or when you share a table or a list or ask someone, whichever comes first. It never asks at the first start or at sign-in.
- **The weekly reminder** asks "Eat anywhere good this week?" on Sunday at 6 pm, only if no visit was saved in the seven days before. Settings has a switch, and another day or time.
  - A tap opens a sheet with three choices. **Choose photos** opens the photo library, and starts today's form from what you pick. **Log without a photo** opens the ordinary form. **Nothing this week** closes it.
  - After three in a row with nothing saved, it stops until the next visit. Choosing another time, or turning it off and on, starts it again too.
  - The phone sets it by itself, with or without an account, and our server hears nothing of it. A visit saved on another phone counts once this one has opened and heard of it.
  - It is there to help you remember, never to make you eat out more: no streaks, no points, and nothing about it in the diary.
- **Your month** says "Your December is ready" on the 1st at 11 am, only after a month with at least three visits. It has its own switch in Settings, and a tap opens [that month](#5-taste). It names no place, dish or person, because it shows on a locked phone. The phone sets it by itself, with or without an account, and our server hears nothing of it.
- An account opens with the one that made it, Apple or Google. Using the other one makes a new account. Accounts are never joined by matching email addresses. We don't store your email address.
- Signing in is offered on first opening and from the profile button, and "Not now" is always there. Without an account the app works as before, but only on that phone, and it says so.
- Once you're signed in, visits, places to try and photos save to your account by themselves. Logging never waits for a signal: what couldn't be sent is sent later. Signing out warns you if anything is still waiting.
- **On a new phone,** sign in and everything comes back: visits first, so you can use the app straight away, then photos.
- Signing in on a phone that already has visits adds them to the account. Nothing is lost on either side.
- The same visit changed on two phones keeps the latest change. A visit deleted on one phone goes from the others.
- The names of who you were with are stored in your account so they can come back. So is which of them you share scores with. Only you see them, and they are never in shared links.
- **Download my diary** makes one file with every visit, place to try and photo on the phone, and your own lists. It needs no account, and holds nothing that others wrote. It is a copy to keep, and the app can't read it back in.
- Signing out takes your diary off that phone and leaves it in your account. If something hasn't been saved yet, the app says so first.
- Delete your account from inside the app. It erases your visits and photos from the account and the phone, for good.
- One switch in Settings chooses between dark and light. It starts dark, and the phone remembers the choice.
- **The app never sends you out of it for a web page.** A place's menu and website, the Terms and Conditions, the privacy policy and the pages behind the credits open over it. Only what belongs in another app opens there, such as a place in your maps app, its Instagram page, or an update in TestFlight.

### Location

- The app explains in one line why it wants your location, then the phone asks. In "What should I order?" and "Where should I eat?" the phone asks straight away, and its own question says why.
- It's used only to suggest and sort places, to guess which one you're at in "What should I order?", to find somewhere to eat near you, to show you on the map, to open the diary's map where you are, and to say when a place you want to try is near. We don't store where you are.
- If you refuse, everything still works by searching for a name, and the map opens on central Manchester.

### Rules

- A place's score for one person is the average of that person's visits.
- A shared list is sorted by the average of its members' scores, so frequent visitors don't count more.
- The page of a place to try shows one score, from people at your table, who share scores with you or are in a list with you. Up to three are named, and more are an average. If your taste twin gave it 8 or more, it shows their score alone: "Your taste twin loved it". Without one, nothing shows. It is never an average of strangers.
- Logging a visit removes the place from "Want to try".
- Hidden location details are removed from photos before they leave the phone.
- The iPhone reads a menu by itself. The photo of it is deleted straight after, and never sent.

### When things go wrong

- Every screen has loading, empty, error and offline versions.
- An empty list invites you to log your first place, not just "nothing here".
- If the map can't load, the list still works.

## Where the data comes from

| Need | Source | Cost | What to know |
|---|---|---|---|
| Visits, scores, photos | You | Free | The heart of the app. No outside provider can take it away. |
| Names, addresses and locations of places | Our own copy of Overture Maps places, refreshed monthly | Free, no key | Open licences that allow commercial use with a credit (CDLA Permissive 2.0, Apache 2.0 and CC0, depending on the record). The whole UK, about 390,000 food and drink places, from day one. |
| Filling gaps | Food Standards Agency food hygiene register | Free, no key | Open Government Licence. About 254,000 UK places, of which 89% have a location. We don't show hygiene ratings. |
| Anything still missing | You add it by hand | Free | A name and a pin. It takes a few seconds. |
| Map | OpenFreeMap, drawn with MapLibre | Free, no key | Commercial use is allowed. A credit is required, and there's no uptime guarantee. |
| Server, sign-in, database, photos | Cloudflare, free plan | Free at first | 10 GB of photos, 5 GB of data (500 MB per database), 100,000 requests and 100,000 database row writes a day. The next plan starts at $5 a month. |

### Where each thing is kept

| What | Where | Who can see it |
|---|---|---|
| Accounts, lists, visits, scores, notes | Database (Cloudflare D1) | Only the people you let see it. Our server checks every request. |
| Photos | Private file storage (Cloudflare R2, `photos`) | The same people, through our server. A public list shows its photos to anyone signed in until it's made private. |
| UK places | Read-only files (Cloudflare R2, `places`), one per map square | Everyone. It's public data. |

- The phone downloads only the squares near you or near the town you choose, and keeps them for poor signal.
- A visit saves the place's name, address and location with it, so your history stays even if the place closes or leaves the public data.
- A monthly job builds new place files, checks them, then swaps them in. The last good copy is kept.

OpenStreetMap is used for the map only. Its place data would bring share-alike rules, and its free public search services forbid or discourage use inside apps.

## Look and feel

- Build to the approved mockups in `design/`. Real photos replace the drawings.
- Photos open whole, your own and those in shared lists. Swipe for the next, and pinch to look closer.
- A place with no photo shows the drawing for its kind, gently moving at the top of a screen and still in lists. Nothing moves for someone who has Reduce Motion on.
- Clean and calm, with your photos as the main colour. Scores sit in small cups: blue for you, amber for the other person.
- One main action per screen, with touch targets of at least 44 pt.
- Works with larger text sizes and screen readers.

## Left out

**Not planned for the first version:** following, searching for people, reviews from strangers, suggestions from an AI, ads, payments, table booking and accounts for businesses.

**Later, if wanted:** Android testing, sign-in by email, a yearly summary, importing from Google Maps, and App Store launch.

### Staying safe

Apple requires these of any app where people see each other's words. The owner asked for them on 24 December 2026.

- **Blocking** works both ways. Neither sees the other's lists, visits, comments, reactions or profile. They leave each other's lists, with everything they added there. In someone else's list both stay, without seeing each other. Whoever is blocked isn't told. Unblocking puts nobody back into a list.
- **Reporting** works for a comment, a visit, a place to try, a list's name or a person. It hides that comment, visit or place from whoever reported it, at once. There are five reasons, with "A child may be in danger" first, and room to add something. `docs/safety.md` says how reports are looked at. The app promises that we look within 3 to 5 business days, says what can happen and names places that help. Whoever reports can block the person in the same step.
- **We can suspend or ban someone.** Nobody else then sees what they shared, and they see nothing of others. Their diary still works and saves, and they can delete their account. The app tells them.
- **Some photos wait** before people outside a public list see them: all of an account's in its first three days, and those that two different people reported, until we have looked. The people in the list see them all the same, and the app tells their author why.
- **A flagged photo is hidden from everyone,** its author too. The drawing for the kind of place stands in if there is no other photo, and the visit says that one was hidden, with a way to ask us once to look again. After that it says what we decided.
- **The worst swear words lose a letter** in public lists, as in "shi*", and slurs lose nearly all of theirs. Nothing is turned down. Lists for chosen people, and names of places and dishes, stay as written.

## Done when

1. The app is installed on two phones and works away from the computer.
2. A visit with a place, score and one photo can be logged in under 20 seconds.
3. One person can use everything except sharing without inviting anyone.
4. Two people can add to the same list and see each other's scores.
5. Someone who isn't in a public list can find and open it, and can't once it's made private.
6. Nobody can see a private list, or its photos, by guessing an address. A test proves this.
7. A visit logged without signal is saved once the signal returns.
8. Deleting an account removes its visits and photos.
9. No secret key is in the app, the repository or its history.

## Decisions Claude made for you

Change any of these by number.

1. **Scores go from 1 to 10, with one decimal if you want it.** A whole number is one tap. The owner asked for decimals on 23 December 2026.
2. **Only the place and score are needed.** Everything else is optional, to keep logging quick.
3. **Each dish has a rating of its own, separate from the score.** A place can be a 9 with one dish you wouldn't order again. It replaced "Would you go back?" on 26 December 2026, which said less than the score already does. Only you see your ratings.
4. **A visit can be in several lists, or in none.** It always stays in your diary. Changed on 24 December 2026: one list each would mean logging a meal twice to share it with two groups.
5. **Everything is private until you share it,** one visit at a time.
6. **Nobody else ever sees prices or who you were with, and a note only if you share it.** Notes start private, because they are written to yourself. Changed on 24 December 2026: the owner found that a list without notes leaves out what someone thought.
7. **Up to 10 people can take part in a list.** On a public list, everyone else can look, comment and react, but not add visits. The owner asked for this on 24 December 2026.
8. **An account is optional but offered first.** It is what brings everything back on a new phone. Apple also expects an app that works without an account not to demand one.
9. **Sign in with Apple or Google.** No passwords to handle. The owner asked for Google on 24 December 2026.
10. **iPhone first.** The code will also support Android, but we won't test it yet.
11. **The whole UK from day one.** Search covers what's near you or a town you choose, not the whole country by name. You can add a place by hand anywhere.
12. **Our own copy of Overture Maps places, with the food hygiene register for gaps,** so search is quick and no provider can cut it off. See `docs/place-data.md` for the test.
13. **Expo and React Native for the app, Cloudflare for the rest.** Chosen by the owner over Supabase.
14. **For you and your testers only,** not the public store yet.
15. **`sidequest-v3` is parked, not deleted.**
16. **All food and drink, not only coffee.** Decided by the owner. Seven simple kinds, one per place. Sweets and desserts, and Drinks, came on 28 December 2026.
17. **Two releases.** First lists for chosen people, with reviews, comments, reactions and what's new. Then public lists and profiles. The owner chose browsing inside the app over a web page for each list on 24 December 2026.

## Still open

1. The final name. "TasteDiary" is the front-runner. Before a public launch, check trade marks: Google Play already has a recipe app called "Taste Diary: Recipe Book", and nobody has searched the UK register yet.
2. How it might earn money. One idea: free for your own log, and a small yearly fee for extras such as unlimited photos and shared lists. We decide after two people have used it for a month.
