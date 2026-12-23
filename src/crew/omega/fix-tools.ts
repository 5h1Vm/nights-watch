// Generalized Night's Watch tools: fix EVERY finding in a target file with Tirion,
// then verify by a real SonarQube rescan (the finding must disappear and the gate
// must stay green). The target file + its findings are read from a disk pointer
// (.omega/crew/current-file.json) that the nightshift loop sets before each run,
// matching the stateless-tool pattern of the original crew.
import { jsonObjectSchema, tool, type JsonObject } from "@future-agi/omega-core";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync, existsSync, appendFileSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const TARGET = process.env.NW_TARGET ?? "targets/nodegoat";
const CREW = process.env.NW_CREW_DIR ?? ".omega/crew";
const CURRENT = join(CREW, "current-file.json");
const NIGHTLOG = join(CREW, "nightwork.jsonl");
const FIXES = join(CREW, "fixes");
const EXEC_LOG = ".runs/omega/exec.log";
const LEDGER = join(CREW, "ledger.json");
const LIVE = resolve(CREW, "tirion-live.log");
const PROMPT_FILE = join(CREW, "prompt.txt");
const DEFAULT_PROMPT = "src/crew/omega/prompt.txt";
const PROMPTS = join(CREW, "prompts.jsonl"); // every prompt, exactly as sent
function bump(key: string, n = 1) {
  let l: Record<string, number> = {};
  try { l = JSON.parse(readFileSync(LEDGER, "utf8")); } catch {}
  l[key] = (l[key] || 0) + n;
  try { mkdirSync(CREW, { recursive: true }); writeFileSync(LEDGER, JSON.stringify(l, null, 2)); } catch {}
}
// OMEGA_MODEL_API_KEY, then _2, _3 and so on: add as many as you have.
const NIM_KEYS = Object.keys(process.env).filter((k) => /^OMEGA_MODEL_API_KEY(_\d+)?$/.test(k) && process.env[k])
  .sort((a, b) => Number(a.split("_")[4] ?? 1) - Number(b.split("_")[4] ?? 1)).map((k) => process.env[k]!);
let keyCursor = 0;

const noInput = jsonObjectSchema({}, {
  additionalProperties: true,
  description: "No input; the tool reads the current target file from .omega/crew/current-file.json.",
});

const ANN = {
  readOnly: false, destructive: false, idempotent: false, risk: "low",
  approval: { mode: "never", reason: "Local, sandboxed crew tool." },
  provenance: { kind: "local", source: "nights-watch" },
} as const;

function logExec(t: string) {
  try { mkdirSync(".runs/omega", { recursive: true }); } catch {}
  try { appendFileSync(EXEC_LOG, `${new Date().toISOString()} pid=${process.pid} ${t}\n`); } catch {}
}
function readJson(p: string, fallback: any) {
  try { return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback; } catch { return fallback; }
}
function readFindings(): any[] {
  const p = join(CREW, "findings.jsonl");
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").split("\n").filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
function current(): { file: string; findings: any[] } {
  const c = readJson(CURRENT, {});
  return { file: String(c.file || ""), findings: Array.isArray(c.findings) ? c.findings : [] };
}

async function sh(script: string, args: string[], timeoutMs: number, extraEnv: Record<string, string> = {}) {
  try {
    const { stdout, stderr } = await run("/bin/bash", [script, ...args], {
      cwd: process.cwd(), timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, ...extraEnv },
    });
    return { code: 0, stdout, stderr };
  } catch (e: any) {
    return { code: typeof e?.code === "number" ? e.code : 1, stdout: e?.stdout ?? "", stderr: e?.stderr ?? String(e?.message ?? e) };
  }
}
async function bashc(line: string, timeoutMs: number, extraEnv: Record<string, string> = {}) {
  try {
    const { stdout, stderr } = await run("/bin/bash", ["-lc", line], {
      cwd: process.cwd(), timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, ...extraEnv },
    });
    return { code: 0, stdout, stderr };
  } catch (e: any) {
    return { code: typeof e?.code === "number" ? e.code : 1, stdout: e?.stdout ?? "", stderr: e?.stderr ?? String(e?.message ?? e) };
  }
}

// The file as it was before the forge. The Maester puts it back when an edit is rejected, and a
// forge cut off half way starts again from it. "open" means no verdict has been given yet.
const BEFORE = join(CREW, "before-forge.json");
type Before = { file: string; text: string; open: boolean };
function putBack(b: Before) { writeFileSync(join(TARGET, b.file), b.text); }

