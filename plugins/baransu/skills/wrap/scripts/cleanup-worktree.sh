#!/usr/bin/env bash
set -u

if [ "$#" -ne 4 ]; then
  echo "usage: bash cleanup-worktree.sh WORKTREE_PATH BRANCH SAFE_REF MAIN_REPO" >&2
  exit 2
fi

WORKTREE_PATH="$1"
BRANCH="$2"
SAFE_REF="$3"
MAIN_REPO="$4"

if ! git -C "$MAIN_REPO" merge-base --is-ancestor "$BRANCH" "$SAFE_REF" 2>/dev/null; then
  echo "GATE_FAIL branch=$BRANCH safe_ref=$SAFE_REF"
  exit 1
fi

posix_worktree_lines() {
  if command -v cygpath >/dev/null 2>&1; then
    local line
    while IFS= read -r line; do
      case "$line" in
        "worktree "*) printf 'worktree %s\n' "$(cygpath -u "${line#worktree }")" ;;
        *) printf '%s\n' "$line" ;;
      esac
    done
  else
    cat
  fi
}

tier3_guarded_rm() {
  local wt_real porcelain main_toplevel main_real
  if [ -n "$WORKTREE_PATH" ] && [ "$WORKTREE_PATH" != "/" ] && [ -e "$WORKTREE_PATH/.git" ]; then
    wt_real=$(realpath "$WORKTREE_PATH" 2>/dev/null) || wt_real=""
    porcelain=$(git -C "$MAIN_REPO" worktree list --porcelain 2>/dev/null | posix_worktree_lines) || porcelain=""
    main_toplevel=$(printf '%s\n' "$porcelain" | sed -n 's/^worktree //p' | head -n 1)
    main_real=$(realpath "$main_toplevel" 2>/dev/null) || main_real=""
    if [ -n "$wt_real" ] && [ -n "$main_real" ] \
      && [ "$wt_real" != "$main_real" ] \
      && printf '%s\n' "$porcelain" | grep -qxF "worktree $wt_real"; then
      rm -rf "$WORKTREE_PATH" && git -C "$MAIN_REPO" worktree prune
      return $?
    fi
  fi
  echo "GUARD_REFUSED path=$WORKTREE_PATH"
  return 1
}

git -C "$MAIN_REPO" worktree remove "$WORKTREE_PATH" 2>/dev/null \
  || git -C "$MAIN_REPO" worktree remove --force "$WORKTREE_PATH" 2>/dev/null \
  || tier3_guarded_rm \
  || exit 1

if ! git -C "$MAIN_REPO" branch -D "$BRANCH" 2>/dev/null; then
  echo "BRANCH_DELETE_FAILED branch=$BRANCH"
  exit 1
fi

echo "REMOVED worktree=$WORKTREE_PATH branch=$BRANCH"
exit 0
