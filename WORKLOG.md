# The Night's Watch — Work Log

Single trace of what was built, why, and the decisions. Newest entries at the bottom.
Claude (Opus) orchestrates; Tirion (NVIDIA Nemotron) writes the code.

## What this is
Overnight security-fix agent crew for the WeMakeDevs Night Shift hackathon. While you sleep it reads
a repo's security findings, proves each real one in a disposable sandbox, hands the fix to Tirion,
and keeps the change only if the exploit is dead AND the SonarQube gate is green. Honest morning report.

## Stack
- Omega (@future-agi/omega-core) = agent runtime
- Tirion = the coding agent that writes fixes (hackathon qualification requirement)
- SonarQube Cloud = quality gate (second, independent proof)
- NVIDIA NIM = models (free tier); Node + Docker; repo lives in WSL ~/nights-watch

## Models
- Primary: nvidia/nemotron-3-ultra-550b-a55b (free NIM, tested)
- Alternates: qwen4-35b-a3b, nemotron-3.5-lightning-30b
- Candidate for guardrail-sensitive work: minimax-m3.1-flash (cyber-tuned, free)
- Fallback: local Ollama (not set up yet)
- Note: Mistral Large and DeepSeek left the free NIM tier (410 EOL / 404). Key sees 32 free models.

## Key decisions
1. Self-contained hackathon project. The CVE-feed engine is a FUTURE project, NOT built in here.
2. PoC runs before AND after a patch, but only in a disposable, network-cut Docker sandbox with fake
   data. No runnable PoC -> degrade to "gate-verified only", reported honestly. Before-run proves the
   vuln was real; after-run proves it is dead.
3. Built in WSL home (clean path), not the Windows apostrophe path, for reliability.
4. .env holds the NIM key; gitignored; never committed.
5. Tirion registered as the openai_compatible provider pointing at the NIM base URL.

## Timeline
- [done] Repo created public; housekeeping commit.
- [done] README written in a human voice; pushed (7e39f15).
- [done] Tirion wired to NIM; headless generation + autonomous file-write verified.
- [done] Omega project scaffolded via `omega init`; installed; typecheck clean (d7979ae).
- [wip]  Durable pull-the-plug core: resumable job runner, disk journal, atomic state, idempotent
         resume. Pure Node/fs so it runs without an LLM and is fully testable. Built by Tirion.

## Durable pull-the-plug core — DONE and verified (2026-12-17 00:17)
- Built by Tirion (Nemotron): src/durable/{types,journal,runner,longJob}.ts + "demo" npm script.
- JournalStore = append-only JSONL journal + atomic state file (temp -> fsync -> rename).
  Runner skips any step already in the journal on restart (idempotent resume).
