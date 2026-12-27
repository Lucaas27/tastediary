# The people you eat with

Status: approved by Lucas on 27 December 2026. Nothing is built yet.

## What it is for

Ana is on your visits as a word, in your lists as an account, and missing from "Who's eating?" until you share a list with her. She should be one Ana everywhere. Agree once to share meals, and from then on tagging her in a visit shares that meal with her.

**Agreed by Lucas, 27 December 2026**

- No "friends". It is about people you eat with, wherever they are mentioned.
- You agree to share meals by a private invite or a code to scan, or with one tap if you share a list. No list is needed.
- The words are "Share meals with Ana", not "Link".
- Tagging someone you share meals with always shows them that meal. There is no switch to hide it.
- You are asked which names in your diary are Sam only if some are similar, and you can pick more than one.
- The screen for agreeing doesn't offer to hide places.
- A meal's page must work for a big table.
- Those who were there can see who was there, and how each dish was rated.
- Both agree to share place scores, without notes, prices or dates.

**Not now:** searching for people, contacts, followers, a feed, comments on a meal, or comparing whole diaries.

**It would be a failure if** a meal reached someone by surprise, if someone without the app were named to others, or if you had to tidy a list of people before logging a visit.

## Words

"People", "Share meals with Ana", "Sharing meals", "Stop sharing", "Meals together". Never friend, follow, connection or link. Below, "linked" is only our short word for two people who share meals.

The mockup is `people-you-eat-with-mockup.html`, next to this file.

## One Ana

- **A person is still a name on a visit.** Nothing changes for people who don't use the app, or whom you never link.
- **Ana's page** opens from her name anywhere. Linked or not, it has your visits with her. Once she is linked, it also has her photo, "Meals together", lists you share and "Stop sharing".
- **Agreeing joins an account to a name.** Start from Ana's page and it is that name. Otherwise the app looks for similar names in the diary. If there are some, it asks "Which of these are Sam?", shows only those, and you can pick more than one, or "None of these". If there are none, it doesn't ask and uses Sam's own name. Each of you keeps your own names for the other.
- **Similar** means the same first name, one name that starts with the other (Sam and Sammy), or one letter different in names of four letters or more. Worked out on the phone. The closest is ticked already.
- **Several names become one person, not one word.** Visits keep what was typed, so it can be undone. Search, Taste and Ana's page count them together. A name that wasn't similar, such as "Mum", can be added later on the person's page, under "Also in your diary as".
- **Two people called Ana:** the account belongs to one name. The second needs a name of her own, such as "Ana K", and the app says so.

| Where | What changes |
|---|---|
| Logging a visit, by hand or voice | Linked people have their photo beside the name |
| Diary, visits, search and "Ask your diary" | Her photo, and her name opens her page |
| Who's eating? | Linked people and people you share a list with, each once |
| Taste, "most often with" | Opens her page |
| Lists | A linked person can be invited with one tap |
| Your profile | "People" replaces "You share with" |

## Agreeing to share meals

1. "Share meals with Ana" on her page offers three ways:
   - **She is in a list with you:** pick her and tap "Ask". The request waits at the top of Lists in her app, where list invitations wait, until she says yes or no. After a no, you can't ask again this way for 30 days.
   - **She is with you:** she scans the code on your phone. It is the invite, drawn as a code.
   - **Otherwise:** send the invite with any app.

   An invite works for one person, once, for 14 days. At most 20 invites and requests can wait, and "Stop unused invites" ends them. The app never says whether someone has an account.
2. If Ana has the app and is signed in, all three open this at once. If not, she gets the app and signs in first:

```
        Sam wants to share meals with you

  When one of you tags the other in a visit,
  you both see that meal: the place, day, score,
  dishes and how they were, photos, and who
  was there.

  You'll also each see the other's average score
  for every place, and new ones as you go.

  Never prices or private notes.
  You can stop sharing at any time.

              [ Share meals with Sam ]
              [ Not now ]
```

3. Asking is one yes, and "Share meals with Sam" is the other.
4. If her diary has similar names, Ana is asked "Which of these are Sam?", as above.
5. Then each is asked about earlier visits with the other: "Share 12 earlier meals with Ana?" The answer starts at no, and shows the list to choose from.

## A meal together

**Logging it.** "Who was there?" has one field that finds or adds a name, those picked as chips in it, and up to 10 people often with you below. It never lists everyone. One line says who will see the meal: "Ana and Tom will see this meal". There is no switch: tagging is sharing. To keep a meal from Ana, leave her off it.

**What those tagged see**

| They see | They never see |
|---|---|
| Place, day and your score | The price |
| Dishes, and how you rated each | Your note, unless you share it |
| Photos, once checked as in lists | The lists it is in |
| Who was there, as below | |

**Who was there:** the author and everyone linked to them who was tagged, by the name and photo of their own account. That includes people who aren't linked to each other, because they were at the same table. Others count without a name, as in "and 1 other": they haven't agreed to be in the app.

**The meal's page, for any number of people**

- **Two cups:** yours, and the other person's. With three scores or more, the second is everyone's average, yours included, as in lists.
- **A row of faces** that scrolls, each with their score or "Not yet". Tap one to see only what that person had, with their ratings, photos and any shared note.
- **What everyone had** is grouped by dish, with the faces of those who had it and how many loved it or wouldn't have it again. Most people first, four dishes, then "See all".
- Where names are written out, it is up to three and then "and 5 others".

