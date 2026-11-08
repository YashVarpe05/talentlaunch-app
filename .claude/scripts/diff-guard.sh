#!/usr/bin/env bash
# Deterministic diff checks for agent-authored changes. It catches the shortcuts a model takes to
# make a failing check pass and the repo rules that tests do not cover.
# Usage: .claude/scripts/diff-guard.sh [base-ref]   (default: HEAD; includes untracked files)
# Exit 1 when any FAIL is found. WARN lines need a written justification in the agent's report.
set -uo pipefail

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}" || exit 2
base="${1:-HEAD}"
paths=(src tests scripts supabase evals package.json)
# Pin the diff format so user git config (mnemonicPrefix, external diff tools) cannot change it.
gdiff() { git -c core.quotePath=false diff --no-ext-diff --no-color --src-prefix=a/ --dst-prefix=b/ "$@"; }

fails=0
warns=0
fail() { echo "FAIL  $1"; fails=$((fails + 1)); }
warn() { echo "WARN  $1"; warns=$((warns + 1)); }

# Added lines as "path<TAB>line", from tracked changes and untracked files.
added="$(
  gdiff --unified=0 "$base" -- "${paths[@]}" | awk '
    /^\+\+\+ b\// { file = substr($0, 7); next }
    /^\+/ && !/^\+\+\+/ { print file "\t" substr($0, 2) }'
  git ls-files --others --exclude-standard -- "${paths[@]}" | while read -r f; do
    [ -f "$f" ] && grep -I -H -n '' "$f" 2>/dev/null | sed -E 's/^([^:]+):[0-9]+:/\1\t/'
  done
)"
removed="$(
  gdiff --unified=0 "$base" -- "${paths[@]}" | awk '
    /^--- a\// { file = substr($0, 7); next }
    /^-/ && !/^---/ { print file "\t" substr($0, 2) }'
)"

check() { # severity, path-regex, line-regex, message
  local hits
  hits="$(awk -F'\t' -v p="$2" '$1 ~ p' <<<"$added" | cut -f2- | grep -E -- "$3" | head -3)"
  if [ -n "$hits" ]; then
    "$1" "$4"
    sed 's/^/        /' <<<"$hits"
  fi
}

# Suppressing the checker instead of fixing the code.
check fail '^(src|tests|scripts)/' '@ts-(ignore|nocheck|expect-error)' "TypeScript suppression added"
check fail '^(src|tests|scripts)/' 'eslint-disable' "ESLint suppression added"
check fail '^(src|scripts)/' '([^A-Za-z_]as any([^A-Za-z_]|$)|: any([^A-Za-z_]|$)|<any>)' "explicit any added"
check fail '^tests/' '\.(only|skip)\(|test\.fixme|process\.exit\(0\)' "focused, skipped, or force-passed test"

# Secrets and server/client boundary.
check fail '.' 'NEXT_PUBLIC_[A-Z_]*(SECRET|SERVICE_ROLE|PRIVATE|TOKEN)' "server secret exposed through NEXT_PUBLIC_"
check fail '.' '(sk-[A-Za-z0-9_-]{20,}|rzp_live_[A-Za-z0-9]+|-----BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{30,}|eyJhbGciOi[A-Za-z0-9_-]{20,})' "credential-like literal"
check fail '^src/app/api/' 'console\.(log|warn|error|info|debug)' "console logging in an API route (use request-aware logging)"
check warn '^src/' 'console\.(log|debug)' "console logging added in src"

# Assertions removed from tests.
removed_asserts="$(awk -F'\t' '$1 ~ /^tests\//' <<<"$removed" | cut -f2- | grep -cE 'assert|expect\(' || true)"
added_asserts="$(awk -F'\t' '$1 ~ /^tests\//' <<<"$added" | cut -f2- | grep -cE 'assert|expect\(' || true)"
if [ "${removed_asserts:-0}" -gt "${added_asserts:-0}" ]; then
  warn "tests lose assertions ($removed_asserts removed, $added_asserts added); justify each one"
fi

# Migrations are append-only history.
changed_migrations="$(gdiff --name-status "$base" -- supabase/migrations | awk '$1 !~ /^A/ { print $2 }')"
if [ -n "$changed_migrations" ]; then
  fail "existing migration edited or deleted (add a new migration instead)"
  sed 's/^/        /' <<<"$changed_migrations"
fi
if ! git diff --quiet "$base" -- supabase/schema.sql 2>/dev/null; then
  warn "supabase/schema.sql changed; it must stay in sync with a matching new migration"
fi

# Dependencies need a decision.
if gdiff "$base" -- package.json | grep -qE '^[+-][[:space:]]+"(@?[a-z0-9._/-]+)":[[:space:]]*"[~^]?[0-9]'; then
  warn "package.json dependency versions changed; needs the dependency decision process"
fi

# New environment variables must be documented.
for var in $(cut -f2- <<<"$added" | grep -oE 'process\.env\.[A-Z][A-Z0-9_]+' | sed 's/process\.env\.//' | sort -u); do
  grep -q "^#\?[[:space:]]*$var=" .env.local.example 2>/dev/null || grep -q "\b$var\b" .env.local.example 2>/dev/null \
    || warn "process.env.$var is not documented in .env.local.example"
done

echo "diff-guard: $fails fail, $warns warn (base: $base)"
[ "$fails" -eq 0 ]
