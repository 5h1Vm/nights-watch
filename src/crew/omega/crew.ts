// The Night's Watch crew, running on Omega's durable workflow runtime.
// A persistent checkpointer writes a resumable checkpoint before each step
// (durability: "sync"), so a pulled plug resumes from the last finished step.
import {
  createOmega,
  defineWorkflow,
  inputStep,
  toolStep,
  outputStep,
  createWorkflowCheckpointer,
  FileWorkflowRunStore,
} from "@future-agi/omega-core";
import { crewTools } from "./tools.js";

export const RUN_STORE_PATH = ".omega/crew/workflow-runs.json";
export const THREAD = "nights-watch-thread";

export const runStore = new FileWorkflowRunStore(RUN_STORE_PATH);
export const checkpointer = createWorkflowCheckpointer({ store: runStore, durability: "sync", claimLeaseMs: 4000 });

export const app = createOmega({ tools: crewTools });

export const nightsWatch = defineWorkflow({
  name: "nights-watch",
  description: "Overnight security-fix crew: scout findings, then send the honest morning report.",
  steps: [
    inputStep("input"),
    toolStep("ranger", "ranger_pull"),
    toolStep("maester-before", "maester_prove"),
    toolStep("blacksmith", "blacksmith_fix"),
    toolStep("maester-after", "maester_verify"),
    toolStep("raven", "raven_report"),
    outputStep("final"),
  ],
});

// A light patrol: scout for findings only (cheap, no Docker), run ephemerally
// each watch cycle so the run-store does not grow over hundreds of heartbeats.
export const patrol = defineWorkflow({
  name: "nights-watch-patrol",
  description: "Light patrol: scout the Wall for new findings.",
  steps: [inputStep("input"), toolStep("ranger", "ranger_pull"), outputStep("final")],
});

export const patrolContext = {
  sessionId: "nights-watch",
  userId: "lord-commander",
  workspaceId: "nights-watch",
};

export const runContext = {
  threadId: THREAD,
  checkpointer,
  sessionId: "nights-watch",
  userId: "lord-commander",
  workspaceId: "nights-watch",
};