// Silencing the scanner, emptying the file or breaking its syntax also makes a finding vanish.
// None of those is a fix, so such an edit is rejected before the rescan.
const SILENCERS = /NOSONAR|eslint-disable|jshint\s+ignore|hadolint\s+ignore|sonar\.(?:issue|exclusions)/gi;
async function parses(text: string): Promise<boolean> {
  const p = join(CREW, "syntax-check.cjs");
  writeFileSync(p, text);
  return (await bashc('node --check "$NW_P" 2>&1', 30000, { NW_P: p })).code === 0;
}
async function rejectReason(file: string, before: string): Promise<string> {
  const abs = join(TARGET, file);
  const now = existsSync(abs) ? readFileSync(abs, "utf8") : "";
  if (now === before) return "";
  if (!now.trim()) return "rejected-deleted";
  if ((now.match(SILENCERS) ?? []).length > (before.match(SILENCERS) ?? []).length) return "rejected-silenced";
  if (/\.c?js$/.test(file) && (await parses(before)) && !(await parses(now))) return "rejected-broken";
  return "";
}

// Tirion may only change the file it was given. Everything else goes back to how it was.
const lines = (s: string) => s.split("\n").filter(Boolean);
export const git = (args: string, extra: Record<string, string> = {}) => bashc(`git -C "$NW_TARGET" ${args}`, 30000, { NW_TARGET: TARGET, ...extra });
export async function snapshot() {
  const tree = (await git("stash create")).stdout.trim() || "HEAD";
  const head = (await git("rev-parse HEAD")).stdout.trim();
  return { tree, head, extra: new Set(lines((await git("ls-files --others --exclude-standard")).stdout)) };
}
type Snap = { tree: string; head: string; extra: Set<string> };
// A commit by Tirion is taken back, the edit itself stays. Otherwise the next run would start from it.
export async function moveHead(snap: Snap) { if ((await git("rev-parse HEAD")).stdout.trim() !== snap.head) await git('reset -q --mixed "$NW_HEAD"', { NW_HEAD: snap.head }); }
export async function undoOthers(file: string, snap: Snap): Promise<string[]> {
  await moveHead(snap);
  const touched = lines((await git('diff --name-only "$NW_TREE"', { NW_TREE: snap.tree })).stdout).filter((f) => f !== file);
  for (const f of touched) await git('restore --source="$NW_TREE" --worktree -- "$NW_FILE"', { NW_TREE: snap.tree, NW_FILE: f });
  const made = lines((await git("ls-files --others --exclude-standard")).stdout).filter((f) => f !== file && !snap.extra.has(f));
  for (const f of made) { mkdirSync(join(CREW, "stray"), { recursive: true }); renameSync(join(TARGET, f), join(CREW, "stray", `${Date.now()}-${f.replace(/[\/\\]/g, "_")}`)); }
  return [...touched, ...made];
}

// The prompt is a template: {file} and {findings} are the only things filled in, and the
// findings are SonarQube's own line, rule and message. No fix advice is added here.
// A template saved from the live page (PROMPT_FILE) wins over the default in the repo.
function promptFor(file: string, findings: any[]): string {
  const items = findings.map((f) => `- Line ${f.line}, ${f.rule}: ${f.message}`).join("\n");
  const template = readFileSync(existsSync(PROMPT_FILE) ? PROMPT_FILE : DEFAULT_PROMPT, "utf8").trim();
  return template.replace(/\{(file|findings)\}/g, (_, k) => (k === "file" ? file : items));
}

