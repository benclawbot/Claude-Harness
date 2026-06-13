# CLAUDE.md — Self-Improving Harness (RSI)

## What is this?

RSI (Rust Self-Improver) is a harness wrapper around Claude that iteratively improves itself by mutating its own prompts, tool definitions, and workflow structure based on feedback signals.

## How RSI Works

```
Task Run → Feedback → Mutator → Mutation → Eval → Score → Commit or Rollback
```

1. **Task Run:** Claude executes a task using the current harness configuration.
2. **Feedback:** Signals collected — explicit (user-provided) and implicit (test results, build status).
3. **Mutate:** A nightly cron process (`0 3 * * * rsi mutate`) generates mutation candidates.
4. **Eval:** Mutations are tested against a held-out eval set.
5. **Score:** Weighted scoring (coding: 0.5, research: 0.3, review: 0.2).
6. **Commit or Rollback:** If score improves ≥ 5pts → commit. If degraded ≥ 3pts → rollback.

## Key Files

| File/Dir | Purpose |
|---|---|
| `SPEC.md` | Full specification |
| `PLAN.md` | Implementation plan |
| `TASKS.md` | Task checklist |
| `mutator.md` | Mutator process definition |
| `rollback.md` | Rollback strategy |
| `prompts/` | System, task, and agent prompts |
| `tools/` | Tool definitions and hook configs |
| `workflows/` | Workflow structure |
| `strategies/` | Mutator and rollback strategy prompts |
| `evals/` | Eval cases and manifest |
| `signals/` | Explicit and implicit feedback signals |
| `scores/` | Eval score history |
| `history/mutations/` | Mutation diffs for rollback |

## Commands

```bash
rsi eval run          # Run all eval cases
rsi eval score        # Show score history
rsi eval generate     # Extract eval cases from history
rsi mutate            # Run mutation cycle
rsi rollback          # Rollback to previous state
rsi rollback --to X   # Rollback to specific tag
rsi signal add        # Add explicit feedback signal
rsi signal list       # List all signals
rsi history           # Show mutation history
rsi test sanity       # Verify harness structure
rsi cron install      # Install nightly cron
rsi cron uninstall    # Remove nightly cron
```

## Boundaries

**RSI may mutate:**
- `prompts/` — system, task, and agent prompts
- `tools/` — tool definitions and hook configs
- `workflows/` — workflow structure
- `strategies/` — mutator and rollback strategy prompts

**RSI must never mutate:**
- Files outside `~/.claude/harness/`
- Application code being worked on
- System state, dependencies, or Claude itself
- Eval cases (they are the yardstick)

## Self-Improvement Loop

When Claude is invoked in the harness context, it should:
1. Read the current harness configuration
2. Execute the task using best practices from `prompts/` and `workflows/`
3. After task completion, record implicit signals (build status, test results)
4. If user provides explicit feedback, record it via `rsi signal add`

The mutator runs independently each night, reading accumulated signals and improving the harness.
