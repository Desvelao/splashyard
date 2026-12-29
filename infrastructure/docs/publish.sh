#!/bin/bash
# Adds the documentation of a version to the branch gh-pages: infrastructure/docs/publish.sh v1.2.3
set -euo pipefail
cd "$(dirname "$0")/../.."
version=$1
[[ $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] || { echo "Not a version such as v1.2.3: $version" >&2; exit 1; }

# The branch does not exist before the first release. Any other failure has to stop this.
status=0
git ls-remote --exit-code --heads origin gh-pages > /dev/null || status=$?
case $status in
  0) git fetch --depth 1 origin +gh-pages:gh-pages ;;
  2) ;;
  *) exit "$status" ;;
esac

mike() {
  docker compose run --rm --no-deps -T \
    -e GIT_AUTHOR_NAME="$name" -e GIT_AUTHOR_EMAIL="$email" -e GIT_COMMITTER_NAME="$name" -e GIT_COMMITTER_EMAIL="$email" \
    docs mike "$@"
}
name='github-actions[bot]' email='41898282+github-actions[bot]@users.noreply.github.com'

# A pre-release leaves "latest" alone.
if [[ $version == *-* ]]; then
  mike deploy "$version"
else
  mike deploy --update-aliases "$version" latest
  mike set-default latest
fi
git push origin gh-pages
