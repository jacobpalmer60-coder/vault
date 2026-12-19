#!/usr/bin/env bash
# One generated file, one commit. Retry unrelated main movement without
# running the API reader again. Never overwrite a competing data refresh.
set -euo pipefail
case "${1:-}" in data/projections.json|data/injury-details.json|data/market-history/control-price-shadow.json) target=$1;; *) exit 2;; esac
base=$(git rev-parse HEAD)
git add -- "$target"
git diff --cached --quiet && exit 0
[[ "$(git diff --cached --name-only)" == "$target" ]] || exit 2
git commit -m "$2" -- "$target"
for attempt in 1 2 3; do
  git fetch --no-tags origin main
  upstream=$(git rev-parse FETCH_HEAD)
  if ! git diff --quiet "$base" "$upstream" -- "$target"; then
    if git diff --quiet HEAD "$upstream" -- "$target"; then
      git rebase --onto "$upstream" HEAD
      exit 0
    fi
    echo "::error::Concurrent refresh of $target. Preserving upstream."
    exit 1
  fi
  git rebase --onto "$upstream" HEAD~1
  if git push origin HEAD:refs/heads/main; then exit 0; fi
  sleep "$attempt"
done
exit 1
