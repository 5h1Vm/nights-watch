// Real Omega tools for the Night's Watch crew. Each one shells out to a proven
// crew script; Omega's workflow engine calls them as deterministic tool steps.
import { jsonObjectSchema, tool, type JsonObject } from "@future-agi/omega-core";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync, existsSync, appendFileSync, mkdirSync } from "node:fs";

const run = promisify(execFile);
const noInput = jsonObjectSchema({}, {
  additionalProperties: true,
  description: "No input required; the tool operates on the repo's crew state.",
});

async function sh(script: string, args: string[], timeoutMs: number) {
  try {
    const { stdout, stderr } = await run("/bin/bash", [script, ...args], {
      cwd: process.cwd(),
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
      env: process.env,
    });
    return { code: 0, stdout, stderr };
  } catch (e: any) {
    return { code: typeof e?.code === "number" ? e.code : 1, stdout: e?.stdout ?? "", stderr: e?.stderr ?? String(e?.message ?? e) };
  }
}

function readFindings(): any[] {
  const path = ".omega/crew/findings.jsonl";
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
}

const EXEC_LOG = ".runs/omega/exec.log";
function logExec(toolName: string) {
  try { mkdirSync(".runs/omega", { recursive: true }); } catch {}
  appendFileSync(EXEC_LOG, `${new Date().toISOString()} pid=${process.pid} ${toolName}\n`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const crewTools = [
  tool({
    name: "ranger_pull",
    description: "Ranger scouts beyond the Wall: pull open SonarCloud findings for the target into findings.jsonl.",
    inputSchema: noInput,
    annotations: {
      title: "Ranger: pull findings",
      readOnly: false,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Local, sandboxed crew tool." },
      evidence: { required: true, kinds: ["content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "nights-watch" },
    },
    async execute(): Promise<JsonObject> {
      const r = await sh("src/crew/ranger.sh", [], 120000);
      logExec("ranger_pull"); // logged on COMPLETION
      const findings = readFindings();
      const crit = findings.filter((f) => ["CRITICAL", "BLOCKER"].includes(String(f.severity || "").toUpperCase()));
      return {
        tool: "ranger_pull",
        status: r.code === 0 ? "ok" : "error",
        total: findings.length,
        criticals: crit.length,
        findings,
        stderrTail: r.stderr.slice(-400),
      };
    },
  }),
  tool({
    name: "raven_report",
    description: "The Raven carries the word: write the honest, evidence-gated morning report.",
    inputSchema: noInput,
    annotations: {
      title: "Raven: morning report",
      readOnly: false,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Local, sandboxed crew tool." },
      evidence: { required: true, kinds: ["content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "nights-watch" },
    },
    async execute(): Promise<JsonObject> {
      logExec("raven_report");
      if (process.env.NW_DEMO_SLOW) await sleep(5000);
      const r = await sh("src/crew/raven.sh", [], 60000);
      const path = ".omega/crew/report.md";
      const report = existsSync(path) ? readFileSync(path, "utf8") : "";
      return {
        tool: "raven_report",
        status: r.code === 0 ? "ok" : "error",
        reportPath: path,
        bytes: report.length,
        preview: report.slice(0, 1200),
      };
    },
  }),
];
