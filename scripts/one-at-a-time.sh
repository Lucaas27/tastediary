#!/usr/bin/env bash
# Runs a command once nothing else heavy runs on this Mac: one-at-a-time.sh COMMAND...
# Every worktree waits for the same lock, which is let go when the command ends. Never use it inside itself.
exec lockf -k "$HOME/Library/Caches/tastediary-heavy.lock" "$@"
