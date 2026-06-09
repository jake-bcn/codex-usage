# Codex Usage Data Research

## What I found

1. The local Codex installation keeps a `~/.codex/history.jsonl` file, but that file only contains prompt text, timestamps, and session IDs. It is useful for question text, not for token analytics.
2. On this machine, the richer usage data lives in `~/.codex/sessions/**/*.jsonl`.
3. Each session file includes `session_meta` records with `cwd`, but this machine's session metadata often omits `model`. The app falls back to `~/.codex/state_5.sqlite` when model metadata is missing.
4. Each session file also includes `token_count` events with `last_token_usage.input_tokens`, `last_token_usage.cached_input_tokens`, and `last_token_usage.output_tokens`, which is enough to compute daily input/cache/output totals.
5. The local sqlite state also exposes `threads.cwd`, `threads.model`, and `threads.tokens_used`, but the app does not need it because the session JSONL files already contain the fields we need.

## Answers To The Questions

### 1. How to view Codex data

Use the local `~/.codex` tree:

- `~/.codex/history.jsonl` for question text and session IDs
- `~/.codex/sessions/**/*.jsonl` for per-session metadata and token usage
- `~/.codex/state_5.sqlite` if you need deeper internal thread metadata

### 2. Can usage be analyzed by model?

Yes. Usage can be grouped by model when metadata is present, and the app now enriches missing models from `~/.codex/state_5.sqlite` when available.

### 3. Can usage be filtered by project?

Yes. The session metadata includes `cwd`, which is a stable enough project signal for local analysis. The app treats the workspace path as the project key and exposes a project filter.

## Practical Constraint

`history.jsonl` by itself is not enough for token dashboards. It gives you question text, but not input/cache/output split. The dashboard therefore reads both `history.jsonl` and the session JSONL files.

## Local Implementation Decision

The app reads the local Codex tree directly and normalizes it into:

- daily totals
- question-level detail
- model-level summaries
- project-level summaries

That keeps the UI simple while still supporting the requested filters and drill-down views.
