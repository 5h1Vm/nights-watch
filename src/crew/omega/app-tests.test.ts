// The last step: a round is kept only when it helps. The app, its tests and Tirion are all fakes.
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

const home = process.cwd(), dir = mkdtempSync(join(tmpdir(), "nw-app-"));
let m: typeof import("./app-tests.js");
const logs: string[] = [];
const prove = (rounds = 1) => m.proveApp((s) => logs.push(s), rounds);
const read = (f: string) => readFileSync(join("app", f), "utf8");
const git = (...a: string[]) => execFileSync("git", ["-C", "app", "-c", "user.name=t", "-c", "user.email=t@t", ...a]);

// The stub judges the state of the target: app.js says how many fail, more.test.js adds coverage.
const STUB = `[ -f exit3 ] && exit 3
f=$(grep -o 'FAIL=[0-9]*' app/app.js | cut -d= -f2)
grep -q BAD app/test/app/more.test.js 2>/dev/null && f=1
hit=0; grep -q GOOD app/test/app/more.test.js 2>/dev/null && hit=1
mkdir -p app/coverage; printf 'SF:app.js\\nDA:1,1\\nDA:2,%s\\n' $hit > app/coverage/lcov.info
echo "  5 passing"; [ "$f" != 0 ] && { echo "  $f failing"; exit 1; }; exit 0`;

beforeAll(async () => {
  process.chdir(dir);
  for (const k of Object.keys(process.env)) if (k.startsWith("OMEGA_MODEL_API_KEY")) delete process.env[k];
  process.env.NW_TARGET = "app"; process.env.NW_CREW_DIR = "crew";
  process.env["BASH_FUNC_tirion%%"] = `() { bash "${dir}/edit.sh"; }`;
  for (const d of ["app/artifacts", "crew", "src/crew/app-tests"]) mkdirSync(d, { recursive: true });
  for (const f of ["run.sh", "stop.js", "pages.test.js", "sonar-project.properties"]) writeFileSync(`src/crew/app-tests/${f}`, `OURS ${f}\n`);
  writeFileSync("src/crew/app-tests.sh", STUB);
  writeFileSync("app/artifacts/db-reset.js", "");
  execFileSync("git", ["init", "-q", "app"]);
  m = await import("./app-tests.js");
});
afterAll(() => process.chdir(home));
beforeEach(() => {
  logs.length = 0;
  for (const f of ["app/test/app", "exit3"]) rmSync(f, { recursive: true, force: true });
  writeFileSync("app/app.js", "// FAIL=0\n");
  git("add", "-A"); git("commit", "-qm", "x", "--allow-empty");
});
const start = (s: string, edit: string) => { writeFileSync("app/app.js", `// ${s}\n`); writeFileSync("edit.sh", edit); git("commit", "-qam", "s", "--allow-empty"); };

