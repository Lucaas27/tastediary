# Cleaning the list of places

`place-cleaner/` turns Overture's newest release into a clean list of one country's places to eat and drink. Every place gets one of three answers, always with a reason. [The design](superpowers/specs/2026-12-29-clean-places-design.md) says why it works this way, and [the decision](adr/2026-12-31-places-are-cleaned-with-three-answers.md) where we did something else.

| Answer | On the map | In the search |
|---|---|---|
| Shown | Yes | Yes |
| Search only | No | Yes, lower down |
| Removed | No | No |

Nothing here reaches a phone yet. `place-data/` still makes the files that phones get, as [Where place data comes from](place-data.md) explains.

## How to run it

It runs on Lucas's server (the VPS), never on his Mac. `scripts/on-vps.sh` sends the code there and starts it:

```sh
scripts/on-vps.sh npm --prefix place-cleaner run clean -- GB --websites place-cleaner/out/websites.json
```

| Option | Use it to |
|---|---|
| `--websites FILE` | Say what we know about each website: whether it works, and its menu. Without it, the websites are as Overture has them, and they count as neither working nor dead. |
| `--first` | Make a country's first clean list. Its answers don't wait for a second release, and nothing is compared with last month. It is needed when the memory has nothing of the country from before this release, also when you run the first one again. Otherwise it is refused. |
| `--accept` | Hand over a list that changed a lot, once you know why. |
| `--again-from STAGE` | Do a stage again, with all those after it. |
| `--only STAGE` | Do one stage alone. It needs the saved result of the stage before it, made with the same options, and says so if there is none. Dagster starts each stage like this. |
| `--rules today` | Use only the rules of `place-data/`, to compare with. Its list goes to `out/GB/today/`, and the memory stays as it was. |

If something is wrong, it says what, one problem on each line, and ends with the code 1.

## The six stages

