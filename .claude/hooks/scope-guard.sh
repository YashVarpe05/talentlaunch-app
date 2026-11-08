#!/usr/bin/env bash
# PreToolUse guard for Write/Edit/MultiEdit/NotebookEdit.
# Usage: scope-guard.sh <allowed-prefix-or-glob>...
# Allows a write only when the target, relative to the project root, equals or sits under one of
# the arguments (shell glob patterns such as 'src/lib/resume-*' are allowed). Exit 2 blocks the
# tool call and returns the reason to the agent.
set -euo pipefail

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
input="$(cat)"
file="$(jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' <<<"$input")"
[ -z "$file" ] && exit 0

case "$file" in
  /*) ;;
  *) file="$root/$file" ;;
esac
abs="$(realpath -m -- "$file" 2>/dev/null || printf '%s' "$file")"

if [[ "$abs" != "$root"/* ]]; then
  echo "scope-guard: $abs is outside the project. Report it to the lead instead of writing it." >&2
  exit 2
fi
rel="${abs#"$root"/}"

for allowed in "$@"; do
  # Unquoted on purpose so arguments act as glob patterns.
  # shellcheck disable=SC2254
  case "$rel" in
    $allowed | $allowed/*) exit 0 ;;
  esac
done

echo "scope-guard: '$rel' is outside this agent's write scope ($*). Leave it unchanged and list it under RISKS / FOLLOW-UPS so the lead can route it to the owning agent." >&2
exit 2
