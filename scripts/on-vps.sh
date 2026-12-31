#!/usr/bin/env bash
# Runs a command on the VPS, with this working copy: on-vps.sh [--back PATH]... COMMAND...
#
#   scripts/on-vps.sh npm --prefix place-cleaner test
#   scripts/on-vps.sh --back place-cleaner/src bash -c 'cd place-cleaner && npm run format'
#
# - It sends the files that git knows or would add to /data/places/work, and takes away there what is gone here.
#   Ignored files never go along, and those made there, such as node_modules/ and out/, stay for the next run.
# - The command runs from the top of the repository, in a container that sees only /data/places. Its exit code is ours.
#   It gets no input. PLACES_COMMIT is the commit, with "-dirty" if something here isn't committed.
# - --back copies a file or folder back afterwards, even if the command failed. Name it from the top of the repository.
#   It overwrites, so don't edit those files meanwhile. It leaves out links, ignored files and anything called .git,
#   and never deletes anything here.
# - One run at a time, for all worktrees. A second one stops at once and says so.
# - The command stops when this script does, such as with Ctrl-C, and ten minutes after the Mac was last heard from,
#   such as when it sleeps. So nothing runs on unseen. This keeps the Mac awake, but not with its lid closed.
#
# place-cleaner/vps/set-up.sh makes the user, the folder and the image that this needs.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly host=vps
readonly folder=/data/places
readonly container=places-work
version=$(tr -d '[:space:]' < .nvmrc)
readonly version image="places-cleaner:$version"

stop() {
  echo "on-vps: $*" >&2
  exit 1
}

# It becomes part of a command for the shell over there.
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || stop ".nvmrc has no full version of Node"

# Puts each word in quotes for the shell over there. Not printf %q: this Mac's old bash leaves ~ as it is.
quoted() {
  local word quote="'\\''"
  for word in "$@"; do printf "'%s' " "${word//\'/$quote}"; done
}

# 9 is our lock, which an ssh that stays behind must not keep.
on_vps() { ssh -T -o BatchMode=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=10 "$host" "$@" 9>&-; }

# Runs a command in the container, as the user places and with nothing but its folder.
in_container() {
  # With Dagster's container at most 7 GB and 1.5 cores, so that Lucas's other programs keep enough. set-up.sh
  # counts with this.
  local options=(
    --rm --init --interactive --pull never --name "$container" --log-driver none
    --memory 3g --memory-swap 3g --cpus 0.75 --pids-limit 512
    --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:size=512m
    --mount "type=bind,src=$folder,dst=$folder" --workdir "$folder"
    --env "HOME=$folder" --env "PLACES_COMMIT=$commit"
  )
  # The user's number is only known over there.
  on_vps "sudo docker run $(quoted "${options[@]}") --user \"\$(id -u places):\$(id -g places)\" $(quoted "$image" "$@")"
}

send() { rsync --rsync-path="sudo -u places rsync" "$@" 9>&-; }

# A path to copy back must be plain, and no part of it may be a link, or it could write somewhere else.
check_back() {
  local path=$1 part so_far="" parts
  case "/$path/" in
    *//* | */./* | */../* | *$'\n'*) stop "--back takes a path from the top of the repository, not '$path'" ;;
  esac
  IFS=/ read -r -a parts <<< "$path"
  for part in "${parts[@]}"; do
    # This Mac's disk takes .GIT for .git.
    [[ $(printf '%s' "$part" | tr '[:upper:]' '[:lower:]') != .git ]] || stop "--back never writes in .git"
    so_far+="$part"
    [[ ! -L $so_far ]] || stop "--back doesn't follow links, and $so_far is one"
    so_far+=/
  done
  if git check-ignore --quiet -- "$path"; then stop "--back is for files to commit, and git ignores $path"; fi
}

