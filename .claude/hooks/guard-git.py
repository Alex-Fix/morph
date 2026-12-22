#!/usr/bin/env python3
"""PreToolUse hook for Bash: guards against accidental commits and pushes on main and force pushes.

This is the first line only. The real control is git itself: the versioned hooks in .githooks/
(installed once with scripts/install-git-hooks.sh) refuse commits on main and pushes to main.
This script also stops the ways an agent could switch those hooks off.

Claude Code sends the tool call as JSON on stdin ({"tool_input": {"command": ...}, "cwd": ...}).
Exit code 2 blocks the call and shows stderr to the agent; exit code 0 lets it run.

Blocked:
  - `git commit` or `git push` while the target repository's current branch is main or master
  - `git push` with --force, -f, --force-with-lease, --force-if-includes, --mirror, --all, --repo,
    a +refspec, or a refspec that targets main or master
  - `--no-verify` (and `commit -n`), `-c core.hooksPath=...`, `git config ... core.hooksPath`

The repository is the one the command acts on: `git -C <dir>` / `--git-dir` / `--work-tree` /
`GIT_DIR=` prefixes, else the last `cd <dir>` before it, else the hook's cwd. If anything goes wrong
while checking a command that mentions `git ... commit|push`, the hook blocks (fails closed for those
two verbs, open for everything else).
"""

import json
import os
import re
import shlex
import subprocess
import sys

PROTECTED = {"main", "master"}
PUNCT = set(";&|()")
FORCE_FLAGS = {"--force", "-f", "--force-with-lease", "--force-if-includes", "--mirror", "--all"}
# Words that run a later word as a command; the git call may come anywhere after them.
WRAPPERS = {"command", "env", "nice", "time", "xargs", "exec", "sudo", "nohup", "timeout"}
# Shell keywords that may sit in front of a command.
KEYWORDS = {"{", "}", "if", "then", "do", "else", "elif", "while", "until", "!"}
GIT_VERBS = re.compile(r"\bgit\b.*\b(commit|push)\b", re.S)
HOOK_BYPASS = re.compile(r"--no-verify|core\.hookspath", re.I)
HEREDOC = re.compile(r"(?<!<)<<-?\s*(['\"]?)(\w+)\1(?!<)")
# Short options of `git commit` that take a value: the rest of a cluster after them is the value.
COMMIT_VALUE_OPTS = set("mFCctS")


class Blocked(Exception):
    pass


def strip_heredocs(command):
    """Drop here-document bodies (commit messages and the like): they are data, not commands."""
    out, end = [], None
    for line in command.split("\n"):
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
        if set(token) <= PUNCT:
            if current:
                yield current
            current = []
        else:
            current.append(token)
    if current:
        yield current


def is_assignment(word):
    return re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", word) is not None


def find_git(words):
    """Return (env assignments, words starting at git), or None if this is not a git call."""
    env, i = {}, 0
    while i < len(words) and (words[i] in KEYWORDS or is_assignment(words[i])):
        if is_assignment(words[i]):
            key, value = words[i].split("=", 1)
            env[key] = value
        i += 1
    if i >= len(words):
        return None
    if os.path.basename(words[i]) == "git":
        return env, words[i:]
    if os.path.basename(words[i]) in WRAPPERS:
        for j in range(i + 1, len(words)):
            if is_assignment(words[j]):
                key, value = words[j].split("=", 1)
                env[key] = value
            elif os.path.basename(words[j]) == "git":
                return env, words[j:]
    return None


def parse_git(words):
    """Split `git <global options> <sub> <args>` into (global options, sub, args)."""
    i, opts = 1, []
    while i < len(words) and words[i].startswith("-"):
        if words[i] in ("-C", "-c", "--git-dir", "--work-tree", "--namespace") and i + 1 < len(words):
            opts += [words[i], words[i + 1]]
            i += 2
        else:
            opts.append(words[i])
            i += 1
    sub = words[i] if i < len(words) else ""
    return opts, sub, words[i + 1:]


def current_branch(directory, opts, env):
    """Branch of the repository git would act on, with the same -C/--git-dir/--work-tree/env."""
    passthrough, i = [], 0
    while i < len(opts):
        if opts[i] in ("-C", "--git-dir", "--work-tree") and i + 1 < len(opts):
            passthrough += [opts[i], os.path.expanduser(opts[i + 1])]
            i += 2
            continue
        if opts[i].startswith(("--git-dir=", "--work-tree=")):
            key, value = opts[i].split("=", 1)
            passthrough.append(f"{key}={os.path.expanduser(value)}")
        i += 1
    git_env = {k: os.path.expanduser(v) for k, v in env.items() if k.startswith("GIT_")}
    out = subprocess.run(
        ["git", *passthrough, "symbolic-ref", "--short", "-q", "HEAD"],
        cwd=directory if os.path.isdir(directory) else None,
        capture_output=True, text=True, timeout=5, env=dict(os.environ, **git_env),
    )
    return out.stdout.strip()


