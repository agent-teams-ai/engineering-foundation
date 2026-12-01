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

failures=0
: > "$evidence/refresh-failures.txt"

timed() {
  local stage="$1"
  shift
  if /usr/bin/time -v -o "$evidence/$stage.time" "$@" | tee "$evidence/$stage.log"; then
    return 0
  else
    return $?
  fi
}

refresh() {
  local stage="$1"
  case "$engine" in
    qmd)
      if timed "$stage-update" env -u CI QMD_FORCE_CPU=1 qmd update; then
        :
      else
        return $?
      fi
      if timed "$stage-embed" env -u CI QMD_FORCE_CPU=1 qmd embed --max-docs-per-batch 1 --max-batch-mb 4; then
        :
      else
        return $?
      fi
      ;;
    grepai)
      if timed "$stage-index" grepai index; then
        :
      else
        return $?
      fi
      if grepai status --no-ui > "$evidence/$stage-status.txt"; then
        :
      else
        return $?
      fi
      ;;
    local-rag)
      if timed "$stage-sync" mcp-local-rag sync "$root"; then
        return 0
      else
        return $?
      fi
      ;;
  esac
}

query() {
  local stage="$1" term="$2" expected="$3" obsolete="$4" provider="$engine"
  local result="$evidence/$stage-query.json"
  case "$engine" in
    qmd)
      provider=qmd-hybrid
      local qmd_query
      qmd_query="$(printf 'lex: %s\nvec: %s' "$term" "$term")"
      if env -u CI QMD_FORCE_CPU=1 qmd query "$qmd_query" --no-rerank --format json --full-path -n 10 > "$result"; then
        :
      else
        return $?
      fi
      ;;
    grepai)
      if grepai search "$term" --json --limit 10 > "$result"; then
        :
      else
        return $?
      fi
      ;;
    local-rag)
      if mcp-local-rag query "$term" > "$result"; then
        :
      else
        return $?
      fi
      ;;
  esac
  if find refresh-pilot/docs -type f -name '*.md' | LC_ALL=C sort > "$evidence/$stage-scope.txt"; then
    :
  else
    return $?
  fi
  # Use the same candidate path normalizer as the quality benchmark, and
  # inspect actual indexed chunk text, not merely the presence of a path.
  if (
    cd "$GITHUB_WORKSPACE" &&
      node --input-type=module - "$provider" "$root" "$result" "$expected" "$term" "$obsolete" "$evidence/$stage-scope.txt" <<'JS'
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
  ) > "$evidence/$stage-check.json"; then
    return 0
  else
    return $?
  fi
}

run_stage() {
  local name="$1"
  shift
  local status
  if "$@"; then
    printf 'PASS: %s\n' "$name" | tee "$evidence/$name.stage.txt"
  else
    status=$?
    failures=$((failures + 1))
    printf '%s:%s\n' "$name" "$status" >> "$evidence/refresh-failures.txt"
    printf 'INCOMPLETE: %s (exit %s)\n' "$name" "$status" | tee "$evidence/$name.stage.txt" >&2
  fi
}

write_added() {
  if printf '# Mutable example\n\n%s is the newly added synthetic document for testing index consistency after a controlled refresh.\n' "$first" > "$mutable"; then
    return 0
  else
    return $?
  fi
}

write_edited() {
  if printf '# Mutable example\n\n%s supersedes the previous wording in this synthetic document for the controlled index edit.\n' "$second" > "$mutable"; then
    return 0
  else
    return $?
  fi
}

rename_document() {
  if mv "$mutable" "$renamed"; then
    return 0
  else
    return $?
  fi
}

delete_document() {
  if rm "$renamed"; then
    return 0
  else
    return $?
  fi
}

control="Copper comet control contract"
first="Violet lighthouse delivery protocol"
second="Amber glacier recovery protocol"
mutable="refresh-pilot/docs/mutable.md"
renamed="refresh-pilot/docs/renamed.md"

run_stage unchanged-refresh refresh unchanged
run_stage unchanged-query query unchanged "$control" refresh-pilot/docs/control.md ""
run_stage add-document write_added
run_stage add-refresh refresh add
run_stage add-query query add "$first" "$mutable" ""
run_stage edit-document write_edited
run_stage edit-refresh refresh edit
run_stage edit-query query edit "$second" "$mutable" "$first"
run_stage rename-document rename_document
run_stage rename-refresh refresh rename
run_stage rename-query query rename "$second" "$renamed" "$first"
run_stage delete-document delete_document
run_stage delete-refresh refresh delete
run_stage deleted-content-query query deleted-content "$second" "" "$second"
run_stage delete-control-query query delete-control "$control" refresh-pilot/docs/control.md ""

if ((failures > 0)); then
  printf 'INCOMPLETE: one-shot refresh lifecycle %s; %s stage(s) failed\n' "$engine" "$failures" | tee "$evidence/refresh-result.txt" >&2
  exit 1
fi

printf 'PASS: one-shot refresh lifecycle %s\n' "$engine" | tee "$evidence/refresh-result.txt"
