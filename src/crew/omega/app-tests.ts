// The last step of the watch. The crew starts the app and runs its tests. Tirion repairs what the
// night broke, then adds tests until every line is covered or the rounds run out.
// A round is kept only when it helps: never fewer passing tests, never less coverage.
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { git, moveHead, session, snapshot, undoOthers } from "./fix-tools.js";

const TARGET = process.env.NW_TARGET ?? "targets/nodegoat";
const CREW = process.env.NW_CREW_DIR ?? ".omega/crew";
const KIT = "src/crew/app-tests";
const OURS = "test/app/pages.test.js", MORE = "test/app/more.test.js";
const ROUND = join(CREW, "proof-round.json"); // the state before an open round, so a killed round can be undone
export type Result = { ran: boolean; pass: number; fail: number; coverage: number; gaps: string; out: string };

export function readCoverage(lcov: string): { coverage: number; gaps: string } {
  let file = "", all = 0, hit = 0; const gaps = new Map<string, number[]>();
  for (const l of lcov.split("\n")) {
    if (l.startsWith("SF:")) file = l.slice(3).trim();
    const m = l.match(/^DA:(\d+),(\d+)/);
    if (!m) continue;
    all++;
    if (Number(m[2])) hit++; else gaps.set(file, [...(gaps.get(file) ?? []), Number(m[1])]);
  }
  return { coverage: all ? Math.floor((1000 * hit) / all) / 10 : 0, gaps: [...gaps].map(([f, n]) => `- ${f}: lines ${n.join(", ")}`).join("\n") };
}

export function runTests(): Promise<Result> {
  return new Promise((done) => execFile("/bin/bash", ["src/crew/app-tests.sh"], { timeout: 1_200_000, maxBuffer: 16 * 1024 * 1024 }, (e: any, stdout, stderr) => {
    const out = stdout + stderr, n = (w: string) => Number(out.match(new RegExp(`^\\s*(\\d+) ${w}`, "m"))?.[1] ?? 0);
    const lcov = join(TARGET, "coverage/lcov.info"), pass = n("passing"), code = e ? (typeof e.code === "number" ? e.code : 3) : 0;
    // No results at all, although the containers worked, means the app itself does not start.
    const fail = n("failing") || (code && !pass ? 1 : 0);
    done({ ran: code !== 3, pass, fail: code && !fail ? 1 : fail, out: out.trim().slice(-3000), ...readCoverage(existsSync(lcov) ? readFileSync(lcov, "utf8") : "") });
  }));
}
const better = (a: Result, b: Result) => a.ran && a.pass >= b.pass && a.fail <= b.fail && (a.fail < b.fail || (a.fail === 0 && a.coverage > b.coverage));
const say = (r: Result) => `${r.pass} of ${r.pass + r.fail} app tests pass, ${r.coverage}% of lines covered`;

export async function proveApp(log: (m: string) => void, rounds = Number(process.env.NW_TEST_ROUNDS ?? "6"), late = () => false): Promise<Result | null> {
  if (!existsSync(join(KIT, "run.sh")) || !existsSync(join(TARGET, "artifacts/db-reset.js"))) return null; // the kit is made for NodeGoat
  mkdirSync(join(TARGET, "test/app"), { recursive: true });
  const kit = () => { for (const f of ["run.sh", "stop.js", basename(OURS)]) cpSync(join(KIT, f), join(TARGET, "test/app", f)); cpSync(join(KIT, "sonar-project.properties"), join(TARGET, "sonar-project.properties")); };
  const undo = async (r: { repair: boolean; had: string | null; snap: any }) => {
    if (r.repair) await undoOthers(MORE, { ...r.snap, extra: new Set(r.snap.extra) });
    if (r.had === null) rmSync(join(TARGET, MORE), { force: true }); else writeFileSync(join(TARGET, MORE), r.had);
  };
  if (existsSync(ROUND)) { await undo(JSON.parse(readFileSync(ROUND, "utf8"))); rmSync(ROUND); log("Maester: puts back a round that was cut off."); }
  kit();
  log("Maester: starts the app and runs its tests.");
  let best = await runTests();
  if (!best.ran) { log(`Maester: the app tests could not run. ${best.out.split("\n").at(-1)}`); return null; }
  log(`Maester: ${say(best)}.`);
  let draft: { text: string; out: string } | null = null; // added tests that failed: Tirion gets them back with the errors
  for (let i = 1; i <= rounds && (best.fail || best.coverage < 100) && !late(); i++) {
    const repair = best.fail > 0, more = join(TARGET, MORE), had = existsSync(more) ? readFileSync(more, "utf8") : null;
    const snap = await snapshot();
    writeFileSync(ROUND, JSON.stringify({ repair, had, snap: { ...snap, extra: [...snap.extra] } }));
    log(`Blacksmith: round ${i} of ${rounds}, ${repair ? "repairs the app" : draft ? "corrects the new tests" : "writes more tests"}.`);
    if (!repair && draft) writeFileSync(more, draft.text);
    await session(MORE, repair
      ? `Some tests of this app fail. Repair the app code so that all tests pass. Do not change anything in the test folder, and do not bring back a security problem. Do not commit. You cannot start the app here, the crew runs the tests after you.\n\nResults:\n${best.out}`
      : draft ? `The tests you wrote in ${MORE} do not all pass. The app is right, so correct the tests, or remove a test that cannot work. Keep every test that passes. Change no other file. Do not commit. You cannot start the app here, the crew runs the tests after you.\n\nResults:\n${draft.out}`
      : `All tests of this app pass, but they cover ${best.coverage}% of the lines. The goal is 100%. Read ${OURS} to see how the tests log in and send requests, then write more tests in ${MORE}. Change no other file. Test real behaviour, with a real check in every test. Do not commit. You cannot start the app here, the crew runs the tests after you.\n\nLines without a test:\n${best.gaps}`);
    if (repair) { await moveHead(snap); await undo({ repair: false, had, snap }); } else await undoOthers(MORE, snap);
    kit(); // the crew's own tests always stay as they were
    const now = await runTests();
    if (better(now, best)) { best = now; draft = null; rmSync(ROUND, { force: true }); log(`Maester: ${say(now)}. Kept.`); continue; }
    draft = !repair && now.ran && now.fail > 0 && existsSync(more) ? { text: readFileSync(more, "utf8"), out: now.out } : null;
    await undo({ repair, had, snap });
    rmSync(ROUND, { force: true });
    log(`Maester: ${say(now)}. Not better, put back.`);
  }
  const last = await runTests(); // the kept code, with fresh coverage for the final scan
  if (last.ran) best = last;
  log(`Maester: ${say(best)}. Done.`);
  writeFileSync(join(CREW, "app-tests.json"), JSON.stringify({ pass: best.pass, fail: best.fail, coverage: best.coverage }));
  return best;
}
