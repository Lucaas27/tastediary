#!/usr/bin/env bash
# Makes a place to work on the VPS: a user `places`, its folder /data/places, and an image with Node.
# It changes nothing else there, and running it again changes nothing more. Run it from the top of the repository:
#
#   COPYFILE_DISABLE=1 tar -c .nvmrc place-cleaner/vps place-cleaner/dagster/requirements.txt |
#     ssh vps 'set -e; d=$(mktemp -d); trap "rm -rf $d" EXIT
#     tar -x -C "$d"; sudo bash "$d/place-cleaner/vps/set-up.sh"'
#
# With --dagster after set-up.sh it also makes a second image and a container that stays on: Dagster, as the same
# user, with the same folder and nothing else. Its page answers only on this machine's own 127.0.0.1:3070. Send the
# code first with on-vps.sh. After a restart of the machine Docker starts it again, unless somebody stopped it.
#
# With --remove it takes all of this away again, and everything in the folder with it.
# Docker keeps some build cache, which it clears by itself: clearing it here could touch other programs' cache.
set -euo pipefail

readonly user=places
readonly folder=/data/places
readonly image=places-cleaner
readonly container=places-work
readonly dagster=places-dagster # Its image and its container.
readonly dagster_page=127.0.0.1:3070
readonly dagster_folder=$folder/dagster
# The code that Dagster runs. For now the working copy that on-vps.sh sends.
readonly dagster_code=$folder/work/place-cleaner
# Written on the user, so that we never take over or remove one that somebody else made.
readonly mark="TasteDiary place cleaner"
readonly shell=/sbin/nologin
# Not the folder: code in the container can write there, and ssh would trust keys that it left in a home.
readonly home=/nonexistent
# These count in MiB. 950 of them are just under 1 GB.
readonly image_limit_mb=950
readonly keep_free_mb=5000
readonly dagster_packages_mb=600
# Of memory. Together at most 7,000,000,000 bytes, which is 6675 MiB. on-vps.sh gives places-work its part.
readonly dagster_memory_mb=3600
readonly work_memory_mb=3072
readonly keep_free_memory_mb=1536

stop() {
  echo "Stopped: $*" >&2
  exit 1
}

has_container() { [[ -n $(docker ps --all --quiet --filter "name=^/$1\$") ]]; }
is_running() { [[ -n $(docker ps --quiet --filter "name=^/$1\$") ]]; }
has_user() { getent passwd "$user" > /dev/null; }
free_mb() { df --output=avail -BM "$1" | tail -n 1 | tr -dc 0-9; }
# By label, so that an older image that lost its name is found too. An image that somebody built on ours has the label
# as well, but a name of its own.
our_images() {
  docker image ls --all --no-trunc --filter label=places.recipe --format "{{.Repository}} $1" |
    awk -v one="$image" -v two="$dagster" '$1 == one || $1 == two || $1 == "<none>" { print $2 }' | sort -u
}
label_of() { docker inspect --type "$1" --format '{{index .Config.Labels "places.recipe"}}' "$2" 2> /dev/null || true; }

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

# The version of Node, from .nvmrc.
node_version() {
  local version
  version=$(tr -d '[:space:]' < "$here/../../.nvmrc")
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || stop ".nvmrc has no full version of Node"
  echo "$version"
}

recipe_of() { cat "$@" | sha256sum | cut -d ' ' -f 1; }

# Makes the image $1:$version from the file $2, whose recipe is $3.
build() {
  local file=$2 recipe=$3 tag="$1:$version" unchecked="$1:unchecked" size
  # It gets its real name only after the checks, so that the next run never takes one that failed them for a good one.
  # The Dockerfile comes in by itself, so no file of this machine can end up in the image.
  docker build --pull --provenance=false --build-arg "NODE_VERSION=$version" --label "places.recipe=$recipe" \
    --tag "$unchecked" - < "$file"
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
}

# Images of older versions of Node, or of an older Dockerfile.
remove_older_images() {
  local id name current=""
  for name in "$image" "$dagster"; do
    current+=" $(docker image inspect --format '{{.Id}}' "$name:$version" 2> /dev/null || true)"
  done
  for id in $(our_images "{{.ID}}"); do
    if [[ " $current " != *" $id "* ]]; then
      docker image rm "$id" || echo "Couldn't remove the older image $id" >&2
    fi
  done
}

set_up() {
  local recipe built
  recipe=$(recipe_of "$here/Dockerfile")

  # Everything that could stop us comes before the first change.
  if has_user; then check_user; fi
  if [[ -e $folder || -L $folder ]]; then
    has_user || stop "$folder exists, but the user $user doesn't"
    check_folder
  fi

  built=$(label_of image "$image:$version")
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
    echo "The image $image:$version is there already"
    return
  fi
  build "$image" "$here/Dockerfile" "$recipe"
  remove_older_images
}

