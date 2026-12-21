<p align="center">
  <img src="docs/img/banner.jpg" alt="The Night's Watch" width="100%">
</p>

<p align="center">
  <a href="https://sonarcloud.io/summary/new_code?id=5h1Vm_nights-watch"><img src="https://sonarcloud.io/api/project_badges/measure?project=5h1Vm_nights-watch&metric=alert_status" alt="SonarQube Quality Gate"></a>
  <img src="https://img.shields.io/badge/built%20with-Tirion-E9573F" alt="Built with Tirion">
  <img src="https://img.shields.io/badge/runs%20on-Omega-7C4DFF" alt="Runs on Omega">
  <img src="https://img.shields.io/badge/models-NVIDIA%20NIM%20Nemotron-76B900" alt="NVIDIA NIM Nemotron">
  <img src="https://img.shields.io/badge/pull%20the%20plug-resumable-2ea043" alt="Resumable">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License">
</p>

<p align="center">
  <b>An autonomous overnight security-fix crew. It fixes what it can, proves what it fixes, and reports the rest open.</b>
</p>

<p align="center"><sub><i>"Night gathers, and now my watch begins. It shall not end until my death."</i></sub></p>

---

The Night's Watch is an autonomous crew of five agents that runs an unattended security-fix shift. It reads live findings from a SonarQube quality gate, forges a fix for each one with Tirion, and retains that fix only after a fresh scan confirms the finding is resolved with no new regression.

The crew executes as a single Omega workflow with durable checkpointing. Every step is persisted before the next begins. A crash mid-run resumes from the last checkpoint with exactly-once semantics, so no completed step runs twice.

The invariant is strict. No finding is trusted, and no fix is kept until a rescan proves it. A false "all clear" is treated as worse than an open vulnerability.

Built for the WeMakeDevs Night Shift hackathon.

## How it maps to the scorecard

| Judging axis | Implementation |
|---|---|
| **Tirion + SonarQube** | Tirion authors every patch, running on the NVIDIA NIM Nemotron model. SonarQube supplies the findings and verifies each fix by rescan. On a vulnerable app the finding count falls and every reduction is scan-confirmed, not asserted. |
| **Omega** | Five agents run as one workflow with role separation and hand-off. State is checkpointed to disk. A restart resumes with exactly-once execution and no repeated work. |
| **Both tools together** | The loop is closed only by both. Tirion generates the patch. SonarQube is the oracle that accepts or rejects it. Either alone leaves the fix unverified. |
| **Would a team leave it running?** | Reports are evidence-bound. An unprovable fix is reported as not fixed. A patch that would add a new finding is reverted automatically. A fix that fails to clear its finding is left open and retried, never claimed. |
| **Demo** | Tirion patching code, the agents executing on Omega, and a genuine resume after the process is killed mid-fix. |

## The crew on Omega

> *I am the sword in the darkness. I am the watcher on the walls. I am the fire that burns against the cold, the light that brings the dawn, the horn that wakes the sleepers, the shield that guards the realms of men.*

<p align="center">
  <img src="docs/img/omega-crew-graph.jpg" alt="Omega Studio showing the crew pipeline" width="88%">
  <br><sub><i>The crew as a live Omega graph. Ranger, then Maester, then Blacksmith, then Maester, then Raven.</i></sub>
</p>

| | Agent | Responsibility | Tool |
|---|---|---|---|
| 👑 | **Lord Commander** | Orchestrates the shift, enforces the time budget, decides what to keep | Omega |
| 🏹 | **Ranger** | Pulls live findings: vulnerabilities, bugs, hotspots, code smells | SonarQube |
| 🔨 | **Blacksmith** | Generates the patch, one file per iteration | **Tirion** |
| ⚕️ | **Maester** | Rescans to verify the fix. Reverts the file only if the change would add a new finding | SonarQube |
| 🐦‍⬛ | **Raven** | Emits the morning report, derived only from verified results | |

## Execution model

```mermaid
flowchart LR
  LC["👑 Lord<br/>Commander"]:::cmd --> RG
  IN([Repo]):::io --> RG["🏹 Ranger<br/>read findings"]:::scout
  RG --> BS["🔨 Blacksmith<br/>Tirion writes fix"]:::forge
  BS --> MA{"⚕️ Maester<br/>scan proves it?"}:::prove
  MA -->|yes| OK["✅ keep"]:::ok
  MA -->|no| REV["↩️ revert or<br/>leave open"]:::bad
  OK --> RV["🐦‍⬛ Raven<br/>honest report"]:::report
  REV --> RV
  RV --> OUT([🌅 Dawn]):::io

  classDef io fill:#0d1420,stroke:#5b8ea3,color:#dff2f7;
  classDef scout fill:#13233a,stroke:#4f7fb5,color:#cfe3ff;
  classDef prove fill:#102a26,stroke:#3f9d7f,color:#cdeee2;
  classDef forge fill:#2a1a12,stroke:#e9573f,color:#ffd9c9;
  classDef report fill:#241a2e,stroke:#7c4dff,color:#e5d9ff;
  classDef cmd fill:#2a240f,stroke:#d9b44a,color:#f6e9bf;
  classDef ok fill:#0f2a1a,stroke:#3f9d5f,color:#cdeecd;
  classDef bad fill:#2a1414,stroke:#b5504f,color:#ffd9d9;
```

Steps 2 and 3 run once per file, highest-risk file first.

