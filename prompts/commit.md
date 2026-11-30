# Commit Changes

Run this workflow on the current Cortex project after an explicit commit
request. Preserve unrelated changes. A request to commit grants no authority
to publish.

## Preparation

1. Call `pipeline_handoff(operation="init", pipeline="commit")`, load
   Cortex rules, and confirm Cortex health and the project scope. Call
   `session(operation="checkpoint")` before any staging or mutation.
   Require `status: "success"`, `state: "created"`, and the durable
   `snapshot_ref`. Stop on a clean checkpoint or an error. A session
   orientation response, HEAD, and a shell stash are unsuitable substitutes.
   The checkpoint preserves tracked staged and unstaged data. Preserve excluded
   untracked and submodule work independently. Leave the checkpoint in place.
2. Check the Synapse gitlink and submodule hygiene. Preserve local submodule
   work. If a commit inside the submodule or publication is required to produce
   a valid, available link, surface that prerequisite. Use an existing clean,
   published submodule commit when it applies to the authorized candidate.
   Mark the `preflight` handoff `complete` and include `snapshot_ref`.
3. Write the intended memory-bank updates and archive completed plans through
   Cortex. For staged docs and wiki paths, run the project's staged wiki ingest
   and include any intended output. Preserve ingest diagnostics and resolve any
   candidate-blocking error. Finish documentation and formatting mutations
   before proof. Record the `docs` handoff as `complete` when preparation ends.
   The ordered pass verifies those results.

## Stage Candidate

Selectively stage authorized files, including the necessary and valid Synapse
gitlink. Include `.cortex/temporal.db` when present. Review the resulting index
for unrelated work, ignored files, credentials, and secrets. Separate unrelated
goals when needed to respect the requested scope. Do not use `git add -A`.
Preserve unrelated working changes. If they prevent exact validation in the
current checkout, stop with the checkpoint reference and conflicting paths.

Record the `candidate` handoff as `complete`. Obtain the staged tree ID and
require a new candidate after every repair. If it matches any failed attempt
from this run, report the latest blocker and checkpoint and stop.

## Ordered Pass

Set `gate_intent: "ordered-final"` and the prepared `candidate_tree` in the
commit `checks` task through
`pipeline_handoff(operation="write_task", pipeline="commit", phase="checks")`.
Use the configured timeout and thresholds. Keep a single native MCP connection
from this pass through commit creation. For a bridge that strips arguments,
follow its handoff routing protocol using the same intent and phase. Do not
write a synthetic `checks` result.

Call `run_quality_gate()`. While it reports `running`, poll the same live
worker without changing the candidate. The server tests the exact staged tree:

1. Check the selected formatter, Synapse format parity, and strict lint.
2. Check Markdown, spelling, structural limits, and applicable public
   documentation parity.
3. Validate docs, plan and roadmap state. Then run remaining lint, type and
   build checks in dependency order.
4. Run the complete applicable tests and existing coverage policy.

Each check stops the pass on its first blocking outcome. Trust a green pass
only when both `preflight_passed` and `staged_final_authorized` are true and
the returned `candidate_tree` matches the prepared tree. Missing proof,
unconfirmed test completion, timeout, or drift blocks commit creation.

## First Blocker Repair

Work from the structured `first_blocking_check` and its exact diagnostic.
Use the existing fix-quality, fix-tests, fix-coverage, or docs repair workflow
for the affected check. Pass `repair_only` with the first-blocker diagnostic
when invoking a repair agent. Apply only the targeted fix and leave
verification to Commit. Correct a missing prerequisite only when
authorized and available. Use focused formatting or Markdown repair when
needed. Do not run a general autofix or a separate verification gate inside
the repair, because it can build or run tests while earlier checks are red.

After an effective repair, return to Stage Candidate and rerun the whole
Ordered Pass from the first check. Allow at most three ordered pass attempts.
Stop on a blocker that cannot be repaired, a repeated tree, or exhaustion.
Report the blocking check and diagnostic, attempted repair, and checkpoint.

## Commit

The current uninterrupted native connection must have authenticated the exact
prepared tree. Write the commit message as text and set the `checks` task to
`gate_intent: "commit-ordered-final"` with `commit_message` and the same `candidate_tree` via
`pipeline_handoff(operation="write_task", pipeline="commit", phase="checks")`.
Call `run_quality_gate()` once. The server consumes the receipt, verifies the
candidate again, and uses the normal Git hooks and an exact reference
transaction guard. Require the returned `commit_sha` and matching
`committed_tree`. Never substitute a shell commit if proof or Git fails.

## Optional Staged-Final Swift Mode

Use this only when explicitly requested and confirmed by effective project
configuration. Follow `staged-final-pilot.md` for the additional SwiftPM
coverage proof and its dry-run contract.

## Cleanup

Verify the local commit SHA and tree. Clear the commit handoff after success.
Preserve the checkpoint and diagnostics on failure. Publishing is a separate
operation that needs explicit authorization. After reporting a successful
commit, run the analysis in `post-prompt-hook.md` as a non-blocking follow-up.

## Final report (required format)

Use the Pipeline report from `docs/guides/synapse-final-report-templates.md`
with `## Result`, `## Phases`, `## Artifacts`, and `## Next`.

- **Commit** — local SHA and exact tree, or the blocking check and diagnostic.
- **Verification** — completed pass and attempt count, with coverage when measured.
- **Checkpoint** — durable reference and repair outcome on failure.
