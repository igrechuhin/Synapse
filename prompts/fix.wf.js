/** Coordinate ordered Cortex Fix passes and targeted repairs. */

export const meta = {
  name: "cortex-fix",
  description: "Diagnose and repair the selected scope with one ordered Cortex gate per pass",
  phases: [
    { title: "Diagnosis", detail: "Resolve the requested target and working inputs" },
    { title: "Checks", detail: "Run the first applicable check through terminal verdict" },
    { title: "Repair", detail: "Repair the first blocker and verify that input changed" },
    { title: "Cleanup", detail: "Retire the Fix scope and preserve working changes" }
  ]
};

const targets = ["all", "quality", "tests", "docs", "coverage"];
const scopes = ["source_changed", "mixed", "markdown_only"];
const maxPasses = 3;
const counts = { gate_starts: 0, test_checks: 0, type_checks: 0, build_parity_checks: 0, repairs: 0 };
const repairAgents = {
  docs: "fix-docs",
  tests: "fix-tests",
  coverage: "fix-coverage"
};

const inputSchema = {
  type: "object",
  properties: {
    fingerprint: { type: "string" },
    change_scope: { type: "string", enum: scopes },
    dirty_submodules: { type: "array", items: {type: "string"} },
    error: { type: "string" }
  }
};
const diagnosisSchema = {
  ...inputSchema,
  properties: {
    ...inputSchema.properties,
    mcp_available: { type: "boolean" },
    target: { type: "string", enum: targets }
  },
  required: ["mcp_available"]
};
const gateSchema = {
  type: "object",
  properties: {
    status: { type: "string" },
    preflight_passed: { type: "boolean" },
    first_blocking_check: { type: "string" },
    checks_performed: { type: "array", items: { type: "string" } },
    full_suite_validated: { type: "boolean" },
    input_changed: { type: "boolean" },
    coverage_supported: { type: "boolean" },
    coverage_threshold: {type: "number"},
    tests: {type: "object", additionalProperties: true},
    job_id: { type: "string" },
    result_file: { type: "string" },
    error: { type: "string" }
  }
};
const repairSchema = {
  type: "object",
  properties: { changed_files: { type: "array", items: { type: "string" } }, error: { type: "string" } }
};

function inputIsValid(input) {
  return scopes.includes(input?.change_scope) && typeof input.fingerprint === "string" && input.fingerprint.length > 0;
}

function profileFor(target, scope) {
  if (target === "docs") return "ordered-docs";
  if (scope === "markdown_only") {
    if (target === "all") return "ordered-docs";
    return target === "quality" ? "markdown-only" : null;
  }
  return target === "all" ? "ordered-all" : "ordered-full";
}

function outcome(pass, target, profile) {
  const checks = pass?.checks_performed ?? [];
  if (pass?.status === "running") {
    return { pending: true, error: "Resume the live worker on its existing native connection", job_id: pass.job_id, result_file: pass.result_file };
  }
  const blocker = pass?.first_blocking_check;
  const detail = pass?.error ?? "Cortex did not provide a usable terminal verdict";
  if (blocker && blocker !== "tests") return { blocker, error: detail };
  const green = pass?.status === "success" && pass?.preflight_passed === true;
  const needsDocs = profile === "ordered-docs" || profile === "ordered-all";
  if (green && (!checks.includes("markdown") || (needsDocs && !checks.includes("docs")))) {
    return { error: "The gate did not verify all required documentation checks" };
  }
  if (profile === "markdown-only" || profile === "ordered-docs") {
    const onlyDocs = checks.every(check => check === "markdown" || (needsDocs && check === "docs"));
    return green && onlyDocs ? { success: true, coverage_status: "not_applicable" } : { error: detail };
  }
  return sourceOutcome(pass, target, green, detail);
}

function sourceOutcome(pass, target, green, detail) {
  const tests = pass?.tests;
  const validCoverage = Number.isFinite(tests?.coverage) && tests.coverage >= 0 && tests.coverage <= 1;
  const thresholdKnown = Number.isFinite(pass?.coverage_threshold) && pass.coverage_threshold >= 0 && pass.coverage_threshold <= 1;
  const completed = pass?.checks_performed?.includes("tests") && tests?.tests_run > 0 && tests.execution_uncertain === false;
  const testFailure = tests?.tests_failed > 0 || pass?.first_blocking_check === "tests";
  const low = completed && tests.tests_failed === 0 && validCoverage && thresholdKnown && tests.coverage < pass.coverage_threshold;
  if (low) {
    const error = `Measured coverage ${tests.coverage} is below ${pass.coverage_threshold}`;
    return target === "all" || target === "coverage"
      ? { blocker: "coverage", error }
      : { error: error + ". Run Cortex Fix for coverage to repair it." };
  }
  if (testFailure) {
    return target === "coverage" ? { error: "Resolve the failing test suite before measuring coverage. " + detail } : { blocker: "tests", error: detail };
  }
  if (!green || !completed || tests.tests_failed !== 0 || tests.success !== true || !pass.full_suite_validated) return { error: detail };
  if (validCoverage && thresholdKnown) return { success: true, coverage_status: "measured", coverage: tests.coverage, coverage_threshold: pass.coverage_threshold };
  if (target !== "coverage" && pass.coverage_supported === false && !validCoverage) {
    return { success: true, coverage_status: "not_applicable" };
  }
  return { error: "The completed suite did not provide the required measured coverage and threshold" };
}

