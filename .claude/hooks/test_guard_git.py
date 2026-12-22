#!/usr/bin/env python3
"""Tests for guard-git.py. Run: python3 .claude/hooks/test_guard_git.py

Builds two throwaway repositories in the temp directory (set TMPDIR to your scratchpad): one on
main, one on a feature branch, and feeds the hook the same JSON Claude Code sends.
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest

HOOK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "guard-git.py")


def make_repo(path, branch):
    os.makedirs(path)
    run = lambda *a: subprocess.run(["git", "-C", path, *a], check=True, capture_output=True)
    run("init", "-q", "-b", branch)
    run("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "init")


class GuardGitTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.main = os.path.join(cls.tmp.name, "morph")
        cls.feature = os.path.join(cls.tmp.name, "morph-ticket")
        cls.master = os.path.join(cls.tmp.name, "old")
        make_repo(cls.main, "main")
        make_repo(cls.feature, "feat/ticket")
        make_repo(cls.master, "master")

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def hook(self, command, cwd=None):
        payload = {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": cwd or self.feature}
        out = subprocess.run([sys.executable, HOOK], input=json.dumps(payload), capture_output=True, text=True)
        return out.returncode, out.stderr

    def assertBlocked(self, command, cwd=None):
        code, err = self.hook(command, cwd)
        self.assertEqual(code, 2, f"expected block: {command!r}")
        self.assertIn("Blocked by .claude/hooks/guard-git.py", err)

    def assertAllowed(self, command, cwd=None):
        code, err = self.hook(command, cwd)
        self.assertEqual(code, 0, f"expected allow: {command!r} ({err})")

    # On main or master
    def test_commit_on_main_is_blocked(self):
        self.assertBlocked('git commit -m "x"', self.main)

    def test_push_on_main_is_blocked(self):
        self.assertBlocked("git push", self.main)

    def test_commit_on_master_is_blocked(self):
        self.assertBlocked("git commit -am x", self.master)

    def test_cd_into_main_checkout_is_followed(self):
        self.assertBlocked(f"cd {self.main} && git add -A && git commit -m x")

    def test_git_dash_c_into_main_checkout_is_followed(self):
        self.assertBlocked(f"git -C {self.main} commit -m x")

    def test_bash_dash_c_is_inspected(self):
        self.assertBlocked(f"bash -c 'cd {self.main}; git push origin HEAD'")

    def test_heredoc_message_on_main_is_blocked(self):
        self.assertBlocked(f"cd {self.main} && git commit -F - <<'EOF'\nIt's a fix\nEOF")

    def test_command_substitution_message_is_handled(self):
        cmd = "git commit -m \"$(cat <<'EOF'\nFix: don't push --force\nEOF\n)\""
        self.assertBlocked(cmd, self.main)
        self.assertAllowed(cmd, self.feature)

    def test_unbalanced_quotes_fall_back_to_coarse_check(self):
        self.assertBlocked(f"cd {self.main} && git commit -m \"it's")

    # Force pushes and pushes to main from anywhere
    def test_force_push_is_blocked_on_a_feature_branch(self):
        for flags in ("--force", "-f", "--force-with-lease", "--force-with-lease=origin/x", "-uf", "--mirror"):
            with self.subTest(flags=flags):
                self.assertBlocked(f"git push {flags} origin feat/ticket")

    def test_plus_refspec_is_blocked(self):
        self.assertBlocked("git push origin +feat/ticket")

    def test_push_to_main_from_a_feature_branch_is_blocked(self):
        for spec in ("main", "HEAD:main", "feat/ticket:refs/heads/main", "HEAD:master"):
            with self.subTest(spec=spec):
                self.assertBlocked(f"git push origin {spec}")

    # Allowed
    def test_commit_and_push_on_a_feature_branch_are_allowed(self):
        self.assertAllowed('git add -A && git commit -m "Add tests"')
        self.assertAllowed("git push -u origin feat/ticket")
        self.assertAllowed(f"git -C {self.feature} push origin HEAD")

    def test_read_only_git_on_main_is_allowed(self):
        for cmd in ("git status", "git log --oneline -5", "git pull --ff-only", "git diff main...HEAD", "git worktree add ../x -b feat/x"):
            with self.subTest(cmd=cmd):
                self.assertAllowed(cmd, self.main)

    def test_words_in_a_heredoc_are_not_commands(self):
        self.assertAllowed("git commit -F - <<'EOF'\nDo not git push --force to main\nEOF")

    def test_quoted_text_is_not_a_command(self):
        self.assertAllowed('echo "git push --force origin main"', self.main)
        self.assertAllowed('git commit -m "explain why git push -f is bad"')

    def test_gh_pr_merge_is_not_this_hooks_business(self):
        self.assertAllowed("gh pr merge 12 --squash --delete-branch", self.main)

    def test_non_git_and_bad_input(self):
        self.assertAllowed("ls -la", self.main)
        out = subprocess.run([sys.executable, HOOK], input="not json", capture_output=True, text=True)
        self.assertEqual(out.returncode, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