// One Tirion session. The key goes in over stdin, so it never shows in a process list.
// The time limit only guards against a session that hangs for good. forge.sh clears up after itself.
const FORGE = fileURLToPath(new URL("./forge.sh", import.meta.url));
const LIMIT = Number(process.env.NW_TIRION_MAX_SEC ?? "1800");
const nKeys = NIM_KEYS.length || 1;
// One model, or several with commas. The next one steps in when no key got an edit out of the model before it.
const MODELS = (process.env.NW_BUILD_MODEL ?? "nvidia/nemotron-3.5-super-vl-120b-a12b").split(",").map((m) => m.trim()).filter(Boolean);
export async function session(file: string, prompt: string, turn = 0): Promise<{ out: string; usedKey: number }> {
  const usedKey = (keyCursor + turn) % nKeys;
  bump("tirion_runs");
  bump("key_" + (usedKey + 1));
  if (NIM_KEYS.length) await bashc('printf %s "$NW_KEY" | tirion auth set openai_compatible >/dev/null 2>&1', 30000, { NW_KEY: NIM_KEYS[usedKey] });
  mkdirSync(CREW, { recursive: true });
  appendFileSync(LIVE, `\n\n===== FORGE ${file} | key ${usedKey + 1} | ${new Date().toISOString()} =====\n`);
  appendFileSync(PROMPTS, JSON.stringify({ ts: new Date().toISOString(), file, key: usedKey + 1, prompt }) + "\n");
  const t = await bashc('bash "$NW_FORGE"', (LIMIT + 60) * 1000, {
    NW_FORGE: FORGE, NW_LIMIT: String(LIMIT), NW_TARGET: TARGET, NW_PROMPT: prompt, NW_LIVE: LIVE,
    TIRION_BUILD_PROVIDER_PROFILE: "openai_compatible",
    TIRION_BUILD_BASE_MODEL: MODELS[Math.floor(turn / nKeys) % MODELS.length],
  });
  return { out: t.stdout + t.stderr, usedKey };
}

export const blacksmith_fix_file = tool({
  name: "blacksmith_fix_file",
  description: "Blacksmith (Tirion) forges a fix for every SonarQube finding in the current target file.",
  inputSchema: noInput,
  annotations: { title: "Blacksmith: Tirion fix file", ...ANN },
  async execute(): Promise<JsonObject> {
    logExec("blacksmith_fix_file");
    const { file, findings } = current();
    if (!file || findings.length === 0) return { tool: "blacksmith_fix_file", status: "skipped", file, reason: "no current file/findings" };
    const abs = join(TARGET, file);
    const saved: Before | null = readJson(BEFORE, null);
    if (saved?.open && saved.file === file) putBack(saved);
    const before = existsSync(abs) ? readFileSync(abs, "utf8") : "";
    writeFileSync(BEFORE, JSON.stringify({ file, text: before, open: true }));
    const snap = await snapshot();
    const prompt = promptFor(file, findings);

    // A session that changes nothing, for any reason, is tried again with the next key.
    let out = "", usedKey = 0;
    for (let a = 0; a < nKeys * MODELS.length; a++) {
      ({ out, usedKey } = await session(file, prompt, a));
      const now = existsSync(abs) ? readFileSync(abs, "utf8") : "";
      if (now !== before) break;
      bump("key_failover");
    }
    keyCursor = (keyCursor + 1) % nKeys;
    const undone = await undoOthers(file, snap);
    if (undone.length) try { appendFileSync(LIVE, `\nnights-watch: put back ${undone.join(", ")}\n`); } catch {}
    const after = existsSync(abs) ? readFileSync(abs, "utf8") : "";
    const changed = before !== after;
    const diff = await bashc('git -C "$NW_TARGET" --no-pager diff -- "$NW_FILE"', 30000, { NW_TARGET: TARGET, NW_FILE: file });
    return { tool: "blacksmith_fix_file", status: changed ? "forged" : "no-change", file, changed, keyUsed: usedKey + 1, tirionTail: out.slice(-300), diffPreview: diff.stdout.slice(0, 700) };
  },
});

