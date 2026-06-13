# Spec: Self-Improving Harness for Claude

## Objective

A mutator process that iteratively improves the Claude Code harness — its prompts, tool definitions, and workflow structure — by evaluating changes against a held-out eval set and rolling back regressions automatically. The harness wraps Claude; the mutator improves the wrapper.

**User:** You. Solo developer. Harness lives at `~/.claude/harness/`.

**Success:**
- Measurable improvement on held-out eval set over weeks/cycles.
- Subjectively, Claude getting noticeably better at your tasks without hand-tuning.
- No human-in-the-loop approval — changes apply live, roll back if they break things.

## Core Loop

```
Task Run → Feedback → Mutator → Mutation → Eval → Score → Commit or Rollback
```

1. **Task Run:** Claude (or a test driver) runs a task using the current harness.
2. **Feedback:** Signals collected — test results, build success/failure, completion, user signals.
3. **Mutator:** A separate process (cron/loop-driven) reads feedback, generates mutation candidates.
4. **Mutation:** Candidate changes applied to harness files (prompts, tool defs, workflows).
5. **Eval:** Mutations tested against the eval set.
6. **Score:** Eval results compared to baseline. If improved → commit. If degraded → rollback.

## Sandbox Boundaries

**In scope (mutatable):**
- `~/.claude/harness/prompts/` — system prompts, task prompts, agent prompts
- `~/.claude/harness/tools/` — tool definitions (MCP tool manifests, hook configs)
- `~/.claude/harness/workflows/` — workflow scripts, task decomposition patterns
- `~/.claude/harness/strategies/` — mutator strategy/prompt that decides what to mutate
- `~/.claude/harness/evals/` — eval task prompts and expected outcomes (generated from task history)
- `~/.claude/harness/signals/` — feedback signal store

**Out of scope (never mutatable):**
- System-level state, OS config, dotfiles outside `harness/`
- Claude weights, runtime, or binary
- Application code being worked on
- Dependencies or package manager state

## Project Structure

```
~/.claude/harness/
├── CLAUDE.md              # Harness self-description (Claude reads this to reason about itself)
├── harness.md             # Core harness wrapper config
├── mutator.md             # Mutator process definition — the "brain"
├── rollback.md            # Rollback strategy and trigger conditions
├── prompts/
│   ├── system.md         # System-level prompts
│   ├── task/             # Task-type prompts (code, research, review, etc.)
│   └── agent/            # Agent-role prompts
├── tools/
│   ├── default.yaml      # Default tool set
│   └── hooks.yaml        # Hook configurations
├── workflows/
│   ├── default.yaml      # Default workflow structure
│   └── task-types/       # Per-task-type workflow variants
├── strategies/
│   ├── mutator-prompt.md # Prompt that guides mutation decisions
│   └── rollback-trigger.md
├── evals/
│   ├── eval-manifest.yaml # Catalog of eval tasks
│   └── cases/            # Individual eval cases
│       ├── coding-task-1.md
│       ├── coding-task-2.md
│       └── research-task-1.md
├── signals/
│   ├── explicit/         # User-provided signals (JSON)
│   └── implicit/         # Test/build results (JSON)
├── history/
│   └── mutations/        # Timestamped mutation diffs for rollback
└── scores/
    └── eval-scores.json  # Most recent eval scores per case
```

## Commands

```bash
# Run the harness (Claude uses it)
claude --use-harness

# Run eval set and score
rsi eval run
rsi eval score --history

# Trigger a mutation cycle
rsi mutate

# Show current scores
rsi scores

# Rollback last mutation
rsi rollback

# Show mutation history
rsi history

# Add explicit signal
rsi signal add --task "<task>" --signal "<signal>" --value <0-1>

# Nightly cron (auto-installed)
0 3 * * * rsi mutate
```

## Mutation Strategy

The mutator is guided by a **strategy prompt** (`strategies/mutator-prompt.md`). It:

