# Tasks: Self-Improving Harness (RSI)

Tasks are ordered by dependency. Each task has explicit acceptance criteria and a verification step.

---

## Phase 1: Directory Bootstrap

- [ ] **Task: Create harness directory structure**
  - Acceptance: All directories and placeholder files exist at `~/.claude/harness/` as specified in SPEC.md
  - Verify: `find ~/.claude/harness -type f | sort` matches expected file list
  - Files: `~/.claude/harness/` (all subdirectories and placeholder files)

- [ ] **Task: Initialize git repo in harness directory**
  - Acceptance: `~/.claude/harness/` is a git repo with initial commit
  - Verify: `git -C ~/.claude/harness log --oneline` shows initial commit
  - Files: `~/.claude/harness/.git/`

- [ ] **Task: Write `rsi` CLI entry point**
  - Acceptance: `rsi` command is on PATH and `rsi --help` shows usage
  - Verify: `rsi --help` prints usage with eval, mutate, rollback, signal, test, cron subcommands
  - Files: `bin/rsi` (Node.js or shell script)

- [ ] **Task: Implement `rsi test sanity`**
  - Acceptance: Checks all expected files/dirs exist; exits 0 if clean, non-zero if missing
  - Verify: `rsi test sanity` exits 0; delete one file, run again, expect non-zero
  - Files: `bin/rsi`, `lib/test-sanity.js`

---

## Phase 2: Eval Runner

- [ ] **Task: Write eval case format spec**
  - Acceptance: `evals/cases/` contains well-formed markdown files with `type`, `expected`, and task prompt
  - Verify: At least 3 sample eval cases exist (manually created for bootstrap)
  - Files: `evals/cases/*.md`, `evals/eval-manifest.yaml`

- [ ] **Task: Implement `lib/scorer.js`**
  - Acceptance: Weighted scoring works (coding: 0.5, research: 0.3, review: 0.2); handles pass/fail/partial
  - Verify: Unit test with known inputs produces expected weighted score
  - Files: `lib/scorer.js`, `lib/scorer.test.js`

- [ ] **Task: Implement `lib/eval-runner.js`**
  - Acceptance: Runs all eval cases in `evals/eval-manifest.yaml`, produces per-case scores
  - Verify: `rsi eval run` completes, writes `scores/eval-scores.json` with per-case and weighted scores
  - Files: `lib/eval-runner.js`

- [ ] **Task: Implement `rsi eval run`**
  - Acceptance: CLI command runs eval runner and prints summary to stdout
  - Verify: `rsi eval run` shows per-case results and weighted total
  - Files: `bin/rsi` (eval run subcommand)

- [ ] **Task: Implement `rsi eval score --history`**
  - Acceptance: Shows score history from `scores/eval-scores.json`
  - Verify: After 2 eval runs, `rsi eval score --history` shows both runs
  - Files: `bin/rsi` (eval score subcommand)

---

## Phase 3: Signal Store

- [ ] **Task: Implement `lib/signal-store.js`**
  - Acceptance: Can write explicit signals, read signals by task, list all signals
  - Verify: Unit test: write signal, read it back, verify fields
  - Files: `lib/signal-store.js`, `lib/signal-store.test.js`

- [ ] **Task: Implement `rsi signal add`**
  - Acceptance: `rsi signal add --task X --signal Y --value 0.8` creates JSON in `signals/explicit/`
  - Verify: Signal file exists and is parseable; `rsi signal list` shows it
  - Files: `bin/rsi` (signal add subcommand)

- [ ] **Task: Implement `rsi signal list`**
  - Acceptance: Lists all signals (explicit and implicit) with task, signal type, value
  - Verify: After adding a signal, `rsi signal list` shows it
  - Files: `bin/rsi` (signal list subcommand)

- [ ] **Task: Hook implicit signals into eval runner**
  - Acceptance: After each eval run, implicit signal JSON is written to `signals/implicit/`
  - Verify: Run `rsi eval run`, check `signals/implicit/` for new JSON file
  - Files: `lib/eval-runner.js`

---

## Phase 4: Mutator

- [ ] **Task: Write `strategies/mutator-prompt.md`**
  - Acceptance: Strategy prompt exists and describes how to generate mutation candidates from feedback
  - Verify: File exists and is non-empty; references feedback signals and harness state
  - Files: `strategies/mutator-prompt.md`

- [ ] **Task: Implement `lib/mutator.js`**
  - Acceptance: Generates 1–3 mutation candidates, applies highest-ranked one, creates pre-mutation git tag
  - Verify: `rsi mutate` completes without error; git tag created in harness repo
  - Files: `lib/mutator.js`

