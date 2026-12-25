# Do Loop

For `/cortex:do --preview`, call only
`pipeline_handoff(operation="preview", pipeline="implement")` before starting
the loop. Pass any explicit run-local exclusions in `data.skips` as a map
from slug to reason. Return the preview or the unavailable reason and stop.
Do not initialize a session, write a task, or launch any agent. Execution
must always select again.

Execute `/cortex/do` repeatedly via subagents until the roadmap is complete or the iteration
limit is reached. Each subagent runs one full `/cortex/do` pass (Selection → Implementation →
Review Gate → Finalize → Verify → Fix → Cleanup). After each pass the orchestrator checks the
roadmap; if steps remain it spawns a fresh subagent for the next step.

**Maximum iterations**: 10. After 10 passes the loop stops and reports remaining work.

---

## Cursor Arg-Stripping Protocol

Same as `do.md`: embed `operation`, `phase`, and `pipeline` inside the data JSON. Call
`pipeline_handoff()` with no args. Read `.cortex/memory-bank/roadmap.md` directly when
`manage_file` arg-stripping would return the wrong file.

---

## Loop Initialization

1. Call `session()` to verify MCP health. If unhealthy, STOP immediately and report.
2. Call `plan(operation="graph")` and use its ordered `do_candidates`. Cortex checks
   dependencies and verified operator holds independently of roadmap status text.
   Keep the roadmap's Operator Queue for operator-owned work.
3. Retain an exact user-supplied plan hint, when present. Check it against
   `do_candidates` and limit the invocation to that plan. If ineligible, report
   its graph blockers, verified hold, or execution owner.
4. Initialize an empty run-local skip map (slug to concrete reason) and an iteration
   count of zero. On each iteration, call `plan(operation="graph", content=<skip map JSON>)`
   and select the first remaining candidate, or the eligible explicit plan.
5. If no candidates remain, report skipped plans and reasons. If the skip map is
   empty, report that no agent-executable work remains and surface the Operator
   Queue when relevant.

---

## Iteration Loop

**CRITICAL — strictly sequential, one subagent at a time.**
Do NOT spawn the next subagent until Steps A → B → B2 → C → D below have all completed for the
current iteration. Never spawn two subagents concurrently.

---

### A. Start iteration

Increment `iteration`. Print: `## Iteration <N> / 10`

Record the selected slug and the current eligible candidates for the stall check.

---

### B. Spawn subagent — BLOCKING

Spawn **one** subagent with this instruction:

> "Execute the full `/cortex/do` workflow now. Load and follow `.cortex/synapse/prompts/do.md`
> for the exact selected plan. Run Selection, Implementation, Review Gate, Finalize,
> Verify, Fix, and Cleanup. If a prerequisite makes this attempt infeasible, return
> `skipped` with the selected slug and concrete reason. Preserve shared lifecycle
> status and let this loop choose the next candidate. On success, report the
> Finalize result and archive path."

Use the host's supported launch-and-wait interface. Launch and wait may be separate tool
calls if the host returns a stable agent ID. There must be exactly one outstanding subagent,
and it must reach a confirmed terminal state before this iteration proceeds.

- Workflow runtime: `const result = await agent(instruction, options)`.
- Handle runtime: `const handle = agent(instruction, options)`; verify that `handle.wait` is
  callable, then call `const result = await handle.wait(600)` directly. If the check fails, STOP
  with `SUBAGENT_HANDLE_INVALID`.
- Codex or another ID-based host: launch once with the native spawn tool, record the exact
  agent ID returned by that tool, and wait for **that same ID** using the host's native wait
  tool with a finite timeout. If the wait times out or the agent is still running, wait again
  for the same ID or report it pending. Do not spawn a replacement or advance. If the agent
  fails or is interrupted, report the failure; do not treat it as a completed pass.

Never use a handle's JSON representation as a completion token: opaque handles can serialize as
`{}`. Never pass serialized, missing, or reconstructed handles to batch `wait(...)`, and never use
an unbounded `timeout: 0`. A stable ID returned by the native spawn tool is not an opaque handle.
If the host cannot wait for the same subagent via a supported interface, STOP with
`SUBAGENT_HANDLE_UNRECOVERABLE` instead of entering or advancing the roadmap loop.

**STOP HERE. Do not proceed to C until this subagent has returned.**
No other work happens while the subagent runs.

---

### B2. Finalize checkpoint — BLOCKING

Never evaluate the exit condition on a plan whose Finalize phase was skipped: a plan whose code
and tests landed but whose bookkeeping did not will still look PENDING in C, so the loop
re-selects it and burns an iteration redoing finished work.

If the pass returned `skipped`, add the exact slug and reason to the run-local skip
map and continue to C with that map. This counts as an attempted iteration.
Report the skip at the end of this invocation. Keep shared plan and roadmap status
intact. An exact user-supplied scope ends here after reporting the reason.

Read `pipeline_handoff(operation="read", pipeline="implement")` for the pass that just returned.

- If `phases.code.step_fully_complete == true` and `phases.review.review_outcome == "no_gaps"`,
  the plan MUST be fully finalized: roadmap entry removed, `progress.md` entry appended for
  today, and the plan file moved to `.cortex/plans/archive/`. Verify all three by reading
  `.cortex/memory-bank/roadmap.md`, `.cortex/memory-bank/progress.md`, and listing
  `.cortex/plans/archive/`.
- If any of the three is missing, perform Finalize inline now via
  `plan(operation="complete", plan_title=…, summary=…, plan_file_name=…, progress_entry=…,
  completion_date=…)` — that one call does all three atomically. Record `finalize_repaired`
  for this iteration and surface it in the per-iteration summary.
- If the pass ended partial or `review_outcome == "gaps_found"`, the roadmap entry is expected
  to remain; verify instead that the plan file carries a `## Partial Progress Log` (and, for
  gaps, a `## Review Follow-Up Gaps` section) so the next iteration does not repeat the work.
  Repair inline if absent.

---

### C. Recompute candidates

Read `plan(operation="graph", content=<skip map JSON>)` again. Exit when the selected
explicit plan is done, the candidate list is empty, or the iteration limit is reached.
A feasible partial plan with in-repo work retains its priority.

### D. Stall guard

If two consecutive attempts return identical candidate lists with no implementation
progress, stop and report the remaining work. A newly skipped slug advances the
current pass. Proceed to the next selection.

---

## Final Report

```markdown
## Do Loop Result

**Status**: Roadmap complete ✅ / Iteration limit reached ⚠️ / Stalled ⚠️ / MCP unhealthy ❌

**Iterations run**: <N> / 10

### Per-Iteration Summary

| # | Step implemented | Outcome |
|---|-----------------|---------|
| 1 | <step title> | ✅ complete / ⚠️ partial / ❌ failed |
| … | … | … |

### Skipped in this run

<List skipped plans with their concrete prerequisites>

### Remaining work

<List remaining PENDING roadmap entries, or "None — roadmap complete">

### Next

<action items OR "Roadmap is fully complete — nothing left to do">
```

**Rules**:

- Use ✅ when the step was completed and the roadmap entry was removed
- Use ⚠️ for partial progress (roadmap entry remains, partial log appended)
- Use ❌ when the subagent reported failure with no files changed
- Append " (finalize repaired)" to the outcome cell when B2 had to finalize the plan inline —
  a recurring repair means the `/cortex/do` Finalize phase is being skipped and needs fixing
  at the source, not just patching each iteration
- Always list remaining roadmap entries even when the iteration limit was reached
