# Staged-final Swift commit

The diagnostic dry run creates no Git commit and pushes nothing. A real commit
requires an explicit staged-final commit request and the standard commit
authorization. The standard commit workflow uses the same ordered checks.

A native server may be opted in for one invocation by launching it with
`CORTEX_STAGED_FINAL_SWIFTPM_PROJECT` equal to the exact canonical project root.
Check the effective configuration via the MCP tool; do not write tracked
project configuration just to run a local pilot.

1. Keep one uninterrupted native Cortex MCP connection from checkpoint through
   commit or dry-run verification. Follow Preparation and Stage Candidate in
   `commit.md`. Require an unchanged, clean Synapse gitlink already published
   on its remote. Preserve local submodule changes if that requirement fails.
2. Keep the optional mode's validation handoff and record `validate` as
   `passed` after verifying the staged candidate requirements. Do not write
   a Phase A `checks` result.
3. Run the Ordered Pass with `gate_intent: "staged-final"` through
   `pipeline_handoff(operation="write_task", pipeline="commit", phase="checks")`.
   In addition to the ordered checks, the server requires full SwiftPM
   execution and measured coverage at the configured threshold. On a first
   blocker, follow First Blocker Repair and restage before a fresh pass.
4. Switch the same task intent to `verify-staged-final`, invoke the tool on
   the same native connection, and require `staged_final_authorized: true`
   for the exact staged candidate.
5. For a dry run, report the verified staged candidate and stop without a
   commit or push. For an explicitly authorized commit, set the same
   `checks` task's `gate_intent` to `"commit-staged-final"` and provide
   `commit_message`. Call `run_quality_gate()` on the same connection. Require
   returned `commit_sha` and `committed_tree` and verify them with Git.
   The server commits through normal Git hooks with an atomic reference guard;
   do not invoke a separate `git commit`. Push only when separately authorized.
6. Use standard cleanup. Never reuse a previous receipt or skip a guard.
   Report any blocker with the checkpoint reference and preserve working changes.
