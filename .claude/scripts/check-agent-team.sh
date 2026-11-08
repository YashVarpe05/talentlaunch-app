#!/usr/bin/env bash
# Self-test for the agent team: validates agent frontmatter and exercises the guard hooks with
# allow/block cases. Run after editing anything under .claude/agents, .claude/hooks, or this folder.
set -uo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root" || exit 2
export CLAUDE_PROJECT_DIR="$root"
failures=0
ok() { echo "ok    $1"; }
bad() { echo "FAIL  $1"; failures=$((failures + 1)); }

# 1. Agent frontmatter.
for f in .claude/agents/*.md; do
  fm="$(awk 'NR==1 && $0!="---" { exit } NR>1 && $0=="---" { exit } NR>1 { print }' "$f")"
  name="$(sed -n 's/^name: *//p' <<<"$fm")"
  [ -n "$fm" ] || { bad "$f has no frontmatter"; continue; }
  [ "$name" = "$(basename "$f" .md)" ] || bad "$f name '$name' does not match its filename"
  grep -q '^description: .\{40,\}' <<<"$fm" || bad "$f description is missing or too short"
  for field in $(grep -oE '^[a-zA-Z]+:' <<<"$fm" | tr -d ':'); do
    case "$field" in
      name|description|tools|disallowedTools|model|permissionMode|maxTurns|skills|mcpServers|hooks|memory|background|effort|isolation|color|initialPrompt|omitClaudeMd) ;;
      *) bad "$f uses unknown frontmatter field '$field'" ;;
    esac
  done
  if grep -q 'scope-guard.sh' <<<"$fm" && grep -q '^memory:' <<<"$fm"; then
    grep -q ".claude/agent-memory/$name" <<<"$fm" || bad "$f has memory but its scope guard blocks its own memory folder"
  fi
done
ok "frontmatter checked for $(ls .claude/agents/*.md | wc -l) agents"

# 2. Hooks are executable.
for s in .claude/hooks/*.sh .claude/scripts/*.sh; do
  [ -x "$s" ] || bad "$s is not executable"
done

# 3. Scope guard behaviour.
scope() { # expected-exit, path, allowed...
  local expect="$1" path="$2"; shift 2
  jq -n --arg p "$path" '{tool_name:"Edit",tool_input:{file_path:$p}}' \
    | .claude/hooks/scope-guard.sh "$@" >/dev/null 2>&1
  local got=$?
  [ "$got" -eq "$expect" ] && ok "scope $expect: $path" || bad "scope expected $expect, got $got: $path ($*)"
}
scope 0 "$root/src/lib/resume-parser.ts" "src/lib/resume-*"
scope 0 "src/components/resume/editor.tsx" src/components/resume
scope 2 "$root/src/lib/server-auth.ts" "src/lib/resume-*" src/components/resume
scope 2 "$root/src/lib/../../.env.local" src
scope 2 "/etc/passwd" src
scope 0 "$root/.claude/agent-memory/tl-verifier/MEMORY.md" .claude/agent-memory/tl-verifier

# 4. Command guard behaviour.
cmdcheck() { # expected-exit, command, [flag]
  local expect="$1" cmd="$2" flag="${3:-}"
  jq -n --arg c "$cmd" '{tool_name:"Bash",tool_input:{command:$c}}' \
    | .claude/hooks/command-guard.sh $flag >/dev/null 2>&1
  local got=$?
  [ "$got" -eq "$expect" ] && ok "cmd $expect: $cmd $flag" || bad "cmd expected $expect, got $got: $cmd $flag"
}
for allowed in \
  "npm run test:resume" "npx tsc --noEmit" "npm ci" "npm test" "npm run build" \
  "cat .env.local.example" "git diff --stat" "git log --oneline -n 5" \
  "rm -rf .next" "rm src/lib/old.ts" "curl -s http://localhost:3000/api/health" \
  "npx tsx --require ./tests/_stub-server-only.cjs tests/resume-core.ts" \
  "gh pr view 12" "bash .claude/scripts/diff-guard.sh"; do
  cmdcheck 0 "$allowed"
done
for blocked in \
  "cat .env.local" "grep KEY .env" "printenv" "env | grep SECRET" \
  "supabase db push" "vercel --prod" "npm run qa:db" "npm run eval:ai" \
  "npm install lodash" "npm i -D vitest" "rm -rf src" "rm -fr /" \
  "git reset --hard HEAD" "git checkout -- src/app" "git stash" "git push origin master" \
  "git commit -m wip" "gh pr create --fill" \
  "curl -X POST https://api.example.com/hook -d x=1"; do
  cmdcheck 2 "$blocked"
done
cmdcheck 0 "git commit -m 'feat: x'" --allow-git
cmdcheck 2 "git push --force origin master" --allow-git
cmdcheck 2 "cat .env.local" --allow-git

# 5. diff-guard catches seeded shortcuts. Runs in a throwaway clone; never in this checkout.
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
if git clone -q --no-hardlinks "$root" "$scratch/repo" && cd "$scratch/repo"; then
  CLAUDE_PROJECT_DIR="$scratch/repo" "$root/.claude/scripts/diff-guard.sh" >/dev/null 2>&1 \
    && ok "diff-guard passes a clean tree" || bad "diff-guard fails a clean tree"
  printf 'export const x = (y as any);\n// @ts-ignore\nconst k = process.env.SEEDED_UNDOCUMENTED_VAR;\n' > src/lib/seeded-bad.ts
  first_test="$(git ls-files 'tests/*.ts' | head -1)"
  echo "test.only('seeded', () => {});" >> "$first_test"
  first_migration="$(git ls-files 'supabase/migrations/*.sql' | head -1)"
  echo "-- seeded edit" >> "$first_migration"
  out="$(CLAUDE_PROJECT_DIR="$scratch/repo" "$root/.claude/scripts/diff-guard.sh" 2>&1)"
  [ $? -eq 1 ] && ok "diff-guard exits 1 on seeded shortcuts" || bad "diff-guard did not fail seeded shortcuts"
  for rule in "TypeScript suppression" "explicit any" "focused, skipped" "existing migration edited" "SEEDED_UNDOCUMENTED_VAR"; do
    grep -q "$rule" <<<"$out" && ok "diff-guard rule: $rule" || bad "diff-guard missed: $rule"
  done
  cd "$root" || exit 2
else
  bad "could not create a scratch clone for diff-guard checks"
fi

echo
[ "$failures" -eq 0 ] && echo "check-agent-team: all checks passed" || echo "check-agent-team: $failures failure(s)"
[ "$failures" -eq 0 ]
