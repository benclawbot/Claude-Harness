# Plan: Self-Improving Harness (RSI)

## Overview

Implementation order: directory bootstrap → eval runner → signal store → mutator → rollback → CLI → eval generator → cron → CLAUDE.md.

Each phase builds on the previous. Phases 1–5 are pure infrastructure; Phase 6+ adds harness content.

---

## Phase 1: Directory Bootstrap

**Goal:** Create `~/.claude/harness/` with full directory structure and placeholder files.

**Files created:**
```
harness/
├── CLAUDE.md              (placeholder)
├── harness.md             (placeholder)
├── mutator.md             (placeholder)
├── rollback.md            (placeholder)
├── prompts/
│   ├── system.md
│   ├── task/
│   └── agent/
├── tools/
│   ├── default.yaml
│   └── hooks.yaml
├── workflows/
│   ├── default.yaml
│   └── task-types/
├── strategies/
│   ├── mutator-prompt.md
│   └── rollback-trigger.md
├── evals/
│   ├── eval-manifest.yaml
│   └── cases/
├── signals/
│   ├── explicit/
│   └── implicit/
├── history/
│   └── mutations/
└── scores/
    └── eval-scores.json   (init: {})
```

**Verify:** `rsi test sanity` passes (all expected files present).

---

## Phase 2: Eval Runner

**Goal:** `rsi eval run` executes all eval cases and produces weighted scores.

**Files:**
- `bin/rsi` — main CLI entry point (Node.js or shell)
- `lib/eval-runner.js` — eval case executor
- `lib/scorer.js` — weighted scoring (coding: 0.5, research: 0.3, review: 0.2)
- `evals/eval-manifest.yaml` — list of eval cases with task type and expected outcome

**Behavior:**
1. Read `evals/eval-manifest.yaml`
2. For each case, run the task prompt against Claude with current harness
3. Score result (pass/fail/partial) based on expected outcome
4. Compute weighted aggregate score
5. Write to `scores/eval-scores.json`

**Eval case format** (`evals/cases/<name>.md`):
```markdown
---
type: coding|research|review
expected: <what success looks like>
---
<Task prompt>
```

**Verify:** `rsi eval run` completes, writes scores to `scores/eval-scores.json`.

---

## Phase 3: Signal Store

**Goal:** Collect and persist both explicit and implicit feedback signals.

**Files:**
- `lib/signal-store.js` — signal CRUD
- `bin/rsi signal add` — CLI for explicit signals
- Implicit signals written by eval runner automatically

**Explicit signal format** (`signals/explicit/<timestamp>.json`):
```json
{
  "task": "fix-auth-bug",
  "signal": "quality",
  "value": 0.7,
  "note": "still missed the token refresh edge case",
  "timestamp": 1781384648555
}
```

**Implicit signal format** (`signals/implicit/<run_id>.json`):
```json
{
  "task": "fix-auth-bug",
  "run_id": "2026-06-13T14-22-00",
  "eval": "coding-task-1",
  "result": "pass|fail|partial",
  "build_ok": true,
  "test_pass": false,
  "tokens_used": 12000,
  "duration_seconds": 45
}
```

**CLI:**
```bash
rsi signal add --task "<task>" --signal "<signal>" --value <0-1> [--note "<note>"]
rsi signal list
```

**Verify:** `rsi signal add` creates a parseable JSON file in `signals/explicit/`.

---

## Phase 4: Mutator

**Goal:** `rsi mutate` generates and applies one mutation per cycle.

**Files:**
- `lib/mutator.js` — mutation generation logic
- `strategies/mutator-prompt.md` — strategy prompt guiding mutation decisions

**Behavior:**
1. Read feedback signals from `signals/`
2. Read current harness state (prompts, tools, workflows)
3. Prompt Claude (via `claude` CLI) with the mutator strategy to generate 1–3 candidates
4. Apply the highest-ranked candidate (or skip if none pass a viability check)
5. Create a pre-mutation git commit before applying
6. Run `rsi eval run` to score
7. If improved → commit mutation; if degraded → rollback

