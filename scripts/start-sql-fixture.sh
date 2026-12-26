#!/usr/bin/env bash
set -euo pipefail

# Public images from the successful V289 run (49892514670). Both registries
# must serve the same manifest, including when a tag has since moved.
case ${1:-} in
  postgres)
    image=library/postgres@sha256:2c8b5bd9fc09bfde001dd6a6f7cd19294a20be098d555b64c945a1de8a233a49
    database=runnit_test
    ;;
  postgis)
    image=postgis/postgis@sha256:01a6a70e41e6c4467c8f55f6063555ed72db2d6662cd0d571040d42eadaeb6f6
    database=runnit_schema_test
    ;;
  *) echo 'Expected postgres or postgis' >&2; exit 2 ;;
esac
: "${GITHUB_ENV:?GitHub Actions environment file required}"

config=$(mktemp -d)
container=''
cleanup() {
  rm -rf -- "$config"
  if [[ -n $container ]]; then docker rm -fv "$container"; fi
}
trap cleanup EXIT

# Never inherit the runner's registry login. Bound each pull and forbid
# implicit pulls during creation, even if neither source is reachable.
source=docker.io/$image
if ! timeout 90s docker --config "$config" pull "$source"; then
  source=mirror.gcr.io/$image
  timeout 90s docker --config "$config" pull "$source"
fi
container=$(docker --config "$config" create --pull=never --network=none \
  -e POSTGRES_DB="$database" -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=local-ci-only "$source")
docker start "$container"

# The temporary server used by initdb accepts Unix sockets only. Probe the
# final server on the container's own loopback before handing it to the job.
for attempt in {1..40}; do
  if docker exec "$container" pg_isready -q -h 127.0.0.1 -U postgres -d "$database" -t 2; then
    printf 'DB_CONTAINER=%s\n' "$container" >> "$GITHUB_ENV"
    container='' # The workflow's always() step owns cleanup from here.
    exit 0
  fi
  [[ $(docker inspect -f '{{.State.Running}}' "$container") == true ]] || break
  sleep 2
done
echo "Database $database did not become ready" >&2
exit 1
