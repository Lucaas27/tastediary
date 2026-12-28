#!/usr/bin/env bash
# Runs a command once nothing else heavy runs on this Mac: one-at-a-time.sh COMMAND...
# Every worktree waits for the same lock, which is let go when the command ends. Never use it inside itself.
# Meanwhile a window shows the queue. It is started apart, so that the command neither waits for it nor fails with it.
("$(dirname "$0")/queue-window.sh" < /dev/null > /dev/null 2>&1 &)
exec lockf -k "$HOME/Library/Caches/tastediary-heavy.lock" "$@"
