// The Maester must not be fooled: a fake Tirion makes good, cheating and broken edits, and a
// fake scanner reports every line with BAD on it unless a NOSONAR comment hides it.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

const home = process.cwd(), dir = mkdtempSync(join(tmpdir(), "nw-maester-"));
const A = "var a = 1; // BAD\nvar b = 2; // BAD\n";
let tools: typeof import("./fix-tools.js");
const read = (f: string) => readFileSync(join(dir, "app", f), "utf8");
const findings = () => execFileSync("bash", ["src/crew/ranger.sh"]);

beforeAll(async () => {
  process.chdir(dir);
  for (const k of Object.keys(process.env)) if (k.startsWith("OMEGA_MODEL_API_KEY")) delete process.env[k];
  process.env.NW_TARGET = "app"; process.env.NW_CREW_DIR = "crew";
  process.env["BASH_FUNC_tirion%%"] = `() { bash "${dir}/edit.sh"; }`;
  for (const d of ["app", "crew", "src/crew/omega"]) mkdirSync(d, { recursive: true });
  writeFileSync("src/crew/omega/prompt.txt", "{file}\n{findings}");
  writeFileSync("src/crew/rescan.sh", "exit $(cat scan-code)");
  writeFileSync("src/crew/gate-status.sh", "echo OK");
  writeFileSync("src/crew/ranger.sh", `cd app; grep -n BAD *.js | grep -v NOSONAR | sed -E 's/^([^:]+):([0-9]+):.*/{"id":"\\1-\\2","file":"\\1","line":\\2,"rule":"r","message":"m"}/' > ../crew/findings.jsonl; true`);
  execFileSync("git", ["init", "-q", "app"]);
  tools = await import("./fix-tools.js");
});
afterAll(() => process.chdir(home));

beforeEach(() => {
  writeFileSync("app/a.js", A); writeFileSync("app/other.js", "var o = 1;\n"); writeFileSync("scan-code", "0");
  for (const c of [["add", "."], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x", "--allow-empty"]]) execFileSync("git", ["-C", "app", ...c]);
  findings();
});

async function night(edit: string, tries = 1) {
  writeFileSync("edit.sh", edit);
  const all = readFileSync("crew/findings.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((f) => f.file === "a.js");
  writeFileSync("crew/current-file.json", JSON.stringify({ file: "a.js", findings: all }));
  for (let i = 0; i < tries; i++) await (tools.blacksmith_fix_file as any).execute({});
  return (tools.maester_verify_file as any).execute({});
}

test("a real fix counts", async () => {
  expect(await night(`sed -i 's/ \\/\\/ BAD//' a.js`)).toMatchObject({ verdict: "verified-fixed", fixed: 2 });
});
test("silencing the scanner is rejected and undone", async () => {
  expect(await night(`sed -i 's/BAD/BAD NOSONAR/' a.js`)).toMatchObject({ verdict: "rejected-silenced", fixed: 0 });
  expect(read("a.js")).toBe(A);
});
test("broken syntax is rejected and undone", async () => {
  expect(await night(`echo 'var a = (;' > a.js`)).toMatchObject({ verdict: "rejected-broken", fixed: 0 });
  expect(read("a.js")).toBe(A);
});
test("deleting the file is rejected and undone", async () => {
  expect(await night(`rm a.js`)).toMatchObject({ verdict: "rejected-deleted", fixed: 0 });
  expect(read("a.js")).toBe(A);
});
test("changes to other files are put back, earlier fixes included", async () => {
  writeFileSync("app/other.js", "var o = 2; // fixed earlier tonight\n");
  await night(`echo hacked > other.js; echo x > new.js; sed -i 's/ \\/\\/ BAD//' a.js`);
  expect(read("other.js")).toBe("var o = 2; // fixed earlier tonight\n");
  expect(existsSync("app/new.js")).toBe(false);
  expect(read("a.js")).not.toContain("BAD");
});
test("a worse file goes back to its state before this try, not to the original", async () => {
  const half = "var a = 1;\nvar b = 2; // BAD\n";
  writeFileSync("app/a.js", half); findings();
  expect(await night(`echo 'var c = 3; // BAD' >> a.js`)).toMatchObject({ verdict: "reverted-regression", fixed: 0, remaining: 1 });
  expect(read("a.js")).toBe(half);
  expect(readFileSync("crew/findings.jsonl", "utf8").trim().split("\n")).toHaveLength(1);
}, 40000);
test("no scan means nothing is claimed", async () => {
  writeFileSync("scan-code", "1");
  expect(await night(`sed -i 's/ \\/\\/ BAD//' a.js`)).toMatchObject({ verdict: "scan-failed", fixed: 0 });
  expect(read("a.js")).toBe(A);
});
test("a forge cut off half way starts again from the clean file", async () => {
  expect(await night(`echo '// touched' >> a.js; sed -i 's/ \\/\\/ BAD//' a.js`, 2)).toMatchObject({ verdict: "verified-fixed" });
  expect(read("a.js").match(/touched/g)).toHaveLength(1);
});