**What Ana can do**

- **"Add how it was":** her own score, dishes, photos and note. It becomes a visit in her diary, joined to the meal. Everyone at the meal sees one meal with each person's score. It counts in her averages and Taste. Until then the meal is in "Meals together" and not in her diary.
- **"I wasn't there":** it goes from her app at once, and she no longer shows on it. The author's own words stay, and Ana can't be tagged on that visit again.

**When both log it by themselves:** two visits to the same place on the same day, each tagging the other, are offered as one: "Same meal?" It is never joined without a yes.

**Changes:** an edit reaches the others. Taking the tag off, or deleting the visit, takes the author's part away. What Ana added stays hers.

## Who's eating?

Works as soon as you are linked, from the average scores that you both share.

- It uses real places only. Places added by hand aren't in it, because one could be somebody's home. They do show in a meal that someone was tagged in.
- **"Hide my score"** is only on a place's page. It keeps that average to yourself, for good. Everyone with an account has it, before they link anyone. It doesn't hide meals that you tagged someone in.
- A place that someone eating scored below 6 isn't an idea, as now.
- Linked people who aren't eating count as people in your lists do today.
- A new or changed average can show that you went there lately. The words before agreeing say "and new ones as you go".

## Stopping

- **Stop sharing** ends it both ways at once, without a message. Meals and scores go from each other's app the next time it reaches the server. Your own visits, with the name, stay as you wrote them.
- **Blocking** also ends it for good. At a meal of someone else's, two people who blocked each other don't see each other.
- While someone is suspended, they and the others don't see each other here.
- Deleting an account removes its links, tags and meals.
- A meal, its photos and its people can be reported, as in lists.

## How it works

- **Names stay on the visit,** so older apps and the diary keep working. A new optional field on the visit holds the accounts it is shared with. The server shows a meal only if the account is in that field, the two are linked, and neither is blocked or suspended.
- **An older app can't share by accident,** because it never fills in that field. If it takes Ana's name off the visit, the server stops sharing too: one of the names for that link must still be there.
- **On the server:** a table of links, one row for each direction with the names used; scrambled invite codes like `list_links`; requests between people who share a list; a table of who is tagged in which visit, kept in step with the diary as `list_entries` is, with "wasn't there"; and hidden places. Joining is a second optional field on Ana's visit, naming the first one.
- **One rule,** `maySeeMeal`, next to `mayOpen`, always with `areApart`. The server picks each field, as `forOthers` does. `forOthers` for lists doesn't change, so dish ratings stay private there.
- **Photos** shared in a meal go through the same check before anyone else sees them. The triggers must cover tags as well as lists.
- **Scores** are asked for by town, in the body, never saying who is eating. Measure 20 linked people with 1,000 visits each before it ships. Above 25,000 rows read, keep averages in a table.
- **Without a signal,** tagging waits with the visit. Meals and scores last seen stay on the phone, scores for a week at most.
- **Limits:** 20 linked people, 20 tagged in a visit.
- **Notifications:** "Sam added a meal with you", with its own switch. It names no place.
- The invite's address is `https://tastediary.app/together#code`, because `/with` is the page for a name. An app too old to know it opens a page that says to update.

## Promises that change

These are promises today, and Lucas approves the new words before anything ships:

| Today | It becomes |
|---|---|
| Nobody else sees who you were with | People you link and tag see who was there. Nobody else does |
| Nobody else sees how you rated each dish | People you link and tag see it for that meal. Nobody else does |
| The diary is private unless you put a visit in a shared list | Or tag someone you linked. They also see your average for each place, unless you hide it |

New lines: unused invites and requests, tags and hidden places are kept, and the notification. Also `docs/privacy-promises.md`, `docs/our-own-address.md`, `docs/spec.md`, the risk assessments, and a new ADR. It replaces part of "Dishes and people are names on a visit" and "Dish ratings are private", and adds to "A list is a choice from the diary": here the choice is the tag.

## Approaches

1. **People who agree once, and tagging shares the meal (chosen).** The tag is the choice, visit by visit, so the diary stays private otherwise.
2. **A hidden list for each pair.** Reuses the code for lists, but a meal with three people would be in three lists, and lists must not show dish ratings.
3. **Friends who only share scores.** Smaller, but leaves two Anas and no meals together.

## Order of work

Each is its own pull request, and useful by itself:

1. **Ana's page,** from names already on visits. Nothing is shared.
2. **Agreeing to share,** hiding places, unlinking and blocking.
3. **Who's eating?** from linked people's scores.
4. **Meals together:** tagging, seeing the meal and "I wasn't there".
5. **"Add how it was",** joined meals and "Same meal?"

The privacy page changes before the second and the fourth. Until the fourth ships, the page for agreeing is "Share scores with Sam" and mentions scores only, and people linked by then are asked again before tags share anything.

## Calls I made

Lucas hasn't decided these: "Hide my score" stays on a place's page; what counts as a similar name; people who aren't linked to the author count without a name; guests of the same meal see each other although they aren't linked; earlier meals start at no; a no to a request lasts 30 days; requests wait in Lists; "I wasn't there" is for good; no message when someone stops sharing; 20 people; new averages show straight away.
