# Results

The crew gets no list of findings. It reads the live findings from SonarQube, writes a fix for each one with Tirion, and proves the fix with a new scan before it keeps it.

The prompts up to 21 December held fix hints for four rules. The hints were removed on 23 December. Two fixes of the 21 December run only silenced the scanner with a NOSONAR comment. The Maester now rejects such edits.

The early runs targeted the critical vulnerabilities. The later runs drive the whole finding count down toward a clean scan, and still report honestly what cannot be proven fixed.

## Runs

| Run | Target | Findings | Fixed and proven |
| --- | --- | --- | --- |
| Final run, 22/23 December | OWASP NodeGoat | 55 → 1 | 54 (98%) |
| Blind run | OWASP NodeGoat | 39 → 10 | 29 (74%) |
| Overnight campaign | NodeGoat and DVNA | 59 → 19 | 40 (68%) |
| Endurance | continuous watch | | 7.06 hours, 80 cycles, no crash |
| Durability | survive a long idle gap | | ~11 hours alive, resumed, no lost work |
| Pull-the-plug | kill mid-fix, resume | | no work lost, each step run exactly once |

Every "fixed" above was confirmed by a fresh SonarQube scan, not claimed on trust. The 7.06 hour endurance figure is the 18 December run. The 11 hour durability figure is the 19 December run, which stayed alive across a long idle gap and resumed to finish.

The final run left one finding open: the private key in `artifacts/cert/server.key`. A person has to replace it. SonarQube Cloud shows 0 open, because Tirion took the key out of git and the scanner no longer sees it. The crew still counts it as open. The crew does not mark a finding fixed without proof.

## Deep proof: a real attack, stopped

The crew found an `eval()` on raw request input in a contributions handler (SonarQube `jssecurity:S5334`, code injection, CWE-94). It is a remote code execution primitive: attacker-controlled input reaches the interpreter. The Maester reproduced the exploit in a network-isolated Docker sandbox, so execution was contained. Tirion was told to use integer parsing for this proof. The same payload then failed (18 December evidence).

Before:

```js
const preTax = eval(req.body.preTax);
```

After:

```js
const preTax = parseInt(req.body.preTax, 10);
```

The crew did not assert the fix. It executed the exploit, applied the patch, and re-executed the exploit to confirm it failed.

## Per-run detail

Each subsection below lists the numbers from the run's own log or report. The Dec 18 and Dec 19 runs have no screenshots. Their numbers are given in text only.

### Final run, 22/23 December, OWASP NodeGoat

