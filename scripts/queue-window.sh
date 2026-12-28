#!/usr/bin/env bash
# Opens a Terminal window that shows the queue for heavy work, and closes when the queue is empty.
# one-at-a-time.sh starts this with each job. There is only ever one window, and none for a job that
# is over within a few seconds. QUEUE_WINDOW=no leaves it out.
set -euo pipefail

[ "$(uname)" = Darwin ] && [ "${QUEUE_WINDOW:-}" != no ] || exit 0
here="$(cd "$(dirname "$0")" && pwd)"
kept="$HOME/Library/Caches/tastediary-queue"
mkdir -p "$kept"

# Jobs that start together would each open one, so only the first of them goes on.
if [ "${1:-}" != --alone ]; then
  exec lockf -s -t 0 -k "$kept/opening.lock" "$here/$(basename "$0")" --alone
fi

sleep "${QUEUE_WINDOW_AFTER:-5}"
# The window holds this lock for as long as it is open.
lockf -s -t 0 -k "$kept/window.lock" true || exit 0
"$here/queue.sh" --any || exit 0

# A copy, because the worktree it came from can be deleted. `mv` leaves a copy that still runs alone.
cp "$here/queue.sh" "$kept/queue.sh.new"
mv "$kept/queue.sh.new" "$kept/queue.sh"

# A Terminal profile: the one in use, with a command, a size, and a window that closes at the end.
profile="$kept/TasteDiary queue.terminal"
settings="$HOME/Library/Preferences/com.apple.Terminal.plist"
used="$(defaults read com.apple.Terminal "Default Window Settings" 2> /dev/null || echo Basic)"
plutil -extract "Window Settings.$used" xml1 -o "$profile" "$settings" 2> /dev/null ||
  plutil -create xml1 "$profile"
while IFS='|' read -r key type value; do
  plutil -replace "$key" "-$type" "$value" "$profile"
done << END
name|string|TasteDiary queue
type|string|Window Settings
ProfileCurrentVersion|float|2.09
CommandString|string|exec /usr/bin/lockf -s -t 0 -k "$kept/window.lock" "$kept/queue.sh" --until-empty
RunCommandAsShell|bool|NO
shellExitAction|integer|0
warnOnShellCloseAction|integer|0
columnCount|integer|108
rowCount|integer|12
END
# In the background, so that it never takes the keyboard from what someone is typing.
open -g "$profile"
# Until the window has its lock.
sleep 3