copy_back() {
  local from="$temp/back" failed=0 path file
  mkdir "$from"
  # tar runs in the container too, so a link made there can't lead to the VPS's other files. A path that isn't there
  # doesn't hold back the others. If the connection breaks we take nothing, because a file could be cut off.
  # shellcheck disable=SC2016
  in_container bash -c '
    cd work && for path in "$@"; do if [[ -e $path ]]; then printf "%s\0" "$path"; fi; done |
      tar --create --exclude=node_modules --exclude=out --exclude=.git --null --files-from=-' back "${back[@]}" \
    < /dev/null | tar -x -C "$from" || return 1
  # From an empty folder first, then one by one, so that only ordinary files in the named paths arrive.
  for path in "${back[@]}"; do
    if [[ ! -e $from/$path || -L $from/$path ]]; then
      echo "on-vps: $path isn't there, or is a link" >&2
      failed=1
      continue
    fi
    while IFS= read -r -d '' file; do
      file=${file#"$from/"}
      if (check_back "$file") && [[ ! -d $file ]]; then
        cmp -s "$from/$file" "$file" || { mkdir -p "$(dirname "$file")" && cp "$from/$file" "$file"; } || failed=1
      else
        echo "on-vps: left out $file" >&2
      fi
    done < <(find "$from/$path" -type f -print0)
  done
  return "$failed"
}

back=()
while [[ ${1:-} == --back ]]; do
  [[ $# -ge 2 ]] || stop "--back needs a path"
  path=${2%/}
  check_back "$path"
  back+=("$path")
  shift 2
done
[[ $# -gt 0 && $1 != -* ]] || stop "usage: on-vps.sh [--back PATH]... COMMAND..."

exec 9> "$HOME/Library/Caches/tastediary-on-vps.lock"
lockf -s -t 0 9 || stop "busy: another run on this Mac uses the VPS. Try again when it is done"

temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
caffeinate -i -w $$ > /dev/null 2>&1 9>&- &

commit=$(git rev-parse --short HEAD)
if [[ -n $(git status --porcelain) ]]; then commit+=-dirty; fi

on_vps "
  id places > /dev/null 2>&1 && sudo docker inspect --type image $image > /dev/null 2>&1 ||
    { echo 'on-vps: run place-cleaner/vps/set-up.sh first: the user or $image is missing' >&2; exit 1; }
  if since=\$(sudo docker inspect --type container --format '{{.State.StartedAt}}' $container 2> /dev/null); then
    echo \"on-vps: busy: a command runs there since \$since. It stops within ten minutes if its Mac is gone\" >&2; exit 1
  fi" < /dev/null

# Each run first sends the list of its files. What an older list has and this one hasn't is ours to delete,
# even after a run that was cut off. Everything else there was made there, so it stays.
list="$(date +%Y%m%d%H%M%S)-$$"
mkdir "$temp/lists"
git ls-files -z --cached --others --exclude-standard | while IFS= read -r -d '' file; do
  # Not what is deleted here, nor another repository inside this one.
  if [[ $file != */ && (-e $file || -L $file) ]]; then printf '%s\0' "$file"; fi
done > "$temp/lists/$list"
[[ -s $temp/lists/$list ]] || stop "git lists no files"
send -rt "$temp/lists/" "$host:$folder/lists/"

# shellcheck disable=SC2016 # These are for the shell in the container.
in_container bash -c '
  set -euo pipefail
  export LC_ALL=C
  mkdir -p work
  cd lists
  find . -type f ! -name "$1" -exec cat {} + | sort -zu | comm -z23 - <(sort -zu "$1") |
    (cd ../work && xargs -0r rm -f --)
  find . -type f ! -name "$1" -delete
  # For Dagster, which runs this code too and writes in the list which commit made it.
  echo "$PLACES_COMMIT" > ../commit' clear "$list" < /dev/null

# By content, because two worktrees can have different files of the same size and time.
send -lptc --files-from="$temp/lists/$list" --from0 ./ "$host:$folder/work/"

# The command lives as long as somebody listens: we send a line every 15 seconds, and the container stops
# when they end or stay away. The loop looks whether this script is still there, in case it was killed.
status=0
# shellcheck disable=SC2016
in_container bash -c '
  exec 3<&0
  (
    while read -r -t 600 -u 3 _; do :; done
    echo "on-vps: stopped, because the Mac is gone" >&2
    kill -KILL $$
  ) &
  cd work && "$@" < /dev/null 3<&-' run "$@" \
  < <(exec 2> /dev/null 9>&-; while kill -0 $$; do echo; sleep 15; done) || status=$?

if [[ ${#back[@]} -gt 0 ]] && ! copy_back; then
  echo "on-vps: couldn't copy everything back" >&2
  [[ $status -ne 0 ]] || status=1
fi
exit "$status"