- Log: `runs/nightshift-2026-12-22T22-19-46-955Z.log`. Report: [the Raven's letter](ravens-letter-2026-12-23.md), which also shows on the live page.
- Length: 6.04 hours. Scope: 55 findings in 27 files.
- Result: 54 fixed and 1 open. 26 files fully cleared.
- Open: the private key in `artifacts/cert/server.key`. A person has to replace it and remove it from the git history.
- A clean scan is not proof that the app works. Two of the 54 fixes were too strict: the new pattern in `app/routes/session.js` refused every sign-up address, and `/learn` in `app/routes/index.js` always led home. Both were found by using the app after the run and then repaired. The crew now starts the app and tests it before the shift ends.
- The Maester rejected 2 bad edits. One deleted `server.key`. One silenced the scanner in `config/env/test.js`, and a later attempt fixed that file.
- Retry cap: 6 retries per file after the first attempt. `app/routes/index.js` passed on the last retry.

### Blind run, 18 December, OWASP NodeGoat

- Log: `runs/older/nightshift-2026-12-18T19-06-06-730Z.log`. Report: `.omega/crew/run1/night-report.md`.
- Watch length: 7.06 hours, 80 cycles. It ended with a clean DAWN line.
- Scope of the log: 17 findings across 10 files. The crew attempted all of them.
- Result: 16 findings confirmed gone by rescan. 9 files fully cleared. 1 file left open. 0 fixes reverted.
- The open file is `app/routes/profile.js` (one `javascript:S5852` regex finding). The Maester marked it `not-fixed`, so the report does not claim it.
- The first fix landed 2.4 minutes after the start. After the backlog cleared, the crew held the watch with a heartbeat until the 7 hour target.
- The summary table above lists this run as 39 → 10. The log and report cover a backlog of 17 findings. The sources do not explain the gap, so the 39 → 10 figure matches the NodeGoat result of the 19 to 20 December campaign below.

### Durability, 19 December, OWASP NodeGoat

- Log: `runs/older/nightshift-2026-12-19T03-07-43-365Z.log`. Report: `.omega/crew/run2/night-report.md`.
- Target: 6 hours. Elapsed: 11.065 hours. The crew held the watch past its target and ended with a clean DAWN line. No crash.
- Scope: 17 findings across 10 files. Result: 16 confirmed gone, 9 files fully cleared, 1 file left open (`app/views/memos.html`).
- One step took 10.7 hours. The log shows the `memos.html` fix starting at +0.198h and its verdict at +10.948h. The log does not record the cause. The other nine files took about 2 minutes each.
- The Maester marked `memos.html` as `not-fixed` after that long step. The crew did not claim it.

### Overnight campaign, 19 to 20 December, NodeGoat and DVNA

- Log: `.omega/crew/campaign-log.md`. DVNA report: `.omega/crew/dvna/night-report.md`.
- Blacksmith model: `nemotron-3.5-super-vl-120b-a12b`, selected with `NW_BUILD_MODEL`.
- Wall-clock: 2 hours 23 minutes. Exit code 0. No crash and no manual step.
- Result: 59 → 19 open findings. 40 cleared and proven by rescan (68%).

| Target | Before | After | Cleared and proven | Files fixed | Partial | Not fixed |
| --- | --- | --- | --- | --- | --- | --- |
| DVNA | 20 | 9 | 11 | 5 | 2 | 2 |
| NodeGoat | 39 | 10 | 29 | 15 | 1 | 5 |
| Total | 59 | 19 | 40 | 20 | 3 | 7 |

- DVNA took 0.72 hours. Tirion made 12 fix runs. The key pool failed over 4 times.
- NodeGoat took the rest of the campaign. Tirion made 41 fix runs. The key pool failed over 24 times.
- A failover means Tirion made no edit on one key, so the crew moved to the next key.
- Still open: Docker hardening in both targets, the committed private key in `artifacts/cert/server.key`, two injection findings that need a query refactor, and an SSRF in `app/routes/research.js`.

### Assisted run, 21 December, NodeGoat

- Status: finished. The numbers below are a snapshot at 4.3 hours. The process stopped at 5.6 hours and resumed at 6.2 hours.
- Target length: 6 hours. Baseline: 55 findings (39 security, 16 code smells) across 27 files.
- At 12:53 IST, about 4.3 hours in, SonarCloud showed 4 open findings. The retry pass was on attempt 3 of 6.
- The four findings that resist are a committed private key (`artifacts/cert/server.key`), an SSRF in `app/routes/research.js`, and two JavaScript rule findings in `server.js` and `app/routes/profile.js`.
- A committed key needs a human to rotate it and purge it from history. The crew marks each failed attempt `not-fixed`.
- Full timeline: [night-run-2026-12-21.md](night-run-2026-12-21.md).

<img src="../docs/img/night-run-omega-agents.jpg" width="80%">

<sub>The five agents of the crew in an Omega Studio run, each step done.</sub>

<img src="../docs/img/night-run-sonar-1h.jpg" width="80%">

<sub>NodeGoat on SonarCloud about one hour into the run. Issues are down to 32 from the 55 baseline.</sub>

### Pull-the-plug

- Report: [pull-the-plug.md](pull-the-plug.md).
- Method: kill the crew mid-fix, then relaunch it on a new process.
- Result: the Ranger ran once on process 51922. The Blacksmith fix was cut off, then resumed on process 52266. The Maester and the Raven then ran on the new process.
- No finished step ran twice. Only the cut-off step was retried.
- The test passed again after the code cleanup that moved the lock and fix helper into shared modules.