test("readCoverage adds up a small lcov", () => {
  expect(m.readCoverage("SF:a.js\nDA:1,1\nDA:2,0\nDA:3,0\nend_of_record\nSF:b.js\nDA:1,4\n")).toEqual({ coverage: 50, gaps: "- a.js: lines 2, 3" });
  expect(m.readCoverage("")).toEqual({ coverage: 0, gaps: "" });
});
test("a repair that helps is kept", async () => {
  start("FAIL=2", `sed -i 's/FAIL=2/FAIL=0/' app.js`);
  expect(await prove()).toMatchObject({ fail: 0, pass: 5 });
  expect(read("app.js")).toContain("FAIL=0");
});
test("a repair that makes it worse is put back", async () => {
  start("FAIL=2", `sed -i 's/FAIL=2/FAIL=3/' app.js; echo x > junk.js; git add junk.js`);
  expect(await prove()).toMatchObject({ fail: 2 });
  expect(read("app.js")).toContain("FAIL=2");
  expect(existsSync("app/junk.js")).toBe(false);
});
test("new tests that raise coverage are kept, edits to our tests are undone", async () => {
  start("FAIL=0", `echo GOOD > test/app/more.test.js; echo cheat > test/app/pages.test.js; echo x > other.js`);
  expect(await prove()).toMatchObject({ coverage: 100, fail: 0 });
  expect(read("test/app/more.test.js")).toBe("GOOD\n");
  expect(read("test/app/pages.test.js")).toBe("OURS pages.test.js\n");
  expect(existsSync("app/other.js")).toBe(false);
});
test("tests that fail or add no coverage are put back", async () => {
  for (const edit of [`echo useless > test/app/more.test.js`, `echo GOOD BAD > test/app/more.test.js`]) {
    start("FAIL=0", edit);
    expect(await prove()).toMatchObject({ coverage: 50, fail: 0 });
    expect(existsSync("app/test/app/more.test.js")).toBe(false);
    expect(read("app.js")).toContain("FAIL=0");
  }
});
test("exit 3 gives null and a clear log line", async () => {
  writeFileSync("exit3", "");
  expect(await prove()).toBeNull();
  expect(logs.join("\n")).toContain("the app tests could not run");
});
test("a target without db-reset.js gives null", async () => {
  rmSync("app/artifacts/db-reset.js");
  expect(await prove()).toBeNull();
  writeFileSync("app/artifacts/db-reset.js", "");
});
test("a repair cannot pass by changing the added tests", async () => {
  start("FAIL=0", `echo gutted > test/app/more.test.js; sed -i 's/FAIL=2/FAIL=0/' app.js`);
  writeFileSync("app/app.js", "// FAIL=2\n");
  mkdirSync("app/test/app", { recursive: true }); writeFileSync("app/test/app/more.test.js", "REAL CHECKS\n");
  await prove();
  expect(read("test/app/more.test.js")).toBe("REAL CHECKS\n");
});
// Mocha exits with the number of failures, so 3 failures must not look like "could not run".
test("3 failing tests are not reported as exit 3", () => {
  mkdirSync("real/src/crew", { recursive: true }); mkdirSync("real/.omega/deps/app/node_modules", { recursive: true }); mkdirSync("bin", { recursive: true });
  copyFileSync(join(home, "src/crew/app-tests.sh"), "real/src/crew/app-tests.sh");
  writeFileSync("bin/docker", `#!/bin/sh\ncase "$*" in *test/app/run.sh*) echo "  3 failing"; exit 3;; esac\n`); chmodSync("bin/docker", 0o755);
  const r = spawnSync("/bin/bash", ["real/src/crew/app-tests.sh"], { env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, NW_TARGET: `${dir}/app` } });
  expect(r.stdout.toString()).toContain("3 failing");
  expect(r.status).not.toBe(3);
});

test("a repair round that was killed is put back by the next start", async () => {
  start("FAIL=2", `echo '// FAIL=2 half done' > app.js; mkdir -p test/app; echo half > test/app/more.test.js; cp ../crew/proof-round.json ../crew/cut.json`);
  await prove();
  copyFileSync("crew/cut.json", "crew/proof-round.json");
  writeFileSync("app/app.js", "// FAIL=2 half done\n"); writeFileSync("app/test/app/more.test.js", "half\n");
  expect(await prove(0)).toMatchObject({ fail: 2 });
  expect(read("app.js")).toBe("// FAIL=2\n");
  expect(existsSync("app/test/app/more.test.js")).toBe(false);
  expect(existsSync("crew/proof-round.json")).toBe(false);
});

test("new tests that fail come back to Tirion with the errors", async () => {
  start("FAIL=0", `if grep -q BAD test/app/more.test.js 2>/dev/null; then echo GOOD > test/app/more.test.js; else echo GOOD BAD > test/app/more.test.js; fi`);
  expect(await prove(2)).toMatchObject({ coverage: 100, fail: 0 });
  expect(read("test/app/more.test.js")).toBe("GOOD\n");
  expect(logs.join("\n")).toContain("corrects the new tests");
});
