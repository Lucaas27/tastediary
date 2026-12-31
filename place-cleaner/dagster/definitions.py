"""The six stages of place-cleaner in Dagster, for each country.

Each one starts our own command and shows the counts that it wrote. Dagster decides nothing about places: all
the rules are in ../src. docs/place-cleaner.md explains how to open it.
"""

import json
import os
import subprocess
from collections.abc import Iterator
from pathlib import Path

import dagster as dg

CODE = Path(__file__).resolve().parents[1]
OUT = CODE / "out"
# What we know about websites. Each stage must get the same options, or it doesn't take the result before it.
WEBSITES = OUT / "websites.json"
# on-vps.sh leaves the commit of the code beside it.
COMMIT = CODE.parents[1] / "commit"

# As in src/countries.ts and src/clean.ts. A test compares them.
countries = dg.StaticPartitionsDefinition(["GB"])
STAGES = {
    "collect": "Reads Overture's newest release.",
    "tidy": "Writes names, addresses, links and phone numbers in one way.",
    "evidence": "Notes what the hygiene register, the website and last month say.",
    "join": "Makes one place of entries that are surely the same.",
    "decide": "Gives each place its answer and reason.",
    "hand_over": "Checks the whole list. If it is safe, puts it in its place and saves the memory.",
}
REFUSED = "Nothing was handed over:"


class Options(dg.ConfigurableResource):
    """The same for all stages of a run, so they are set once: Launchpad, `resources`, `options`."""

    first: bool = False  # Make a country's first clean list.
    accept: bool = False  # Hand over a list that changed a lot, once you know why.


def command(country: str, stage: str, options: Options) -> list[str]:
    """What `npm run clean -- COUNTRY --only STAGE` starts, without npm between us and it."""
    return [
        *["node", "src/clean.ts", country, "--only", stage],
        *(["--websites", str(WEBSITES)] if WEBSITES.exists() else []),
        *(["--first"] if options.first else []),
        *(["--accept"] if options.accept else []),
    ]


def run(context: dg.AssetExecutionContext, words: list[str]) -> tuple[int, list[str]]:
    """Runs it to its end, and passes on each line at once. If the run is stopped, so is the command."""
    commit = COMMIT.read_text().strip() if COMMIT.exists() else "unknown"
    lines: list[str] = []
    process = subprocess.Popen(
        words,
        cwd=CODE,
        env={**os.environ, "PLACES_COMMIT": commit},
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    try:
        assert process.stdout
        for line in process.stdout:
            lines.append(line.rstrip("\n"))
            context.log.info(lines[-1])
        return process.wait(), lines
    finally:
        # A stage that was cut off leaves nothing that counts, so it needs no time to end well.
        if process.poll() is None:
            process.kill()
            process.wait()


def refused(lines: list[str]) -> list[str]:
    """The problems of a list that wasn't handed over, one on each line."""
    if REFUSED not in lines:
        return []
    after = lines[lines.index(REFUSED) + 1 :]
    return [line.removeprefix("- ") for line in after if line.startswith("- ")]


def counts(country: str, stage: str, lines: list[str]) -> dict[str, object]:
    """What the page shows of a stage. Numbers by themselves, so that Dagster draws them from month to month."""
    saved = json.loads((OUT / country / f"{stage}.json").read_text())
    said = [line.removeprefix(f"{stage}: ") for line in lines if line.startswith(f"{stage}: ")]
    shown: dict[str, object] = {
        "dagster/partition_row_count": saved["rows"],
        "seconds": saved["seconds"],
        "said": "\n".join(said),
        # For `decide`: how many places got each answer and each reason.
        **saved.get("counts", {}),
    }
    if stage == "hand_over":
        about = json.loads((OUT / country / "about.json").read_text())
        shown |= {key: about[key] for key in ("release", "made", "commit", "joined")}
    return shown


def dataset(stage: str, before: str | None) -> dg.AssetsDefinition:
    is_last = stage == "hand_over"
    check = dg.AssetCheckSpec(
        "is_safe",
        asset=stage,
        blocking=True,
        description="Fails when the command finds a problem in the list. The old list and the memory then stay.",
    )

    @dg.asset(
        name=stage,
        description=STAGES[stage],
        deps=[before] if before else [],
        partitions_def=countries,
        check_specs=[check] if is_last else [],
        group_name="places",
    )
    def start(context: dg.AssetExecutionContext, options: Options) -> Iterator[object]:
        country = context.partition_key
        code, lines = run(context, command(country, stage, options))
        problems = refused(lines) if is_last and code != 0 else []
        if problems:
            shown = {"problems": dg.MetadataValue.md("\n".join(f"- {one}" for one in problems))}
            yield dg.AssetCheckResult(check_name="is_safe", passed=False, metadata=shown)
        if code != 0:
            # Below 0 it was killed, which is what happens when it needs too much memory.
            raise dg.Failure(f"The command ended with {code}:\n" + "\n".join(lines[-20:]))
        yield dg.MaterializeResult(
            metadata=counts(country, stage, lines),
            check_results=[dg.AssetCheckResult(check_name="is_safe", passed=True)] if is_last else [],
        )

    return start


stages = [dataset(stage, before) for stage, before in zip(STAGES, [None, *STAGES], strict=False)]

clean_country = dg.define_asset_job("clean_country", selection=stages)


# Off until the clean lists go somewhere by themselves. Overture's releases are out by the 26th.
@dg.schedule(
    job=clean_country,
    cron_schedule="0 3 26 * *",
    execution_timezone="UTC",
    default_status=dg.DefaultScheduleStatus.STOPPED,
)
def every_month() -> list[dg.RunRequest]:
    return [dg.RunRequest(partition_key=country) for country in countries.get_partition_keys()]


defs = dg.Definitions(
    assets=stages,
    jobs=[clean_country],
    schedules=[every_month],
    resources={"options": Options()},
    # One stage after another in one process: they never run side by side, and memory is scarce.
    executor=dg.in_process_executor,
)
