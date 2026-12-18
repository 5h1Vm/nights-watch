// The long watch: a durable, unattended loop that holds the Wall for >= NW_WATCH_HOURS.
// It runs the full prove->fix->reprove pipeline once, then patrols on an interval,
// writing a heartbeat log under runs/ every cycle. State is persisted to runs/, so a
// pulled plug resumes the SAME wall-clock watch (not a fresh 6 hours) and logs a RESUME.
import { app, nightsWatch, patrol, runContext, patrolContext } from "./crew.js";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, openSync, writeSync, closeSync, unlinkSync } from "node:fs";

const HOURS = Number(process.env.NW_WATCH_HOURS ?? "6");
const INTERVAL_MS = Number(process.env.NW_WATCH_INTERVAL_SEC ?? "300") * 1000;
const SKIP_FULL = process.env.NW_WATCH_SKIP_FULL === "1";
const RUNS = "runs";
const STATE = `${RUNS}/watch-state.json`;
mkdirSync(RUNS, { recursive: true });

// Singleton lock: refuse to run a second watch over the same state (a killed run's
// stale lock is reclaimed once its pid is gone). Protects the resume state.
const LOCK = `${RUNS}/watch.lock`;
(function acquireLock() {
  const take = () => { const fd = openSync(LOCK, "wx"); writeSync(fd, String(process.pid)); closeSync(fd); };
  const holderAlive = (pid: number): boolean => {
    if (!(pid > 0)) return false;
    try { process.kill(pid, 0); } catch { return false; }
    // pid is alive, but the OS may have reused it for an unrelated process: confirm it is ours.
    try { return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("watch.ts"); } catch { return false; }
  };
  try { take(); } catch {
    let pid = 0;
    try { pid = Number(readFileSync(LOCK, "utf8").trim()); } catch {}
    if (holderAlive(pid)) { console.error(`watch: another instance (pid ${pid}) holds ${LOCK}; refusing to run.`); process.exit(1); }
    try { unlinkSync(LOCK); } catch {}
    take();
  }
  const release = () => { try { unlinkSync(LOCK); } catch {} };
  process.on("exit", release);
  process.on("SIGINT", () => { release(); process.exit(130); });
  process.on("SIGTERM", () => { release(); process.exit(143); });
})();

type State = { startedAt: number; cycles: number; initialDone: boolean; logFile: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const freshState = (): State => ({
  startedAt: Date.now(),
  cycles: 0,
  initialDone: false,
  logFile: `${RUNS}/night-${new Date().toISOString().replace(/[:.]/g, "-")}.log`,
});
let state: State;
let resumed = false;
if (existsSync(STATE)) {
  try { state = JSON.parse(readFileSync(STATE, "utf8")); resumed = true; }
  catch { state = freshState(); resumed = false; }
} else {
  state = freshState();
}

function save() { const tmp = STATE + ".tmp"; writeFileSync(tmp, JSON.stringify(state, null, 2)); renameSync(tmp, STATE); }
function log(msg: string) {
  const elapsedH = ((Date.now() - state.startedAt) / 3_600_000).toFixed(3);
  const line = `${new Date().toISOString()} [cycle ${state.cycles} | +${elapsedH}h] ${msg}`;
  appendFileSync(state.logFile, line + "\n");
  console.log(line);
}

save();
if (resumed) log(`RESUME: the watch was interrupted and has resumed. Same clock, started ${new Date(state.startedAt).toISOString()}.`);
else log(`START: the watch begins. Target ${HOURS}h, heartbeat every ${INTERVAL_MS / 1000}s.`);

if (!state.initialDone && !SKIP_FULL) {
  log("Initial patrol: running the full prove->fix->reprove loop on Omega...");
  try {
    await app.runWorkflow(nightsWatch, "Hold the Wall until dawn.", runContext);
    log("Initial patrol complete: the loop ran on Omega (see .omega/crew for evidence + report).");
  } catch (e: any) {
    log(`Initial patrol error (continuing watch): ${e?.message ?? e}`);
  }
  state.initialDone = true;
  save();
} else if (!state.initialDone && SKIP_FULL) {
  log("Skipping the initial full loop (NW_WATCH_SKIP_FULL=1).");
  state.initialDone = true;
  save();
}

while (Date.now() - state.startedAt < HOURS * 3_600_000) {
  state.cycles++;
  try {
    await app.runWorkflow(patrol, "Scout the Wall.", patrolContext);
    const fp = ".omega/crew/findings.jsonl";
    const n = existsSync(fp) ? readFileSync(fp, "utf8").split("\n").filter(Boolean).length : 0;
    log(`heartbeat: watch alive; scouted the Wall (findings=${n}).`);
  } catch (e: any) {
    log(`heartbeat: watch alive; patrol error (continuing): ${e?.message ?? e}`);
  }
  save();
  await sleep(INTERVAL_MS);
}

log(`DAWN: the watch has ended after ${HOURS}h across ${state.cycles} cycles. The realm endures.`);
save();