| Stage | What it does |
|---|---|
| `collect` | Reads Overture: everything with a score of at least 0.5, and every place that we knew already, whatever its score. |
| `tidy` | Writes names, addresses, links and phone numbers in one way. [Drops what is broken](#what-tidy-drops). |
| `evidence` | Puts back the places that Overture left out. Then notes what the hygiene register, the website and last month say about each entry. |
| `join` | Makes one place of entries that are surely the same. Marks those that may be. |
| `decide` | Gives each place its answer and reason. Then looks at last month's answer, and at our corrections by hand. |
| `hand_over` | Checks the whole list. If it is safe, puts it in its place and saves the memory. |

- **A run that stopped goes on where it was.** Each stage saves its result in `out/GB/`. The next run uses it if nothing else changed: Overture's release, the code, the corrections, the register, the websites, the options and the memory. Otherwise it starts again from the beginning.
- **Only one run at a time** can work on a country. A second one stops at once and says so.
- **Running a finished month again** starts from what we knew before that month. So with the same options it gives the same list and the same memory. If a rule or correction changed, its list is compared with last month's, not with the first try.

### What tidy drops

- **From names and addresses:** characters that nobody can see, and everything after the first 500 characters.
- **Places** whose name then has nothing to see.
- **Links** that aren't ordinary web addresses, are longer than 300 characters, or have a password, a port or a bare number in place of a site. Also a few with unusual letters that would make Node crash.
- **From links:** the parts that only say where a click came from.
- **Phone numbers** that can't be real. We only use them to compare entries, and they aren't in the list.

## Dagster: seeing the stages

[Dagster](https://docs.dagster.io/) is a page that shows the stages, their counts and their history, and starts them. It runs on the VPS in a container of its own. It only starts our command, so everything also works without it.

**It has no login,** so it answers only inside the VPS. To open it from the Mac:

```sh
ssh -L 3070:127.0.0.1:3070 vps
```

Leave that open, and go to `http://localhost:3070` **in a browser profile that you use for nothing else.** While the connection is open, another page in the same browser could press Dagster's buttons without you seeing it. Close it when you are done: whoever can open the page can start runs. The login that comes later must cover this too.

- **Run a country:** Jobs, `clean_country`, Materialize, and choose `GB`.
- **The first list of a country, or one that changed a lot:** open the Launchpad instead, and set `first` or `accept` to `true` under `resources`, `options`, `config`. That counts for all stages of the run. A country's first month needs `first` again when you repeat it.
- **Go on after a failure:** open the run and choose "Re-execute from failure". If the code, the options or Overture's release changed since then, it says that a stage has no saved result. Start the whole run again then.
- **A list with problems** fails the check `is_safe` on `hand_over`, which lists them. Nothing that comes after it starts.
- **Websites:** it uses `out/websites.json` if that is there.
- **The schedule** `every_month`, on the 26th at 03:00 UTC, is written but switched off.
- One run at a time. The others wait.

### Setting it up, and updating it

First send the code with `on-vps.sh`, with its packages. Then, from the top of the repository:

```sh
scripts/on-vps.sh npm --prefix place-cleaner ci
COPYFILE_DISABLE=1 tar -c .nvmrc place-cleaner/vps place-cleaner/dagster/requirements.txt |
  ssh vps 'set -e; d=$(mktemp -d); trap "rm -rf $d" EXIT
    tar -x -C "$d"; sudo bash "$d/place-cleaner/vps/set-up.sh" --dagster'
```

Running it again changes nothing, unless its files changed. Then it first tests the new version, and only then makes the container again. It refuses while a run is going.

| To | Do this on the VPS |
|---|---|
| Stop it | `sudo docker stop places-dagster`. It stays off, also after a restart of the VPS. |
| Start it | `sudo docker start places-dagster` |
| Use a changed `definitions.py`, `start.sh` or `dagster.yaml` | Send the code with `on-vps.sh`, then `sudo docker restart places-dagster` |
| See why it doesn't start | `sudo docker logs places-dagster` |
| Remove only Dagster | `sudo docker rm --force places-dagster`. Its history stays in `/data/places/dagster`. |
| Remove everything | The command above with `--remove`. **It also deletes the memory and all lists.** |

After a restart of the VPS, Docker starts it again. A run that was cut off then counts as failed, so it can go on.

### What it may use

- **Files:** only `/data/places`, as the user `places`. No Docker controls and no extra rights.
- **Memory:** 3600 MiB for Dagster and 3072 MiB for `on-vps.sh`, so just under 7 GB together. `set-up.sh` stops if that wouldn't leave 1.5 GB for the other programs.
- **Processor:** 0.75 of a core each, so 1.5 of the two cores together. A full run of the UK then takes about 12 minutes in Dagster and 8 with the command. Dagster itself uses about 0.6 GB of its memory.
- **Its makers hear nothing** about how we use it: that is off in `dagster.yaml`.

### The code that it runs

For now it runs the working copy that `on-vps.sh` sends, in `/data/places/work`. So don't send other code while a run is busy: the next stage would find no saved result of the same code. Sending code without `dagster/`, such as from an older branch, takes the files away, and Dagster then can't start again.

Later, each full run starts with fresh code from `main`, in a folder of its own. Only `dagster_code` in `set-up.sh` has to change for that.

### Its packages

`requirements.in` says what we ask for. `requirements.txt` has the exact version and hash of every package, and only ready-made ones are installed, so none of them runs anything on the way in. Take versions that are at least two weeks old, because a bad one is mostly found by then. To make it again after changing `requirements.in`, with the date of two weeks ago:

```sh
uv pip compile requirements.in --universal --python-version 3.14 --generate-hashes --exclude-newer 2026-12-17 --only-binary :all: -o requirements.txt
```

The tests are in `dagster/test_definitions.py`. GitHub runs them.

## What it makes

Everything is in `place-cleaner/out/`, which git ignores:

| File | What |
|---|---|
| `GB/list.ndjson.gz` | The clean list, with one place on each line. Removed places aren't in it. |
| `GB/about.json` | When and from what it was made, and how many places got each answer and reason. |
| `GB/list.refused.ndjson.gz` | A list with problems, to look at. It never goes further. |
| `GB/today/` | The same files, made with `--rules today`. |
| `GB/collect.ndjson.gz` and so on | What each stage saved, with a small `.json` beside it. |
| `memory.db` | What we knew last time and the time before, for all countries. **Keep this one.** Everything else can be made again. |
| `websites.json` | What `place-data/` learned about websites. A run doesn't make it: it was put there by hand once. |
| `sample/` | [Random places to look up](#looking-up-random-places). |
| `register/2026-12/` | The hygiene register of that month, about 580 MB. A run that worked deletes the months before the last one. |

**Never commit anything from this folder.** It has places that may be someone's home.

In the list, `sure` goes from 0 to 1. Search only is always 0.4, and shown at least 0.5. `replaces` has the IDs of the other entries that became this place, with where they were.

## When it hands nothing over

The old list and the memory then stay as they were.

- More than 3% of the shown places are gone.
- More than 5% changed between shown and search only.
- More than 1% were joined for the first time.
- An ID in `replaces` is still a place, or is there twice. Or a place is there twice.
- There are fewer places than the country should have: 300,000 for the UK.
- A place is outside the country.
- [A well-known place](#checking-well-known-places) is missing.

`--first` and `--accept` skip only the first three. What we corrected by hand doesn't count as a change.

## From one month to the next

- **A worse answer waits.** A place gets one only when a later release of Overture says so too, for the same reason.
- **These don't wait:**
  - Overture or the place's own website says that it has closed for good.
  - It was joined to another place.
  - It may be someone's home, and is removed for that. A bakery that only gets a doubt does wait.
  - Overture left it out. That has its own count, below.
  - We corrected it by hand.
- **A better answer** counts at once.

**When Overture leaves a place out:**

- **Once:** the place stays as it was.
- **Twice:** a new entry of the same place replaces it. Without one, it is search only.
- **Six times,** with no working website and not in the register: removed.
- A place that Overture moves out of food and drink, or out of the country, counts as left out too.
- A removed place that Overture no longer has is forgotten after 12 releases.

**The hygiene register:**

- **A place is lost from it only when the very entry that it matched is gone,** and its own council was read. When only the name or address is written in another way, nothing is lost. When the entry is still there without its address, it counts as a home.
- **A register that can't be read takes nothing away.** The run goes on without it and says so, and what it said last time still counts. A worse answer that needs the register goes on waiting. The same is true for one council whose file is missing.
- When a council is no longer listed, for example after a merger, the run says so, and its places don't count as gone.
- A place that was matched to a home stays one until the register has it with an address.

**What the memory keeps of each place:**

- The place as Overture had it last, and the first and last release that had it.
- The answer that the rules gave, its reason, and a worse answer that still waits.
- How often in a row Overture left it out.
- What the register said last, its council, and which entry it was. Never which entry, when that is a home.
- The entries that it replaces. A new entry goes on with what we knew of those.

There is nothing about people who use the app. An older release than the memory has is refused.

## Websites

As in `place-data/`, a website is in the list only if somebody opened it and it isn't dead. The `evidence` line says how many were left out because nobody has opened them yet. The menus of chains in `chain-menus.ts` aren't in the list: the publisher adds those.

## How to correct a place by hand

Add its ID to `place-cleaner/corrections.json`:

```json
{
  "00000000-0000-4000-8000-000000000000": {
    "answer": "removed",
    "why": "Its owner asked us to take it away"
  }
}
```

- `answer` is `shown`, `search` or `removed`. You can also give a `name`, a `website` or a `menu`. `null` takes a link away.
- `why` is always needed. **The file is public, so never write who asked.**
- A correction wins over every rule. Take it out, and the rules decide again.
- If the entry became part of another place, the correction counts for that place. So `removed` takes that place away too. Only what we say of that place by its own ID goes before it.
- A `name` has at most 500 characters. A link must be an ordinary web address in plain letters, and `website` can't be a page on Instagram or Facebook.
- A correction can't change the address, position, kind or food, and can't add a place that Overture never had.
- An unknown field, a wrong value or an ID that is there twice stops the run.
- The memory keeps what the rules said, not the correction. So nothing of it is left once you take it out.
- If the run says that a correction changed nothing, that ID is no place now. Look for a slip of the pen. It also says so for a removed place that Overture left out, and then nothing is wrong.

## Checking well-known places

`test/well-known.json` has 200 places from all over the UK that must never go missing, such as famous restaurants and pubs. If one is neither in the list nor joined to another place, nothing is handed over, and the run names it. This also counts with `--first`, `--accept` and `--rules today`. Being search only is enough to pass.

If a run stops for this, look the place up:

- **It has closed:** swap it for another well-known place in the same part of the country, in `well-known.json`.
- **It is open, and one of our rules removed it:** mend the rule, or correct the place by hand.
- **It is open, and Overture no longer has it as a place to eat:** see whether Overture gave it a new ID, and use that one. Otherwise swap it.

## Looking up random places

This takes random places from the last run, to check by hand whether the rules are right:

```sh
scripts/on-vps.sh npm --prefix place-cleaner run sample -- removed
```

| Word | Takes places from |
|---|---|
| `baseline` | Today's list, before our rules: 200 of each third of the scores |
| `removed` | What our own rules removed. So not what Overture calls closed, what was joined, or what we corrected by hand |
| `shown` | What is on the map |

`--count` changes the 200. Each run takes other places and says its seed. Give that number to `--seed` to get the same ones again. `--from` reads another file. The places go to `out/sample/`.

**Never commit anything from there, and never write down the seed in public.** Some of the places may be someone's home, and with the seed anybody could draw the same ones.

## The UK in December 2026

Measured on 31 December 2026 with Overture's release of 16 December, as a first list.

| | Today's rules | All rules |
|---|---|---|
| Entries in Overture | 408,306 | 408,306 |
| Shown | 391,406 | 319,060 |
| Search only | 0 | 68,190 |
| Removed | 16,900 | 21,056 |
| In the list | 391,406 | 387,250 |

Today's rules give exactly the same 391,406 places as the code of `place-data/`, with the same names, addresses, foods, websites and Instagram pages. The only difference is 2,803 menus of chains, which the publisher adds.

With all rules, each place got its answer for one of these reasons. The first that fits counts.

| Answer | Reason | Places | What it means |
|---|---|---|---|
| Shown | `fine` | 173,377 | Nothing speaks against it |
| Shown | `good-evidence` | 145,683 | The hygiene register has it, with an address. Later also: its website works and names it |
| Search only | `one-weak-source` | 29,436 | Only one source has it, and [little else speaks for it](#one-weak-source) |
| Search only | `maybe-closed` | 26,945 | [Something says that it may have closed](#maybe-closed), but nothing proves it |
| Search only | `maybe-double` | 2,666 | The same name close by, without proof that it is the same place. Or it shares a phone number or web page with a surer place beside it that is in the register |
| Search only | `maybe-not-food` | 2,354 | A company's name, a word such as "wholesale", or a delivery service whose name doesn't say what it cooks. No match in the register and no menu |
| Search only | `replaced-at-door` | 2,038 | The register has one other business at its door, and Overture has that one too, not closed for good. Its own website is dead, and its score is below 0.8 |
| Search only | `closed-for-now` | 34 | Overture says that it is closed for a while |
| Removed | `overture-closed` | 13,414 | Overture says that it has closed for good |
| Removed | `double` | 2,808 | Became part of another entry |
| Removed | `not-food` | 1,643 | Its name or category says something else, such as a parcel shop, and nothing speaks for food |
| Removed or search only | `maybe-home` | 7,908 | [May be someone's home](#maybe-home): 3,191 removed and 4,717 search only |

These reasons had no places yet:

- `left-register` and `gone-from-overture` need more than one month.
- `low-score` is for places we knew whose score fell.
- `website-closed` needs a check of websites that looks for it.
- `by-hand` is for corrections, and there are none.

### One weak source

One of these two is true:

- Its score is below 0.6, and it has no website, no social page and no match in the register.
- Its score is exactly 0.77. Overture gives that to everything that only Foursquare has, open or closed, so it says nothing. The place also has a phone number and a number and street, but the register doesn't have it. Those are mostly old entries. A website under its own name saves it.

### Maybe closed

One of these is true:

- The register has another business at its door, but its website isn't dead or its score is high. A website under its own name saves it, unless that website is dead.
- The register no longer has it, but its website works.
- Its website is dead, the register doesn't have it, and its score is below 0.6. Below 0.8 is enough if only one source has it and we know its number and street.

### Maybe home

A pin could show where somebody lives. So this is the one reason that removes places without proof.

- **Removed:** the register has it without an address, which is how it hides a home. Or it makes cakes to order, or its name says that it cooks at home, and nothing says that it is a shop.
- **Search only:** a bakery that the register doesn't have, with no website or a dead one. We looked up 50 of these, and 12 were ordinary shops, so this alone is no sign of a home.
- **Also search only:** 45 places that match a home by name alone, while the register calls them a restaurant, café or pub. They have a street address and a score of at least 0.8.
- A branch of a chain is never taken for a home.

### Time and memory

The whole run took 480 seconds, so 8 minutes, and at most 1.8 GB of memory.

| Stage | Seconds |
|---|---|
| Reading the register, before the first stage | About 30, once it is downloaded |
| `collect` | 93 |
| `tidy` | 37 |
| `evidence` | 155 |
| `join` | 65 |
| `decide` | 46 |
| `hand_over` | 18 |

`memory.db` is about 340 MB after the first release, and about 675 MB once it holds two.

## How good it is

**Not every target is met.** Lucas knew that when he [said yes to the rules](adr/2026-12-31-places-are-cleaned-with-three-answers.md) for the first cleaned list.

**Before any cleaning,** we looked up 600 places from today's list. About 1 in 10 had closed, and about 1 in 30 wasn't a place to eat. The rules were made with half of them. The other half was kept apart, to judge the rules.

**At the end,** we looked up 400 new places: 200 that our own rules removed, and 200 shown ones. They were mixed, and whoever looked them up didn't know which was which. For 96 of the 400, nobody could tell.

| What we counted | Target | Found | Met |
|---|---|---|---|
| Closed places in the judging half that are off the map | At least half | 17 of 32 | Yes |
| Shown places listed twice | At most 2 of 200 | 2 | Yes |
| Removed places that are real and open | At most 4 of 200 | 20 | **No**, because of possible homes |
| Shown places that aren't food | At most 2 of 200 | 9 | **No** |
| OpenStreetMap's places on our map, compared with today | At most 2 points fewer | Haggerston 2.3 fewer, Shrewsbury 1.3 fewer, Hawes the same | **No**, in Haggerston |

- **Removed but open** was counted again, on 200 new places, after the rules became gentler on 31 December 2026: another business at the door, and a delivery service with an unclear name, now lead to search only. What is shown stayed exactly the same, so the other rows still hold.

| Why it was removed | Looked up | Really open |
|---|---|---|
| Not food | 82 | 1 |
| A possible home | 118 | 19, of which 15 are vans, stalls or mobile caterers |

So a doubt hardly ever removes an open place any more. What is left is the price of never showing where somebody lives. Before the change it was 18 of 200, but of 7,676 places instead of 4,834.

- **Shown but closed:** 16 of 200. There was no target for this.
- **In the search,** hardly anything is lost: Haggerston has 0.1 points fewer of OpenStreetMap's places than today, and the other two have the same.
- **Well-known places:** 199 of the 200 are shown, and 1 is search only. It is a bakery.

**What to keep in mind:**

- AI agents looked the places up, with the places' own pages and ordinary web pages. Nobody visited or rang them.
- The judging half was used twice: after the first round of mending the rules, and again at the end.
- The list of the 600 places isn't in the repository. We would have to leave out the homes, and the gaps would give them away.