# What Docker counts for a container now, in MB.
memory_of() {
  local used
  used=$(docker stats --no-stream --format '{{.MemUsage}}' "$1" | cut -d ' ' -f 1)
  numfmt --from=iec-i --to-unit=1048576 --round=up "${used%B}"
}

# If both containers take all that they may, enough must stay free for the other programs here.
check_memory() {
  local free
  free=$(($(awk '$1 == "MemAvailable:" { print $2 }' /proc/meminfo) / 1024))
  # What Dagster has already is part of what it may take.
  if is_running "$dagster"; then free=$((free + $(memory_of "$dagster"))); fi
  ((free >= dagster_memory_mb + work_memory_mb + keep_free_memory_mb)) ||
    stop "$free MB of memory is free, and it needs $((dagster_memory_mb + work_memory_mb + keep_free_memory_mb)) MB"
}

# A run that is going would be cut off. If Dagster can't say, it is broken, and has none.
check_not_busy() {
  if is_running "$dagster" &&
    [[ $(docker exec "$dagster" python "$dagster_code/dagster/runs.py" busy 2> /dev/null) == busy ]]; then
    stop "a run is going in Dagster. Wait for it, or stop it on the page"
  fi
}

remove_failed() {
  docker rm --force "$dagster" > /dev/null 2>&1 || true
  stop "Docker couldn't start $dagster. Removed its container"
}

# How often Docker had to start Dagster again by itself.
restarts() { docker inspect --type container --format '{{.RestartCount}}' "$dagster"; }

# Takes the container away and stops, unless Dagster works, stays up, and answers on this machine's own address alone.
check_dagster() {
  local before=$1 i why="" addresses
  local query='{"query":"{ workspaceOrError { ... on Workspace { locationEntries { locationOrLoadError { __typename } } } } }"}'
  for ((i = 0; i < 60; i++)); do
    # The page also answers when our definitions don't load, so ask for them. The daemon starts the runs.
    if ! curl --silent --max-time 10 --header "Content-Type: application/json" --data "$query" \
      "http://$dagster_page/graphql" | grep '"RepositoryLocation"' > /dev/null; then
      why="Dagster doesn't answer at $dagster_page with our stages"
    elif ! docker exec "$dagster" dagster-daemon liveness-check > /dev/null 2>&1; then
      why="Dagster's daemon isn't alive"
    else
      why=""
      break
    fi
    sleep 3
  done
  addresses=$(ss --listening --tcp --numeric --no-header "sport = :${dagster_page#*:}" | awk '{ print $4 }' | sort -u)
  if [[ -z $why && ($(docker port "$dagster") != "3070/tcp -> $dagster_page" || $addresses != "$dagster_page") ]]; then
    why="Dagster answers elsewhere than at $dagster_page: ${addresses//$'\n'/, }"
  elif [[ -z $why ]] && ! { is_running "$dagster" && [[ $(restarts) == "$before" ]]; }; then
    why="Dagster doesn't stay up"
  fi
  if [[ -n $why ]]; then
    docker logs --tail 30 "$dagster" >&2 || true
    docker rm --force "$dagster" > /dev/null
    stop "$why. Removed its container"
  fi
}

