// The enriched night shift: walk EVERY open SonarQube finding, grouped by file,
// and for each file have Tirion forge a fix and verify it by rescan (before/after).
// Durable and resumable: finished files are journaled, so a restart skips them.
// After the backlog is cleared it keeps the watch until NW_WATCH_HOURS, then DAWN.
import { app, fixOneFile, fileContext } from "./fix-crew.js";
import { acquireLock } from "./lock.js";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { chat } from "../llm/nim.js";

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
if (!process.env.NW_REPORT_ONLY) acquireLock(LOCK, "nightshift");

type State = { startedAt: number; cycles: number; logFile: string; done: string[]; endedAt?: number };
const freshState = (): State => ({ startedAt: Date.now(), cycles: 0, logFile: `${RUNS}/nightshift-${new Date().toISOString().replace(/[:.]/g, "-")}.log`, done: [] });
let state: State;
let resumed = false;
if (existsSync(STATE)) { try { state = JSON.parse(readFileSync(STATE, "utf8")); resumed = true; } catch { state = freshState(); } }
else { state = freshState(); try { writeFileSync(LEDGER, "{}"); } catch {} }
if (process.env.NW_REPORT_ONLY) { await writeNightReport(true); process.exit(0); }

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

// Forge one file with the Blacksmith, verify by rescan with the Maester, log the honest verdict.
// Shared by the backlog pass and the watch re-forge loop. The caller owns resume-bookkeeping
// (state.done / worked, the retry counter), then save()s and sleeps AFTER this returns, so the
// file is marked done durably before the inter-file gap. This helper does forge + verify + log only.
async function forgeOneFile(file: string, findings: any[], label: string, context: string): Promise<void> {
  writeFileSync(CURRENT, JSON.stringify({ file, findings }, null, 2));
  const rules = [...new Set(findings.map((f) => f.rule))].join(", ");
  log(`${label}: ${file} (${findings.length} finding(s): ${rules}). Handing to Tirion...`);
  try {
    await app.runWorkflow(fixOneFile, `Fix ${file}`, fileContext(context));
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
  await forgeOneFile(file, findings, "Forge", `nightshift-${file.replace(/[\/\\]/g, "_")}`);
  state.done.push(file); worked++; save();
  await sleep(SHIFT_GAP_MS);
}

await writeNightReport(false);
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
      await forgeOneFile(file, findings, `  Re-forge (attempt ${attempts[file]}/${MAX_RETRY})`, `nightshift-${file.replace(/[\/\\]/g, "_")}-r${attempts[file]}`);
      save();
      await sleep(SHIFT_GAP_MS);
    }
    await writeNightReport(false);
    save();
    await sleep(HEARTBEAT_MS);
  }
}
state.endedAt = Date.now();
await writeNightReport(true);
log(`DAWN: the night shift has ended after ${HOURS}h. ${state.done.length} files worked. The realm endures.`);
save();

// -------- honest morning report from the journal --------

// Read the run's own log back into memory: a chronological list of (hours-elapsed, message),
// plus a per-file count of how many times the crew forged that file through the night.
function parseLog(): { lines: { h: string; msg: string }[]; attempts: Map<string, number> } {
  const attempts = new Map<string, number>();
  const lines: { h: string; msg: string }[] = [];
  if (!existsSync(state.logFile)) return { lines, attempts };
  for (const raw of readFileSync(state.logFile, "utf8").split("\n")) {
    const m = raw.match(/\+(\d+\.\d+)h\]\s(.*)$/);
    if (!m) continue;
    lines.push({ h: m[1], msg: m[2] });
    const fm = m[2].match(/^\s*(?:Forge|Re-forge \(attempt \d+\/\d+\)): (\S+) \(/);
    if (fm) attempts.set(fm[1], (attempts.get(fm[1]) ?? 0) + 1);
  }
  return { lines, attempts };
}

// One short, honest sentence on why an automated fix most likely could not clear a finding.
// Model-written, but strictly bounded: ONE call, small budget, try/catch to a deterministic
// fallback. Never loops. Skipped entirely when NW_REPORT_NO_LLM is set (zero-API dry run).
async function reflectWhyOpen(file: string, rules: string[], attempts: number, verdict: string): Promise<string> {
  const fallback = `No automated explanation available; left open after ${attempts} attempt(s).`;
  if (process.env.NW_REPORT_NO_LLM) return fallback;
  try {
    const { text } = await chat("maester-reflect", [
      { role: "system", content: "You are the Maester of the Night's Watch, a precise security engineer. In ONE short sentence under 30 words, plainly state the most likely reason an automated code fixer could not clear this SonarQube finding after the given number of attempts. Third person, no preamble, no apology." },
      { role: "user", content: `File: ${file}. SonarQube rule(s): ${rules.join(", ") || "unknown"}. Automated fix attempts: ${attempts}. Verdict: ${verdict}. Why was it most likely not cleared by an automated code change?` },
    ], { maxTokens: 200, temperature: 0.2, noThink: true });
    const one = text.replace(/\s+/g, " ").trim();
    return one || fallback;
  } catch {
    return fallback;
  }
}