- Pull-the-plug test (Claude ran it, not just Tirion's word): 6-step ~12s job, hard kill -9 at 7s
  (3 steps done), restarted same RUN_DIR -> resumed at step 4 -> completed. markers.log = s1..s6
  exactly once; journal = 6 entries. Passes.
- Decision: a step is journaled only after it finishes, so a crash between a step's side-effect and
  its journal line could re-run that step (at-least-once). Fine for the demo; real fix-steps must be
  idempotent. Noted.

## Note on pushing
- Pushing is gated (auto mode + "approved changes only"). All work is committed LOCALLY in
  ~/nights-watch. On wake, approve the push and everything goes up at once.

## Omega wired to NIM — DONE and verified (2026-12-17, while you slept)
The working path (found by hand, cheaply, after a Tirion run went off the rails — see below):
- `omega login nvidia --api-key --key "$OMEGA_MODEL_API_KEY"` stores the key in ~/.omega/connect.json.
- omega's nvidia vendor is `nvidia/api` (chat-completions) and it STRIPS the first path segment as
  the provider. So the real NIM id `nvidia/nemotron-3-ultra-550b-a55b` must be passed with a doubled
  prefix: `--backend nvidia --model nvidia/nvidia/nemotron-3-ultra-550b-a55b`.
- Wrapper `scripts/agent.sh "<input>"` bakes that in. Verified end to end: the agent ran through real
  Nemotron and returned the exact requested string ("WATCH-ONLINE"). Not echo.
- Spec's model stays "echo" on purpose: `omega run` works with no key for a local sanity check; the
  wrapper is what talks to NIM. (Supersedes the earlier "openai_compatible provider" note — that was
  the Tirion-side registration; the omega run path is the nvidia vendor above.)

## Tirion runaway — what happened and the decision
- I handed Tirion ONE open-ended task: "figure out Omega's custom-model config and prove it."
- It looped for 4h 20m, 2026 tool calls, ~145M input tokens, touched its own scratch across 62 files,
  and still FAILED (died on a DNS blip; every `omega run` it tried returned exit 1). Its only repo edit
  was omega.agent.json, where it flipped the sandbox `network` from "none" to "full" (a security
  regression for a tool whose whole point is a network-cut sandbox) and renamed the model to a guess
  that never worked. I REVERTED that file wholesale. Repo is clean; protected files untouched.
- Decision: Tirion is good at SCOPED codegen (it wrote the durable core fine) but must NOT be given
  open-ended "go investigate an undocumented integration" tasks — it burns hours and budget and still
  misses. From here: Tirion gets tight, single-file, time-boxed prompts only; investigation/wiring I
  do myself. The "let NVIDIA do all the heavy lifting" plan holds only for well-specified codegen.

## SonarCloud, target repo, and the PoC sandbox (2026-12-17, morning, with you awake)
- SonarCloud token: on the FREE plan, Scoped Organization Tokens are paid (Team+), so we use a
  Personal Access Token. Generated in your logged-in browser (via DevTools), stored in gitignored
  .sonar.token, validated against the API ({"valid":true}, account 5h1Vm). Not committed.
- Target repo: OWASP NodeGoat cloned (shallow) into targets/ (gitignored). It is the thing the crew
  will scan, exploit, fix, and re-prove. Deliberately a local clone, not a fork of your GitHub.
- PoC sandbox: src/sandbox/sandbox.sh runs any PoC in a throwaway container with --network none,
  --read-only root + tmpfs, memory/cpu/pids caps, target mounted READ-ONLY, and writes an evidence
  JSON (poc, exitCode, pocReproduced, outputTail, networkCut). Proven three ways with evidence:
  network is cut (NET-CUT), target is readable (name=owasp-nodejs-goat), filesystem write is refused
  (EROFS). This is the "no PoC, no report" gate's muscle.

## Decisions locked this morning
- Tirion runaway was my fault: open-ended prompt + I backgrounded it, removing the time cap. Fix:
  scoped prompts, hard timers I enforce, no backgrounding open-ended runs. Not a model/context issue.
- Models: mixture across the 5 agents (per-agent model map), primary nemotron-3-ultra-550b, 120B
  nemotron-3.5-super available for deeper reasoning. Multi-key rotation planned (OMEGA_MODEL_API_KEY,
  _KEY_2, ...) so 5 agents are not choked by one key's ~40 req/min. Second key to come from user.
- Nothing pushed to GitHub yet; all committed locally per "approved changes only".

## Crew design — how the five agents function (2026-12-17)
Orchestration runs on OUR durable Runner (the proven pull-the-plug core), not Omega's multi-agent
system — simpler and already crash-safe. Each "agent" is a role the Runner invokes as one journaled
step; a role is a NIM model call (or Tirion for the Blacksmith). Every step writes its output to disk
before it is journaled, so a pulled plug resumes mid-crew.

Roles, inputs -> outputs, and the model each uses (deliberate mixture of reasoning models):
1. Lord Commander (orchestrator). Mostly deterministic: drives the Runner, enforces the gate, decides
   merge / no-merge from evidence. LLM only for the final merge-decision summary. Model: nemotron-3-ultra-550b.
2. Ranger (scout). Pulls the target's findings from SonarCloud (issues/quality-gate API), normalizes
   to findings.jsonl: {id, rule, file, line, severity, message}. Light triage/dedupe.
   Model: nemotron-3.5-lightning-30b (fast, cheap, structured work).
3. Maester (verifier). THE gate. For each finding: craft a PoC, run it in the network-cut sandbox
   BEFORE any fix -> evidence/<id>.before.json. A finding advances only if pocReproduced==true. No
   runnable PoC -> mark "gate-verified-only" and report honestly (degrade, never fake). After the fix:
   re-run the same PoC (must now FAIL = vuln dead) AND confirm the SonarCloud gate is green ->
   evidence/<id>.after.json. Model: nemotron-3.5-super-120b (reasoning, for PoC crafting).
4. Blacksmith (= Tirion, the required coding agent). Writes the fix for ONE proven finding at a time,
   tight single-file scoped prompt, hard timer, never backgrounded (the runaway lesson). Output:
   fixes/<id>.diff. Model: via Tirion on NIM (nemotron-120b/550b).
5. Raven (stenographer). Writes the honest morning report from the journal + evidence only: what was
   proven, fixed, re-proven, gate status, and what was skipped and why. Output: report.md.
   Model: nemotron-3-ultra-550b (writing quality).

Data contracts (all on disk, all journaled): findings.jsonl -> evidence/<id>.before.json ->
fixes/<id>.diff -> evidence/<id>.after.json -> report.md. Gate rule: no before-PoC reproduction =>
no fix attempt; no after-PoC-dead AND green gate => no merge, reported as "attempted, not verified".

Model routing + keys: a per-agent model map (above). Guardrail router: on 2-3 refusals/min from a
model, that agent fails over to a fallback model and the new call is told it has a fallback that can
tool-call. Multi-key rotation across OMEGA_MODEL_API_KEY, _KEY_2, ... so 5 agents share the ~40 req/min
budget without starving. Second key pending from user.

## Pipeline entry live: SonarCloud scan + Ranger (2026-12-17)
- NodeGoat analyzed on SonarCloud (public project 5h1vm_nodegoat) via the official scanner Docker
  image (no local install). Dashboard: sonarcloud.io/dashboard?id=5h1vm_nodegoat.
- Ranger (src/crew/ranger.sh) pulls open findings -> .omega/crew/findings.jsonl (gitignored runtime).
  First pull: 17 findings, incl. 4 CRITICAL vulnerabilities. Flagship target: javascript:S1523 eval
  code-injection in app/routes/contributions.js (32-34) — exploitable and cleanly provable; plus a
  ReDoS (S5852) in profile.js. These are the first things Maester will prove in the sandbox.
- Second NVIDIA key added to .env for rotation. .env.example corrected (NIM base url, rotation keys,
  fallback, sonar/github) with placeholders only.
- Attribution: commits are authored as Shivam with NO Claude co-author trailer (prior local history
  was rewritten to strip it). Any tooling credit goes in the README's acknowledgements, not commits.

## FULL LOOP PROVEN on a real bug (2026-12-17) — the centerpiece
Target finding: javascript:S1523 eval() code-injection in app/routes/contributions.js (32-34).
End to end, all on disk, all evidence-gated:
- Maester BEFORE: PoC (src/crew/poc/eval-injection.js) loads the REAL handler with its DB/config
  requires stubbed (no Mongo), feeds a malicious req.body.preTax, and the injected payload executes
  an OS command inside the network-cut sandbox. pocReproduced=true. -> evidence/contributions-eval.before.json
- Blacksmith (TIRION, the required coding agent): tight single-file scoped prompt, 180s hard cap,
  foreground. Replaced the three eval() calls with parseInt(req.body.X,10) in 45s / 5 tool calls /
  62k tokens. Diff saved to fixes/contributions-eval.diff. (Same tool that ran 4h20m open-ended;
  on a leash it is precise. That contrast is the lesson, demonstrated.)
- Maester AFTER: same PoC now fails to execute (pocReproduced=false) AND a SonarCloud re-scan dropped
  open javascript:S1523 findings from 3 to 0. Both halves of the gate green. -> evidence/...after.json
- Raven (src/crew/raven.sh): deterministic, evidence-only morning report (a reporter that cannot lie).
  Sample committed at docs/sample-morning-report.md.
Crew scripts now: ranger.sh, poc/eval-injection.js, raven.sh; sandbox.sh gained an optional /poc mount.
Left: Lord Commander (wire the 5 onto the durable runner as ONE resumable run — the pull-the-plug
demo on the real crew), guardrail/fallback router + key rotation, GoT README pass.

## Lord Commander: the crew as ONE resumable run (2026-12-17) — pull-the-plug on the real crew
- src/crew/lord-commander.ts defines the 5 agents as 5 journaled steps on the durable Runner
  (ranger -> maester-before -> blacksmith -> maester-after -> raven), each shelling out to its script.
- src/crew/rescan-gate.sh is Maester's static half: re-scan + confirm the rule's open count is 0.
- PROVEN resumable for real: one run survived a mid-blacksmith interrupt (resumed, skipped the 2 done
  steps) and then a maester-after failure from a gate-script bug (fixed, resumed, skipped 3 done steps
  incl. the costly Tirion step, ran only maester-after + raven). Final journal = all 5 steps; gate
  green; vuln dead. State lives entirely in .runs/crew/{journal.jsonl,state.json}.
- Honest note on models: blacksmith uses a model (Tirion on NIM). ranger (SonarCloud API), maester
  (sandbox proof) and raven (evidence template) are DETERMINISTIC by design — a verifier and a
  reporter that cannot hallucinate is a feature, not a shortcut. The per-agent "model mixture" kicks
  in as we add LLM-driven PoC generation for findings without a hand-written PoC (next).
- Left: guardrail->fallback router + multi-key rotation (code), LLM PoC generation in Maester, the
  unattended >=6h heartbeat loop, and the GoT README pass.

## Two-key distribution: pooled, paced, failover (2026-12-17)
Decision (keys: keyA = user's, key_2 = friend's, ~40 req/min each, ~80 combined):
- Both keys are ONE pool, not primary+overflow. Every call goes to whichever key is free soonest,
  each key paced by a token bucket to stay UNDER ~40/min (never deliberately trip a 429).
- 429 safety net: a throttled key is benched 60s; the other carries the load.
- Guardrail fallback: 3+ refusals in a minute -> switch to FALLBACK_MODEL (minimax-m3.1-flash).
- Since the pipeline runs one agent at a time, the active agent (usually Maester) gets ~80/min.
- Code: src/crew/llm/{keyring,nim,test-nim}.ts. Proven: 6 calls spread keyA=2 / key_2=4.
- NOTE: nvidia nemotron models are reasoning models; with a small max_tokens they return chain-of-
  thought in `content`. Real callers need adequate max_tokens + final-answer extraction, OR use
  Tirion for codegen. To settle in the Maester-generalization design.

## Generic Maester prover built (2026-12-17)
src/crew/maester.ts: proveFinding(finding, maxTries, timeCap). Tirion writes poc.js for an arbitrary
finding, the network-cut sandbox referees it by execution, a second model (Nemotron via nim.ts)
contests the PoC's legitimacy, leashed by tries + per-finding time cap, degrades to gate-only.
src/crew/prove-one.ts is a bounded CLI tester. Typechecks clean. Not yet run end to end.

## RULES RECEIVED — gap analysis against the real scorecard (2026-12-17)
Qualification (ALL required): built with Tirion + repo connected to SonarQube + gate passes ON OUR
MAIN BRANCH; agents RUN ON OMEGA, unattended >=6h, with a log in runs/; pull-the-plug test; <=3min demo.
Scoring /100: 25 Tirion+Sonar, 25 Omega (roles, handoff, no repeated work after restart, long run),
20 both-tools-together (Best = every change goes to Tirion, nothing merges until Sonar passes),
20 "would a real team leave it running", 10 demo. Bonus: Best Morning Report (honest about failures).
GAPS found:
1. OMEGA must run the agents. Our orchestration runs on OUR durable runner, not Omega. This risks the
   25 Omega points AND qualification. FIX: run the crew on Omega's durable runtime (omega run --durable
   / Omega SDK), with our sandbox/ranger/tirion/gate/raven logic as the agents' tools. Our durable core
   stays as the pattern/backup. PIVOT PENDING USER OK.
