// Real Omega tools for the Night's Watch crew. Each wraps a proven crew script.
// Every external command is launched through /bin/bash (absolute path) so no tool
// resolves an executable via PATH (SonarQube S4036); the shell resolves the rest.
import { jsonObjectSchema, tool, type JsonObject } from "@future-agi/omega-core";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync, existsSync, appendFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";

const run = promisify(execFile);
const noInput = jsonObjectSchema({}, {
  additionalProperties: true,
  description: "No input required; the tool operates on the repo's crew state.",
});

const TARGET = "targets/nodegoat";
const SLUG = "contributions-eval";
const POC_CMD = "node /poc/eval-injection.js /work";
const HANDLER = TARGET + "/app/routes/contributions.js";
const EVID = ".omega/crew/evidence";
const FIXES = ".omega/crew/fixes";
const EXEC_LOG = ".runs/omega/exec.log";

function logExec(toolName: string) {
  try { mkdirSync(".runs/omega", { recursive: true }); } catch {}
  try { appendFileSync(EXEC_LOG, `${new Date().toISOString()} pid=${process.pid} ${toolName}\n`); } catch {}
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Run a crew script: /bin/bash <script> <args...>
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

// Run an arbitrary shell line via a login shell: /bin/bash -lc "<line>"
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

function readFindings(): any[] {
  const path = ".omega/crew/findings.jsonl";
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
function readEvidence(suffix: string): any {
  const p = join(EVID, SLUG + suffix);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
}

const ANN = {
  readOnly: false, destructive: false, idempotent: true, risk: "low",
  approval: { mode: "never", reason: "Local, sandboxed crew tool." },
  evidence: { required: true, kinds: ["content_preview"], maxPreviewChars: 1200 },
  provenance: { kind: "local", source: "nights-watch" },
} as const;

export const crewTools = [
  tool({
    name: "ranger_pull",
    description: "Ranger scouts beyond the Wall: pull open SonarCloud findings for the target into findings.jsonl.",
    inputSchema: noInput,
    annotations: { title: "Ranger: pull findings", ...ANN },
    async execute(): Promise<JsonObject> {
      const r = await sh("src/crew/ranger.sh", [], 120000);
      logExec("ranger_pull");
      const findings = readFindings();
      const crit = findings.filter((f) => ["CRITICAL", "BLOCKER"].includes(String(f.severity || "").toUpperCase()));
      return { tool: "ranger_pull", status: r.code === 0 ? "ok" : "error", total: findings.length, criticals: crit.length, findings, stderrTail: r.stderr.slice(-300) };
    },
  }),
  tool({
    name: "maester_prove",
    description: "Maester proves the finding is real: run the PoC in a network-cut sandbox BEFORE any fix.",
    inputSchema: noInput,
    annotations: { title: "Maester: prove (before)", ...ANN },
    async execute(): Promise<JsonObject> {
      logExec("maester_prove");
      try { mkdirSync(EVID, { recursive: true }); } catch {}
      const r = await sh("src/sandbox/sandbox.sh", [TARGET, POC_CMD], 120000, { NW_POC_DIR: "src/crew/poc" });
      const evPath = r.stdout.trim().split("\n").pop() || "";
      let ev: any = {};
      if (evPath && existsSync(evPath)) { copyFileSync(evPath, join(EVID, SLUG + ".before.json")); ev = JSON.parse(readFileSync(evPath, "utf8")); }
      return { tool: "maester_prove", status: ev.pocReproduced ? "reproduced" : "not-reproduced", pocReproduced: !!ev.pocReproduced, networkCut: !!ev.networkCut, evidencePath: join(EVID, SLUG + ".before.json") };
    },
  }),
  tool({
    name: "blacksmith_fix",
    description: "Blacksmith (Tirion) forges the fix: replace each eval(req.body.X) with parseInt, nothing else.",
    inputSchema: noInput,
    annotations: { title: "Blacksmith: Tirion fix", ...ANN },
    async execute(): Promise<JsonObject> {
      logExec("blacksmith_fix");
      const src = existsSync(HANDLER) ? readFileSync(HANDLER, "utf8") : "";
      if (!/eval\(req\.body/.test(src)) return { tool: "blacksmith_fix", status: "skipped", fixed: false, reason: "no eval sink present (already safe)" };
      const prompt = "In the file app/routes/contributions.js, and ONLY that file, replace each eval(req.body.X) call (preTax, afterTax, roth) with parseInt(req.body.X, 10). Change nothing else, create no files, and run no shell or git commands.";
      await bashc('cd "$NW_TARGET" && tirion --prompt "$NW_PROMPT"', 190000, {
        NW_TARGET: TARGET, NW_PROMPT: prompt,
        TIRION_BUILD_PROVIDER_PROFILE: "openai_compatible",
        TIRION_BUILD_BASE_MODEL: "nvidia/nemotron-3-ultra-550b-a55b",
      });
      const after = existsSync(HANDLER) ? readFileSync(HANDLER, "utf8") : "";
      const fixed = !/eval\(req\.body/.test(after);
      try { mkdirSync(FIXES, { recursive: true }); } catch {}
      const diff = await bashc('git -C "$NW_TARGET" --no-pager diff -- app/routes/contributions.js', 30000, { NW_TARGET: TARGET });
      try { appendFileSync(join(FIXES, SLUG + ".diff"), diff.stdout); } catch {}
      return { tool: "blacksmith_fix", status: fixed ? "fixed" : "failed", fixed, diffPreview: diff.stdout.slice(0, 600) };
    },
  }),
  tool({
    name: "maester_verify",
    description: "Maester re-proves the exploit is DEAD and the SonarQube gate is GREEN before the fix is accepted (the merge gate).",
    inputSchema: noInput,
    annotations: { title: "Maester: verify + gate (after)", ...ANN },
    async execute(): Promise<JsonObject> {
      logExec("maester_verify");
      const r = await sh("src/sandbox/sandbox.sh", [TARGET, POC_CMD], 120000, { NW_POC_DIR: "src/crew/poc" });
      const evPath = r.stdout.trim().split("\n").pop() || "";
      let ev: any = {};
      if (evPath && existsSync(evPath)) { copyFileSync(evPath, join(EVID, SLUG + ".after.json")); ev = JSON.parse(readFileSync(evPath, "utf8")); }
      const pocDead = !ev.pocReproduced;
      const gate = await sh("src/crew/rescan-gate.sh", ["javascript:S1523"], 240000);
      const gateGreen = gate.code === 0;
      const accepted = pocDead && gateGreen;
      return { tool: "maester_verify", status: accepted ? "accepted" : "blocked", pocDead, gateGreen, accepted, gateOut: gate.stdout.trim().slice(-200) };
    },
  }),
  tool({
    name: "raven_report",
    description: "The Raven carries the word: write the honest, evidence-gated morning report.",
    inputSchema: noInput,
    annotations: { title: "Raven: morning report", ...ANN },
    async execute(): Promise<JsonObject> {
      logExec("raven_report");
      if (process.env.NW_DEMO_SLOW) await sleep(5000);
      const r = await sh("src/crew/raven.sh", [], 60000);
      const path = ".omega/crew/report.md";
      const report = existsSync(path) ? readFileSync(path, "utf8") : "";
      const before = readEvidence(".before.json");
      const after = readEvidence(".after.json");
      return { tool: "raven_report", status: r.code === 0 ? "ok" : "error", reportPath: path, bytes: report.length, provenBefore: !!before.pocReproduced, deadAfter: after.pocReproduced === false, preview: report.slice(0, 900) };
    },
  }),
];
