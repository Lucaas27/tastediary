# Cleaning the list of places

`place-cleaner/` turns Overture's newest release into a clean list of one country's places to eat and drink. Every place gets one of three answers, always with a reason. [The design](superpowers/specs/2026-12-29-clean-places-design.md) says why it works this way.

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
| `tidy` | Writes names, addresses, links and phone numbers in one way. |
| `evidence` | Puts back the places that Overture left out. Then notes what the hygiene register, the website and last month say about each entry. |
| `join` | Makes one place of entries that are surely the same. Marks those that may be. |
| `decide` | Gives each place its answer and reason. Then looks at last month's answer, and at our corrections by hand. |
| `hand_over` | Checks the whole list. If it is safe, puts it in its place and saves the memory. |

- **A run that stopped goes on where it was.** Each stage saves its result in `out/GB/`. The next run uses it if nothing else changed: Overture's release, the code, the corrections, the register, the websites, the options and the memory. Otherwise it starts again from the beginning.
- **Only one run at a time** can work on a country. A second one stops at once and says so.
- **Running a finished month again** starts from what we knew before that month. So with the same options it gives the same list and the same memory. If a rule or correction changed, its list is compared with last month's, not with the first try.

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
| `memory.db` | What we knew last time and the time before, for all countries. **Keep this one.** Everything else can be made again. |
| `register/2026-12/` | The hygiene register of that month, about 580 MB. A run that worked deletes the months before the last one. |

In the list, `sure` goes from 0 to 1. Search only is always 0.4, and shown at least 0.5. `replaces` has the IDs of the other entries that became this place, with where they were.

## When it hands nothing over

The old list and the memory then stay as they were.

- More than 3% of the shown places are gone.
- More than 5% changed between shown and search only.
- More than 1% were joined for the first time.
- An ID in `replaces` is still a place, or is there twice. Or a place is there twice.
- There are fewer places than the country should have: 300,000 for the UK.
- A place is outside the country.

`--first` and `--accept` skip only the first three. What we corrected by hand doesn't count as a change.

## From one month to the next

- **A worse answer waits.** A place gets one only when two of Overture's releases say so for the same reason. It goes at once if Overture or its own website says that it has closed for good.
- **Left out by Overture once:** the place stays as it was.
- **Left out twice:** a new entry of the same place replaces it. Without one, it is search only.
- **Left out six times,** with no working website and not in the register: removed.
- A place that Overture moves out of food and drink counts as left out too.
- A removed place that Overture no longer has is forgotten after 12 releases.
- A new entry goes on with what we knew of the place that it replaces, such as that it was in the register.
- **An older release** than the memory has is refused.
- **When the register can't be read,** the run goes on without it and says so. Then nothing counts as gone from the register. The same is true for one council whose file is missing. When a council is no longer listed, for example after a merger, the run says so, and its places don't count as gone.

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
- If the run says that a correction changed nothing, that ID is no place now. Look for a slip of the pen. It also says so for a removed place that Overture left out, and then nothing is wrong.

## The UK in December 2026

Measured on 31 December 2026 with Overture's release of 16 December. **These are the numbers before anybody checked the rules by hand,** so expect them to change.

| | Today's rules | All rules |
|---|---|---|
| Entries in Overture | 408,306 | 408,306 |
| Shown | 391,406 | 349,741 |
| Search only | 0 | 13,304 |
| Removed | 16,900 | 45,261 |
| Time | 2.6 minutes | 4.8 minutes |
| Most memory | 2.8 GB | 2.8 GB |

Today's rules give exactly the same 391,406 places as the code of `place-data/`, with the same names, addresses, foods, websites and Instagram pages. The only difference is 2,803 menus of chains, which the publisher adds.

With all rules, each place got its answer for one of these reasons:

| Answer | Reason | Places | What it means |
|---|---|---|---|
| Shown | `fine` | 212,724 | Nothing speaks against it |
| Shown | `good-evidence` | 137,017 | In the hygiene register with an address, or its website names it |
| Search only | `one-weak-source` | 7,809 | A low score, one source, and no website, social page or register |
| Search only | `maybe-closed` | 4,352 | Its website is dead and its score low, or another business may have its door |
| Search only | `maybe-double` | 610 | The same name close by, but nothing that proves it is the same place |
| Search only | `maybe-not-food` | 500 | A company's name or a name for something else, and nothing that speaks for food |
| Search only | `closed-for-now` | 33 | Overture says that it is closed for a while |
| Removed | `replaced-at-door` | 18,077 | The register has another business at its door, and so does Overture |
| Removed | `overture-closed` | 13,414 | Overture says that it has closed for good |
| Removed | `maybe-home` | 8,538 | May be someone baking or cooking at home |
| Removed | `double` | 2,808 | Became part of another entry |
| Removed | `not-food` | 2,424 | Something else, such as a parcel shop |

These reasons had no places yet:

- `left-register` and `gone-from-overture` need more than one month.
- `low-score` is for places we knew whose score fell.
- `website-closed` needs a check of websites that looks for it.
- `by-hand` is for corrections, and there are none.

How long each stage took:

| Stage | Seconds |
|---|---|
| Reading the register, before the first stage | About 30, once it is downloaded |
| `collect` | 49 |
| `tidy` | 25 |
| `evidence` | 95 |
| `join` | 37 |
| `decide` | 26 |
| `hand_over` | 11 |
| Saving the memory (337 MB) | About 15 |