1. Reads feedback signals from `signals/`
2. Reads current harness state
3. Generates 1–3 mutation candidates per cycle
4. Applies one mutation (or defers if none are promising)
5. Runs eval set
6. Commits if score improves ≥ threshold; rolls back if degraded

**Mutation types:**
- Prompt edits (tone, specificity, constraints)
- Tool enable/disable or reordering
- Workflow step insertion/removal/reordering
- Strategy prompt updates (how the mutator itself decides)

**Thresholds:**
- Improvement: weighted eval score delta ≥ +0.05 (5 percentage points)
- Rollback trigger: weighted eval score delta ≤ -0.03 (3 percentage points) or any test suite failure

**Weighted aggregation:** coding: 0.5, research: 0.3, review: 0.2

## Feedback Signals

**Explicit (user-provided):**
```json
{
  "task": "fix-auth-bug",
  "signal": "quality",
  "value": 0.7,
  "note": "still missed the token refresh edge case"
}
```

**Implicit (automatic):**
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

## Rollback

Rollback is triggered when:
- Eval score drops by ≥ 3 points vs baseline
- Any test suite that was passing starts failing
- Build breaks

**Rollback mechanism:**
- Each mutation creates a git commit with the pre-mutation state tagged
- Rollback: `git reset --hard <tag> && git checkout <tag>`
- Mutation history stored in `history/mutations/` as diffs

## Tech Stack

- **Language:** Shell + Node.js (lightweight, available on all platforms)
- **Eval runner:** Bash script wrapping task execution + JSON scoring
- **Mutation:** Claude API calls via `claude` CLI (mutator is itself a Claude prompt)
- **Storage:** JSON files for signals/scores, flat files for prompts/tools
- **Git:** Used for rollback and history

## Testing Strategy

**Harness self-tests:**
- `harness test sanity` — verify harness directory structure is intact
- `harness test signals` — verify signal store is parseable
- `harness test eval` — verify eval cases are well-formed

**Eval set:**
- Held-out tasks with known expected outcomes
- Minimum 10 eval cases covering coding, research, review
- Eval cases themselves are **not** mutated (they are the yardstick)

**Coverage:**
- 80%+ of harness code has unit tests
- Integration test: full mutation cycle against synthetic eval case

## Boundaries

**Always:**
- Run `harness test sanity` before any mutation cycle
- Commit harness state to git before mutating
- Score must improve before committing a mutation

**Ask first:**
- Changing the rollback threshold
- Adding new mutation types beyond prompts/tools/workflows
- Modifying eval case format

**Never:**
- Mutate anything outside `~/.claude/harness/`
- Apply a mutation without an eval run
- Skip rollback if eval score degrades

## Success Criteria

1. [ ] Harness directory exists with full structure at `~/.claude/harness/`
2. [ ] `rsi eval run` executes all eval cases and produces scores
3. [ ] `rsi mutate` generates and applies a mutation, then runs eval
4. [ ] `rsi rollback` reverts to previous git state
5. [ ] Mutator strategy prompt exists and guides mutation decisions
6. [ ] Explicit signal CLI (`rsi signal add`) works
7. [ ] Score history tracked in `scores/eval-scores.json`
8. [ ] Mutation history tracked in `history/mutations/`
9. [ ] Harness has its own `CLAUDE.md` for self-reasoning
10. [ ] First mutation cycle completes without errors
11. [ ] Nightly cron installed (`0 3 * * * rsi mutate`)
12. [ ] Baseline established from 2 eval runs before first mutation

## Open Questions

~~1.~~ **Mutator trigger:** Nightly cron (`0 3 * * *` local time, ~3am)
~~2.~~ **Eval case authorship:** Generated from your task history (post-session extraction)
~~3.~~ **Baseline establishment:** 2 eval runs before first mutation
~~4.~~ **Score aggregation:** Weighted by task type (coding: 0.5, research: 0.3, review: 0.2)
~~5.~~ **Harness CLI name:** `rsi` (Rust Self-Improver)