add_dagster() {
  local recipe image_recipe packages ids inside once
  image_recipe=$(recipe_of "$here/dagster.Dockerfile")
  # Its container is made again when anything here changes.
  recipe=$(recipe_of "$here/set-up.sh" "$here/dagster.Dockerfile" "$here/../dagster/requirements.txt" "$here/../../.nvmrc")
  # A folder for each set of packages, so the old ones work until the new ones are complete.
  packages=$dagster_folder/packages-$(recipe_of "$here/dagster.Dockerfile" "$here/../dagster/requirements.txt" | cut -c 1-12)

  if has_container "$dagster" && [[ -z $(label_of container "$dagster") ]]; then
    stop "the container $dagster exists, but this script didn't make it"
  fi
  if [[ $(label_of container "$dagster") == "$recipe" ]]; then
    if is_running "$dagster"; then
      check_dagster "$(restarts)"
      echo "Dagster runs already, at $dagster_page"
    else
      check_memory
      docker start "$dagster" > /dev/null || remove_failed
      check_dagster "$(restarts)"
      echo "Started Dagster again, at $dagster_page"
    fi
    return
  fi

  if has_container "$container"; then stop "a command still runs in $container"; fi
  check_not_busy
  [[ -f $dagster_code/dagster/start.sh && -d $dagster_code/node_modules ]] ||
    stop "the code isn't in $dagster_code. Send it first: scripts/on-vps.sh npm --prefix place-cleaner ci"
  if ! is_running "$dagster" && [[ -n $(ss --listening --tcp --numeric --no-header "sport = :${dagster_page#*:}") ]]; then
    stop "something else answers on port ${dagster_page#*:}"
  fi
  check_memory
  check_room $((keep_free_mb + image_limit_mb + dagster_packages_mb))

  if [[ $(label_of image "$dagster:$version") != "$image_recipe" ]]; then
    build "$dagster" "$here/dagster.Dockerfile" "$image_recipe"
  fi

  ids="$(id -u "$user"):$(id -g "$user")"
  # The same walls for everything that runs from this image.
  inside=(
    --init --pull never --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:size=256m
    --mount "type=bind,src=$folder,dst=$folder" --workdir "$folder" --user "$ids" --env "HOME=$folder"
    --cpus 0.75 --pids-limit 512 --env PYTHONDONTWRITEBYTECODE=1 --env "PATH=$packages/bin:/usr/local/bin:/usr/bin:/bin"
  )
  # For a command that ends. It takes the name and the room of on-vps.sh's container, so the two never run together.
  once=(--rm --name "$container" "${inside[@]}" --memory "${work_memory_mb}m" --memory-swap "${work_memory_mb}m")

  # Not in the image, because Docker's builds here can't look up names. Only ready-made packages with a hash that we
  # know, so nothing of theirs runs while they are put in place. "complete" comes last.
  docker run --interactive "${once[@]}" "$dagster:$version" bash -c '
    set -euo pipefail
    if [[ -e $1/complete ]]; then exit; fi
    rm -rf -- "$1"
    mkdir -p "$1"
    cat > "$1/requirements.txt"
    python -m venv "$1"
    "$1/bin/pip" install --quiet --no-cache-dir --disable-pip-version-check --only-binary :all: --require-hashes \
      --requirement "$1/requirements.txt"
    "$1/bin/pip" check
    touch "$1/complete"' packages "$packages" < "$here/../dagster/requirements.txt"
  echo "Dagster's packages are in $packages"

  # Before the old one goes: do our stages load, and do they do what they should?
  docker run "${once[@]}" --network none --workdir "$dagster_code/dagster" "$dagster:$version" python -m unittest --buffer ||
    stop "the tests of $dagster_code/dagster fail. Nothing of Dagster changed"

  check_not_busy
  if has_container "$dagster"; then docker rm --force "$dagster" > /dev/null; fi
  docker run --detach --name "$dagster" --label "places.recipe=$recipe" --restart unless-stopped "${inside[@]}" \
    --memory "${dagster_memory_mb}m" --memory-swap "${dagster_memory_mb}m" \
    --log-driver local --log-opt max-size=5m --log-opt max-file=2 \
    --publish "$dagster_page:3070" --env "DAGSTER_HOME=$dagster_folder/home" \
    "$dagster:$version" bash "$dagster_code/dagster/start.sh" > /dev/null || remove_failed
  check_dagster 0
  echo "Dagster runs at $dagster_page"

  # As the user in the container: root would follow a link that something in there made.
  docker run "${once[@]}" --network none "$dagster:$version" \
    find "$dagster_folder" -mindepth 1 -maxdepth 1 -name 'packages-*' ! -path "$packages" -exec rm -rf -- {} +
  remove_older_images
}

# The processes of a container, as this machine numbers them.
pids_of() {
  if is_running "$1"; then docker top "$1" -eo pid | tail -n +2 | tr -d ' '; fi
}

remove() {
  local ids tags mounts others
  if has_container "$container"; then stop "a command still runs in $container"; fi
  if has_container "$dagster" && [[ -z $(label_of container "$dagster") ]]; then
    stop "the container $dagster exists, but this script didn't make it"
  fi
  if has_user; then
    check_user
    # Dagster itself may run: it goes below.
    others=$(comm -23 <(pgrep -u "$user" | sort) <(pids_of "$dagster" | sort))
    [[ -z $others ]] || stop "$user still runs something"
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
  if has_container "$dagster"; then echo "- the container $dagster"; fi
  if [[ -n $ids ]]; then echo "- the images $tags"; fi

  if has_container "$dagster"; then docker rm --force "$dagster" > /dev/null; fi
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

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
version=$(node_version)
readonly here version

case "$#:${1:-}" in
  0:) set_up ;;
  1:--dagster)
    set_up
    add_dagster
    ;;
  1:--remove) remove ;;
  *) stop "it takes nothing, --dagster or --remove" ;;
esac
