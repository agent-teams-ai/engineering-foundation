#!/usr/bin/env bash
# Hosted research fixture only; never mutate the pinned benchmark corpus.
set -Eeuo pipefail
engine="$1"
root="$2"
evidence="$3"
[[ -f "$root/refresh-pilot/docs/control.md" ]]
[[ "$(find "$root" -type f -name '*.md' | wc -l)" -eq 1 ]]
case "$engine" in
  qmd|grepai|local-rag) ;;
  *) exit 2 ;;
esac
cd "$root"
timed() {
  local stage="$1"
  shift
  /usr/bin/time -v -o "$evidence/$stage.time" "$@" | tee "$evidence/$stage.log"
}
refresh() {
  local stage="$1"
  case "$engine" in
    qmd)
      timed "$stage-update" env -u CI QMD_FORCE_CPU=1 qmd update
      timed "$stage-embed" env -u CI QMD_FORCE_CPU=1 qmd embed --max-docs-per-batch 1 --max-batch-mb 4
      ;;
    grepai)
      timed "$stage-index" grepai index
      grepai status --no-ui > "$evidence/$stage-status.txt"
      ;;
    local-rag)
      timed "$stage-sync" mcp-local-rag sync "$root"
      ;;
  esac
}
query() {
  local stage="$1" term="$2" expected="$3" obsolete="$4" provider="$engine"
  local result="$evidence/$stage-query.json"
  case "$engine" in
    qmd)
      provider=qmd-hybrid
      env -u CI QMD_FORCE_CPU=1 qmd query "$(printf 'lex: %s\nvec: %s' "$term" "$term")" --no-rerank --format json --full-path -n 10 > "$result"
      ;;
    grepai) grepai search "$term" --json --limit 10 > "$result" ;;
    local-rag) mcp-local-rag query "$term" > "$result" ;;
  esac
  find refresh-pilot/docs -type f -name '*.md' | LC_ALL=C sort > "$evidence/$stage-scope.txt"
  # Use the same candidate path normalizer as the quality benchmark, and
  # inspect actual indexed chunk text, not merely the presence of a path.
  (cd "$GITHUB_WORKSPACE" && node --input-type=module - "$provider" "$root" "$result" "$expected" "$term" "$obsolete" "$evidence/$stage-scope.txt" <<'JS'
import { readFileSync } from "node:fs";
import { decodeScope, parseResults } from "./scripts/docs-search-benchmark.ts";
const [engine, root, result, expected, term, obsolete, manifest] = process.argv.slice(2);
const raw = readFileSync(result, "utf8");
const scope = decodeScope(readFileSync(manifest, "utf8"));
const paths = parseResults(engine, raw, root, scope);
const field = engine === "qmd-hybrid" ? "snippet" : engine === "grepai" ? "content" : "text";
const rows = JSON.parse(raw);
if (expected) {
  if (!paths.includes(expected)) throw Error("Expected source not found: " + expected);
  const matching = rows.filter((row) => parseResults(engine, JSON.stringify([row]), root, scope).includes(expected));
  if (!matching.some((row) => typeof row[field] === "string" && row[field].includes(term))) {
    throw Error("Expected indexed content not found");
  }
}
if (obsolete && rows.some((row) => typeof row[field] === "string" && row[field].includes(obsolete))) {
  throw Error("Obsolete content returned");
}
console.log(JSON.stringify({ engine, expected, paths, obsolete: obsolete || null }));
JS
  ) > "$evidence/$stage-check.json"
}

control="Copper comet control contract"
first="Violet lighthouse delivery protocol"
second="Amber glacier recovery protocol"
mutable="refresh-pilot/docs/mutable.md"
renamed="refresh-pilot/docs/renamed.md"
refresh unchanged
query unchanged "$control" refresh-pilot/docs/control.md ""
printf '# Mutable example\n\n%s is the newly added synthetic document for testing index consistency after a controlled refresh.\n' "$first" > "$mutable"
refresh add
query add "$first" "$mutable" ""
printf '# Mutable example\n\n%s supersedes the previous wording in this synthetic document for the controlled index edit.\n' "$second" > "$mutable"
refresh edit
query edit "$second" "$mutable" "$first"
mv "$mutable" "$renamed"
refresh rename
query rename "$second" "$renamed" "$first"
rm "$renamed"
refresh delete
query deleted-content "$second" "" "$second"
query delete-control "$control" refresh-pilot/docs/control.md ""
printf 'PASS: one-shot refresh lifecycle %s\n' "$engine" | tee "$evidence/refresh-result.txt"
