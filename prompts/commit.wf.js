/** Execute the ordered Cortex Commit workflow with a single final proof. */

export const meta = {
  name: "cortex-commit",
  description: "Prepare, check, repair, and commit the exact staged candidate",
  phases: [
    { title: "Preparation", detail: "Checkpoint and finish all intended mutations" },
    { title: "Checks", detail: "Run ordered checks and consume the exact-tree receipt" },
    { title: "Repair", detail: "Repair the first blocker and restage the candidate" },
    { title: "Cleanup", detail: "Verify the local result and clear the commit pipeline" }
  ]
};

const preparationSchema = {
  type: "object",
  properties: {
    ready: { type: "boolean" },
    tree: { type: "string" },
    error: { type: "string" },
    snapshot_ref: { type: "string" }
  },
  required: ["ready"]
};

const attemptSchema = {
  type: "object",
  properties: {
    commit_sha: { type: "string" },
    committed_tree: { type: "string" },
    repairable: { type: "boolean" },
    first_blocking_check: { type: "string" },
    error: { type: "string" }
  }
};

const maxAttempts = 3;
const attemptedTrees = new Set();

phase("Preparation");
let candidate = await agent(
  "Read commit.md and perform Preparation and Stage Candidate. Checkpoint first. " +
    "Apply Scope and Continuation to the original command arguments. " +
    "Prepare the docs and Synapse gitlink without running quality or docs gates, " +
    "creating commits, or publishing. Return ready, snapshot_ref, and the exact " +
    "staged tree hash after the required pipeline handoffs.",
  { schema: preparationSchema }
);
if (!candidate?.ready || !candidate.tree || !candidate.snapshot_ref) {
  return { success: false, phase: "preparation", error: candidate?.error ?? "Candidate not prepared" };
}
const checkpoint = candidate.snapshot_ref;

for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  if (!candidate.tree || attemptedTrees.has(candidate.tree)) {
    return { success: false, phase: "repair", error: "Repair left a previously checked tree", checkpoint };
  }
  attemptedTrees.add(candidate.tree);
  phase("Checks");
  const result = await agent(
    "Read commit.md and run one Ordered Pass and conditional Commit for the " +
      "prepared stage tree " + candidate.tree + ". Use the same native Cortex MCP " +
      "connection through proof and commit. Poll the same job through running " +
      "responses and reconnect to it after a recoverable disconnect. Return only " +
      "a terminal result. Certify the expected tree before " +
      "committing. Return commit_sha and committed_tree only after the authenticated " +
      "commit operation succeeds. On first failure return first_blocking_check, its " +
      "exact diagnostic in error, and whether repair is safe. Do not repair, retry " +
      "a failed pass, use shell git commit, or push.",
    { schema: attemptSchema }
  );
  if (result?.commit_sha && result.committed_tree === candidate.tree) {
    phase("Cleanup");
    let cleanupError;
    try {
      await agent(
        "Verify the local commit and clear the commit pipeline using commit.md. " +
          "Then follow the non-blocking post-prompt-hook.md from its Cleanup section. " +
          "Do not create another commit or publish anything."
      );
    } catch (error) {
      cleanupError = error instanceof Error ? error.message : String(error);
    }
    return { success: true, commit_sha: result.commit_sha, committed_tree: result.committed_tree, attempts: attempt, cleanup_error: cleanupError };
  }

  const error = result?.error ?? "No authenticated commit proof";
  if (result?.commit_sha || !result?.repairable || !result.first_blocking_check || attempt === maxAttempts) {
    return { success: false, phase: "checks", blocker: result?.first_blocking_check, error, checkpoint, attempts: attempt };
  }

  phase("Repair");
  candidate = await agent(
    "Read commit.md and follow First Blocker Repair for this failure evidence: " +
      JSON.stringify({ repair_only: true, check: result.first_blocking_check, diagnostic: error }) +
      ". Apply only the targeted repair. Do not run a verification pass, build, " +
      "suite, commit, or push. Restage the intended candidate and return ready and " +
      "its new staged tree hash. Preserve the original checkpoint.",
    { schema: preparationSchema }
  );
  if (!candidate?.ready || !candidate.tree || attemptedTrees.has(candidate.tree)) {
    log("Repair produced no new staged candidate");
    return { success: false, phase: "repair", blocker: result.first_blocking_check, error, repair_error: candidate?.error, checkpoint, attempts: attempt };
  }
}
