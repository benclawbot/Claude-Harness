# Mutator Process

The mutator is a separate process (cron-driven) that improves the harness.

## Trigger

Nightly at 03:00 local time: `0 3 * * * rsi mutate`

## Process

1. Read feedback signals from `signals/`
2. Read current harness state
3. Generate 1–3 mutation candidates using the strategy prompt
4. Apply highest-ranked candidate
5. Run eval set
6. If score improves ≥ 5pts → commit
7. If score degrades ≥ 3pts → rollback

## Mutation Types

- Prompt edits (tone, specificity, constraints)
- Tool enable/disable or reordering
- Workflow step changes
- Strategy prompt updates

## Viability Threshold

A candidate must score ≥ 0.6 plausibility before being applied.
