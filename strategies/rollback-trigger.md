# Rollback Trigger Conditions

Rollback is triggered automatically when **any** of the following conditions are met:

## Primary Triggers

1. **Score degradation ≥ 3 points**
   - Weighted eval score drops by ≥ 3 percentage points vs baseline
   - Baseline is the average of the first 2 eval runs

2. **Test suite regression**
   - Any eval case that previously passed now fails
   - Any test suite that was passing starts failing

3. **Build break**
   - A mutation causes a build to fail where it previously succeeded

## Score Calculation

Weighted score = (coding_score × 0.5) + (research_score × 0.3) + (review_score × 0.2)

Each task type score is the average of eval cases of that type.

## Rollback Threshold

```
rollback_if: weighted_score_delta ≤ -0.03
```

## Manual Override

Users can always trigger rollback manually:
```bash
rsi rollback
rsi rollback --to <tag>
```
