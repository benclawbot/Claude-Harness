<p align="center">
  <img src="assets/project-house-ai-cover.webp" alt="Claude Harness — an evaluation-driven, self-improving harness for Claude Code" width="100%" />
</p>

<p align="center">
  <strong>Make the harness improve from evidence, not guesswork.</strong>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.1.0-6b7280?style=flat-square" />
  <img alt="Runtime" src="https://img.shields.io/badge/runtime-Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
  <img alt="Claude Code" src="https://img.shields.io/badge/Claude-Code-d97757?style=flat-square" />
  <img alt="Evaluation gated" src="https://img.shields.io/badge/mutations-eval--gated-8b5cf6?style=flat-square" />
</p>

# Claude Harness

**Claude Harness** is an experimental self-improving wrapper for Claude Code. It collects feedback from real task runs, proposes targeted changes to its own prompts and workflows, evaluates those changes against a held-out test set, and keeps only changes that improve the measured result.

The core idea is deliberately conservative:

```text
Task Run → Feedback → Mutator → Mutation → Eval → Score → Commit or Rollback
```

Instead of continuously rewriting itself, the harness treats every mutation as a hypothesis that must survive evaluation.

## What it improves

The harness is designed to evolve the parts around Claude rather than Claude itself:

- **Prompts** — system, task-type, and agent-role instructions.
- **Tool configuration** — tool manifests and hook behavior.
- **Workflows** — task decomposition and execution patterns.
- **Mutation strategy** — how candidate improvements are proposed.

Held-out evaluation cases, score history, core configuration, and other protected paths are treated as invariants so the system cannot improve its score by moving the goalposts.

## How the loop works

1. **Run tasks** using the current harness configuration.
2. **Collect signals** from explicit user feedback and implicit outcomes such as tests and builds.
3. **Generate mutation candidates** from the accumulated evidence.
4. **Apply one bounded candidate** to a mutable harness path.
5. **Run the held-out eval set** against the candidate.
6. **Compute the weighted score** across coding, research, and review tasks.
7. **Commit or roll back** based on the configured thresholds.

By default, an improvement of at least **+0.05** is required to keep a mutation, while a regression of **-0.03** or worse triggers rollback. Test or build regressions also trigger rollback.

## Safety model

Claude Harness is intentionally constrained.

### Mutable

```text
prompts/
tools/
workflows/
strategies/
```

### Protected

The default configuration protects the eval set, score history, harness configuration, Git metadata, and critical hooks. Remote push, history rewriting, eval mutation, and automatic re-baselining are disabled by default.

The harness must not mutate application code, system configuration, dependencies, Claude's runtime, or files outside the harness directory.

## Quick start

### Requirements

- Claude Code / `claude` available on the machine
- Node.js with the built-in `node:test` runner
- Git

### Install

The CLI expects the harness at `~/.claude/harness` unless `RSI_DIR` is set.

```bash
git clone https://github.com/benclawbot/Claude-Harness.git ~/.claude/harness
cd ~/.claude/harness
npm test
chmod +x bin/rsi
```

For convenient CLI access on macOS or Linux, link `rsi` somewhere already on your `PATH`:

```bash
ln -s "$HOME/.claude/harness/bin/rsi" /usr/local/bin/rsi
```

Alternatively, keep the repository elsewhere and point the CLI at it:

```bash
export RSI_DIR=/path/to/Claude-Harness
node "$RSI_DIR/bin/rsi" --help
```

## CLI

```bash
rsi eval run           # Run all eval cases
rsi eval score         # Show score history
rsi eval generate      # Generate eval cases from history
rsi mutate             # Run a mutation cycle
rsi rollback           # Roll back to the previous state
rsi signal add         # Add explicit feedback
rsi signal list        # List collected signals
rsi history            # Show mutation history
rsi status             # Show the latest mutation-cycle status
rsi test sanity        # Verify harness structure
rsi cron install       # Install the nightly mutation cron
rsi cron uninstall     # Remove the nightly cron
rsi cron status        # Show cron status
```

Use `rsi --help` for the command list and `rsi --version` for the installed version.

## Evaluation and scoring

The harness scores held-out tasks using a weighted aggregate:

| Task type | Weight |
| --- | ---: |
| Coding | 0.50 |
| Research | 0.30 |
| Review | 0.20 |

A mutation is valuable only when it improves the evaluation signal without violating correctness, regression-risk, scope-safety, no-fabrication, or maintainability review lenses.

## Repository layout

```text
Claude-Harness/
├── bin/rsi                 # CLI entry point
├── lib/                    # CLI implementation modules
├── prompts/                # Mutable prompt layer
├── tools/                  # Tool definitions and hooks
├── workflows/              # Default and task-specific workflows
├── strategies/             # Mutation / rollback strategy
├── evals/                  # Held-out evaluation set
├── signals/                # Explicit and implicit feedback
├── scores/                 # Evaluation score history
├── history/                # Mutation state and diffs
├── harness.config.json     # Safety and mutation configuration
├── harness.md              # Current harness state
├── CLAUDE.md               # Harness self-description for Claude
├── SPEC.md                 # Full specification
├── PLAN.md                 # Implementation plan
└── TASKS.md                # Project task checklist
```

## Configuration

`harness.config.json` controls the mutation guardrails. The current defaults include:

```json
{
  "mutation": {
    "allowRemotePush": false,
    "allowHistoryRewrite": false,
    "allowEvalMutation": false,
    "allowRebaseline": false,
    "minImprovement": 0.05,
    "maxRegression": -0.03
  },
  "review": {
    "required": true
  }
}
```

Keep evaluation data and thresholds stable long enough to make score changes meaningful.

## Nightly improvement

The intended unattended cycle runs once per night:

```cron
0 3 * * * rsi mutate
```

Use the CLI to install, inspect, or remove the cron entry rather than editing it manually:

```bash
rsi cron install
rsi cron status
rsi cron uninstall
```

## Development

Run the Node test suite before changing harness behavior:

```bash
npm test
```

Before a mutation cycle, also verify the harness structure:

```bash
rsi test sanity
```

When changing mutator behavior, preserve the central invariant: **candidate changes do not become the new baseline unless evaluation demonstrates an improvement.**

## Project docs

- [`CLAUDE.md`](CLAUDE.md) — how Claude should understand and operate the harness.
- [`SPEC.md`](SPEC.md) — goals, boundaries, scoring, rollback, and success criteria.
- [`PLAN.md`](PLAN.md) — implementation plan.
- [`TASKS.md`](TASKS.md) — implementation checklist and progress.
- [`mutator.md`](mutator.md) — mutator process definition.
- [`rollback.md`](rollback.md) — rollback policy.

## Status

The repository currently identifies itself as **v0.1.0**. The architecture and CLI are in place, with the project centered on evidence-driven prompt/workflow evolution and bounded automatic rollback.

---

<p align="center"><sub>Claude Harness improves the harness around the model — not the model weights themselves.</sub></p>
