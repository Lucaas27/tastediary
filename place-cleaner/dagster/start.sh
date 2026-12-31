#!/usr/bin/env bash
# What Dagster's container runs: the page, and the daemon that starts waiting runs and the schedule.
# If one of them stops, so does the container, and Docker starts it again. set-up.sh sets DAGSTER_HOME,
# and puts Dagster's programs in the PATH.
set -euo pipefail
cd "$(dirname "$0")"

mkdir -p "$DAGSTER_HOME"
cp dagster.yaml "$DAGSTER_HOME/dagster.yaml"

# Nothing runs yet, so a run that says so was cut off. Marked as failed it can go on, and holds up no other.
python runs.py cut-off

# 0.0.0.0 is only inside the container. Docker passes on nothing but the VPS's own 127.0.0.1.
dagster-webserver --host 0.0.0.0 --port 3070 --python-file definitions.py &
dagster-daemon run --python-file definitions.py &
trap 'kill $(jobs -p) 2> /dev/null || true; wait' EXIT
trap 'exit 0' TERM INT
wait -n
echo "The page or the daemon stopped" >&2
exit 1