**Mutation types:**
- Prompt edits (system.md, task prompts, agent prompts)
- Tool enable/disable or reorder (default.yaml, hooks.yaml)
- Workflow step changes (default.yaml)
- Strategy prompt updates (mutator-prompt.md)

**Viability check:** Claude-as-mutator must score candidate ≥ 0.6 plausibility before applying.

**Verify:** `rsi mutate` completes a full cycle (generate → apply → eval → commit/rollback).

---

## Phase 5: Rollback

**Goal:** `rsi rollback` reverts to previous git state without manual git knowledge.

**Files:**
- `lib/rollback.js` — rollback logic
- `strategies/rollback-trigger.md` — rollback trigger conditions

**Behavior:**
1. Before each mutation, tag current HEAD with `mutate-<timestamp>`
2. On rollback trigger (score drop ≥ 3pts or test failure), `git reset --hard` to previous tag
3. Log rollback in `history/mutations/<timestamp>.rollback`
4. Increment rollback counter in `scores/eval-scores.json`

**Trigger conditions:**
- Weighted eval score delta ≤ -0.03 vs baseline
- Any test suite that was passing starts failing
- Build breaks

**Verify:** Degrade an eval score intentionally, confirm `rsi rollback` reverts state.

---

## Phase 6: Eval Case Generator

**Goal:** Extract eval cases from `~/.claude/history.jsonl` and populate `evals/cases/`.

**Files:**
- `lib/eval-generator.js` — history → eval case converter

**Behavior:**
1. Parse `~/.claude/history.jsonl`
2. Classify each task by type (coding/research/review) using keyword heuristics
3. Deduplicate similar tasks (fuzzy match on display text)
4. Write well-formed eval case files to `evals/cases/`
5. Update `evals/eval-manifest.yaml`

**Classification heuristics:**
- Coding: contains `fix`, `implement`, `add`, `refactor`, `write code`, `bug`
- Research: contains `search`, `find`, `research`, `how`, `what`, `why`
- Review: contains `review`, `check`, `audit`, `security`, `refactor`

**Verify:** `rsi eval generate` produces ≥ 10 eval cases and `rsi eval run` scores them.

---

## Phase 7: Cron Setup

**Goal:** Install nightly cron job for `rsi mutate`.

**File:**
- `bin/rsi cron install` — add `0 3 * * * rsi mutate` to crontab

**Behavior:**
- Detect platform (Windows Task Scheduler vs Unix cron)
- Add job, confirm with user before modifying system scheduler
- `bin/rsi cron uninstall` to remove

**Verify:** `rsi cron install` → job present in crontab/Task Scheduler.

---

## Phase 8: CLAUDE.md

**Goal:** Harness has its own `CLAUDE.md` so Claude can reason about itself.

**File:** `~/.claude/harness/CLAUDE.md`

**Content:**
- What the harness is
- How RSI works (self-improvement loop)
- Key files and their purposes
- How to run eval, mutate, rollback
- Boundaries (what not to mutate)

**Verify:** `claude` when cwd is `~/.claude/harness/` reads CLAUDE.md and understands the system.

---

## Dependency Graph

```
Phase 1 (bootstrap)
    └─ Phase 2 (eval runner) ── Phase 3 (signal store)
            │                         │
            └──────────┬──────────────┘
                       └─ Phase 4 (mutator) ── Phase 5 (rollback)
                               │
                       Phase 6 (eval generator)
                               │
                       Phase 7 (cron setup)
                               │
                       Phase 8 (CLAUDE.md)
```

Phases 2 and 3 can be built in parallel (both are foundational). Phase 4 needs 2 and 3. Phase 5 needs 4. Phase 6 needs 2. Phase 7 needs 4. Phase 8 can be done anytime after 1.

---

## Verification Checkpoints

| Phase | Checkpoint |
|---|---|
| 1 | `rsi test sanity` passes |
| 2 | `rsi eval run` produces scores |
| 3 | `rsi signal add` creates JSON |
| 4 | `rsi mutate` completes full cycle |
| 5 | `rsi rollback` reverts state |
| 6 | `rsi eval generate` produces ≥ 10 cases |
| 7 | Cron job present in scheduler |
| 8 | Claude reads CLAUDE.md in harness context |
