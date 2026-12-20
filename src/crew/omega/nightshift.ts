// The enriched night shift: walk EVERY open SonarQube finding, grouped by file,
// and for each file have Tirion forge a fix and verify it by rescan (before/after).
// Durable and resumable: finished files are journaled, so a restart skips them.
// After the backlog is cleared it keeps the watch until NW_WATCH_HOURS, then DAWN.
import { app, fixOneFile, fileContext } from "./fix-crew.js";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, openSync, writeSync, closeSync, unlinkSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const HOURS = Number(process.env.NW_WATCH_HOURS ?? "6");
const SHIFT_GAP_MS = Number(process.env.NW_SHIFT_GAP_SEC ?? "60") * 1000;
const HEARTBEAT_MS = Number(process.env.NW_WATCH_INTERVAL_SEC ?? "300") * 1000;
const MAX_FILES = Number(process.env.NW_SHIFT_MAX_FILES ?? "99");
const CREW = process.env.NW_CREW_DIR ?? ".omega/crew";
const NIGHTLOG = `${CREW}/nightwork.jsonl`;
const CURRENT = `${CREW}/current-file.json`;
const RUNS = "runs";
const STATE = process.env.NW_STATE ?? `${RUNS}/nightshift-state.json`;
const LEDGER = `${CREW}/ledger.json`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
mkdirSync(RUNS, { recursive: true });
mkdirSync(CREW, { recursive: true });

// Singleton lock: refuse a second night shift over the same state (a killed run's
// stale lock is reclaimed once its pid is gone). Protects the resume state.
const LOCK = `${RUNS}/nightshift.lock`;
if (!process.env.NW_REPORT_ONLY) (function acquireLock() {
  const take = () => { const fd = openSync(LOCK, "wx"); writeSync(fd, String(process.pid)); closeSync(fd); };
  const holderAlive = (pid: number): boolean => {
    if (!(pid > 0)) return false;
    try { process.kill(pid, 0); } catch { return false; }
    // pid is alive, but the OS may have reused it for an unrelated process: confirm it is ours.
    try { return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("nightshift"); } catch { return false; }
  };
  try { take(); } catch {
    let pid = 0;
    try { pid = Number(readFileSync(LOCK, "utf8").trim()); } catch {}
    if (holderAlive(pid)) { console.error(`nightshift: another instance (pid ${pid}) holds ${LOCK}; refusing to run.`); process.exit(1); }
    try { unlinkSync(LOCK); } catch {}
    take();
  }
  const release = () => { try { unlinkSync(LOCK); } catch {} };
  process.on("exit", release);
  process.on("SIGINT", () => { release(); process.exit(130); });
  process.on("SIGTERM", () => { release(); process.exit(143); });
})();

type State = { startedAt: number; cycles: number; logFile: string; done: string[]; endedAt?: number };
const freshState = (): State => ({ startedAt: Date.now(), cycles: 0, logFile: `${RUNS}/nightshift-${new Date().toISOString().replace(/[:.]/g, "-")}.log`, done: [] });
let state: State;
let resumed = false;
if (existsSync(STATE)) { try { state = JSON.parse(readFileSync(STATE, "utf8")); resumed = true; } catch { state = freshState(); } }
else { state = freshState(); try { writeFileSync(LEDGER, "{}"); } catch {} }
if (process.env.NW_REPORT_ONLY) { writeNightReport(); process.exit(0); }

function save() { const tmp = STATE + ".tmp"; writeFileSync(tmp, JSON.stringify(state, null, 2)); renameSync(tmp, STATE); }
function bump(key: string, n = 1) { let l: Record<string, number> = {}; try { l = JSON.parse(readFileSync(LEDGER, "utf8")); } catch {} l[key] = (l[key] || 0) + n; try { writeFileSync(LEDGER, JSON.stringify(l, null, 2)); } catch {} }
function log(msg: string) {
  const h = ((Date.now() - state.startedAt) / 3_600_000).toFixed(3);
  const line = `${new Date().toISOString()} [cycle ${state.cycles} | +${h}h] ${msg}`;
  appendFileSync(state.logFile, line + "\n");
  console.log(line);
}
function readFindings(): any[] {
  const p = `${CREW}/findings.jsonl`;
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
function groupByFile(findings: any[]): Map<string, any[]> {
  const m = new Map<string, any[]>();
  for (const f of findings) { const k = String(f.file || ""); if (!k) continue; (m.get(k) ?? m.set(k, []).get(k)!).push(f); }
  return m;
}

function severityWeight(s: string): number {
  switch (s) { case "BLOCKER": return 5; case "CRITICAL": return 4; case "MAJOR": return 3; case "MINOR": return 2; case "INFO": return 1; default: return 1; }
}
function typeWeight(t: string): number {
  switch (t) { case "VULNERABILITY": return 3; case "SECURITY_HOTSPOT": return 3; case "BUG": return 2; case "CODE_SMELL": return 1; default: return 1; }
}
function fileScore(findings: any[]): number {
  return findings.reduce((sum, f) => sum + severityWeight(String(f.severity ?? "")) * typeWeight(String(f.type ?? "")), 0);
}

save();
log(resumed
  ? `RESUME: night shift resumed. Same clock, started ${new Date(state.startedAt).toISOString()}. ${state.done.length} files already done.`
  : `START: night shift begins. Target ${HOURS}h. Walk every finding, fix with Tirion, verify by rescan.`);

// Scout the Wall for the current backlog.
log("Ranger: scouting the Wall for open findings...");
const rangerOk = await run("/bin/bash", ["src/crew/ranger.sh"], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 }).then(() => true, () => false);
if (!rangerOk) log("Ranger could not reach SonarCloud: standing on the last known findings and NOT declaring all-clear.");
else bump("ranger_pulls");
const byFile = groupByFile(readFindings());
const files = [...byFile.keys()].filter((f) => !state.done.includes(f)).sort((a, b) => fileScore(byFile.get(b)!) - fileScore(byFile.get(a)!) );
log(`Backlog: ${byFile.size} files with findings, ${files.length} not yet worked (${readFindings().length} findings total).`);

