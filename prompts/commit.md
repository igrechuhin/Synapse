# Commit Changes

For `/cortex:commit --preview`, call only
`pipeline_handoff(operation="preview", pipeline="commit")` before resume or
preparation. For explicit `all`, pass `data={"scope":"all"}`. For named
paths, pass `data={"scope":"paths","paths":["relative/path"]}` with the
requested paths. Return the preview or the unavailable reason and stop.
Preview grants no permission to prepare, stage, commit or publish. An actual
commit must verify the current candidate independently.

Run this workflow on the current Cortex project after an explicit commit
request. Preserve unrelated changes. A request to commit grants no authority
to publish.

## Scope and Continuation

With explicit `all`, include all eligible changes under the project rules.
Otherwise honor the requested paths and default to the staged candidate when
no paths were given. An empty staged scope without `all` is a terminal result.
Repairs must stay within the authorized candidate scope.

The commit request authorizes the local inspection, selective staging and
staged-tree identification required below. Use local Git for those steps
and Cortex MCP for checkpoints, handoffs, verification and commit creation.
Follow project exclusions and any host approval requirements.

Continue through preparation, staging, waiting, targeted reversible repair,
recheck and cleanup in the same turn. Report progress in commentary and
perform the next authorized action without waiting for a user message.
Use a final response for the verified result or a concrete terminal blocker.

## Resume

If an ordered commit was already launched for this request, resume the existing
commit run and call `run_quality_gate()` with its unchanged checks task before
starting preparation. Keep polling the existing job while it reports `running`.
Wait between polls using the host's bounded wait when available. A running
check, elapsed wait interval or recoverable disconnect consumes no attempt.
If supplying the returned job ID in the checks task, use `commit_job_id`.
A result with the original commit SHA and matching tree proceeds to Cleanup.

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
gitlink. Cortex runtime databases stay local. Use the session runtime cleanup
operation only when explicitly authorized to retire tracked legacy paths. Review
the resulting index for unrelated work, ignored files, credentials, and secrets. Separate unrelated
goals when needed to respect the requested scope. Do not use `git add -A`.
Preserve unrelated working changes. If they prevent exact validation in the
current checkout, stop with the checkpoint reference and conflicting paths.

Record the `candidate` handoff as `complete`. Obtain the staged tree ID and
require a new candidate after every repair. If it matches any failed attempt
from this run, report the latest blocker and checkpoint and stop.

## Ordered Pass

Write the authorized commit message as text. Set
`gate_intent: "run-ordered-commit"`, `commit_message`, and the prepared
`candidate_tree` in the commit `checks` task through
`pipeline_handoff(operation="write_task", pipeline="commit", phase="checks")`.
Use the configured timeout and thresholds. For a bridge that strips arguments,
follow its handoff routing protocol using the same intent and phase. Do not
write a synthetic `checks` result.

Call `run_quality_gate()`. While it reports `running`, call the tool again
with the existing task. After a disconnect, resume the same commit run and
poll its existing job. The worker tests the exact staged tree:

1. Check the selected formatter, Synapse format parity, and strict lint.
2. Check Markdown, spelling, structural limits, and applicable public
   documentation parity.
3. Validate docs, plan and roadmap state. Then run remaining lint, type and
   build checks in dependency order.
4. Run the complete applicable tests and existing coverage policy.

Each check stops the pass on its first blocking outcome. After the tests pass,
the same worker verifies the candidate again and creates the local commit using
the normal Git hooks and the exact reference transaction guard. Require the
returned `commit_sha` and matching `committed_tree`. Resolve an uncertain
result by reconnecting to the original job before considering a repair.
A confirmed failure can proceed to repair when the first blocker is actionable
within the requested scope.
Never substitute a shell commit if verification or Git fails.

## First Blocker Repair

Work from the structured `first_blocking_check` and its exact diagnostic.
Use the existing fix-quality, fix-tests, fix-coverage, or docs repair workflow
for the affected check. Pass `repair_only` with the first-blocker diagnostic
when invoking a repair agent. Apply only the targeted fix and leave
verification to Commit. Correct a missing prerequisite only when
authorized and available. Use focused formatting or Markdown repair when
needed. Do not run a general autofix or a separate verification gate inside
the repair, because it can build or run tests while earlier checks are red.
When a repair helper is unavailable, apply a safe, targeted repair inline.

After an effective repair, return to Stage Candidate and rerun the whole
Ordered Pass from the first check. Allow at most three ordered pass attempts.
Count distinct terminal passes across the same invocation, including after
reconnection. Stop on a blocker that cannot be repaired, a repeated tree,
or exhaustion. Preserve the checkpoint and failed-pass evidence on each stop.
Report the blocking check and diagnostic, attempted repair, and checkpoint.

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
