<p align="center">
  <img src="docs/img/banner.svg" alt="The Night's Watch" width="100%">
</p>

<p align="center">
  <a href="https://sonarcloud.io/summary/new_code?id=5h1vm_nights-watch"><img src="https://sonarcloud.io/api/project_badges/measure?project=5h1vm_nights-watch&metric=alert_status" alt="SonarQube Quality Gate"></a>
  <img src="https://img.shields.io/badge/built%20with-Tirion-E9573F" alt="Built with Tirion">
  <img src="https://img.shields.io/badge/runs%20on-Omega-7C4DFF" alt="Runs on Omega">
  <img src="https://img.shields.io/badge/models-NVIDIA%20NIM%20Nemotron-76B900" alt="NVIDIA NIM Nemotron">
  <img src="https://img.shields.io/badge/pull--the--plug-resumable-2ea043" alt="Resumable">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License">
</p>

<p align="center">
  <b>Point it at a repository before you sleep. Wake up to code that was broken, proven broken, mended, and proven mended &mdash; with the receipts.</b>
</p>

---

An autonomous crew that works the **night shift** so your developers don't. It reads a repo's **live SonarQube security findings**, has **Tirion** forge each fix, and **proves every fix with a clean rescan** before keeping it. It runs on **Omega's** durable runtime: pull the plug mid-fix and it resumes from the last proven step. The oath is short &mdash; **no finding taken on trust, no fix believed without proof.**

Built for the **WeMakeDevs Night Shift** hackathon.

## What we did, and with which tool

| Judging criterion | What the Night's Watch actually does |
|---|---|
| **Tirion + SonarQube** | **Tirion** forges every fix; **SonarQube** both sets the to-do list and proves each fix gone. Findings visibly drop on a real, vulnerable codebase. |
| **Omega** | Five durable agents hand work to each other; a pulled plug resumes with **zero repeated work**. |
| **Tools together** | The crew *depends* on both &mdash; Tirion to mend, SonarQube to prove. Neither alone closes the loop. |
| **Would a team leave it running?** | Honest **"no proof, no claim"** reporting, and the Maester **auto-reverts** any fix that would regress. |
| **Demo** | Tirion building, the agents live on Omega, and a real pull-the-plug restart. |

## The crew on Omega

<p align="center">
  <img src="docs/img/omega-crew-graph.jpg" alt="Omega Studio showing the night's-watch crew pipeline" width="88%">
  <br><sub><i>The crew as a live Omega graph: Ranger &rarr; Maester &rarr; Blacksmith &rarr; Maester &rarr; Raven.</i></sub>
</p>

| | Of the Watch | What it does | Runs on |
|---|---|---|---|
| 👑 | **Lord Commander** | Dispatches the work, holds the clock, decides what ships | Omega |
| 🏹 | **Ranger** | Scouts the live findings &mdash; vulnerabilities, bugs, hotspots | SonarQube |
| 🔨 | **Blacksmith** | Forges the actual fix, one file at a time | **Tirion** |
| ⚕️ | **Maester** | Proves the fix by rescan &mdash; or reverts it on the spot | SonarQube |
| 🐦‍⬛ | **Raven** | Writes the honest morning report from the evidence alone | &mdash; |

## How a night passes

```mermaid
flowchart LR
  IN([Your repo]):::io --> RG
  RG["🏹 Ranger<br/>pull live findings"]:::scout --> BS
  BS["🔨 Blacksmith · Tirion<br/>forge one fix, one file"]:::forge --> MA
  MA{"⚕️ Maester<br/>rescan: finding gone,<br/>nothing new?"}:::prove
  MA -->|proven| KEEP["✅ keep the fix"]:::ok
  MA -->|regressed| REV["↩️ revert the file"]:::bad
  KEEP --> MORE{more findings?}:::gate
  REV --> MORE
  MORE -->|yes| BS
  MORE -->|backlog clear| RV["🐦‍⬛ Raven<br/>honest morning report"]:::report
  RV --> OUT([🌅 Dawn]):::io
  LC["👑 Lord Commander<br/>holds the watch"]:::cmd -.->|orders| RG

  classDef io fill:#0d1420,stroke:#5b8ea3,color:#dff2f7;
  classDef scout fill:#13233a,stroke:#4f7fb5,color:#cfe3ff;
  classDef prove fill:#102a26,stroke:#3f9d7f,color:#cdeee2;
  classDef forge fill:#2a1a12,stroke:#e9573f,color:#ffd9c9;
  classDef report fill:#241a2e,stroke:#7c4dff,color:#e5d9ff;
  classDef cmd fill:#2a240f,stroke:#d9b44a,color:#f6e9bf;
  classDef ok fill:#0f2a1a,stroke:#3f9d5f,color:#cdeecd;
  classDef bad fill:#2a1414,stroke:#b5504f,color:#ffd9d9;
  classDef gate fill:#1a2030,stroke:#6a7a95,color:#dde4f0;
```