1. **Ranger** queries the SonarQube API for open findings. The worklist is the live scan state, not a static list.
2. **Blacksmith** (Tirion) patches a single file, scoped to that file's findings.
3. **Maester** triggers a fresh analysis. The target finding must clear and no new finding may appear. On failure it reverts the file.
4. **Raven** records the verified outcome. The crew advances to the next finding.

A finding the crew cannot prove resolved is reported as not fixed. The report never asserts an unverified result.

## Watch the agents execute on Omega

<p align="center">
  <img src="docs/img/omega-agents-live.jpg" alt="Omega Studio showing each agent's step and result during a run" width="88%">
  <br><sub><i>A live run. Each agent's step, latency, and result. Ranger <code>ranger_pull · ok</code>, Maester <code>proved</code>, Blacksmith <code>forged</code>, as work streams down the pipeline.</i></sub>
</p>

## Durability: resume after kill

> *I shall live and die at my post.*

Omega writes a checkpoint to disk the instant a step completes, under a lease so only one worker owns a run. After a power loss or crash, the next launch replays from the last checkpoint and continues. Completed steps are skipped, including the expensive patch step.

This is tested, not claimed. A full run was killed mid-patch on purpose. It resumed on a fresh process, finished the shift, and executed each completed step exactly once. A separate overnight run stayed alive about eleven hours across a long idle gap and still resumed to finish the pass, with no crash and no lost work. Method and transcript are in [reports/pull-the-plug.md](reports/pull-the-plug.md).

## Risk-ordered scheduling: the decision matrix

The crew prioritizes by risk so a short shift still clears the most dangerous findings first.

```
fileScore = Σ  severityWeight(severity) × typeWeight(type)
            findings in file

severityWeight   BLOCKER 5 · CRITICAL 4 · MAJOR 3 · MINOR 2 · INFO 1
typeWeight       VULNERABILITY 3 · SECURITY_HOTSPOT 3 · BUG 2 · CODE_SMELL 1
```

Files are processed in descending `fileScore`, so vulnerabilities clear before cosmetics. The scoring module is Tirion-authored.

## Proof, not promises

> *I shall wear no crowns and win no glory.*

**Deep proof.** The crew found an `eval()` on raw request input in a contributions handler (SonarQube `jssecurity:S5334`, a code-injection class, CWE-94). It is a remote code execution primitive: attacker-controlled input reaches the interpreter. The Maester reproduced the exploit inside a network-isolated Docker sandbox, so executing it was safe. Tirion replaced the sink with integer parsing. The same payload then failed.

```diff
- const preTax   = eval(req.body.preTax);
- const afterTax = eval(req.body.afterTax);
- const roth     = eval(req.body.roth);
+ const preTax   = parseInt(req.body.preTax, 10);
+ const afterTax = parseInt(req.body.afterTax, 10);
+ const roth     = parseInt(req.body.roth, 10);
```

**Scale proof.** The crew runs blind: no finding list, no file names, no priors. It discovers every issue through SonarQube. A fresh scan confirmed every reduction below. None is asserted. Each fix is proven by its finding disappearing with no new finding, not by the overall quality gate. On a target without tests the gate stays red on a coverage condition the security fixes do not touch.

| Run | Target | Findings | Fixed and proven |
|---|---|---|---|
| **Blind run** | OWASP NodeGoat | 39 → 10 | 29 (74%) |
| **Overnight campaign** | NodeGoat and DVNA | 59 → 19 | 40 (68%) |
| **Endurance** | continuous watch | | 7.06 hours, 80 cycles, no crash |
| **Pull-the-plug** | kill mid-fix, then resume | | no work lost, each step run exactly once |

The findings left open are the genuinely hard ones: a committed private key, Docker base-image hardening, an SSRF. The crew does not mark these fixed without proof. The private key stays open by design. A real fix means revoking and rotating the key and purging it from git history, which are shell and git actions the crew is denied. Deleting the line alone would not revoke an exposed key, so the crew reports it open rather than fake a fix.

**Self-audit.** The crew was also run against this repository. SonarQube flagged a security finding and code duplication in the project's own code. Tirion fixed both, and the gate now passes. Full before and after in [reports/self-audit.md](reports/self-audit.md).

## Reports

> *...the light that brings the dawn.*

Every claim here is backed by a report.

- [reports/results.md](reports/results.md): the runs and the deep proof.
- [reports/self-audit.md](reports/self-audit.md): the crew fixing its own repository.
- [reports/pull-the-plug.md](reports/pull-the-plug.md): the kill-and-resume test.
- [reports/infrastructure.md](reports/infrastructure.md): the stack, including the three-key NIM pool and its token-bucket rate limiter.

## Run it

Requires **Node 22.18+**, **Docker**, a **SonarQube Cloud** token, and an **NVIDIA NIM** key in a local `.env`. Copy `.env.example` to start.

```bash
npx --no-install tsx src/crew/omega/nightshift.ts   # start the shift: patch findings, verify each, emit the report
npx --no-install tsx src/crew/omega/resume.ts       # after a kill: resume from the last checkpoint
npm run studio                                       # observe the crew live in Omega Studio
```

## Built with

**Tirion** (Sonar's coding agent) is the primary build tool. It authors every fix, and it also implemented the checkpoint-and-resume core, the key pool, and the decision matrix. The agents run on **Omega** (Future AGI). Inference runs on **NVIDIA NIM** (Nemotron). Findings and the quality gate come from **SonarQube Cloud**. **Docker** runs the sandbox and the scanner. Built by **Shivam**, with Claude assisting on wiring and review.

---

<p align="center"><i>I pledge my life and honor to the Night's Watch, for this night and all the nights to come.</i></p>
