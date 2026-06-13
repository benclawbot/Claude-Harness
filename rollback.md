# Rollback Strategy

## Trigger Conditions

Rollback is triggered automatically when:
- Weighted eval score drops by ≥ 3 percentage points vs baseline
- Any test suite that was passing starts failing
- Build breaks

## Mechanism

- Before each mutation, current HEAD is tagged: `mutate-<timestamp>`
- Rollback: `git reset --hard <previous-tag>`
- Rollback event logged in `history/mutations/<timestamp>.rollback`

## Rollback Counter

Each rollback increments the `rollback_count` in `harness.md` and `scores/eval-scores.json`.

## Manual Rollback

```bash
rsi rollback          # Rollback to previous mutation
rsi rollback --to X   # Rollback to specific tag
rsi rollback --list   # List available tags
```
