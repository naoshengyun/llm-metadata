#!/usr/bin/env bash
# Resolve the newest independently verified release on the given business first-parent chain.
set -euo pipefail
ref="${1:?Pass a business commit}"
repo="${GITHUB_REPOSITORY:-naoshengyun/llm-metadata}"
server="${GITHUB_SERVER_URL:-https://github.com}"
bootstrap="$(node scripts/cny-pages-release.mjs bootstrap)"
source="$(jq -er .sourceSha <<< "$bootstrap")"
site_hash="$(jq -er .siteManifestSha256 <<< "$bootstrap")"
git merge-base --is-ancestor "$source" "$ref"
run=""
attempt=""
ancestors="$(git rev-list --first-parent "$ref" "^$source")"
while IFS= read -r sha; do
  [ -n "$sha" ] || continue
  verified="$(gh api --paginate --slurp "repos/$repo/commits/$sha/statuses?per_page=100" |
    jq -c --arg run_url "$server/$repo/actions/runs/" '
      add | map(select(.context == "cny-pages/verified" and .state == "success" and
        .creator.login == "github-actions[bot]" and .creator.type == "Bot" and
        ((.description // "") | test("^[a-f0-9]{64}$")) and
        ((.target_url // "") | startswith($run_url) and
          (ltrimstr($run_url) | test("^[0-9]+/attempts/[0-9]+$"))))) |
      .[0] // empty | {hash: .description, run: (.target_url | ltrimstr($run_url))}
    ')"
  if [ -n "$verified" ]; then
    source="$sha"
    site_hash="$(jq -er .hash <<< "$verified")"
    verified_run="$(jq -er .run <<< "$verified")"
    run="${verified_run%%/*}"
    attempt="${verified_run##*/}"
    break
  fi
done <<< "$ancestors"
jq -cn --arg source "$source" --arg hash "$site_hash" --arg run "$run" --arg attempt "$attempt" \
  '{sourceSha:$source,siteManifestSha256:$hash,runId:$run,runAttempt:$attempt}'
