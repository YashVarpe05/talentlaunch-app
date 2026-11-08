#!/usr/bin/env bash
# PreToolUse guard for Bash. Blocks the human-gated actions listed in .ai/AGENT_TEAM.md.
# Usage: command-guard.sh [--allow-git]
#   --allow-git  lets the lead run git commit/push and gh writes, which the user still approves
#                through the normal permission prompt. Workers never get it.
set -euo pipefail

allow_git=0
[ "${1:-}" = "--allow-git" ] && allow_git=1

cmd="$(jq -r '.tool_input.command // empty')"
[ -z "$cmd" ] && exit 0

block() {
  echo "command-guard: blocked ($1). This is a human-gated action in .ai/AGENT_TEAM.md. Report what you need and why under RISKS / FOLLOW-UPS instead." >&2
  exit 2
}

match() { grep -Eq -- "$1" <<<"$cmd"; }

# Secrets: never read env files into context. The committed example file stays readable.
match '(^|[[:space:]/"'"'"'=<])\.env(\.local|\.development|\.production|\.test)?([[:space:]"'"'"';|&)]|$)' \
  && block "reads a .env file"
match '(^|[;&|][[:space:]]*)(printenv|env)([[:space:]]*($|[|;&>])|[[:space:]]+[A-Z_]*(KEY|SECRET|TOKEN|PASSWORD))' \
  && block "dumps environment variables"

# Database and deploy: plan and draft only.
match 'supabase[[:space:]]+(db[[:space:]]+(push|reset|dump)|migration[[:space:]]+(repair|up)|link)' \
  && block "applies or rewrites database state"
match '(^|[[:space:];&|])(vercel|netlify|flyctl)([[:space:]]|$)' && block "deploys or changes hosting"
match 'psql[[:space:]].*(postgres(ql)?://|-h[[:space:]])' && block "connects to a remote database"

# Real infrastructure or paid providers.
match 'npm[[:space:]]+run[[:space:]]+(qa:db|qa:loop|qa:providers|qa:compare-models|eval:ai)([[:space:]]|$)' \
  && block "runs a script against real infrastructure or paid providers"

# Dependencies change only through the decision process. `npm ci` stays allowed.
match '(^|[[:space:];&|])npm[[:space:]]+(i|install|add|uninstall|remove|rm|update|up|publish)([[:space:]]|$)' \
  && block "changes dependencies"

# Outbound mutations.
match 'curl[[:space:]].*(-X[[:space:]]*(POST|PUT|PATCH|DELETE)|--data|[[:space:]]-d[[:space:]]|--form|[[:space:]]-F[[:space:]])' \
  && ! match 'curl[[:space:]].*(localhost|127\.0\.0\.1)' \
  && block "sends a mutating request to an external host"

# Destructive filesystem and history operations.
match '(^|[[:space:];&|])rm[[:space:]]+-[a-zA-Z]*([rR][a-zA-Z]*f|f[a-zA-Z]*[rR])' \
  && ! match 'rm[[:space:]]+-[a-zA-Z]+[[:space:]]+(\./)?(\.next|\.next-playwright|test-results|playwright-report|coverage|tmp)/?([[:space:]]|$)' \
  && block "recursive force delete"
match 'git[[:space:]]+(reset[[:space:]]+--hard|clean[[:space:]]+-[a-zA-Z]*f|checkout[[:space:]]+(--[[:space:]]|\.)|restore[[:space:]]|stash|rebase|branch[[:space:]]+-D|filter-branch|push[[:space:]].*(--force|-f([[:space:]]|$)))' \
  && block "discards or rewrites work"

if [ "$allow_git" -eq 0 ]; then
  match 'git[[:space:]]+(commit|push|merge|tag|cherry-pick|am)([[:space:]]|$)' && block "commits or publishes history"
  match 'gh[[:space:]]+(pr|issue|release|repo|api)[[:space:]]+' \
    && ! match 'gh[[:space:]]+(pr|issue|release|repo)[[:space:]]+(view|list|status|diff|checks)([[:space:]]|$)' \
    && block "writes to GitHub"
fi

exit 0
