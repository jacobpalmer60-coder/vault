#!/usr/bin/env bash
set -euo pipefail
script=$(cd "$(dirname "$0")" && pwd)/publish-refresh.sh
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
export GIT_AUTHOR_NAME=fixture GIT_AUTHOR_EMAIL=test@example.invalid
export GIT_COMMITTER_NAME=$GIT_AUTHOR_NAME GIT_COMMITTER_EMAIL=$GIT_AUTHOR_EMAIL
git init -q --bare -b main upstream
git clone -q upstream clock
cd clock
mkdir data
echo a > data/projections.json
git add .
git commit -qm base
git push -q origin main
cd ..
git clone -q file://"$work"/upstream --depth=1 refresh
cd clock
echo b > unrelated
git add .
git commit -qm unrelated
git push -q origin main
cd ../refresh
echo c > data/projections.json
bash "$script" data/projections.json "fixture"
test "$(git show HEAD:unrelated)" = b
cd ../clock
git pull --ff-only -q
echo d > data/projections.json
git commit -qam competing
git push -q origin main
cd ../refresh
echo e > data/projections.json
if bash "$script" data/projections.json fixture >"$work/message" 2>&1; then exit 1; fi
grep -q 'Concurrent refresh' "$work/message"
test "$(git --git-dir=../upstream show main:data/projections.json)" = d
echo "PASS unrelated main movement and competing data refresh"

# Publish from a detached, shallow checkout while unrelated data advances.
cd "$work"
git clone -q file://"$work"/upstream --depth=1 shadow
cd clock
echo next > unrelated
git commit -qam next
git push -q origin main
cd ../shadow
git checkout -q --detach
mkdir -p data/market-history
target=data/market-history/control-price-shadow.json
echo '{}' > "$target"
bash "$script" "$target" "fixture shadow"
test "$(git show HEAD:unrelated)" = next
test "$(git show origin/main:"$target")" = '{}'
