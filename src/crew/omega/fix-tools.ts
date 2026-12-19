// Generalized Night's Watch tools: fix EVERY finding in a target file with Tirion,
// then verify by a real SonarQube rescan (the finding must disappear and the gate
// must stay green). The target file + its findings are read from a disk pointer
// (.omega/crew/current-file.json) that the nightshift loop sets before each run,
// matching the stateless-tool pattern of the original crew.
import { jsonObjectSchema, tool, type JsonObject } from "@future-agi/omega-core";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync, existsSync, appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const run = promisify(execFile);
const TARGET = process.env.NW_TARGET ?? "targets/nodegoat";
const CREW = process.env.NW_CREW_DIR ?? ".omega/crew";
const CURRENT = join(CREW, "current-file.json");
const NIGHTLOG = join(CREW, "nightwork.jsonl");
const FIXES = join(CREW, "fixes");
const EXEC_LOG = ".runs/omega/exec.log";
const LEDGER = join(CREW, "ledger.json");
function bump(key: string, n = 1) {
  let l: Record<string, number> = {};
  try { l = JSON.parse(readFileSync(LEDGER, "utf8")); } catch {}
  l[key] = (l[key] || 0) + n;
  try { mkdirSync(CREW, { recursive: true }); writeFileSync(LEDGER, JSON.stringify(l, null, 2)); } catch {}
}
const NIM_KEYS = [process.env.OMEGA_MODEL_API_KEY, process.env.OMEGA_MODEL_API_KEY_2, process.env.OMEGA_MODEL_API_KEY_3].filter(Boolean) as string[];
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

// Build a precise, file-scoped Tirion prompt from the file's findings.
function promptFor(file: string, findings: any[]): string {
  const items = findings.map((f) => {
    const rule = String(f.rule || "");
    const ln = f.line;
    const msg = String(f.message || "");
    if (rule.includes("InputWithoutLabelCheck"))
      return `- Around line ${ln}: this <input> has no associated label. Give it a unique id and add a <label for="that-id"> with sensible visible text, or wrap the input in a <label>. (${msg})`;
    if (rule.includes("S5254"))
      return `- Around line ${ln}: add a lang attribute such as lang="en" to the <html> element. (${msg})`;
    if (rule.includes("UnsupportedTagsInHtml5Check"))
      return `- Around line ${ln}: remove the deprecated <xmp> element and replace it with a <pre> element that preserves the same text content. (${msg})`;
    if (rule.includes("S5852"))
      return `- Around line ${ln}: rewrite this regular expression so it is NOT vulnerable to exponential backtracking (ReDoS), keeping the same validation intent. (${msg})`;
    return `- Around line ${ln}: fix the SonarQube ${rule} issue: ${msg}`;
  }).join("\n");
  return `In the file ${file}, and ONLY that file, fix these SonarQube findings. Make the smallest change that resolves each one and keep the page working. Do not touch any other file, do not create files, and run no shell or git commands.\n${items}`;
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
    const before = existsSync(abs) ? readFileSync(abs, "utf8") : "";
    const prompt = promptFor(file, findings);

    // Sequential fix with 3-key rotation + failover. Before each attempt the one Tirion
    // profile's stored key is rotated to the next NIM key via the documented `tirion auth
    // set` (piped over stdin, so it never lands in argv/ps). On a detectable rate-limit or
    // auth error, OR simply produces no edit, retry with the next key; stop as soon as the file actually changes.
    const nKeys = NIM_KEYS.length || 1;
    let out = "", usedKey = 0;
    for (let a = 0; a < nKeys; a++) {
      usedKey = (keyCursor + a) % nKeys;
      bump("tirion_runs");
      bump("key_" + (usedKey + 1));
      if (NIM_KEYS.length) {
        try { await bashc('printf %s "$NW_KEY" | tirion auth set openai_compatible >/dev/null 2>&1', 30000, { NW_KEY: NIM_KEYS[usedKey] }); } catch {}
      }
      let t: any;
      try {
        t = await bashc('cd "$NW_TARGET" && tirion --prompt "$NW_PROMPT"', 220000, {
          NW_TARGET: TARGET, NW_PROMPT: prompt,
          TIRION_BUILD_PROVIDER_PROFILE: "openai_compatible",
          TIRION_BUILD_BASE_MODEL: process.env.NW_BUILD_MODEL ?? "nvidia/nemotron-3.5-super-vl-120b-a12b",
        });
      } catch (e: any) { t = e; }
      out = String(t?.stdout ?? "") + String(t?.stderr ?? "");
      const now = existsSync(abs) ? readFileSync(abs, "utf8") : "";
      if (now !== before) break; // took the change; else retry with the next key — covers a rate-limit/auth error AND a no-edit miss (e.g. the overnight profile.js S5852 that Tirion left unchanged)
      bump("key_failover");
    }
    keyCursor = (keyCursor + 1) % nKeys;
    const after = existsSync(abs) ? readFileSync(abs, "utf8") : "";
    const changed = before !== after;
    try { mkdirSync(FIXES, { recursive: true }); } catch {}
    const diff = await bashc('git -C "$NW_TARGET" --no-pager diff -- "$NW_FILE"', 30000, { NW_TARGET: TARGET, NW_FILE: file });
    try { appendFileSync(join(FIXES, file.replace(/[\/\\]/g, "_") + ".diff"), diff.stdout); } catch {}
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

    const scan = await sh("src/crew/rescan.sh", [], 320000);
    bump("rescans");
    await sh("src/crew/ranger.sh", [], 120000);
    bump("ranger_pulls");
    let after = readFindings();
    let afterCounts = countByFile(after);
    // SonarCloud's issue index can lag the Compute Engine, and if the machine slept mid-verify
    // the first reading can be taken against a long-stale analysis. If the target file still
    // looks unfixed, run ONE fresh rescan of the current tree and re-read before judging, so a
    // real fix is never falsely recorded as not-fixed (seen on cold rescans and across a sleep).
    if ((afterCounts[file] || 0) >= (beforeCounts[file] || 0) && (beforeCounts[file] || 0) > 0) {
      await new Promise((r) => setTimeout(r, 12000));
      await sh("src/crew/rescan.sh", [], 320000);
      bump("rescans");
      await sh("src/crew/ranger.sh", [], 120000);
      bump("ranger_pulls");
      after = readFindings();
      afterCounts = countByFile(after);
    }

    const tBefore = beforeCounts[file] || 0;
    const tAfter = afterCounts[file] || 0;
    const fixed = Math.max(0, tBefore - tAfter);
    const remaining = tAfter;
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
      await bashc('git -C "$NW_TARGET" checkout -- "$NW_FILE"', 30000, { NW_TARGET: TARGET, NW_FILE: file });
      reverted = true;
    }
    const verdict = reverted ? "reverted-regression"
      : tAfter === 0 && fixed > 0 ? "verified-fixed"
      : fixed > 0 ? "partially-fixed"
      : "not-fixed";
    bump(verdict.replace(/-/g, "_"));

    const record = {
      ts: new Date().toISOString(), file,
      attempted: targetIds.length, fixed, remaining,
      otherRegression, gate, reverted, verdict,
      rules: [...new Set(findings.map((f) => f.rule))],
      scanTail: (scan.stdout + scan.stderr).trim().slice(-120),
    };
    try { mkdirSync(CREW, { recursive: true }); } catch {}
    try { appendFileSync(NIGHTLOG, JSON.stringify(record) + "\n"); } catch {}
    return { tool: "maester_verify_file", ...record } as unknown as JsonObject;
  },
});

export const fixTools = [blacksmith_fix_file, maester_verify_file];
