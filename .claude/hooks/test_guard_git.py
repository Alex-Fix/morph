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

    # Bypasses found in the security review
    def test_git_dir_and_work_tree_options_are_followed(self):
        gitdir = os.path.join(self.main, ".git")
        self.assertBlocked(f"git --git-dir={gitdir} --work-tree={self.main} commit -m x")
        self.assertBlocked(f"git --git-dir {gitdir} commit -m x")

    def test_env_prefix_git_dir_is_followed(self):
        self.assertBlocked(f"GIT_DIR={self.main}/.git git commit -m x")
        self.assertBlocked(f"env GIT_DIR={self.main}/.git GIT_WORK_TREE={self.main} git commit -m x")

    def test_relative_dash_c_after_cd_is_followed(self):
        parent, name = os.path.split(self.main)
        self.assertBlocked(f"cd {parent} && git -C {name} commit -m x")

    def test_wrappers_and_keywords_are_seen_through(self):
        for prefix in ("command", "nice -n 5", "time", "exec", "sudo -u nobody", "nohup", "timeout 30", "env -i", "xargs"):
            with self.subTest(prefix=prefix):
                self.assertBlocked(f"cd {self.main} && {prefix} git commit -m x")
        self.assertBlocked(f"cd {self.main}; if true; then git push; fi")
        self.assertBlocked(f"cd {self.main} && {{ git commit -m x; }}")
        self.assertBlocked(f"for i in 1; do git -C {self.main} commit -m x; done")

    def test_backslash_newline_is_joined(self):
        self.assertBlocked(f"git -C {self.main} \\\ncommit -m x")
        self.assertBlocked("git push \\\n  --force origin feat/ticket")

    def test_here_string_and_shift_are_not_heredocs(self):
        self.assertBlocked(f"cat <<< EOF; git -C {self.main} commit -m x")
        self.assertBlocked(f"echo $((1<<2)); git -C {self.main} commit -m x")

    def test_push_all_and_repo_are_blocked(self):
        self.assertBlocked("git push --all origin")
        self.assertBlocked("git push --repo=origin")
        self.assertBlocked("git push --repo origin")

    def test_no_verify_is_blocked_everywhere(self):
        self.assertBlocked("git commit --no-verify -m x")
        self.assertBlocked("git commit -nm x")
        self.assertBlocked("git commit -an -m x")
        self.assertBlocked("git push --no-verify origin feat/ticket")
        self.assertAllowed("git commit -m 'no -n here' -a")
        self.assertAllowed("git commit -am note")

    def test_hooks_path_cannot_be_changed(self):
        self.assertBlocked("git -c core.hooksPath=/dev/null commit -m x")
        self.assertBlocked("git -c core.hookspath=/tmp push origin feat/ticket")
        self.assertBlocked("git config core.hooksPath /dev/null")
        self.assertBlocked("git config --unset core.hooksPath")
        self.assertBlocked("git config --local core.HooksPath x")
        self.assertAllowed("git config --get user.name")

    def test_errors_fail_closed_for_commit_and_push_only(self):
        payload = json.dumps({"tool_input": {"command": 123}, "cwd": self.feature})
        out = subprocess.run([sys.executable, HOOK], input=payload, capture_output=True, text=True)
        self.assertEqual(out.returncode, 0)  # not a commit or push: open
        raw = '{"tool_input": {"command": "git commit -m x"}, "cwd": ' + json.dumps(self.feature) + ", broken"
        out = subprocess.run([sys.executable, HOOK], input=raw, capture_output=True, text=True)
        self.assertEqual(out.returncode, 2)  # mentions git commit but cannot be checked: closed
        self.assertIn("could not check", out.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