2. OUR repo (nights-watch) must be connected to SonarQube with a GREEN gate on main. We only connected
   the target (NodeGoat). FIX: push nights-watch to GitHub (required now), import to SonarCloud, pass
   the gate. So the GitHub push is now a qualification dependency, not optional.
3. 6h unattended run with the log committed in runs/ (currently .runs/ is gitignored). FIX: build the
   loop, run >=6h, commit the log under runs/.
Already strong: Tirion central (fixes), "Best" integration (no merge until Sonar+sandbox pass), honest
evidence-gated morning report (matches the bonus exactly), real chore (security fixing).

## Qualification: our repo on SonarCloud, gate GREEN (2026-12-18)
- Pushed nights-watch to GitHub (history clean, authored as Shivam, 0 "Claude" mentions).
- Created SonarCloud project 5h1vm_nights-watch (public), renamed main branch to "main".
- First scan found 5 issues incl. 1 CRITICAL bug (sort without comparator). Fixed all 5 (sort
  comparator, non-backtracking JSON extract, [[ ]] shell tests). Re-scan: GATE = OK, 0 open issues.
- This is the "SonarQube issues found and fixed where you can see it" criterion, on our own repo.

## PORTED THE CREW ONTO OMEGA + pull-the-plug PROVEN (2026-12-18)
- The crew now runs on Omega's workflow runtime (createOmega + defineWorkflow), not our own runner.
  Real Omega tools (src/crew/omega/tools.ts) shell out to the proven crew scripts; Omega drives the
  graph input -> ranger -> raven -> final as deterministic tool steps.