- [ ] **Task: Implement `rsi mutate`**
  - Acceptance: CLI runs mutator, applies mutation, runs eval, commits if improved, rolls back if degraded
  - Verify: Full cycle completes; check git log for mutation commit or rollback tag
  - Files: `bin/rsi` (mutate subcommand)

---

## Phase 5: Rollback

- [ ] **Task: Write `strategies/rollback-trigger.md`**
  - Acceptance: Trigger conditions documented (score drop ≥ 3pts, test failure, build break)
  - Verify: File exists and conditions are clear and testable
  - Files: `strategies/rollback-trigger.md`

- [ ] **Task: Implement `lib/rollback.js`**
  - Acceptance: `rollback(toTag)` resets to specified git tag, logs rollback event
  - Verify: After a mutation, `rsi rollback` to previous tag, verify file state reverted
  - Files: `lib/rollback.js`

- [ ] **Task: Implement `rsi rollback`**
  - Acceptance: CLI reverts to previous git state, prints what was reverted
  - Verify: Create a dummy mutation, run rollback, confirm files reverted
  - Files: `bin/rsi` (rollback subcommand)

- [ ] **Task: Implement `rsi rollback --to <tag>`**
  - Acceptance: Can rollback to any named mutation tag
  - Verify: `rsi rollback --list` shows available tags; `rsi rollback --to <tag>` reverts
  - Files: `bin/rsi` (rollback subcommand with --to flag)

- [ ] **Task: Implement `rsi history`**
  - Acceptance: Shows mutation history with timestamps, scores, and rollback count
  - Verify: After 2 mutations, `rsi history` shows both entries
  - Files: `bin/rsi` (history subcommand)

---

## Phase 6: Eval Case Generator

- [ ] **Task: Implement `lib/eval-generator.js`**
  - Acceptance: Parses `~/.claude/history.jsonl`, classifies tasks, writes eval cases to `evals/cases/`
  - Verify: Run generator, check `evals/cases/` has ≥ 10 new files, check `evals/eval-manifest.yaml` updated
  - Files: `lib/eval-generator.js`

- [ ] **Task: Implement `rsi eval generate`**
  - Acceptance: CLI extracts eval cases from history, deduplicates, writes to `evals/cases/`
  - Verify: `rsi eval generate` runs; `rsi eval run` scores the new cases
  - Files: `bin/rsi` (eval generate subcommand)

- [ ] **Task: Deduplication logic**
  - Acceptance: Similar tasks (fuzzy match on display text) are deduplicated, not duplicated
  - Verify: Run generator twice, check no duplicate eval cases created
  - Files: `lib/eval-generator.js`

---

## Phase 7: Cron Setup

- [ ] **Task: Implement `rsi cron install`**
  - Acceptance: Detects platform, adds `0 3 * * * rsi mutate` to crontab (Unix) or Task Scheduler (Windows)
  - Verify: Job present in crontab or Task Scheduler after running install
  - Files: `bin/rsi` (cron install subcommand)

- [ ] **Task: Implement `rsi cron uninstall`**
  - Acceptance: Removes the RSI cron job from the system scheduler
  - Verify: After uninstall, job is gone from crontab/Task Scheduler
  - Files: `bin/rsi` (cron uninstall subcommand)

- [ ] **Task: Implement `rsi cron status`**
  - Acceptance: Shows whether RSI cron job is installed and when it last ran
  - Verify: `rsi cron status` shows correct installed/not-installed state
  - Files: `bin/rsi` (cron status subcommand)

---

## Phase 8: CLAUDE.md

- [ ] **Task: Write `~/.claude/harness/CLAUDE.md`**
  - Acceptance: Harness has its own CLAUDE.md describing itself, the self-improvement loop, key files, boundaries
  - Verify: When Claude's cwd is `~/.claude/harness/`, it reads and understands the harness from CLAUDE.md
  - Files: `~/.claude/harness/CLAUDE.md`

---

## Integration & Polish

- [ ] **Task: Baseline establishment — run 2 eval baselines**
  - Acceptance: Before first mutation, 2 eval runs produce stable baseline scores
  - Verify: `rsi eval score --history` shows 2 runs with similar scores (within noise margin)
  - Files: `scores/eval-scores.json`

- [ ] **Task: First mutation cycle end-to-end**
  - Acceptance: Full cycle: `rsi mutate` → eval → score improvement → commit
  - Verify: Git log shows mutation commit; `rsi scores` shows improved score
  - Files: All harness files

- [ ] **Task: `rsi` man page / `--help` completeness**
  - Acceptance: All subcommands have help text; no "command not found" for any documented subcommand
  - Verify: `rsi --help` and each subcommand `--help` are informative
  - Files: `bin/rsi`
