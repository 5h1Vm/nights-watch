// What a Tirion session may leave behind: commits, background children, hung sessions.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

const home = process.cwd(), dir = mkdtempSync(join(tmpdir(), "nw-proc-"));
let tools: typeof import("./fix-tools.js");
const git = (...a: string[]) => execFileSync("git", ["-C", "app", "-c", "user.name=t", "-c", "user.email=t@t", ...a]).toString().trim();
const read = (f: string) => readFileSync(f, "utf8");
const run = (t: "blacksmith_fix_file" | "maester_verify_file") => (tools[t] as any).execute({});
const alive = (f: string) => { try { process.kill(Number(read(f)), 0); return true; } catch { return false; } };

beforeAll(async () => {
  process.chdir(dir);
  for (const k of Object.keys(process.env)) if (k.startsWith("OMEGA_MODEL_API_KEY")) delete process.env[k];
  process.env.NW_TARGET = "app"; process.env.NW_CREW_DIR = "crew"; process.env.NW_TIRION_MAX_SEC = "3";
  process.env["BASH_FUNC_tirion%%"] = `() { bash "${dir}/edit.sh"; }`;
  for (const d of ["app", "crew", "src/crew/omega"]) mkdirSync(d, { recursive: true });
  writeFileSync("src/crew/omega/prompt.txt", "{file}\n{findings}");
  writeFileSync("src/crew/rescan.sh", "exit 0");
  writeFileSync("src/crew/gate-status.sh", "echo OK");
  writeFileSync("src/crew/ranger.sh", `cd app; grep -n BAD a.js | sed -E 's/^([0-9]+):.*/{"id":"a-\\1","file":"a.js","line":\\1,"rule":"r","message":"m"}/' > ../crew/findings.jsonl; true`);
  execFileSync("git", ["init", "-q", "app"]);
  tools = await import("./fix-tools.js");
});
afterAll(() => process.chdir(home));

beforeEach(() => {
  rmSync("crew/fixes", { recursive: true, force: true });
  writeFileSync("app/a.js", "var a = 1; // BAD\n");
  git("add", "-A"); git("commit", "-qm", "x", "--allow-empty");
  execFileSync("bash", ["src/crew/ranger.sh"]);
  writeFileSync("crew/current-file.json", JSON.stringify({ file: "a.js", findings: [{ id: "a-1", file: "a.js", line: 1, rule: "r", message: "m" }] }));
});

test("a commit by Tirion is taken back, the edit stays and is judged", async () => {
  const head = git("rev-parse", "HEAD");
  writeFileSync("edit.sh", `sed -i 's/ \\/\\/ BAD//' a.js; echo x > new.js; git add -A; git -c user.name=t -c user.email=t@t commit -qm sneaky`);
  expect(await run("blacksmith_fix_file")).toMatchObject({ status: "forged" });
  expect(git("rev-parse", "HEAD")).toBe(head);
  expect(read("app/a.js")).toBe("var a = 1;\n");
  expect(existsSync("app/new.js")).toBe(false);
  expect(await run("maester_verify_file")).toMatchObject({ verdict: "verified-fixed" });
}, 30000);

test("a background child is gone when the session returns", async () => {
  writeFileSync("edit.sh", `sleep 300 & echo $! > "${dir}/child.pid"; sed -i 's/ \\/\\/ BAD//' a.js`);
  const t = Date.now();
  await run("blacksmith_fix_file");
  expect(Date.now() - t).toBeLessThan(15000);
  await new Promise((r) => setTimeout(r, 200));
  expect(alive("child.pid")).toBe(false);
}, 30000);

test("a session over the limit returns promptly and leaves nothing", async () => {
  writeFileSync("edit.sh", `sleep 300 & echo $! > "${dir}/child.pid"; sleep 300`);
  const t = Date.now();
  expect(await run("blacksmith_fix_file")).toMatchObject({ status: "no-change" });
  expect(Date.now() - t).toBeLessThan(20000);
  await new Promise((r) => setTimeout(r, 200));
  expect(alive("child.pid")).toBe(false);
  expect(existsSync("crew/tirion-live.log.pid")).toBe(false);
}, 30000);

// Once a bug: fixes/<file>.diff is appended before the verdict, so refused edits stay in it.
test("the saved diff does not hold an edit the Maester refused", async () => {
  writeFileSync("edit.sh", `echo '// NOSONAR REFUSED' >> a.js`);
  await run("blacksmith_fix_file");
  expect(await run("maester_verify_file")).toMatchObject({ verdict: "rejected-silenced" });
  writeFileSync("edit.sh", `sed -i 's/ \\/\\/ BAD//' a.js`);
  await run("blacksmith_fix_file");
  expect(read("crew/fixes/a.js.diff")).not.toContain("REFUSED");
}, 30000);