- Durability = createWorkflowCheckpointer({ store: FileWorkflowRunStore, durability: "sync",
  claimLeaseMs: 4000 }) + a stable threadId. A checkpoint is flushed before each step.
- First run on Omega: Ranger pulled 14 findings, Raven wrote the honest report. Run-store written.
- PULL-THE-PLUG proof (src/crew/omega/pullplug.ts): spawn the run, SIGKILL the whole process group
  after Ranger checkpoints, then resume. Result: Ranger executed ONCE (completed step not repeated),
  Raven retried (it was mid-flight). This is Omega's native resume-from-checkpoint. PASS.
- Next: expand the Omega graph to the full five (maester-prove, blacksmith/Tirion, maester-verify,
  merge gate); then the >=6h unattended run with the log committed under runs/.

## FULL 5-AGENT CREW ON OMEGA, end-to-end (2026-12-18)
- Omega graph now: input -> ranger -> maester-before -> blacksmith(Tirion) -> maester-after(+gate) -> raven -> final.
- Tools (src/crew/omega/tools.ts) wrap the proven scripts; every external command goes through /bin/bash
  (absolute) so no S4036. Tirion runs via a login shell with the NIM build env.
- End-to-end proof run: before pocReproduced=true -> Tirion eval->parseInt (~18s) -> after pocReproduced=false,
  rescan gate checked; Raven wrote the honest report. ~1m48s total.

## THE LONG WATCH: durable >=6h unattended runner (2026-12-18)
- src/crew/omega/watch.ts: runs the full loop once, then patrols on an interval, writing a heartbeat
  log to runs/night-<ts>.log each cycle until NW_WATCH_HOURS elapse. Watch state persists to runs/.
- Durability proven at TWO levels: (1) Omega's checkpointer resumes a killed pipeline mid-run without
  repeating finished steps; (2) a SIGKILL of the watch itself resumes the SAME wall clock (RESUME line),
  not a fresh 6h. Verified by killing mid-watch and restarting: elapsed stayed continuous to DAWN.
- Tools are idempotent, so even a plug pulled mid-tool is safe (re-pull/re-scan/Tirion-skip-if-fixed).
- Launch the real run: NW_WATCH_HOURS=6 NW_WATCH_INTERVAL_SEC=300 tsx src/crew/omega/watch.ts
