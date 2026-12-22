# Morph agent team

Two layers. Shared generic agents live in a local repository, `~/projects/claude-agents`, and are linked into `~/.claude/agents/` by its `install.sh`, so every project on this machine uses the same ones. Morph's own agents, skills and hook live here in `.claude/`. A project agent with the same name as a shared one overrides it, so Morph does not reuse the shared names. Project facts the shared agents need (checks, board ids, dev-site commands, ports, languages) are in the root `CLAUDE.md`.

## Roster

| Phase | Agent | Layer | Model | Tools | Does |
| --- | --- | --- | --- | --- | --- |
| Lead | `team-lead` | Morph | sonnet | read, Bash, Agent | Takes a Todo ticket, creates the worktree, runs the gates, opens the PR |
| Plan | `architect` | shared | opus | read-only | Design note draft, options and trade-offs, owner decisions, build split |
| Build | `web-developer` | Morph | opus | read + Edit/Write | `web/` (Angular, workers, PWA, Morph side of the handoff) |
| Build | `api-developer` | Morph | opus | read + Edit/Write | `server/` (.NET minimal API, Dapper.AOT, Native AOT) |
| Build | `extension-developer` | Morph | opus | read + Edit/Write | `extension/` (MV3, protocol, permissions, injected code, locales, store text) |
| Build | `i18n-docs` | shared | sonnet | read + Edit/Write | Translations, privacy page, READMEs, store text, saves design notes |
| Verify | `code-reviewer` | shared | opus | read-only | Correctness, races, privacy, permissions, compatibility, docs vs behaviour, i18n parity |
| Verify | `security-reviewer` | shared | opus | read-only | Threat model and ranked findings when messaging, storage, permissions, dependencies, injected code or file handling change |
| Verify | `ui-reviewer` | shared | sonnet | read-only | Looks at the UI in Chrome (widths, themes, states, keyboard, contrast) |
| Verify | `tester` | shared | sonnet | read + Edit/Write | Writes missing tests, runs all suites and Playwright e2e in the worktree |
| Any | `debugger` | shared | opus | read + Edit | Root cause and smallest fix for an unclear failure |
| Ship | `release-ops` | shared | sonnet | read-only + Bash | Watches CI; on the owner's "merge": squash-merge, dev site, board, worktree cleanup |

Skills (`.claude/skills/`), loaded by the agents for the area they touch: `angular-conventions`, `dotnet-conventions`, `ux-ui-review` (also how to serve and drive the app for a UI review), `security-privacy-review` (also the extension checks and the tests that prove privacy), `seo-discoverability`, `icon-design`.

## Flow and gates

```
Todo (owner) -> team-lead: In Progress, worktree ~/projects/morph-<slug>
  PLAN    architect drafts the design note          GATE 1: owner approves (i18n-docs saves it)
  BUILD   web-/api-/extension-developer, i18n-docs  checks green before each commit
  VERIFY  code-reviewer + tester (+ security-reviewer, ui-reviewer when relevant), in parallel
                                                    GATE 2: every must-fix fixed and re-reviewed
  PR      team-lead pushes the ticket branch and opens the PR
  SHIP    release-ops watches CI                    GATE 3: CI green
                                                    GATE 4: owner says "merge"
          release-ops: gh pr merge --squash --delete-branch, pull main, npm ci + restart :4200 if the
          lock file changed, board -> Done, remove the worktree
```

## Rules every agent carries

Worktree only (never edit or switch `~/projects/morph`, it serves the :4200 dev site); lint, typecheck and tests before each commit; report as what was built / files / test results / untested paths / owner decisions; never push to main, merge or force-push unless `release-ops` was told "merge"; no attribution lines; never read or commit `.env` files; temp files in the scratchpad.

## Guard rail

`.claude/settings.json` runs `.claude/hooks/guard-git.py` before every Bash call. It blocks `git commit` and `git push` when the target repository is on `main` or `master`, any force push (`--force`, `-f`, `--force-with-lease`, `--mirror`, `+refspec`) and pushes to `main`. Tests: `python3 .claude/hooks/test_guard_git.py`. The settings also turn off attribution lines. No permission allowlists are set here.
