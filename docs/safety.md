# Reports

The app promises that we look at every report within 3 to 5 business days. We look first at those sent because a child may be in danger. Reports wait in the `reports` table of the live database. The server emails us when a new one arrives, without what was said and marked urgent if a child may be in danger, and once a day while one has waited for two days or more. The table is what counts, because an email can go missing.

## On the page

Open the link in the email, or `https://reports.tastediary.app`, and sign in. It works on a phone. It lists what waits, the urgent ones first, and each report has the buttons that fit it. Each button says what it will do and asks before doing it. **Until the page is [set up](#setting-up-the-page), the emails have no link and only the commands work.**

- A photo shows only after you tap **View photo**. Photos can't be opened there at all when a child may be in danger, or when something of that person's is held.
- For a child who may be in danger, the page shows the steps of [Child sexual abuse](#child-sexual-abuse) in order. On any other report, **This may be the sexual abuse of a child** does the same.
- To lift a suspension or a ban later, open the person under **Suspended or banned**.
- At the bottom is what was done lately. That is all that we write down: what, when and on which report. It goes after a year, or with the account.

- **Lists** has every public list, with a search by its name or its owner's. One shows what anyone sees in Discover, without the comments, and each photo only after a tap. **Make private** and **Rename to "List"** need no report, and leave open those that there are. Nothing here shows a list that isn't public.
- **Health** starts with what needs a look: open reports and the age of the oldest, photos that nobody checked for an hour, when each job last went well, and errors. Red means late. An email comes when 80% of a free Cloudflare limit is used, once a day for each.
- **Health** also shows how many devices use each version of the app, how many accounts there are, how much of each limit is used, and the switches for photo checks, voice, "What should I order?" and surprise dinners. A feature without limits, or set to off, in `server/cloudflare.config.ts` can't be switched on there. "What we rely on" links to the status page of each service.
- **Metrics** shows whether people come back: how many of those who had joined used the app in each week, and how many still used it a month after joining. Below that are new people, visits, sharing, voice, "What should I order?" and deleted accounts, for 8 weeks, 6 months or a year. This week is compared with the same days of last week. It holds totals only, and names nobody. What can be counted only as it happens (coming back, sharing, voice, "What should I order?" and deleted accounts) begins on 27 December 2026.

## With commands

They do the same as the page, for when it or its sign-in is down. Nobody types SQL into the live database. Run them inside `server/`, after `export CLOUDFLARE_ACCOUNT_ID=…`. Each names the server, `test` or `live`, says what it will do, and waits for you to type `yes`. What they do is in `server/src/safety-actions.ts`, which the page shares.

## Look at new ones

```bash
npm run safety live reports
```

It shows what each comment, shared note or name said when it was reported, what whoever reported it added, and the command to use next. The urgent ones come first. A visit also shows its place, dishes and photos as they were, even if its author has changed or deleted it since. So does the photo of a person.

**If a photo may show the sexual abuse of a child, don't open, download, copy or send it.** Go to [Child sexual abuse](#child-sexual-abuse). For any other report, you can see a photo by giving its address as `KEY`. Delete the file afterwards:

```bash
npx cf r2 objects get KEY --bucket-name photos > photo.jpg
```

If what you see turns out to be the sexual abuse of a child, stop, delete the file, empty the bin and go to the same steps.

The server lets go of these copies within a day of the report being closed, or at once when the account they are about is deleted. The test server never does, because nothing runs there by itself.

## Act on one

| Command | What it does |
|---|---|
| `npm run safety live delete-comment REPORT` | Deletes the comment, for good. |
| `npm run safety live take-out REPORT` | Takes the visit, or the place to try, out of the list it was reported in, and out of any other that is public. What was said about it there is deleted. It stays in its author's own diary, but neither its author nor the list's owner can put it back in those lists. If anyone reported it as a meal, it also goes from the app of everyone at that meal. The author could still tag someone new, so suspend them if they do that to hurt people. |
| `npm run safety live rename-list REPORT` | Changes the name of a list that was reported to "List". Its owner can change it again. |
| `npm run safety live make-private REPORT` | Closes a list that was reported to everyone but its owner, and stops its unused links. Its owner can share it again. |
| `npm run safety live remove-photo REPORT` | Takes the profile photo of a person who was reported off, for good. They can add another. The server deletes the file within a day, once what is held of theirs is copied. The page does it at once. |
| `npm run safety live close REPORT` | Says that we looked, and changes nothing else. |

Each of these also closes every other report of the same thing.

Once two different people have reported a visit, its photos are hidden from everyone who isn't in the list. The same goes for someone's own photo once two people have reported them. They show again when the reports are closed. See [the decision](adr/2026-12-25-some-photos-wait.md).

Someone can report a thing after they left the list, or were removed or blocked, because otherwise whoever posted it could stop the report that way. The server can't check whether they ever saw it, so it takes every report about someone who has an account, up to 10 a day from one person, and 10 more that a child may be in danger. If the thing isn't in that list when the report arrives, the report says **Gone** and holds no words, photos or place: a visit that left a list is its author's alone again. It may have been deleted, or never have been there, so don't act on one such report alone. Look at the other reports about the same person, then close it.

A meal works the same way: once nobody is tagged in it any more, it is its author's alone, and a report that arrives after that holds nothing of it. So someone who shares a cruel note at a meal and then blocks the only guest leaves a report with no words. In a list, a block doesn't do that.

Never edit someone's diary, and read only what the report is about.

## Child sexual abuse

**The server holds urgent reports by itself first.** When someone reports that a child may be in danger, it keeps what was reported and the account's details at once, for up to 7 days, even if the account is deleted. That includes the photos of a reported visit that a check hid from others, with what it said. `reports` only says how many there are. That gives you time to look. It isn't enough for the law, so if this may be the sexual abuse of a child, hold it by hand as below. If the email says that it isn't held, or `reports` does, hold it before anything else.

If the account is deleted before you look, the report goes with it, and `npm run safety live reports` shows what is held instead. `hold`, `held`, `sent` and `release` still work with the same ID.

UK law asks us to report it to the National Crime Agency, and to keep what we reported. If a child is in danger now, call 999 first. Then, in this order:

1. **Hide it.** `npm run safety live ban PERSON`. Nobody else sees anything of theirs from then on.
2. **Hold it.** `npm run safety live hold REPORT`. The server keeps the report, what it is about, the account, and what the account did in the two weeks before the thing was shared, with its photos. What was held by itself stays as it was, and this adds to it. It stays when the report is closed, when something is changed or deleted, and when the account is deleted. The app can't show any of it. The photos are copied from one place on the server to another within a day, and before anything of theirs can be deleted, so none of it comes to your Mac.
3. **Report it** to the Agency. `npm run safety live held REPORT` shows what is held, in words. Don't download the photos for this: ask the Agency how it wants to receive them.
4. **Write down the reference,** on the same day. `npm run safety live sent REPORT REFERENCE`. The year counts from then. If you forgot to hold it, this does that too. Use it again to correct the reference.
5. **Close the report.** `npm run safety live close REPORT`. What is held by hand stays.

Don't tell the person why, unless the Agency says that you may.

`npm run safety live holds` shows everything that is held, whether by itself or by hand, and until when. What is held by itself goes after 6 days, at the next of three checks a day, so that it is gone within 7 even if one check fails. Closing the report doesn't end it sooner, and `release` does. If it turns out that you didn't have to report it, `npm run safety live release REPORT` stops holding it, and it is deleted within a day. Otherwise it goes by itself: a year after you sent it, or after you held it if you never did. The reference stays for five years. On the test server nothing goes by itself.

## Stop someone

On the page, open **People** to find anyone by name, whether they were reported or not, and suspend, unsuspend, ban or unban there. A report and a hidden photo have the same buttons, and lead to the person. It shows the newest accounts first, 25 at a time, and can show only those who were reported, suspended or banned. For each it shows a name, when they joined, how they sign in, how many lists others can open, and the reports about them, and nothing from their diary. Two people can have the same name, so check the rest before you ban.

Suspending or banning asks why, and has room for a note that only you see. Keep what they wrote out of it. A suspension can end by itself after a week, 30 or 90 days, and then they can share again within a minute. A ban lasts until you undo it. The commands ask none of this.

Two people can have the same name, so each account has a **code**, such as `K7F2-9QD4`. No two are the same. People see their own in Settings, and each other's on a profile. The search in **People** takes a code, and the question before a suspension or ban repeats it with the day they joined. We have nobody's email address. If someone complains by email about a person, ask them to use Report in the app, or for the code on that person's profile. If you still can't tell which account it is, don't ban anyone.

Under **Banned** is a link to accounts that were banned and then deleted, with their code and why. **Unban** there lets that person make a new account.

For the commands, the list of reports names the person each is about, and how many there have been. They take that person's ID, and leave the reports waiting, so close those too.

| Command | What it does |
|---|---|
| `npm run safety live suspend PERSON` | Stops someone from sharing, until you lift it. |
| `npm run safety live ban PERSON` | The same, meant for good. The app tells them so. |
| `npm run safety live lift PERSON` | Undoes either. |

Nobody else sees anything they shared, and their lists close to everyone else in them. They see nothing of others either. Their diary still works, and they can take it with them or delete their account. The app tells them the next time it opens. When it is lifted, everything comes back as it is in their diary by then, so look at what they changed if that matters.

If someone complains about a **surprise dinner**, ask them for the link. Nothing in the app reports one. The code after the `#` finds who planned it. Inside `server/`, this prints its hash:

```bash
printf %s CODE | shasum -a 256
```

Look for that `code_hash` in `surprises`, reading only `planner_id`, in Cloudflare's page for the database. Then suspend or ban that person as above, which stops all their links. A week after the dinner there is nothing left to find.

The same goes for the link to a **planned visit**, `/plan#CODE`: look for its hash in `plan_links`, reading only `person_id`.

Someone suspended can delete their account and start again. Someone banned can't, as long as the server has its `BAN_KEY` (see "Secrets" in [the architecture](architecture.md)). When they delete it, the server keeps a scrambled code of how they signed in, and nothing else. If one of them should come back after all, `npm run safety live banned` shows those codes with the day each account was deleted, and `npm run safety live let-back SIGN-IN` removes one. Nothing says whose it was, so ask the person for the day. See [the decision](adr/2026-12-25-someone-suspended-keeps-their-diary.md).

## Photos that a computer hid

When this is on, Google looks at each photo before others can see it. See [the decision](adr/2026-12-26-a-computer-checks-shared-photos.md). It can be wrong, so someone whose photo was hidden can ask us to look again, once. Their message arrives like any other, and names the photo.

| Command | What it does |
|---|---|
| `npm run safety live photos` | Shows the photos someone asked about, with Google's answer and the `KEY` to see each. |
| `npm run safety live show-photo PHOTO` | Lets others see it. Only that very picture: another one in its place is checked again. |
| `npm run safety live keep-hidden PHOTO` | Leaves it hidden, and takes it off the list. Its author can't ask again. |
| `npm run safety live hide-photo PHOTO` | Hides one again that you let others see. |
| `npm run safety live voice off` | Stops logging by voice for everyone. `on` lets people use it again, up to its limits. `order` does the same for "What should I order?". |
| `npm run safety live surprises off` | Stops surprise dinners for everyone: nobody can plan one, and links already sent stop working. Nothing is deleted. `on` brings back every dinner that isn't over. |
| `npm run safety live check-photos on` | Starts checking. `off` stops it: what waits shows at once, and what was hidden stays hidden. |

You can change either decision. On the page, open it under **Done lately**. The app tells the author what we decided, and no longer offers to ask. The server turns down a message about that photo from a phone that hasn't heard yet. They can still write to us about anything, as the Terms promise.

Look only at a photo that someone asked about. If its author is in an open report that a child may be in danger, `photos` gives no address, and `show-photo` warns you: deal with that report first. Answer their message by email. A photo in swimwear may be hidden by mistake.

**If a photo may show the sexual abuse of a child, don't open, download, copy or send it,** and leave it hidden. Go to [Child sexual abuse](#child-sexual-abuse).

### Switching it on

1. The privacy page says that Google checks shared photos. It is only true while this is on, so switch it on right after that page goes live, and change the page before switching it off for good.
2. The server has its `GOOGLE_VISION_KEY` (see "Secrets" in [the architecture](architecture.md)). Without it every new photo waits.
3. Do all of this on `test` first. Share a photo of food there, and see it arrive for someone else.
4. `npm run safety live check-photos on`

### "Shared photos are waiting to be checked"

This email comes once, when a photo has waited for an hour. It goes on trying by itself. Look for "A photo wasn’t checked" in the server's logs in Cloudflare:

| It says | What it means |
|---|---|
| Nothing | The month's limit was reached, or the key is missing. The limit is `PHOTO_CHECKS_A_MONTH` in `server/cloudflare.config.ts`, and a new month starts by itself. |
| `http_400` or `http_403` | Google refused the key: it was deleted, isn't allowed to use Cloud Vision, or billing stopped. |
| `http_429` | Too many at once. Wait. |
| `http_5…`, `google_…` or `unknown` | Google has a problem. Wait, or look at `https://status.cloud.google.com`. |

## Setting up the page

Only on the live server, never on `tastediary-staging`, and in this order, so that the page is never there without its sign-in. [The decision](adr/2026-12-26-reports-are-handled-on-a-page-of-their-own.md) says why.

1. **The sign-in.** In Cloudflare: Zero Trust, Access controls, Applications, add a self-hosted application.

   | Setting | Value |
   |---|---|
   | Name | TasteDiary reports |
   | Public hostname | `reports.tastediary.app`, with no path |
   | Session | 6 hours. The server never accepts more than 24 |
   | Policy | One: Allow, Include, Emails, the owner's address. No Bypass and no Service Auth |
   | Sign-in methods | One that only the owner can pass, such as a one-time PIN sent to that address |
   | Cookies | HTTP Only on, Same Site **Lax**. Strict can loop when the page is opened from an email |
   | CORS, and "Bypass options requests" | Off |

   Copy its **Application Audience (AUD) Tag**.
2. **The name.** Look that nothing is on it: `dig +short reports.tastediary.app` prints nothing. Then attach it as a **Custom Domain** to `tastediary`, as in step 4 of [Our own address](our-own-address.md#attaching-it). Cloudflare makes the DNS record and the certificate. Don't put it in `domains` in `server/cloudflare.config.ts`.
3. **Check the sign-in** before going on. `curl -sI https://reports.tastediary.app/` must be a 302 to `…cloudflareaccess.com`.
4. **Four secrets** on `tastediary`, as in "Secrets" in [the architecture](architecture.md#secrets): `REPORTS_ADDRESS`, `ACCESS_TEAM`, `ACCESS_APP` and `OWNER_EMAIL`. The page is there from then on, and the emails have links.
5. **Try it.** Open it on a phone and sign in. Then these must print 302, 404 and 404:

   ```bash
   for host in reports.tastediary.app tastediary.app tastediary.lucasggomees.workers.dev; do
     curl -s -o /dev/null -w '%{http_code}\n' https://$host/report/x
   done
   ```

To switch it off at once, delete the `ACCESS_APP` secret. If "not_found" shows after signing in, one of the four secrets is wrong.