1. The **Ranger** pulls tonight's live findings from **SonarQube** &mdash; whatever the scanner reports, never a hardcoded list.
2. The **Blacksmith** &mdash; **Tirion** &mdash; forges the fix, touching exactly one file.
3. The **Maester** rescans: the finding must be **gone** with **no new finding** anywhere, or the file is **reverted** on the spot.
4. The **Raven** writes the verdict down, from the evidence alone, and the Watch moves on.

A finding the crew cannot settle is reported honestly as unproven. **A false all-clear is worse than an open question.**

## Watch the agents work &mdash; live on Omega

<p align="center">
  <img src="docs/img/omega-agents-live.jpg" alt="Omega Studio showing each agent's step, timing and result during a live run" width="88%">
  <br><sub><i>A live run: each agent's step, timing and result &mdash; Ranger <code>ranger_pull · ok</code>, Maester <code>proved</code>, Blacksmith <code>forged</code>, as the crew hands work down the line.</i></sub>
</p>

## It does not quit before dawn

Every step is written to disk the moment it finishes. Pull the plug at three in the morning, let the power die, let the machine fall over &mdash; on wake it carries on from exactly where it stood, skipping work already done, right down to the costly forging. We **killed a full run mid-forge on purpose**: it woke on a fresh process and finished the night, and the completed steps ran **exactly once** &mdash; never redone. In one real overnight shift the machine even **slept ~10.7 hours** mid-run; the crew paused and resumed cleanly.

## Fix the worst first &mdash; the decision matrix

The crew mends by **risk**, so if the night runs short the most dangerous holes close first. Each finding scores `severity × type` (a Blocker vulnerability outranks a minor code smell), summed per file, worked highest-first. Security leads; **code smells are the final clean-sweep pass**, so SonarQube ends spotless, not merely secure. This prioritization logic was **forged by Tirion** too &mdash; the crew's own brain is built with the same tool it fixes code with.

## Proof, not promises

**Deep proof.** The Watch found an `eval()` of raw user input in a contributions handler &mdash; a straight road to running commands on the server. The Maester proved the exploit **live** in a disposable, network-cut sandbox (`pocReproduced = true`), Tirion rewrote it to safe integer parsing, and the same attack came back **dead**:

```diff
- const preTax   = eval(req.body.preTax);
- const afterTax = eval(req.body.afterTax);
- const roth     = eval(req.body.roth);
+ const preTax   = parseInt(req.body.preTax, 10);
+ const afterTax = parseInt(req.body.afterTax, 10);
+ const roth     = parseInt(req.body.roth, 10);
```

**Scale proof.** On a **fully blind** run &mdash; the crew got no finding list, no filenames, no hints; it discovered everything itself through SonarQube &mdash; against the genuine **OWASP NodeGoat**:

| Target | Security findings | Proven mended (by rescan) | Honestly left open |
|---|---|---|---|
| OWASP NodeGoat | **39 → 10** | **29 (74%)** | the hard classes (committed key, Docker, SSRF) |

Zero crashes, fully autonomous. Every "mended" was confirmed by a fresh SonarQube rescan; the findings the crew could not prove, it refused to claim.

## Run it

Needs **Node 22.18+**, **Docker**, a **SonarQube Cloud** token and an **NVIDIA NIM** key in a local `.env` (copy `.env.example`).

```bash
npx tsx src/crew/omega/nightshift.ts   # leave it on watch: fix the backlog, prove each fix, write the report
npx tsx src/crew/omega/resume.ts       # pulled the plug? carry on from the last saved step
npm run studio                         # watch the crew live in Omega Studio
```

## Built with

**Tirion** (Sonar's coding agent) is the main build tool &mdash; it forges every fix *and* built the crew's durable core and prioritization. The agents run on **Omega** (Future AGI). Models run on **NVIDIA NIM** (Nemotron). Findings and the quality gate come from **SonarQube Cloud**. **Docker** holds the sealed sandbox and the scanner. By **Shivam**; Claude assisted with orchestration and review.

---

<p align="center"><i>No finding taken on trust. No fix believed without proof. &mdash; And now my watch begins.</i></p>
