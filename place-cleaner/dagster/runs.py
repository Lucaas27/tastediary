"""Two small things about Dagster's runs, for start.sh and set-up.sh.

`runs.py busy` prints "busy" if one is going now. `runs.py cut-off` marks those that were cut off with their
container as failed: only for start.sh, before anything runs.
"""

import sys

import dagster as dg

GOING = [
    dg.DagsterRunStatus.STARTING,
    dg.DagsterRunStatus.STARTED,
    dg.DagsterRunStatus.CANCELING,
]


def going(instance: dg.DagsterInstance) -> list[dg.DagsterRun]:
    return list(instance.get_runs(dg.RunsFilter(statuses=GOING)))


def cut_off(instance: dg.DagsterInstance) -> None:
    for run in going(instance):
        instance.report_run_failed(run, "Its container stopped. Go on from the stage that failed.")


if __name__ == "__main__":
    with dg.DagsterInstance.get() as dagster:
        if sys.argv[1:] == ["cut-off"]:
            cut_off(dagster)
        elif sys.argv[1:] == ["busy"]:
            print("busy" if going(dagster) else "free")
        else:
            sys.exit("usage: runs.py busy | cut-off")
