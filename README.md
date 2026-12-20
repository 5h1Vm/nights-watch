<p align="center">
  <img src="docs/img/banner.svg" alt="The Night's Watch" width="100%">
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
  <b>Point it at a code repository before you sleep. In the morning the security bugs are found, fixed, and checked, with proof for each one.</b>
</p>

<p align="center"><sub><i>"Night gathers, and now my watch begins. It shall not end until the dawn."</i></sub></p>

---

The Night's Watch is a team of agents that works at night so your developers do not have to. It reads the live security findings from SonarQube. It uses Tirion to write a fix for each one. Then it runs a new SonarQube scan to prove the fix before it keeps it.

It runs on Omega. Omega saves every step to disk. If the machine is killed in the middle of a run, the crew starts again from the last saved step.

The rule is simple. It does not trust a finding. It does not keep a fix until a scan proves it.

Built for the WeMakeDevs Night Shift hackathon.

## What we did, and the tool we used

| Judging point | What the Night's Watch does |
|---|---|
| **Tirion + SonarQube** | Tirion writes every fix. SonarQube finds the bugs and proves each fix is gone. The number of findings drops on a real app with real bugs. |
| **Omega** | Five agents run as one workflow and pass work to each other. Kill it and start it again, and it never does the same work twice. |
| **Both tools together** | The crew needs both. Tirion to fix, SonarQube to prove. One without the other does not close the loop. |
| **Would a team leave it running?** | It reports the truth. If it cannot prove a fix, it says so. If a fix breaks the scan, it puts the file back. |
| **Demo** | Tirion writing code, the agents running on Omega, and a real restart after a kill. |

## The crew on Omega

> *I am the sword in the darkness. I am the watcher on the walls. I am the shield that guards the realms of men.*

<p align="center">
  <img src="docs/img/omega-crew-graph.jpg" alt="Omega Studio showing the crew pipeline" width="88%">
  <br><sub><i>The crew as a live Omega graph. Ranger, then Maester, then Blacksmith, then Maester, then Raven.</i></sub>
</p>

| | Agent | What it does | Tool |
|---|---|---|---|
| 👑 | **Lord Commander** | Hands out the work, keeps the time, decides what to keep | Omega |
| 🏹 | **Ranger** | Reads the live findings: vulnerabilities, bugs, hotspots | SonarQube |
| 🔨 | **Blacksmith** | Writes the fix, one file at a time | **Tirion** |
| ⚕️ | **Maester** | Scans again to prove the fix. If it fails, it puts the file back | SonarQube |
| 🐦‍⬛ | **Raven** | Writes the morning report from the proof, nothing else | |

## How one night works

```mermaid
flowchart LR
  LC["👑 Lord<br/>Commander"]:::cmd --> RG
  IN([Repo]):::io --> RG["🏹 Ranger<br/>read findings"]:::scout
  RG --> BS["🔨 Blacksmith<br/>Tirion writes fix"]:::forge
  BS --> MA{"⚕️ Maester<br/>scan proves it?"}:::prove
  MA -->|yes| OK["✅ keep"]:::ok
  MA -->|no| REV["↩️ revert"]:::bad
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

Steps 2 and 3 run once per finding, worst first:

1. **Ranger** reads the live findings from SonarQube. It uses what the scan reports, not a fixed list.
2. **Blacksmith** (Tirion) writes the fix. It changes one file.
3. **Maester** runs a new scan. The finding must be gone, and no new finding may appear. If not, it puts the file back.
4. **Raven** writes the result from the proof. Then the crew moves to the next finding.

If the crew cannot prove a finding is fixed, it reports it as not fixed. A false "all clear" is worse than an open bug.

## Watch the agents work on Omega

<p align="center">
  <img src="docs/img/omega-agents-live.jpg" alt="Omega Studio showing each agent's step and result during a run" width="88%">
  <br><sub><i>A live run. Each agent's step, time, and result. Ranger <code>ranger_pull · ok</code>, Maester <code>proved</code>, Blacksmith <code>forged</code>, as the work passes down the line.</i></sub>
</p>

## It keeps going after a restart

> *Struck down at three in the morning, and now its watch begins again.*

Every step is saved to disk as soon as it finishes. If the power dies or the machine crashes at 3 a.m., the run continues from the last saved step when it starts again. It skips the work already done, including the slow fix step.

We tested this. We killed a full run on purpose, in the middle of a fix. It started again on a new process, finished the night, and ran each finished step only once. In one real overnight run the machine went to sleep in the middle. The crew paused, then continued when the machine woke up.

## Fix the worst bug first

The crew fixes by risk. If the night is short, the most dangerous bugs are fixed first.

Each finding gets a score from its severity and its type. A blocker vulnerability scores higher than a small code smell. The crew adds up the score per file and works on the highest file first. Security comes first. Code smells are cleaned last, so the final scan is fully clean, not only secure.

Tirion wrote this scoring code too. The crew's own logic is built with the same tool it uses to fix other code.

## Proof, not promises

> *No finding taken on trust. No fix believed without proof.*

**Deep proof.** The crew found an `eval()` call on raw user input in a contributions handler. This lets an attacker run commands on the server. The Maester ran the attack in a sandbox with no network, so it was safe to test. Tirion changed the code to parse integers instead. The same attack then failed:

```diff
- const preTax   = eval(req.body.preTax);
- const afterTax = eval(req.body.afterTax);
- const roth     = eval(req.body.roth);
+ const preTax   = parseInt(req.body.preTax, 10);
+ const afterTax = parseInt(req.body.afterTax, 10);
+ const roth     = parseInt(req.body.roth, 10);
```

**Scale proof.** The crew runs blind. It gets no list of findings, no file names, and no hints. It finds everything itself through SonarQube. On real apps with real bugs, every fix below was confirmed by a new scan, not claimed on trust:

| Run | Target | Findings | Fixed and proven |
|---|---|---|---|
| **Blind run (latest)** | OWASP NodeGoat | 39 → 10 | 29 (74%) |
| **Overnight campaign** | NodeGoat and DVNA | 59 → 19 | 40 (68%) |
| **Endurance** | continuous watch | | 7.06 hours, no crash |

The findings left open are the hard ones: a committed key, Docker setup, SSRF. The crew does not call these fixed when it cannot prove them.

**Proof on our own code.** We also pointed the crew at this repository. SonarQube flagged a security finding and code duplication here. Tirion fixed both, and the gate now passes. The full before and after is in [reports/self-audit.md](reports/self-audit.md).

## Run it

You need **Node 22.18+**, **Docker**, a **SonarQube Cloud** token, and an **NVIDIA NIM** key in a local `.env` file. Copy `.env.example` to start.

```bash
npx --no-install tsx src/crew/omega/nightshift.ts   # start the watch: fix the list, prove each fix, write the report
npx --no-install tsx src/crew/omega/resume.ts       # after a kill: continue from the last saved step
npm run studio                                       # watch the crew live in Omega Studio
```

## Built with

**Tirion** (Sonar's coding agent) is the main build tool. It writes every fix. It also built the crew's save-and-resume core and the scoring logic. The agents run on **Omega** (Future AGI). The models run on **NVIDIA NIM** (Nemotron). The findings and the quality gate come from **SonarQube Cloud**. **Docker** runs the sandbox and the scanner. Built by **Shivam**. Claude helped with wiring and review.

---

<p align="center"><i>No finding taken on trust. No fix believed without proof. And now my watch begins.</i></p>
