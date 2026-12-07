#!/usr/bin/env bash
# Read the release authorized by a resolver receipt, even while Pages serves a different pointer.
set -euo pipefail
receipt="${1:?Pass a verified Pages receipt}"
destination="${2:?Pass an exclusive snapshot destination}"
mode="${3:?Pass the snapshot mode}"
repo="${GITHUB_REPOSITORY:-naoshengyun/llm-metadata}"
origin="${PAGES_ORIGIN:-https://naoshengyun.github.io/llm-metadata/}"
source="$(jq -er .sourceSha "$receipt")"
site_hash="$(jq -er .siteManifestSha256 "$receipt")"
run="$(jq -er .runId "$receipt")"
attempt="$(jq -er .runAttempt "$receipt")"
test ! -e "$destination"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
if node scripts/cny-pages-release.mjs snapshot "$origin" "$scratch/public" "$source" "$mode" "$site_hash"; then
  mv "$scratch/public" "$destination"
  exit
fi
if [ -n "$run" ]; then
  for archive_name in "github-pages-promoted-$run-$attempt" "github-pages-$run-$attempt"; do
    rm -rf -- "$scratch/download" "$scratch/site"
    if gh run download "$run" --repo "$repo" --name "$archive_name" --dir "$scratch/download"; then
      archive="$(find "$scratch/download" -maxdepth 1 -type f -name '*.tar')"
      if ! test -n "$archive" || ! test "$(wc -l <<< "$archive")" -eq 1; then continue; fi
      mkdir "$scratch/site"
      if tar -xf "$archive" -C "$scratch/site" &&
        node scripts/cny-pages-release.mjs verify-local "$scratch/site" "$source" "$site_hash"; then
        mv "$scratch/site" "$destination"
        exit
      fi
    fi
  done
fi
printf 'Could not retrieve verified Pages release %s (%s)\n' "$source" "$site_hash" >&2
exit 1
