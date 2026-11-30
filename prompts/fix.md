# Fix (Helper Command)

For Cortex Fix, clean means **issue-clean for the requested target and scope**.
Preserve staged and unstaged work. Do not stage files, commit, push, or create
another checkout. This applies inside submodules as well.

## Diagnosis

1. Require a healthy native Cortex MCP connection. If it is unavailable,
   report `BLOCKED_NO_MCP` and the concrete blocker.
2. Resolve the requested target. The five targets are `all`, `quality`,
   `tests`, `docs`, and `coverage`. An omitted target means `all`.
3. Replace the prior `fix/checks` task with the new Input Scope task. Preserve
   all Commit handoffs. Keep the diagnosis and verification on the exact
   project binding.
4. Use Input Scope to inspect the working inputs. Identify the highest-signal
   symptom and evidence before editing. When a check fails, refine the diagnosis
   around that blocker and state the minimal repair and expected result.

## Input Scope

Write `gate_intent: "fix-inputs"` via
`pipeline_handoff(operation="write_task", pipeline="fix", phase="checks")`.
Call `run_quality_gate()` to obtain the read-only `fingerprint`,
`change_scope`, and `dirty_submodules`. This is an input probe, so it does
not launch a verification pass. It includes tracked and untracked input content
and excludes Cortex's generated operations log and temporal metadata.
Empty, unknown, and configuration-only changes do not prove Markdown-only work.

### Submodule-first Fix routing

Run the selected scope once per reported dirty submodule, in the returned
deepest-first order, before the superproject. Use each existing checkout and
verified native project binding. Do not recursively repeat nested checks.
A dirty submodule may remain issue-clean with intentional edits. If the tool
cannot bind or validate the requested submodule, surface the blocker and keep
its edits. Refresh the superproject input probe after nested repairs.

## Ordered Verification

Use the task `pipeline_handoff(operation="write_task", pipeline="fix",
phase="checks")` with the mode that applies.

- `all` with source or mixed scope uses `ordered-all`. Formatting, lint,
  Markdown, structural parity, and docs validation precede type/build and the
  full test and coverage requirements.
- `quality`, `tests`, and `coverage` with source or mixed scope use
  `ordered-full`. Run all applicable source guards, structural and build
  parity, and the complete applicable suite. Keep the project's policy.
- `docs`, and `all` in a Markdown-only scope, use `ordered-docs`. The gate
  checks Markdown with Cortex rumdl and validates docs and memory-bank state.
- Markdown-only `quality` uses `markdown-only` for the actual rumdl verdict.
  Markdown-only `tests` and `coverage` are not applicable and need no suite.

Call `run_quality_gate()` once to start the scoped pass. While `status` is
`running`, keep the same job and current uninterrupted native connection.
Poll without replacing the task or editing files. Pending responses do not
start additional passes or consume repair attempts. Treat only the terminal
structured verdict as evidence.

Require the reported checks to match the selected profile. A test-bearing
result must include `full_suite_validated`, a completed `results.tests`
with tests executed, zero failed tests, and no uncertain execution. Read
`results.tests.coverage` and `coverage_threshold` from that same terminal
pass. A coverage verdict is green only if the measurement is numeric and
meets the effective threshold. If an adapter explicitly cannot measure
coverage, mark coverage unavailable for `all`, `quality`, or `tests`.
The explicit `coverage` target still requires a measurement. A missing
measurement on a measuring adapter or an unknown threshold is blocking.
Never infer coverage from `preflight_passed`.

Confirm the terminal input fingerprint with Input Scope before reporting
success. If inputs drifted, verify the new candidate from the first applicable
check within the same budget. Stop on repeated or unconfirmed inputs.

Count gate starts and actual checks from `checks_performed`. In particular,
do not count polling responses or input probes as starts, and report actual
type, build parity, and suite check counts. A Markdown-only pass may perform no build,
type check, or suite.

## First Blocker Repair

The first blocking check ends the pass. Use its result and diagnostics. Ask
one appropriate agent to apply the minimal repair in `repair_only` mode.
The coordinator owns verification. A repair agent must not start a separate
quality or docs gate, run general autofix, launch a build or suite, stage,
commit, or push.

- Markdown, format, lint, structural, type, and build parity diagnostics use
  `@fix-quality`. Use targeted edits. When generated Markdown fails, repair
  its source generator if that belongs to the requested scope.
- Docs consistency uses `@fix-docs`.
- Test assertions, interruptions, or incorrect termination use `@fix-tests`.
  For the explicit coverage target, stop with the test blocker when the suite
  needs an independent test repair.
- A genuinely measured coverage shortfall with zero test failures uses
  `@fix-coverage` for `all` or `coverage`. Pass the effective
  `coverage_threshold`, measured coverage and `coverage_gaps` as evidence.
  For standalone quality or tests, report the shortfall and point to the
  dedicated coverage target without expanding the repair. Do not re-run tests
  to investigate missing coverage inside a repair agent.

If the gate reports `input_changed`, an adapter repaired source during checking.
Use the input probe to confirm progress and restart without a second repair.

Probe the inputs after every repair. A new fingerprint is required before the
next pass. Start again at the first applicable check. Keep a source-bearing
scope for the rest of the invocation once it applies. A repair that starts
touching source in a Markdown scope changes which checks apply. Stop if the
cause cannot be repaired, the input is unchanged, an earlier candidate
reappears, or the three-pass budget is exhausted. Include the first blocker,
repair diagnostics, and measured or unavailable evidence in the result.

## Fix integrity

- **NO-GO** — Never introduce duplicate function/class definitions,
  `TYPE_CHECKING` violations, circular imports, or syntax-invalid Python.
- **Post-fix validation** — For changed Python modules, check syntax and
  importability using the project interpreter. Use
  `.venv/bin/python -m py_compile <path/to/file.py>` and
  `PYTHONPATH=src .venv/bin/python -c "import <module_import_path>"` for the
  affected modules. Using any other interpreter is a critical error.
  These focused checks do not replace the ordered pass.
- **Rollback** — If a repair introduces a new regression, roll back that attempt
  alone and preserve unrelated changes. Reassess the cause
  within the max 3 attempts for this run.
- **NO-GO — synthetic roadmap backlog** — Never fabricate generic `PENDING` roadmap bullets
  to satisfy the docs gate. Correct stale status or report the validator mismatch.
- Routine submodule edits do not authorize Git writes. A hygiene blocker that
  needs a Git operation must be reported as a prerequisite.

## Cleanup

After the terminal result, preserve proof and working files. On success
replace the `fix/checks` task with `gate_intent: "fix-idle"` using `write_task`.
Older Commit requests stay inert during and after the replacement. Preserve
failure diagnostics. A pending job stays on its existing task and connection
until terminal.

After successful cleanup, follow `post-prompt-hook.md` as a non-blocking
follow-up. Do not modify the verified inputs or launch another gate.

## Final report (required format)

Use the Diagnostic report in `docs/guides/synapse-final-report-templates.md`.

- `## Result` — Requested target and pass, failure, or not applicable status.
- `## Diagnosis` — First blocker evidence and the repair taken.
- `## Iterations` — Gate starts, build parity and suite check counts, and repairs.
- `## Changes` — Changed paths and any measured coverage with its threshold.
- `## Next` — Remaining blocker if any.
