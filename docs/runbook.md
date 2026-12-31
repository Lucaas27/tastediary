# When things go wrong

For whoever is fixing it, person or agent. Run the commands in `server/`, after `export CLOUDFLARE_ACCOUNT_ID=…`. The test server is `tastediary-staging`, with database `b63a076c-76b6-44a3-a39d-26a33e82ad33`. The live one is `tastediary`, with `b1394878-f347-4886-b7c2-0fd716cec4f5`. Try a step on the test one first when there is time.

People's phones keep their whole diary and hold back what they can't send, so a server that is down for an hour loses nothing. Don't rush a step that can't be undone.

If the trouble is with something we don't run, such as the map, signing in or notifications, see [Outside services](outside-services.md).

## The server is down or answers with errors

1. Ask `https://tastediary.app/health` and `https://tastediary.lucasggomees.workers.dev/health`. `ok: true` with the version means it can reach its database and its files. If only the first fails, the trouble is with our domain, not the server: see [our own address](our-own-address.md).
2. See if Cloudflare itself has a problem: `https://www.cloudflarestatus.com`.
3. Did it start with a deploy? Go back, as below.
4. Did a daily limit run out? On the free plan everything stops until midnight UTC. Headroom shows what is used. Wait, or move to the paid plan, which lifts it at once.

## A deploy went wrong

A new version that isn't healthy goes back by itself. For one that is healthy but wrong, see "Getting changes out" in `docs/architecture.md`. *Last tried: 25 December 2026, on the test server.*

## Data was lost or damaged

Going back changes the whole database, for everyone. What people saved since then is gone from the server, though it is still on their phones, which don't know to send it again. To mend one table, prefer copying it from a nightly copy.

**To a restore point.** Exact, and takes seconds. Every deploy prints one as "Database before". Save one yourself before any change by hand:

```bash
npx cf d1 time-travel get-bookmark DATABASE
npx cf d1 time-travel restore DATABASE --bookmark BOOKMARK
```

The answer to a restore names the point before it, so that it can be undone. *Last tried: 25 December 2026, on the test database, in 2 seconds.*

**To a time.** Don't use `--timestamp` unless there is nothing else. Both times we tried, it landed earlier than asked and lost good data. If you must, look at the data straight after, and undo it if it is wrong. Cloudflare keeps 7 days on the free plan and 30 on the paid one.

**From a nightly copy.** They are in the `tastediary-backups` bucket, for 29 days:

```bash
npx cf r2 objects get live/YYYY-MM-DD-HHMM.sql.gz --bucket-name tastediary-backups > copy.sql.gz
gunzip copy.sql.gz && sqlite3 copy.db < copy.sql
```

Read what is missing from `copy.db`, and put back only that. It holds people's diaries: keep it on one computer, and delete it afterwards.

## Take a place away at once

This works once a version from [clean lists](place-data.md#from-clean-lists) is out. None is yet. Until then only a place's links can be removed or mended, in `place-data/src/owners-wishes.ts`, followed by **UK places** with `again` and `skip_websites`. The whole place can't be taken away without changing code.

1. In a pull request, add the place's ID to `place-cleaner/corrections.json`, with `"answer": "removed"` and a `why`. The file is public, so never write who asked.
2. Merge it, then run `gh workflow run places.yml -f same_lists=true`. Phones follow as for any new version.
3. Look at the run. A run of this kind that fails opens no issue.

## Bad places went out

1. Go back: run **UK places** with `use` set to an older version. This also brings back places that were taken away since. If that version came from clean lists, then run it with `same_lists` to take them away again.
2. If a clean list was the cause, stop the next run from publishing it again. To switch clean lists off, set the repository variable `CLEAN_LISTS` to `no` (`gh variable set CLEAN_LISTS --body no`).

With clean lists off, the job takes Overture's places as before, and `corrections.json` no longer counts. To publish that way at once, run **UK places** with `again`.

If you went back to a version from before clean lists, there is no copy to compare with: `same_lists` can't run, so remove or mend a place's links in `place-data/src/owners-wishes.ts` until a clean list is out again. That needs clean lists off and a run with `again` and `skip_websites`. The next clean list counts as the first and needs `accept_drop`: see below.

## The first clean list

It needs `accept_drop`, which also skips every comparison with what phones have now. So read the comparison before you use it:

1. Run **UK places** without `accept_drop`. It publishes nothing, and its log says how many places the list has and what fell.
2. Make a dry run each way and compare them with `npm run compare-builds`: see [From clean lists](place-data.md#from-clean-lists).
3. Only run it with `accept_drop` when every difference is one that the cleaning meant to make.

## A key leaked

Make the new key first, save it, check that it works, then delete the old one.

| Key | Where to replace it |
|---|---|
| Cloudflare, one for each GitHub environment | Cloudflare, Manage account, Account API tokens. Then `gh secret set CLOUDFLARE_API_TOKEN --env NAME`. What each may do is in "Keys that deploy" in `docs/architecture.md`. |
| Sign in with Apple | Apple allows two, and both are in use. See "Secrets" in `docs/architecture.md`. |
| Notifications | Apple Developer, Keys. Change `APNS_KEY_ID` in `server/cloudflare.config.ts` too. |
| iPhone certificate and profile | See `docs/testflight.md`. Apps already installed keep working. |

After any leak, look at what was changed: Cloudflare's audit log, and the repository's recent runs.

## Someone may have copied the database or session keys

The server keeps only hashes of session keys, so a copied database can't be used to sign in. If keys themselves got out, sign everyone out. They sign in again, and their phones keep their diaries:

```bash
npx cf d1 query b1394878-f347-4886-b7c2-0fd716cec4f5 --sql "DELETE FROM sessions"
```

If personal information got out, write down what, whose and when you learned of it. The regulator, the ICO, expects to hear of a serious leak within 72 hours, at `https://ico.org.uk`. Tell the people it touches too, in plain words.

## What runs out

| What | When | How to renew |
|---|---|---|
| Each TestFlight build | 90 days after it was sent | Send a new one |
| iPhone certificate and profile | A year after they were made | `docs/testflight.md` |
| Apple developer membership | Yearly | Apple Developer, Membership |
| `tastediary.app`, which the app uses for the account, and our emails come from | Yearly | Cloudflare, Domain Registration |