export const maester_verify_file = tool({
  name: "maester_verify_file",
  description: "Maester rescans SonarQube: the file's findings must disappear and the gate stay green; reverts the file on any regression.",
  inputSchema: noInput,
  annotations: { title: "Maester: rescan + verify file", ...ANN },
  async execute(): Promise<JsonObject> {
    logExec("maester_verify_file");
    const { file, findings } = current();
    const targetIds: string[] = findings.map((f) => String(f.id)).filter(Boolean);
    const countByFile = (arr: any[]) => {
      const m: Record<string, number> = {};
      for (const f of arr) { const k = String(f.file || ""); if (k) m[k] = (m[k] || 0) + 1; }
      return m;
    };
    const before = readFindings();
    const beforeCounts = countByFile(before);
    const saved: Before | null = readJson(BEFORE, null);
    const copy = saved?.file === file ? saved : null;
    const finish = async (r: Record<string, unknown>): Promise<JsonObject> => {
      // The saved change is the file as it stands after the verdict, so a refused edit never shows up as a fix.
      const diff = await git('--no-pager diff -- "$NW_FILE"', { NW_FILE: file });
      try { mkdirSync(FIXES, { recursive: true }); writeFileSync(join(FIXES, file.replace(/[\/\\]/g, "_") + ".diff"), diff.stdout); } catch {}
      const record = { ts: new Date().toISOString(), file, attempted: targetIds.length, ...r, rules: [...new Set(findings.map((f) => f.rule))] };
      bump(String(r.verdict).replace(/-/g, "_"));
      try { appendFileSync(NIGHTLOG, JSON.stringify(record) + "\n"); } catch {}
      if (copy) writeFileSync(BEFORE, JSON.stringify({ ...copy, open: false }));
      return { tool: "maester_verify_file", ...record } as unknown as JsonObject;
    };

    const rejected = copy ? await rejectReason(file, copy.text) : "";
    if (copy && rejected) {
      putBack(copy);
      return finish({ fixed: 0, remaining: beforeCounts[file] || 0, otherRegression: 0, gate: "not scanned", reverted: true, verdict: rejected });
    }

    // One full look: rescan the code, then pull the open findings. False if either step failed.
    const look = async () => {
      scan = await sh("src/crew/rescan.sh", [], 320000);
      bump("rescans");
      const pull = await sh("src/crew/ranger.sh", [], 120000);
      bump("ranger_pulls");
      return scan.code === 0 && pull.code === 0;
    };
    let scan = { code: 0, stdout: "", stderr: "" };
    // No scan means no proof either way: put the file back and say so.
    let seen = await look();
    if (!seen) seen = await look(); // one more try
    if (!seen) {
      if (copy) putBack(copy);
      return finish({ fixed: 0, remaining: beforeCounts[file] || 0, otherRegression: 0, gate: "UNKNOWN", reverted: true, verdict: "scan-failed", scanTail: (scan.stdout + scan.stderr).trim().slice(-120) });
    }
    let after = readFindings();
    let afterCounts = countByFile(after);
    // SonarCloud's issue index can lag the Compute Engine, and if the machine slept mid-verify
    // the first reading can be taken against a long-stale analysis. If the target file still
    // looks unfixed, run ONE fresh rescan of the current tree and re-read before judging, so a
    // real fix is never falsely recorded as not-fixed (seen on cold rescans and across a sleep).
    if ((afterCounts[file] || 0) >= (beforeCounts[file] || 0) && (beforeCounts[file] || 0) > 0) {
      await new Promise((r) => setTimeout(r, 12000));
      await look();
      after = readFindings();
      afterCounts = countByFile(after);
    }

    const tBefore = beforeCounts[file] || 0;
    const tAfter = afterCounts[file] || 0;
    // Regression by per-file COUNT (robust to SonarQube issue-key churn on re-analysis):
    // the fix must not make the target file worse, nor add findings to any other file.
    let otherRegression = 0;
    for (const f of new Set([...Object.keys(beforeCounts), ...Object.keys(afterCounts)])) {
      if (f === file) continue;
      otherRegression += Math.max(0, (afterCounts[f] || 0) - (beforeCounts[f] || 0));
    }
    const regression = otherRegression > 0 || tAfter > tBefore;
    // NodeGoat's overall gate is bound by new-code coverage (it ships no tests), so it is
    // recorded for information only, never used to revert an otherwise-correct fix.
    const gate = (await sh("src/crew/gate-status.sh", [], 60000)).stdout.trim() || "UNKNOWN";
    bump("gate_checks");

    let reverted = false;
    if (regression && file) {
      if (copy) putBack(copy);
      else await git('checkout -- "$NW_FILE"', { NW_FILE: file });
      reverted = true;
      await look(); // so the next file is compared with the code as it is now
    }
    const fixed = reverted ? 0 : Math.max(0, tBefore - tAfter);
    const remaining = reverted ? tBefore : tAfter;
    const verdict = reverted ? "reverted-regression"
      : tAfter === 0 && fixed > 0 ? "verified-fixed"
      : fixed > 0 ? "partially-fixed"
      : "not-fixed";
    return finish({ fixed, remaining, otherRegression, gate, reverted, verdict, scanTail: (scan.stdout + scan.stderr).trim().slice(-120) });
  },
});

export const fixTools = [blacksmith_fix_file, maester_verify_file];