async function probe(scope) {
  return await agent(
    "Use fix.md Input Scope in " + JSON.stringify(scope) +
      ". Bind the native Cortex project to that exact existing checkout. Use the fix-inputs profile " +
      "and return its fingerprint, scope, dirty submodules, or error. If that root has no native Cortex binding, report the blocker without initializing it. This is a read-only probe. " +
      "Do not start a verification pass or modify any file or Git state.",
    { schema: inputSchema }
  );
}

async function runScope(target, directory, input) {
  const attempted = new Set();
  if (!inputIsValid(input)) return { error: input?.error ?? "Could not establish the Fix scope" };
  let scope = input.change_scope;
  for (let attempt = 1; attempt <= maxPasses; attempt++) {
    const profile = profileFor(target, scope);
    if (!profile) return { success: true, coverage_status: "not_applicable", target_status: "not_applicable" };
    if (attempted.has(input.fingerprint)) return { error: "No new working input to verify" };
    attempted.add(input.fingerprint);
    phase("Checks");
    counts.gate_starts++;
    const pass = await agent(
      "Follow fix.md Ordered Verification in " + JSON.stringify(directory) +
        " with gate_intent " + JSON.stringify(profile) +
        ". Start exactly one scoped gate. Poll any pending response on this same native connection and " +
        "same job until terminal; it does not start another pass. Return status, preflight_passed, " +
        "checks_performed, first_blocking_check, input_changed, full_suite_validated, coverage_supported, " +
        "coverage_threshold, and the actual results.tests object as tests. Include the complete first-blocker " +
        "diagnostic in error. Do not fix, run a second gate, stage, commit, or push.",
      { schema: gateSchema }
    );
    const result = outcome(pass, target, profile);
    if (result.pending) {
      return { ...result, pending_gate: true };
    }
    if (pass?.checks_performed?.includes("tests")) counts.test_checks++;
    if (pass?.checks_performed?.includes("type_check")) counts.type_checks++;
    if (pass?.checks_performed?.includes("build_parity")) counts.build_parity_checks++;
    if (result.success) {
      const verified = await probe(directory);
      if (!inputIsValid(verified)) return { error: verified?.error ?? "Could not confirm the verified inputs" };
      if (verified.fingerprint === input.fingerprint) return result;
      if (attempt === maxPasses || attempted.has(verified.fingerprint)) {
        return { error: "Inputs changed during verification and cannot be certified" };
      }
      input = verified;
      if (scope === "markdown_only") scope = input.change_scope;
      continue;
    }
    if (!result.blocker) return result;
    if (attempt === maxPasses) return { ...result, exhausted: true };

    if (!pass.input_changed) {
      phase("Repair");
      const repair = await agent(
        "Follow fix.md First Blocker Repair in " + JSON.stringify(directory) + " using this evidence: " +
          JSON.stringify({ repair_only: true, check: result.blocker, diagnostic: result.error, tests: pass.tests, coverage_threshold: pass.coverage_threshold }) +
          ". Apply just the targeted repair. Do not start a gate, build, or suite, stage, commit, or push.",
        { agentType: repairAgents[result.blocker] ?? "fix-quality", schema: repairSchema }
      );
      if (!repair || !repair.changed_files?.length) return { ...result, repair_error: repair?.error ?? "No attempted repair" };
      counts.repairs++;
    }
    input = await probe(directory);
    if (!inputIsValid(input) || attempted.has(input.fingerprint)) {
      return { ...result, progress_error: input?.error ?? "Repair left unchanged or previously checked inputs" };
    }
    if (scope === "markdown_only") scope = input.change_scope;
  }
  return { error: "The Fix pass limit was reached" };
}

function terminal(result, target) {
  return { ...result, success: result.success === true, target, ...counts };
}

phase("Diagnosis");
const diagnosis = await agent(
  "Follow fix.md Diagnosis and Input Scope. Identify the exact requested target from the invocation, " +
    "defaulting to all. Require healthy native Cortex MCP and use the fix-inputs profile to identify " +
    "the current project's fingerprint, scope and dirty submodules. Return mcp_available, target and that " +
    "actual input evidence. Do not start a verification pass, edit files, stage, commit, or push.",
  { schema: diagnosisSchema }
);
if (!diagnosis?.mcp_available) {
  return terminal({ error: "Cortex MCP server unavailable; no Fix verdict was produced", reason: "BLOCKED_NO_MCP" });
}
if (!targets.includes(diagnosis.target) || !inputIsValid(diagnosis)) {
  return terminal({ error: diagnosis.error ?? "Could not establish the Fix scope" }, diagnosis.target);
}
const target = diagnosis.target;
let input = diagnosis;
for (const directory of diagnosis.dirty_submodules ?? []) {
  const nested = await runScope(target, directory, await probe(directory));
  if (!nested.success) return terminal({ ...nested, submodule: directory }, target);
}
if (diagnosis.dirty_submodules?.length) input = await probe("the superproject");
const result = await runScope(target, "the superproject", input);
if (result.success) {
  phase("Cleanup");
  try {
    await agent(
      "Follow fix.md Cleanup. Atomically replace the fix/checks task with gate_intent fix-idle using " +
        "write_task, preserving all Commit state and working files. Follow post-prompt-hook.md " +
        "as a non-blocking follow-up without running a gate. Do not modify the " +
        "verified input, stage, commit, push or create a checkout."
    );
  } catch (error) {
    log(`Fix cleanup warning: ${error instanceof Error ? error.message : String(error)}`);
  }
}
return terminal(result, target);
