"""Marks the runs that were cut off with their container as failed. Only start.sh may use it, before anything runs."""

import dagster as dg

CUT_OFF = [
    dg.DagsterRunStatus.STARTING,
    dg.DagsterRunStatus.STARTED,
    dg.DagsterRunStatus.CANCELING,
]


def main(instance: dg.DagsterInstance) -> None:
    for run in instance.get_runs(dg.RunsFilter(statuses=CUT_OFF)):
        instance.report_run_failed(run, "Its container stopped. Go on from the stage that failed.")


if __name__ == "__main__":
    with dg.DagsterInstance.get() as instance:
        main(instance)
