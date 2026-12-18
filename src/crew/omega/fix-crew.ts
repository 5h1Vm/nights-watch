// Enriched crew on Omega: a durable per-file workflow. For each target file the
// Blacksmith (Tirion) forges a fix, then the Maester rescans SonarQube to verify.
// Each file runs as its own durable Omega thread, so a pulled plug resumes the
// file in flight from its last finished step.
import {
  createOmega, defineWorkflow, inputStep, toolStep, outputStep,
  createWorkflowCheckpointer, FileWorkflowRunStore,
} from "@future-agi/omega-core";
import { fixTools } from "./fix-tools.js";

export const RUN_STORE_PATH = ".omega/crew/nightshift-runs.json";
export const runStore = new FileWorkflowRunStore(RUN_STORE_PATH);
export const checkpointer = createWorkflowCheckpointer({ store: runStore, durability: "sync", claimLeaseMs: 4000 });

export const app = createOmega({ tools: fixTools });

export const fixOneFile = defineWorkflow({
  name: "fix-one-file",
  description: "Forge a fix for one file with Tirion, then verify it with a SonarQube rescan.",
  steps: [
    inputStep("input"),
    toolStep("blacksmith", "blacksmith_fix_file"),
    toolStep("maester", "maester_verify_file"),
    outputStep("final"),
  ],
});

export function fileContext(threadId: string) {
  return { threadId, checkpointer, sessionId: "nights-watch", userId: "lord-commander", workspaceId: "nights-watch" };
}
