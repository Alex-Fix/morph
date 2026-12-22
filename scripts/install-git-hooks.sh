#!/bin/sh
# One-time setup per clone: use the versioned hooks in .githooks/ (refuse commits on main and
# pushes to main or force pushes). Worktrees share the setting. Safe to run again.
set -eu
repo=$(git -C "$(dirname "$0")/.." rev-parse --show-toplevel)
current=$(git -C "$repo" config --get core.hooksPath || true)
if [ "$current" = ".githooks" ]; then
  echo "core.hooksPath is already .githooks in $repo"
  exit 0
fi
[ -n "$current" ] && echo "core.hooksPath was '$current'; replacing it"
git -C "$repo" config core.hooksPath .githooks
chmod +x "$repo/.githooks/"*
echo "core.hooksPath set to .githooks in $repo (pre-commit, pre-push)"
