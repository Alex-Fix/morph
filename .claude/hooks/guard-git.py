#!/usr/bin/env python3
"""PreToolUse hook for Bash: stop commits and pushes on main, and any force push.

Claude Code sends the tool call as JSON on stdin ({"tool_input": {"command": ...}, "cwd": ...}).
Exit code 2 blocks the call and shows stderr to the agent; exit code 0 lets it run.

Blocked:
  - `git commit` or `git push` while the repository's current branch is main or master
  - `git push` with --force, -f, --force-with-lease, --force-if-includes, --mirror or a +refspec
  - `git push` whose refspec targets main or master (for example `origin HEAD:main`)

The repository is the one the command acts on: `git -C <dir>`, else the last `cd <dir>` before it,
else the hook's cwd. Work belongs in a ticket worktree (~/projects/morph-<slug>); only release-ops
merges, through `gh pr merge`, after the owner says "merge".
"""

import json
import os
import re
import shlex
import subprocess
import sys

PROTECTED = {"main", "master"}
SEPARATORS = {"&&", "||", ";", "|", "&", "\n", "(", ")"}
FORCE_FLAGS = {"--force", "-f", "--force-with-lease", "--force-if-includes", "--mirror"}


HEREDOC = re.compile(r"<<-?\s*(['\"]?)(\w+)\1")


def strip_heredocs(command):
    """Drop here-document bodies (commit messages and the like): they are data, not commands."""
    lines, out, end = command.split("\n"), [], None
    for line in lines:
        if end is not None:
            if line.strip() == end:
                end = None
            continue
        match = HEREDOC.search(line)
        out.append(HEREDOC.sub("", line))
        if match:
            end = match.group(2)
    return "\n".join(out)


def segments(command):
    """Split a shell command into simple commands (lists of words)."""
    lexer = shlex.shlex(command.replace("\n", " ; "), posix=True, punctuation_chars=";&|()")
    lexer.whitespace_split = True
    current = []
    for token in lexer:
        if token in SEPARATORS or set(token) <= set(";&|()"):
            if current:
                yield current
            current = []
        else:
            current.append(token)
    if current:
        yield current


def current_branch(directory):
    try:
        out = subprocess.run(
            ["git", "-C", directory, "symbolic-ref", "--short", "-q", "HEAD"],
            capture_output=True, text=True, timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    return out.stdout.strip()


def parse_git(words, cwd):
    """Return (directory, subcommand, args) for a git invocation, or None."""
    i = 0
    while i < len(words) and "=" in words[i] and not words[i].startswith("-"):
        i += 1  # VAR=value prefixes
    if i >= len(words) or os.path.basename(words[i]) != "git":
        return None
    i += 1
    directory = cwd
    while i < len(words) and words[i].startswith("-"):
        opt = words[i]
        if opt == "-C" and i + 1 < len(words):
            directory = os.path.join(directory, os.path.expanduser(words[i + 1]))
            i += 2
        elif opt in ("-c", "--git-dir", "--work-tree", "--namespace") and i + 1 < len(words):
            i += 2
        else:
            i += 1
    if i >= len(words):
        return None
    return directory, words[i], words[i + 1:]


def push_problem(args):
    for arg in args:
        if arg in FORCE_FLAGS or arg.startswith("--force-with-lease="):
            return "force push is not allowed"
        if arg.startswith("-") and not arg.startswith("--") and "f" in arg[1:]:
            return "force push is not allowed"
    refspecs = [a for a in args if not a.startswith("-")][1:]  # first one is the remote
    for spec in refspecs:
        if spec.startswith("+"):
            return "force push (+refspec) is not allowed"
        target = spec.split(":")[-1].removeprefix("refs/heads/")
        if target in PROTECTED:
            return f"pushing to {target} is not allowed"
    return None


def check(command, cwd):
    """Return a reason to block, or None."""
    directory = cwd
    for words in segments(command):
        if words[0] == "cd" and len(words) > 1:
            directory = os.path.join(directory, os.path.expanduser(words[1]))
            continue
        if words[0] in ("bash", "sh") and "-c" in words[:-1]:
            reason = check(words[words.index("-c") + 1], directory)
            if reason:
                return reason
            continue
        parsed = parse_git(words, directory)
        if not parsed:
            continue
        repo, sub, args = parsed
        if sub not in ("commit", "push"):
            continue
        if sub == "push":
            reason = push_problem(args)
            if reason:
                return reason
        branch = current_branch(repo)
        if branch in PROTECTED:
            return f"`git {sub}` on {branch} is not allowed (repository {repo})"
    return None


def coarse_check(command, cwd):
    """Used only when the command cannot be tokenised. Errs on the side of blocking."""
    if not re.search(r"\bgit\b[^\n]*\b(commit|push)\b", command):
        return None
    if re.search(r"\bgit\b[^\n]*\bpush\b[^\n]*(\s--force|\s-\w*f|\s\+\S|\s--mirror)", command):
        return "force push is not allowed"
    dirs = [cwd] + [os.path.join(cwd, os.path.expanduser(d)) for d in re.findall(r"(?:\bcd|-C)\s+(\S+)", command)]
    for directory in dirs:
        branch = current_branch(directory)
        if branch in PROTECTED:
            return f"`git commit`/`git push` near {branch} is not allowed (repository {directory})"
    return None


def main():
    try:
        data = json.load(sys.stdin)
    except json.JSONDecodeError:
        return 0
    command = (data.get("tool_input") or {}).get("command") or ""
    if "git" not in command:
        return 0
    cwd = data.get("cwd") or os.getcwd()
    command = strip_heredocs(command)
    try:
        reason = check(command, cwd)
    except ValueError:  # quoting we cannot parse: fall back to a coarse check
        reason = coarse_check(command, cwd)
    if reason:
        print(
            f"Blocked by .claude/hooks/guard-git.py: {reason}. "
            "Commit on a ticket branch in its worktree (~/projects/morph-<slug>); "
            "never commit or push on main and never force-push. "
            "Merging is release-ops' job, with `gh pr merge --squash`, after the owner says \"merge\".",
            file=sys.stderr,
        )
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
