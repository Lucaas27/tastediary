#!/usr/bin/env bash
# Makes a place to work on the VPS: a user `places`, its folder /data/places, and an image with Node.
# It changes nothing else there, and running it again changes nothing more. Run it from the top of the repository:
#
#   COPYFILE_DISABLE=1 tar -c .nvmrc place-cleaner/vps | ssh vps 'set -e; d=$(mktemp -d); trap "rm -rf $d" EXIT
#     tar -x -C "$d"; sudo bash "$d/place-cleaner/vps/set-up.sh"'
#
# With --remove after set-up.sh it takes all three away again, and everything in the folder with them.
# Docker keeps some build cache, which it clears by itself: clearing it here could touch other programs' cache.
set -euo pipefail

readonly user=places
readonly folder=/data/places
readonly image=places-cleaner
readonly container=places-work
# Written on the user, so that we never take over or remove one that somebody else made.
readonly mark="TasteDiary place cleaner"
readonly shell=/sbin/nologin
# Not the folder: code in the container can write there, and ssh would trust keys that it left in a home.
readonly home=/nonexistent
# These count in MiB. 950 of them are just under 1 GB.
readonly image_limit_mb=950
readonly keep_free_mb=5000

stop() {
  echo "Stopped: $*" >&2
  exit 1
}

has_user() { getent passwd "$user" > /dev/null; }
free_mb() { df --output=avail -BM "$1" | tail -n 1 | tr -dc 0-9; }
# By label, so that an older image that lost its name is found too. An image that somebody built on ours has the label
# as well, but a name of its own.
our_images() {
  docker image ls --all --no-trunc --filter label=places.recipe --format "{{.Repository}} $1" |
    awk -v name="$image" '$1 == name || $1 == "<none>" { print $2 }' | sort -u
}

check_user() {
  local name uid comment their_home login
  IFS=: read -r name _ uid _ comment their_home login < <(getent passwd "$user")
  if [[ $comment != "$mark" || $their_home != "$home" || $login != "$shell" || $uid -eq 0 || $uid -ge 1000 ]]; then
    stop "the user $name exists, but this script didn't make it"
  fi
  [[ $(id -Gn "$user") == "$user" ]] || stop "the user $user is in other groups too: $(id -Gn "$user")"
}

check_folder() {
  [[ ! -L $folder && -d $folder && $(realpath "$folder") == "$folder" ]] || stop "$folder isn't an ordinary folder"
  [[ $(stat -c %U:%G "$folder") == "$user:$user" ]] || stop "$folder isn't owned by $user"
}

# Docker's files can be on either disk, so both must keep enough room.
check_room() {
  local needed=$1 disk free
  for disk in / /data "$(docker info --format '{{.DockerRootDir}}')"; do
    free=$(free_mb "$disk")
    ((free >= needed)) || stop "$disk has $free MB free, and needs $needed MB"
  done
}

set_up() {
  local here version tag unchecked recipe size id
  here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
  version=$(tr -d '[:space:]' < "$here/../../.nvmrc")
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || stop ".nvmrc has no full version of Node"
  tag="$image:$version"
  unchecked="$image:unchecked"
  recipe=$(sha256sum "$here/Dockerfile" | cut -d ' ' -f 1)

  # Everything that could stop us comes before the first change.
  if has_user; then check_user; fi
  if [[ -e $folder || -L $folder ]]; then
    has_user || stop "$folder exists, but the user $user doesn't"
    check_folder
  fi

  local built=""
  built=$(docker image inspect --format '{{index .Config.Labels "places.recipe"}}' "$tag" 2> /dev/null) || true
  if [[ $built != "$recipe" ]]; then check_room $((keep_free_mb + image_limit_mb)); fi

  if has_user; then
    echo "The user $user is there already"
  else
    useradd --system --user-group --no-create-home --home-dir "$home" --shell "$shell" --comment "$mark" "$user"
    echo "Made the user $user, without a password or a login"
  fi

  if [[ -d $folder ]]; then
    echo "The folder $folder is there already"
  else
    install -d -m 700 -o "$user" -g "$user" "$folder"
    echo "Made the folder $folder"
  fi
  chmod 700 "$folder"

  if [[ $built == "$recipe" ]]; then
    echo "The image $tag is there already"
    return
  fi
  # It gets its real name only after the checks, so that the next run never takes one that failed them for a good one.
  # The Dockerfile comes in by itself, so no file of this machine can end up in the image.
  docker build --pull --provenance=false --build-arg "NODE_VERSION=$version" --label "places.recipe=$recipe" \
    --tag "$unchecked" - < "$here/Dockerfile"
  size=$(docker run --rm --pull never --network none --cap-drop ALL --security-opt no-new-privileges \
    "$unchecked" du -smx --exclude=/proc --exclude=/sys / 2> /dev/null | cut -f 1) || true
  if [[ ! $size =~ ^[0-9]+$ ]] || ((size >= image_limit_mb)); then
    docker image rm "$unchecked" > /dev/null
    stop "the image is ${size:-an unknown number of} MB, and must stay below $image_limit_mb. Removed it"
  fi
  if ! (check_room "$keep_free_mb"); then
    docker image rm "$unchecked" > /dev/null
    stop "the image leaves too little room. Removed it"
  fi
  docker tag "$unchecked" "$tag"
  docker image rm "$unchecked" > /dev/null
  echo "Built the image $tag, $size MB"

  # Images of older versions of Node, or of an older Dockerfile.
  local current
  current=$(docker image inspect --format '{{.Id}}' "$tag")
  for id in $(our_images "{{.ID}}"); do
    if [[ $id != "$current" ]]; then docker image rm "$id" || echo "Couldn't remove the older image $id" >&2; fi
  done
}

remove() {
  local ids tags mounts
  [[ -z $(docker ps --all --quiet --filter "name=^/$container\$") ]] || stop "a command still runs in $container"
  if has_user; then
    check_user
    if pgrep -u "$user" > /dev/null; then stop "$user still runs something"; fi
  fi
  if [[ -e $folder || -L $folder ]]; then
    has_user || stop "$folder exists, but the user $user doesn't, so it may not be ours"
    check_folder
    mounts=$(findmnt --raw --noheadings --output TARGET) || stop "can't see which disks are attached"
    if grep -qE "^$folder(/|\$)" <<< "$mounts"; then
      stop "another disk is attached in $folder"
    fi
  fi
  ids=$(our_images "{{.ID}}")
  tags=$(our_images "{{.Repository}}:{{.Tag}}" | paste -sd ' ')

  echo "This removes for good:"
  if [[ -d $folder ]]; then echo "- the folder $folder with everything in it, $(du -sh "$folder" | cut -f 1)"; fi
  if has_user; then echo "- the user $user"; fi
  if [[ -n $ids ]]; then echo "- the image $tags"; fi

  # The user goes last: a second try needs it to know that the folder is ours.
  local id
  for id in $ids; do docker image rm --force "$id" > /dev/null; done
  if [[ -d $folder ]]; then rm -rf --one-file-system -- "$folder"; fi
  if has_user; then userdel "$user"; fi
  echo "Done"
}

[[ $(uname -s) == Linux && $EUID -eq 0 ]] || stop "run this on the VPS, with sudo"
mountpoint --quiet /data || stop "/data isn't a disk of its own here"
docker info > /dev/null 2>&1 || stop "Docker doesn't answer"

case "$#:${1:-}" in
  0:) set_up ;;
  1:--remove) remove ;;
  *) stop "it takes nothing, or --remove" ;;
esac