async function writeNightReport(final = false) {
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
  const { lines: logLines, attempts } = parseLog();

  // Detect a pull-the-plug interruption: a RESUME line means the watch was killed and came back.
  // Report the real continuous watch before the kill, the gap, and the dawn, instead of one
  // wall-clock number that would quietly absorb the dead time.
  const resumeIdx = logLines.findIndex((l) => /^RESUME:/.test(l.msg));
  const wasInterrupted = resumeIdx > 0;
  const interruptedAtH = wasInterrupted ? logLines.slice(0, resumeIdx).reduce((mx, l) => Math.max(mx, Number(l.h)), 0).toFixed(2) : "0";

  const isSecret = (r: any) => String(r.file).endsWith("server.key") || (r.rules || []).some((x: string) => String(x).startsWith("secrets:"));
  const ROTATION = "Needs a human. This is a committed private key, so the real fix is to revoke and rotate the key at its issuer, then purge it from git history (git filter-repo or BFG). Deleting the line alone would not revoke an already-exposed key, so the crew reports it open rather than fake a fix. Shell and git-history actions are outside the crew's sandbox by design.";
  const needsHuman = rows.filter((r) => r.verdict !== "verified-fixed" && isSecret(r));

  let md = `# The Night's Watch, Morning Report\n\n`;
  md += wasInterrupted
    ? `*Dawn. The watch ran a continuous guard to +${interruptedAtH}h, when the plug was pulled and the process was killed mid-forge. It resumed on the same clock, picked up from its journal with no work lost, and reached dawn at +${elapsedH}h across ${state.cycles} cycles. Here is the whole night: what was found, what was mended, and what could not be proven and so was left open.*\n\n`
    : `*Dawn. The night shift held the Wall for ${elapsedH}h across ${state.cycles} cycles. Here is the whole night: what was found, what was mended, and what could not be proven and so was left open.*\n\n`;
  md += `No fix is believed without proof. Every "mended" below was confirmed by a SonarQube rescan showing the finding gone and NO new SonarQube finding introduced by the change. Where the crew could not prove a fix, it says so and leaves the finding open. Nothing is ever claimed on trust.\n\n`;

  // --- Executive summary ---
  md += `## Executive summary\n`;
  md += wasInterrupted
    ? `- **Watch duration:** continuous guard to +${interruptedAtH}h, then the plug was pulled; the crew resumed on the same clock and reached dawn at +${elapsedH}h, losing no work (every completed step was journaled and run exactly once).\n`
    : `- **Watch duration:** ${elapsedH} hours over ${state.cycles} cycles.\n`;
  md += `- **Findings:** ${totalAttempted} attempted across ${rows.length} files; **${totalFixed} confirmed gone** by rescan.\n`;
  md += `- **Files:** ${verified} fully cleared, ${partial} partially cleared, ${notFixed} left open, ${reverted} reverted to avoid introducing a new finding.\n`;
  if (needsHuman.length) md += `- **Needs a human:** ${needsHuman.length} finding(s) cannot be closed by a code change alone (see below).\n`;
  md += `- **Proof standard:** a fix counts only when its SonarQube finding disappears on rescan and no new finding appears. Unproven fixes are reported open, never claimed.\n\n`;

  // --- Timeline ---
  md += `## The night, hour by hour\n`;
  const milestones = logLines.filter((l) => /^\s*(START:|RESUME:|Backlog:|Backlog pass complete|Watch pass|Maester:|DAWN:)/.test(l.msg));
  const heartbeats = logLines.filter((l) => /^\s*heartbeat:/.test(l.msg)).length;
  if (milestones.length === 0) md += `_No timeline recorded for this run._\n\n`;
  else {
    for (const l of milestones) md += `- **+${l.h}h** ${l.msg.trim()}\n`;
    if (heartbeats) md += `- _(plus ${heartbeats} standing-guard heartbeat check(s) while every remaining finding sat at the retry cap, so the crew stood watch without hammering a finding it could not prove)_\n`;
    md += `\n`;
  }

  // --- Per-file ledger ---
  md += `## File by file\n\n`;
  for (const r of rows) {
    const mark = r.verdict === "verified-fixed" ? "MENDED" : r.verdict === "partially-fixed" ? "PARTLY MENDED" : r.verdict === "reverted-regression" ? "REVERTED" : "LEFT OPEN";
    const proof =
      r.verdict === "verified-fixed" ? `${r.fixed}/${r.attempted} finding(s) gone after rescan, and no new finding introduced.`
      : r.verdict === "partially-fixed" ? `${r.fixed}/${r.attempted} finding(s) gone after rescan; the rest are still present. No new finding introduced.`
      : r.verdict === "reverted-regression" ? `change REVERTED - it would have introduced a new finding, so the Maester rolled the file back to its original state. Nothing is claimed.`
      : `the finding is still present after rescan - no fix proven, so nothing is claimed.`;
    const tries = attempts.get(r.file) ?? 1;
    md += `### ${r.file}\n`;
    md += `- **Verdict:** ${mark} (${r.verdict}).\n`;
    md += `- **Findings:** ${r.fixed}/${r.attempted} confirmed gone after rescan. Rules: ${(r.rules || []).join(", ")}.\n`;
    md += `- **Fix attempts through the night:** ${tries}.\n`;
    md += `- **SonarQube after fix:** ${proof} Project gate (coverage-bound on this test-less target): ${r.gate}.\n`;
    if (r.verdict !== "verified-fixed") {
      let why: string;
      if (isSecret(r)) why = ROTATION;
      else if (final) why = await reflectWhyOpen(r.file, r.rules || [], tries, r.verdict);
      else why = `No automated explanation available; left open after ${tries} attempt(s).`;
      md += `- **Why still open:** ${why}\n`;
    }
    md += `\n`;
  }

  // --- Needs human intervention ---
  if (needsHuman.length) {
    md += `## Needs human intervention\n`;
    md += `These findings cannot be closed by an automated code change. They are reported open, honestly, with the action a human must take.\n`;
    for (const r of needsHuman) md += `- **${r.file}** (${(r.rules || []).join(", ")}): ${ROTATION}\n`;
    md += `\n`;
  }

  // --- The Watch Ledger ---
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