def check_hooks_path(opts, sub, args):
    for i, opt in enumerate(opts):
        value = opts[i + 1] if opt == "-c" and i + 1 < len(opts) else opt
        if opt.startswith("-c") and "core.hookspath" in value.lower():
            raise Blocked("overriding core.hooksPath is not allowed")
    if sub == "config" and any("core.hookspath" in a.lower() for a in args):
        raise Blocked("changing core.hooksPath is not allowed; use scripts/install-git-hooks.sh")


def check_push(args):
    for arg in args:
        if arg in FORCE_FLAGS or arg.startswith("--force-with-lease="):
            raise Blocked(f"`git push {arg}` is not allowed")
        if arg == "--repo" or arg.startswith("--repo="):
            raise Blocked("`git push --repo` is not allowed")
        if arg.startswith("-") and not arg.startswith("--") and "f" in arg[1:]:
            raise Blocked("force push is not allowed")
    refspecs = [a for a in args if not a.startswith("-")][1:]  # the first one is the remote
    for spec in refspecs:
        if spec.startswith("+"):
            raise Blocked("force push (+refspec) is not allowed")
        target = spec.split(":")[-1].removeprefix("refs/heads/")
        if target in PROTECTED:
            raise Blocked(f"pushing to {target} is not allowed")


def check_commit(args):
    for arg in args:
        if arg.startswith("-") and not arg.startswith("--"):
            for ch in arg[1:]:
                if ch in COMMIT_VALUE_OPTS:
                    break
                if ch == "n":
                    raise Blocked("`git commit -n` (no-verify) is not allowed")


def check(command, cwd):
    """Raise Blocked with a reason, or return."""
    directory = cwd
    for words in segments(command):
        if words[0] == "cd" and len(words) > 1:
            directory = os.path.join(directory, os.path.expanduser(words[1]))
            continue
        shell = [w for w in words if w not in KEYWORDS]
        if shell and os.path.basename(shell[0]) in ("bash", "sh") and "-c" in shell[:-1]:
            check(shell[shell.index("-c") + 1], directory)
            continue
        found = find_git(words)
        if not found:
            continue
        env, git_words = found
        opts, sub, args = parse_git(git_words)
        check_hooks_path(opts, sub, args)
        if sub not in ("commit", "push"):
            continue
        if "--no-verify" in args:
            raise Blocked("`--no-verify` is not allowed")
        if sub == "push":
            check_push(args)
        else:
            check_commit(args)
        branch = current_branch(directory, opts, env)
        if branch in PROTECTED:
            raise Blocked(f"`git {sub}` on {branch} is not allowed (repository {directory})")


def coarse_check(command, cwd):
    """Used only when the command cannot be tokenised. Errs on the side of blocking."""
    if HOOK_BYPASS.search(command):
        raise Blocked("`--no-verify` or core.hooksPath changes are not allowed")
    if not GIT_VERBS.search(command):
        return
    if re.search(r"\bpush\b.*(\s--force|\s-\w*f|\s\+\S|\s--mirror|\s--all|\s--repo)", command, re.S):
        raise Blocked("force push is not allowed")
    dirs = [cwd] + [os.path.join(cwd, os.path.expanduser(d)) for d in re.findall(r"(?:\bcd|-C)\s+(\S+)", command)]
    for directory in dirs:
        if current_branch(directory, [], {}) in PROTECTED:
            raise Blocked(f"`git commit`/`git push` near a protected branch (repository {directory})")


def block(reason):
    print(
        f"Blocked by .claude/hooks/guard-git.py: {reason}. "
        "Commit on a ticket branch in its worktree (~/projects/morph-<slug>); "
        "never commit or push on main, never force-push, never skip or replace the git hooks. "
        "Merging is release-ops' job, with `gh pr merge --squash`, after the owner says \"merge\".",
        file=sys.stderr,
    )
    return 2


def main(raw):
    data = json.loads(raw)
    command = (data.get("tool_input") or {}).get("command") or ""
    if "git" not in command:
        return 0
    cwd = data.get("cwd") or os.getcwd()
    command = strip_heredocs(command.replace("\\\n", " "))
    try:
        try:
            check(command, cwd)
        except ValueError:  # quoting we cannot parse
            coarse_check(command, cwd)
    except Blocked as reason:
        return block(str(reason))
    return 0


if __name__ == "__main__":
    raw = sys.stdin.read()
    try:
        code = main(raw)
    except Exception as error:  # fail closed for commit, push and hook bypasses; open for the rest
        code = 0
        if GIT_VERBS.search(raw) or HOOK_BYPASS.search(raw):
            code = block(f"the guard could not check this command ({type(error).__name__})")
    sys.exit(code)
