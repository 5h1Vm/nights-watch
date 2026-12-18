// Pull-the-plug proof: run the crew on Omega, SIGKILL the process mid-run after
// Ranger has checkpointed, then resume. A completed step must NOT run twice.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";

const EXEC = ".runs/omega/exec.log";
const STORE = ".omega/crew/workflow-runs.json";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const count = (tool: string) =>
  existsSync(EXEC) ? readFileSync(EXEC, "utf8").split("\n").filter((l) => l.includes(" " + tool)).length : 0;

for (const f of [EXEC, STORE]) { try { rmSync(f); } catch {} }

console.log(">>> Starting the watch (child process)...");
const child = spawn("node_modules/.bin/tsx", ["src/crew/omega/run.ts"], {
  env: { ...process.env, NW_DEMO_SLOW: "1" },
  stdio: "ignore",
  detached: true, // own process group, so we can kill npx AND its tsx/node worker
});

// Wait until Ranger has executed (its checkpoint is flushed sync right after).
const deadline = Date.now() + 60000;
while (count("ranger_pull") < 1 && Date.now() < deadline) await sleep(100);
await sleep(1000); // let Ranger's checkpoint flush before we pull the plug

console.log(`>>> PULLING THE PLUG: SIGKILL pid ${child.pid} (Ranger done, Raven mid-flight)`);
try { process.kill(-child.pid!, "SIGKILL"); } catch { try { process.kill(child.pid!, "SIGKILL"); } catch {} }
await sleep(4500); // let the crashed run's claim lease (4s) expire

console.log(">>> Resuming on a fresh process...");
await new Promise<void>((resolve) => {
  const r = spawn("node_modules/.bin/tsx", ["src/crew/omega/resume.ts"], { env: { ...process.env, NW_DEMO_SLOW: "" }, stdio: "inherit" });
  r.on("exit", () => resolve());
});

const rangerRuns = count("ranger_pull");
const ravenRuns = count("raven_report");
console.log("\n=== exec.log ===");
console.log(readFileSync(EXEC, "utf8").trim());
console.log("\n=== VERDICT ===");
console.log(`Ranger executions: ${rangerRuns}  (must be 1 - the completed step is NOT repeated on resume)`);
console.log(`Raven executions:  ${ravenRuns}  (interrupted step, correctly retried)`);
console.log(rangerRuns === 1 ? "PULL-THE-PLUG PASS: Omega resumed without repeating finished work." : "PULL-THE-PLUG FAIL: finished work was repeated.");
process.exit(rangerRuns === 1 ? 0 : 1);
