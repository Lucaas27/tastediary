"""Run with `python -m unittest --buffer` in this folder. Made-up numbers only, and it never starts the real command."""

import json
import os
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import dagster as dg

import definitions
import runs
from definitions import CODE, STAGES, Options, countries, every_month, stages

IS_SAFE = dg.AssetCheckKey(dg.AssetKey("hand_over"), "is_safe")
PROBLEMS = "Only 24 places. Expected at least 1000."


@dg.asset(deps=["hand_over"], partitions_def=countries)
def after() -> None:
    """Something that would use the list, such as part 4's copy to the inbox."""


class Definitions(unittest.TestCase):
    def test_load(self) -> None:
        dg.Definitions.validate_loadable(definitions.defs)

    def test_the_stages_are_those_of_the_command_in_its_order(self) -> None:
        source = (CODE / "src/clean.ts").read_text()
        listed = re.search(r"export const stages = \[(.*?)\]", source, re.DOTALL)
        assert listed
        self.assertEqual(re.findall(r'"(\w+)"', listed[1]), list(STAGES))
        self.assertEqual([one.key.to_user_string() for one in stages], list(STAGES))
        before = [[key.to_user_string() for key in one.dependency_keys] for one in stages]
        self.assertEqual(before, [[], *([name] for name in list(STAGES)[:-1])])

    def test_the_countries_are_those_of_the_command(self) -> None:
        source = (CODE / "src/countries.ts").read_text()
        self.assertEqual(re.findall(r'^    code: "(\w+)"', source, re.MULTILINE), countries.get_partition_keys())

    def test_the_words_of_a_refusal_are_those_of_the_command(self) -> None:
        source = (CODE / "src/clean.ts").read_text()
        self.assertIn(f"new Error(`{definitions.REFUSED}\\n- ${{", source)

    def test_the_schedule_is_off_and_has_a_run_for_each_country(self) -> None:
        self.assertEqual(every_month.default_status, dg.DefaultScheduleStatus.STOPPED)
        self.assertEqual([one.partition_key for one in every_month()], countries.get_partition_keys())

    def test_the_options_reach_the_command(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            websites = Path(folder) / "websites.json"
            with patch.object(definitions, "WEBSITES", websites):
                start = ["node", "src/clean.ts", "GB", "--only", "join"]
                self.assertEqual(definitions.command("GB", "join", Options()), start)
                websites.write_text("{}")
                self.assertEqual(
                    definitions.command("GB", "join", Options(first=True, accept=True)),
                    [*start, "--websites", str(websites), "--first", "--accept"],
                )


class Runs(unittest.TestCase):
    """Whole runs, with a small program in the place of the command."""

    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.out = Path(folder.name)
        (self.out / "GB").mkdir()
        for stage in STAGES:
            saved = {"key": "k", "rows": 3, "seconds": 1.5, "id": "i"}
            if stage == "decide":
                saved["counts"] = {"shown": 2, "removed": 1, "fine": 2, "double": 1}
            (self.out / "GB" / f"{stage}.json").write_text(json.dumps(saved))
        about = {"release": "2026-12-16.0", "made": "2026-12-26", "commit": "abc1234", "joined": 1}
        (self.out / "GB" / "about.json").write_text(json.dumps(about))

    def materialize(self, failing: str = "", says: str = "") -> dg.ExecuteInProcessResult:
        def command(_country: str, stage: str, _options: Options) -> list[str]:
            end = f"print({says!r}); sys.exit(1)" if stage == failing else f"print('{stage}: 3 places')"
            return [sys.executable, "-c", f"import sys; {end}"]

        with patch.object(definitions, "command", command), patch.object(definitions, "OUT", self.out):
            return dg.materialize(
                [*stages, after],
                partition_key="GB",
                resources={"options": Options()},
                raise_on_error=False,
            )

    def made(self, result: dg.ExecuteInProcessResult) -> list[str]:
        return [event.asset_key.to_user_string() for event in result.get_asset_materialization_events()]

    def test_a_good_run_shows_its_counts(self) -> None:
        result = self.materialize()
        self.assertTrue(result.success)
        self.assertEqual(self.made(result), [*STAGES, "after"])
        self.assertEqual([one.passed for one in result.get_asset_check_evaluations()], [True])
        shown = {
            event.asset_key.to_user_string(): {
                key: value.value for key, value in event.step_materialization_data.materialization.metadata.items()
            }
            for event in result.get_asset_materialization_events()
        }
        expected = {"dagster/partition_row_count": 3, "seconds": 1.5, "said": "3 places"}
        self.assertEqual(shown["join"] | expected, shown["join"])
        self.assertEqual(shown["decide"]["double"], 1)
        self.assertEqual(shown["hand_over"]["commit"], "abc1234")

    def test_a_list_with_problems_fails_the_check_and_stops_what_is_next(self) -> None:
        result = self.materialize("hand_over", f"Nothing was handed over:\n- {PROBLEMS}\n3 s, and more")
        self.assertFalse(result.success)
        self.assertEqual(self.made(result), list(STAGES)[:-1])
        [check] = result.get_asset_check_evaluations()
        self.assertEqual((check.asset_check_key, check.passed, check.blocking), (IS_SAFE, False, True))
        self.assertEqual(check.metadata["problems"].value, f"- {PROBLEMS}")

    def test_a_stage_that_fails_stops_those_after_it(self) -> None:
        result = self.materialize("evidence", "Another run is busy")
        self.assertFalse(result.success)
        self.assertEqual(self.made(result), ["collect", "tidy"])
        self.assertEqual(result.get_asset_check_evaluations(), [])

    def test_a_run_that_is_stopped_stops_its_command(self) -> None:
        context = Mock()
        context.log.info.side_effect = KeyboardInterrupt
        started = []
        popen = definitions.subprocess.Popen

        def start(*words: object, **options: object) -> object:
            started.append(popen(*words, **options))
            return started[0]

        endless = "import time; print('started', flush=True); time.sleep(600)"
        with patch.object(definitions.subprocess, "Popen", start), self.assertRaises(KeyboardInterrupt):
            definitions.run(context, [sys.executable, "-c", endless])
        self.assertIsNotNone(started[0].returncode)
        started[0].stdout.close()


class Settings(unittest.TestCase):
    def test_dagster_takes_them(self) -> None:
        with tempfile.TemporaryDirectory() as home, patch.dict(os.environ, {"DAGSTER_HOME": home}):
            shutil.copy(Path(__file__).with_name("dagster.yaml"), home)
            with dg.DagsterInstance.get() as instance:
                self.assertFalse(instance.telemetry_enabled)
                self.assertFalse(instance.nux_enabled)
                queue = instance.get_concurrency_config().run_queue_config
                assert queue
                self.assertEqual(queue.max_concurrent_runs, 1)

    def test_a_run_that_was_cut_off_counts_as_failed(self) -> None:
        with dg.DagsterInstance.ephemeral() as instance:
            job = definitions.defs.resolve_job_def("clean_country")
            started = instance.create_run_for_job(job, status=dg.DagsterRunStatus.STARTED)
            done = instance.create_run_for_job(job, status=dg.DagsterRunStatus.SUCCESS)
            self.assertEqual([run.run_id for run in runs.going(instance)], [started.run_id])
            runs.cut_off(instance)
            self.assertEqual(runs.going(instance), [])
            statuses = [instance.get_run_by_id(run.run_id).status for run in (started, done)]
            self.assertEqual(statuses, [dg.DagsterRunStatus.FAILURE, dg.DagsterRunStatus.SUCCESS])


if __name__ == "__main__":
    unittest.main()