let worked = 0;
for (const file of files) {
  // No clock check here: the backlog ALWAYS fixes every finding, even across a resume
  // after a long shutdown. The 6h clock governs only the standing-guard phase below.
  if (worked >= MAX_FILES) { log(`Reached NW_SHIFT_MAX_FILES=${MAX_FILES} for this pass.`); break; }
  const findings = byFile.get(file)!;
  state.cycles++;
  writeFileSync(CURRENT, JSON.stringify({ file, findings }, null, 2));
  log(`Forge: ${file} (${findings.length} finding(s): ${[...new Set(findings.map((f) => f.rule))].join(", ")}). Handing to Tirion...`);
  try {
    await app.runWorkflow(fixOneFile, `Fix ${file}`, fileContext(`nightshift-${file.replace(/[\/\\]/g, "_")}`));
  } catch (e: any) {
    log(`  workflow error on ${file} (continuing): ${e?.message ?? e}`);
  }
  // Read the Maester's verdict for this file from the journal.
  let verdict = "unknown", fixed = 0, attempted = findings.length, gate = "?";
  if (existsSync(NIGHTLOG)) {
    const recs = readFileSync(NIGHTLOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const last = [...recs].reverse().find((r) => r.file === file);
    if (last) { verdict = last.verdict; fixed = last.fixed; attempted = last.attempted; gate = last.gate; }
  }
  log(`  Maester: ${file} -> ${verdict} (${fixed}/${attempted} findings gone, gate=${gate}).`);
  state.done.push(file); worked++; save();
  await sleep(SHIFT_GAP_MS);
}

writeNightReport();
log(`Backlog pass complete: worked ${worked} file(s) this pass. Holding the watch until dawn.`);

// Hold the watch until the shift is up (NW_SHIFT_NO_HOLD skips this, for tests).
// This is REAL work, not idle heartbeats: each cycle rescans the Wall and re-forges
// any finding still open, capped per file so the crew does not hammer a finding it
// genuinely cannot prove. Every attempt and its honest verdict is logged.
if (!process.env.NW_SHIFT_NO_HOLD) {
  const attempts: Record<string, number> = {};
  const MAX_RETRY = Number(process.env.NW_WATCH_MAX_RETRY ?? "6");
  const deadline = () => Date.now() - state.startedAt >= HOURS * 3_600_000;
  while (!deadline()) {
    state.cycles++;
    // Rescan: pull the current open findings fresh from SonarCloud.
    const ok = await run("/bin/bash", ["src/crew/ranger.sh"], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 }).then(() => true, () => false);
    if (ok) bump("ranger_pulls");
    else log("Watch: Ranger could not reach SonarCloud this cycle; standing on last known findings.");
    const open = groupByFile(readFindings());
    const todo = [...open.keys()].filter((f) => (attempts[f] ?? 0) < MAX_RETRY).sort((a, b) => fileScore(open.get(b)!) - fileScore(open.get(a)!) );
    if (todo.length === 0) {
      log(`heartbeat: watch alive; ${open.size} finding-file(s) remain, all at the retry cap (${MAX_RETRY}). Standing guard.`);
      save();
      await sleep(HEARTBEAT_MS);
      continue;
    }
    log(`Watch pass: ${open.size} file(s) still open; re-forging ${todo.length} under retry cap ${MAX_RETRY}.`);
    for (const file of todo) {
      if (deadline()) break;
      attempts[file] = (attempts[file] ?? 0) + 1;
      const findings = open.get(file)!;
      writeFileSync(CURRENT, JSON.stringify({ file, findings }, null, 2));
      log(`  Re-forge (attempt ${attempts[file]}/${MAX_RETRY}): ${file} (${findings.length} finding(s): ${[...new Set(findings.map((f) => f.rule))].join(", ")}). Handing to Tirion...`);
      try {
        await app.runWorkflow(fixOneFile, `Fix ${file}`, fileContext(`nightshift-${file.replace(/[\/\\]/g, "_")}-r${attempts[file]}`));
      } catch (e: any) {
        log(`  workflow error on ${file} (continuing): ${e?.message ?? e}`);
      }
      let verdict = "unknown", fixed = 0, attempted = findings.length, gate = "?";
      if (existsSync(NIGHTLOG)) {
        const recs = readFileSync(NIGHTLOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
        const last = [...recs].reverse().find((r) => r.file === file);
        if (last) { verdict = last.verdict; fixed = last.fixed; attempted = last.attempted; gate = last.gate; }
      }
      log(`  Maester: ${file} -> ${verdict} (${fixed}/${attempted} findings gone, gate=${gate}).`);
      save();
      await sleep(SHIFT_GAP_MS);
    }
    writeNightReport();
    save();
    await sleep(HEARTBEAT_MS);
  }
}
state.endedAt = Date.now();
writeNightReport();
log(`DAWN: the night shift has ended after ${HOURS}h. ${state.done.length} files worked. The realm endures.`);
save();

// -------- honest morning report from the journal --------
function writeNightReport() {
  if (!process.env.NW_REPORT_ONLY) bump("reports");
  const recs = existsSync(NIGHTLOG) ? readFileSync(NIGHTLOG, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
  const byFileLast = new Map<string, any>();
  for (const r of recs) byFileLast.set(r.file, r);
  const rows = [...byFileLast.values()];
  const totalAttempted = rows.reduce((a, r) => a + (r.attempted || 0), 0);
  const totalFixed = rows.reduce((a, r) => a + (r.fixed || 0), 0);
  const verified = rows.filter((r) => r.verdict === "verified-fixed").length;
  const partial = rows.filter((r) => r.verdict === "partially-fixed").length;
  const notFixed = rows.filter((r) => r.verdict === "not-fixed").length;
  const reverted = rows.filter((r) => r.verdict === "reverted-regression").length;
  const elapsedH = (((state.endedAt ?? Date.now()) - state.startedAt) / 3_600_000).toFixed(2);

  let md = `# The Night's Watch, Morning Report\n\n`;
  md += `*Dawn. The night shift held the Wall for ${elapsedH}h. Here is what was found and what was mended.*\n\n`;
  md += `No fix is believed without proof: every "mended" below was confirmed by a SonarQube rescan showing the finding gone and NO new SonarQube finding introduced by the change. If the crew could not prove a fix, it says so.\n\n`;
  md += `**Findings attempted:** ${totalAttempted} across ${rows.length} files. **Confirmed gone:** ${totalFixed}. **Files fully cleared:** ${verified}. **Partial:** ${partial}. **Could not fix:** ${notFixed}. **Reverted (would have regressed):** ${reverted}.\n\n`;
  for (const r of rows) {
    const mark = r.verdict === "verified-fixed" ? "MENDED" : r.verdict === "partially-fixed" ? "PARTLY MENDED" : r.verdict === "reverted-regression" ? "REVERTED" : "LEFT OPEN";
    const proof =
      r.verdict === "verified-fixed" ? `${r.fixed}/${r.attempted} finding(s) gone after rescan, and no new finding introduced.`
      : r.verdict === "partially-fixed" ? `${r.fixed}/${r.attempted} finding(s) gone after rescan; the rest are still present. No new finding introduced.`
      : r.verdict === "reverted-regression" ? `change REVERTED — it would have introduced a new finding, so the Maester rolled the file back to its original state. Nothing is claimed.`
      : `the finding is still present after rescan — no fix proven, so nothing is claimed.`;
    md += `## ${r.file}\n`;
    md += `- **Verdict:** ${mark} (${r.verdict}).\n`;
    md += `- **Findings:** ${r.fixed}/${r.attempted} confirmed gone after rescan. Rules: ${(r.rules || []).join(", ")}.\n`;
    md += `- **SonarQube after fix:** ${proof} Project gate (coverage-bound on this test-less target): ${r.gate}.\n\n`;
  }
  let led: Record<string, number> = {};
  try { led = JSON.parse(readFileSync(`${CREW}/ledger.json`, "utf8")); } catch {}
  const g = (k: string) => led[k] || 0;
  md += `## The Watch Ledger (this run, counts only)\n`;
  md += `- **Lord Commander** (orchestrator): dispatched ${rows.length} file(s); the watch is durable and resumable.\n`;
  md += `- **Ranger** (SonarCloud scout): ${g("ranger_pulls")} findings pull(s).\n`;
  md += `- **Blacksmith / Tirion** (the forge): ${g("tirion_runs")} fix run(s) - the model work that writes the code.\n`;
  md += `  - keys used - ${[1, 2, 3].map((k) => `key ${k}: ${g("key_" + k)}`).join(", ")}${g("key_failover") ? ` (failovers: ${g("key_failover")})` : ""}.\n`;
  md += `- **Maester** (prover): ${g("rescans")} SonarQube rescan(s), ${g("gate_checks")} gate check(s); verdicts: ${g("verified_fixed")} mended, ${g("partially_fixed")} partial, ${g("not_fixed")} left open, ${g("reverted_regression")} reverted.\n`;
  md += `- **Raven** (reporter): ${g("reports")} report write(s).\n\n`;
  md += `---\n*No finding taken on trust. No fix believed without proof.*\n`;
  writeFileSync(`${CREW}/night-report.md`, md);
}
