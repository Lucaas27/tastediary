#!/usr/bin/env bash
# Shows this Mac's queue for heavy work: what runs, what waits, for which Claude session
# and branch, and for how long.
#   queue.sh          Shows it once.
#   queue.sh --watch  Shows it again every two seconds, until Ctrl-C.
#   queue.sh --until-empty  The same, until nothing has run or waited for ten seconds.
#   queue.sh --any    Shows nothing. Succeeds if something runs or waits.
# It only looks. Every job in the queue is a `lockf` that one-at-a-time.sh started, and the one that
# got its turn has the command under it. Which of the others goes next is up to the Mac.
set -euo pipefail

lock="$HOME/Library/Caches/tastediary-heavy.lock"

# Turns what `ps` says, such as 1-02:03:04 or 03:17, into whole minutes.
minutes() {
  awk -F'[-:]' '{ print (NF > 3 ? $(NF-3) * 1440 : 0) + (NF > 2 ? $(NF-2) * 60 : 0) + $(NF-1) }' <<< "$1"
}

name_of() {
  case "$1" in
    *test:main-path*) echo "Main path" ;;
    *test:upgrade*) echo "Update test" ;;
    *"run ios"* | *run:ios*) echo "iPhone build" ;;
    *"run check"*) echo "Full checks" ;;
    *) echo "$1" ;;
  esac
}

# Colours, only where someone is looking.
if [ -t 1 ]; then
  bold=$'\033[1m' dim=$'\033[2m' green=$'\033[32m' yellow=$'\033[33m' plain=$'\033[0m'
else
  bold="" dim="" green="" yellow="" plain=""
fi
bar="${dim}│${plain}"

# A cell of the table: cell WIDTH COLOUR TEXT. What doesn't fit ends in "…".
cell() {
  local text="$3"
  if [ "${#text}" -gt "$1" ]; then
    printf ' %s%s…%s %s' "$2" "${text:0:$(($1 - 1))}" "$plain" "$bar"
  else
    printf ' %s%s%s%*s %s' "$2" "$text" "$plain" $(($1 - ${#text})) "" "$bar"
  fi
}

# One line of the table: row COLOUR MARK STATUS JOB SESSION BRANCH FOR
row() {
  # Only the status has a colour of its own. The headers are bold throughout.
  local text=""
  [ "$1" != "$bold" ] || text="$bold"
  printf '%s %s%s %-7s%s %s' "$bar" "$1" "$2" "$3" "$plain" "$bar"
  cell 12 "$text" "$4"
  cell "$session_width" "$text" "$5"
  [ "$branch_width" = 0 ] || cell "$branch_width" "$dim" "$6"
  cell 7 "$text" "$7"
  echo
}

# A border: line LEFT MIDDLE RIGHT
line() {
  local width between=""
  printf '%s%s' "$dim" "$1"
  for width in 9 12 "$session_width" "$branch_width" 7; do
    [ "$width" = 0 ] && continue
    printf '%s' "$between"
    printf '─%.0s' $(seq $((width + 2)))
    between="$2"
  done
  printf '%s%s\n' "$3" "$plain"
}

# The name of the Claude session that started a job, or nothing for a job from a terminal. Claude Code
# keeps a file for each session that is open, named after its process. That is its own business and may
# change, so without it the name is only left out.
session_of() {
  local process="$1" file
  while [ "${process:-0}" -gt 1 ]; do
    file="$HOME/.claude/sessions/$process.json"
    if [ -f "$file" ]; then
      jq -r '.name // empty' "$file" 2> /dev/null || true
      return
    fi
    process="$(ps -o ppid= -p "$process" | tr -d ' ' || true)"
  done
}

jobs_now() {
  pgrep -x lockf | xargs -I{} ps -o pid=,etime=,command= -p {} | grep -F "lockf -k $lock " || true
}

show() {
  local running="" waiting="" pid since command job folder branch child joined turn session
  local width session_width branch_width=0
  width="$({ stty size < /dev/tty; } 2> /dev/null | cut -d' ' -f2 || true)"
  [ "${width:-0}" -gt 0 ] || width=110
  session_width=$((width - 42))
  if [ "$width" -ge 100 ]; then
    branch_width=28
    session_width=$((session_width - 31))
  fi
  [ "$session_width" -ge 12 ] || session_width=12
  [ "$session_width" -le 36 ] || session_width=36

  while read -r pid since command; do
    job="$(name_of "${command#*"$lock" }")"
    folder="$(lsof -a -p "$pid" -d cwd -Fn 2> /dev/null | sed -n 's/^n//p' || true)"
    branch="$(git -C "${folder:-/}" branch --show-current 2> /dev/null || true)"
    branch="${branch:-$(basename "${folder:-unknown}")}"
    session="$(session_of "$pid")"
    session="${session:-Not from Claude}"
    joined="$(minutes "$since")"
    child="$(pgrep -P "$pid" | head -1 || true)"
    turn=""
    [ -z "$child" ] || turn="$(ps -o etime= -p "$child" | tr -d ' ' || true)"
    if [ -n "$turn" ]; then
      running+="$(row "$green" ● Running "$job" "$session" "$branch" "$(minutes "$turn") min")"$'\n'
    else
      waiting+="$joined"$'\t'"$(row "$yellow" ○ Waiting "$job" "$session" "$branch" "$joined min")"$'\n'
    fi
  done < <(jobs_now)
  if [ -z "$running$waiting" ]; then
    echo "Nothing heavy is running or waiting."
    return
  fi
  line ╭ ┬ ╮
  row "$bold" " " Status Job Session Branch For
  line ├ ┼ ┤
  # The one that has waited longest comes first.
  printf '%s' "$running"
  printf '%s' "$waiting" | sort -rn | cut -f2-
  line ╰ ┴ ╯
}

case "${1:-}" in
  "") show ;;
  --any) [ -n "$(jobs_now)" ] ;;
  --watch | --until-empty)
    empty=0
    # Draws over the last picture, so that it doesn't flicker, and hides the cursor meanwhile.
    trap 'printf "\033[?25h"' EXIT
    trap 'exit 0' INT TERM
    printf '\033[?25l\033[2J'
    while true; do
      now="$(show)"
      printf '\033[H%sHeavy work on this Mac%s  %s\033[K\n\033[K\n' "$bold" "$plain" "$(date '+%H:%M:%S')"
      printf '%s\n' "${now//$'\n'/$'\033[K\n'}"
      printf '\033[J'
      if [ -n "$(jobs_now)" ]; then empty=0; else empty=$((empty + 1)); fi
      if [ "$1" = --until-empty ] && [ "$empty" -ge 5 ]; then exit 0; fi
      sleep 2
    done
    ;;
  *)
    echo "Use queue.sh, with --watch, --until-empty, --any or nothing" >&2
    exit 2
    ;;
esac
