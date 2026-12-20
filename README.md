<p align="center">
  <img src="docs/img/banner.svg" alt="The Night's Watch" width="100%">
</p>

<p align="center">
  <a href="https://sonarcloud.io/summary/new_code?id=5h1vm_nights-watch"><img src="https://sonarcloud.io/api/project_badges/measure?project=5h1vm_nights-watch&metric=alert_status" alt="SonarQube Quality Gate"></a>
  <img src="https://img.shields.io/badge/built%20with-Tirion-E9573F" alt="Built with Tirion">
  <img src="https://img.shields.io/badge/runs%20on-Omega-7C4DFF" alt="Runs on Omega">
  <img src="https://img.shields.io/badge/models-NVIDIA%20NIM%20Nemotron-76B900" alt="NVIDIA NIM Nemotron">
  <img src="https://img.shields.io/badge/node-22.18%2B-3C873A" alt="Node 22.18+">
  <img src="https://img.shields.io/badge/pull--the--plug-resumable-2ea043" alt="Resumable">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License">
</p>

<p align="center">
  <b>Point it at a repository before you sleep. Wake up to code that was broken, proven broken, mended, and proven mended &mdash; with the receipts.</b>
</p>

---

Something has to hold the Wall while the realm sleeps. That is the whole idea.

Point this at a code repository before you turn in for the night. While you sleep, a small crew of agents walks the repo's **security findings**, works out which ones are real, mends them one file at a time, and **proves the mend holds** before anything is kept. At dawn there is a report waiting that says what was broken, what got fixed, and exactly how it knows.

The oath is short: **no finding is taken on trust, and no fix is believed without proof.** If the crew cannot prove something, the report says so in plain words instead of pretending the night was quiet.

Built for the **WeMakeDevs Night Shift** hackathon. Built with **Tirion**, the coding agent from Sonar, and run on **Omega**, the agent framework from Future AGI.

## How a night passes

<p align="center">
  <img src="docs/img/omega-studio.jpg" alt="Omega Studio showing the night's-watch crew graph live in the browser" width="92%">
  <br>
  <sub><i>The crew on Omega Studio: Ranger &rarr; Maester &rarr; Blacksmith &rarr; Maester &rarr; Raven. The rings on each card pause the run before or after that step.</i></sub>
</p>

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

1. The **Ranger** pulls the live security findings from SonarQube Cloud for the repo you set the Watch to guard &mdash; vulnerabilities, bugs, and security hotspots. Not a hardcoded list; whatever the scanner reports tonight.
2. The finding goes to the **Blacksmith**, who forges the fix. This is **Tirion**, and the steel is real &mdash; it edits exactly one file and nothing else.
3. The **Maester** must be convinced before anything is kept. He re-runs the SonarQube scan: the finding has to be **gone**, and the change must introduce **no new finding** anywhere, or he **reverts the file** on the spot.
4. The **Raven** writes it all down, verdict by verdict, from the evidence alone, and the Watch moves to the next.

A finding the crew cannot settle either way still goes in the report, marked honestly as unproven. **A false all-clear is worse than an open question.**

## The watch on the Wall

Five of them. Small on purpose, because a small watch that finishes is worth more than a great host that wanders.

| | Of the Watch | Keeps | What they do |
|---|---|---|---|
| 👑 | **The Lord Commander** | the order | Hands out the work, keeps the order of it, decides what is allowed to ship. He does not swing a sword. He decides. |
| 🏹 | **The Ranger** | the gate | Goes beyond the Wall and brings back word. Pulls the live findings from SonarQube and sorts the real threats from the noise. |
| 🔨 | **The Blacksmith** | the forge | This is **Tirion**. Writes the actual fix, one finding at a time, and touches nothing else. |
| ⚕️ | **The Maester** | the proof | The one who must be convinced. Proves the fix by rescan &mdash; and, for a single finding, by live exploit in a sealed cell. Until the Maester signs, nothing is done. |
| 🐦‍⬛ | **The Raven** | the word | Carries the word south at first light. Writes the morning report from everything the night recorded, and not a word more. |

## Two ways the Maester proves a fix

Because one kind of proof is never enough for every job.

- **At scale, every night &mdash; the SonarQube rescan.** For each fix, the Maester triggers a fresh SonarQube analysis. The finding must **disappear**, the file's finding count must not grow, and **no other file may gain a finding**. Any regression, and the file is rolled straight back with `git checkout`. This is what runs across the whole backlog overnight.
- **For a single finding, in depth &mdash; the sealed cell.** The Maester can also *prove the exploit live*. Tirion writes a proof-of-concept that drives the vulnerable code path; it runs inside a **disposable, network-cut Docker sandbox** with a read-only filesystem. If the crafted input fires, `pocReproduced = true`. After the fix, the same PoC must come back **dead**. A second model (Nemotron) referees the PoC so a faked success marker cannot pass. See `src/sandbox/sandbox.sh`, `src/crew/maester.ts`, and `npx tsx src/crew/prove-one.ts`.

## What the Watch touches &mdash; and what it leaves alone

The oath is about **security**, so the scope is deliberate:

- ✅ **Fixes:** Vulnerabilities, Bugs, and Security Hotspots that SonarQube reports.
- ⬜ **Leaves alone:** code smells, duplicated-code and coverage metrics, formatting. They are maintainability signals, not security findings &mdash; the Watch does not touch them, and never claims to.

The target's overall quality gate can still read red on a condition like *new-code coverage* (a test-less target has none). The crew records that gate **for information only** and never reverts a sound security fix because of it &mdash; and the morning report says exactly that.

## It does not quit before dawn

The Watch keeps its post through anything. Every step is written to disk the moment it finishes, so the plug can be pulled at three in the morning, the power can die, the machine can fall over &mdash; and when it comes back it carries on from exactly where it stood, skipping the work already done, right down to the costly forging.

This was the first thing built and the hardest thing tested:

- We killed a full run in the middle **on purpose, twice**. Both times it woke up and finished the night without redoing a thing.
- During a real overnight shift the **machine slept for ~10.7 hours** mid-run. The crew paused, and on wake resumed cleanly and finished. (That sleep also taught us a lesson &mdash; see below.)

> In Omega Studio you can see this for yourself. Click the ring on the top of any card to pause the crew **before** a step, or the ring on the bottom to pause it **after**. Stop it at the forge, close the window, open it again, and it picks the hammer back up.

## Proof, not promises

The first real target was **OWASP NodeGoat**, a banking app left broken on purpose. Here is the deep proof and the scale proof, both real.

**The deep proof.** The Watch found an `eval()` of raw user input in the contributions handler &mdash; a straight road to running commands on the server.

- The Maester proved it live in the sealed cell. A crafted input ran a command. Caught red-handed. `pocReproduced = true`.
- The Blacksmith, Tirion, rewrote the three `eval()` calls into safe integer parsing, and touched nothing else.
- The Maester ran the same attack again. Dead. `pocReproduced = false`. A SonarQube rescan then dropped the finding from three to zero.

```diff
- const preTax   = eval(req.body.preTax);
- const afterTax = eval(req.body.afterTax);
- const roth     = eval(req.body.roth);
+ const preTax   = parseInt(req.body.preTax, 10);
+ const afterTax = parseInt(req.body.afterTax, 10);
+ const roth     = parseInt(req.body.roth, 10);
```

**The scale proof.** Then the full crew worked the whole backlog overnight. Here is the Raven's actual morning report, written from the evidence alone:

> # The Night's Watch, Morning Report
> *Dawn. The night shift held the Wall. Here is what was found and what was mended.*
>
> No fix is believed without proof: every "mended" below was confirmed by a SonarQube rescan showing the finding **gone** and **no new finding introduced** by the change. If the crew could not prove a fix, it says so.
>
> **Findings attempted: 17 across 10 files. Confirmed gone: 16. Reverted (would have regressed): 0. Could not fix: 1.**

One finding the crew could **not** prove that night, it refused to claim &mdash; it said so, plainly, instead of padding the number. A follow-up pass (with the hardening below) then cleared that last one too, and **SonarQube now reports 0 open security findings** on the target.

The full report lives in `docs/sample-morning-report.md` and `.omega/crew/night-report.md`.

### What the first night taught us

Honest runs surface honest bugs, and we fixed two:

- **No-edit retry.** If Tirion returns without actually editing the file, the Blacksmith now rotates to the next key and tries again, instead of logging a silent miss. (This is what left one finding unmended the first night.)
- **Rescan, don't re-read.** If a fixed file still looks open, the Maester now runs **one fresh rescan of the current code** rather than re-reading a possibly-stale index &mdash; so a real fix is never falsely called unproven, even if the machine slept mid-verify.

## Results so far

| Target | Findings | Proven mended | Reverted | Honestly unproven | SonarQube now |
|---|---|---|---|---|---|
| OWASP NodeGoat | 17 across 10 files | 16 first pass, then 17 | 0 | 1 (first pass, stated) | **0 open** |

Scope: security findings only (Vulnerability / Bug / Security Hotspot). Every "mended" was confirmed by a live SonarQube rescan.

## What it runs on

The crew is **built with Tirion**, Sonar's coding agent, and that is the main tool the project is written with. Tirion forges every fix at the Blacksmith's station, and the durable runner that survives a pulled plug was written with Tirion too. The agents run on **Omega**, Future AGI's framework for crews that keep going for hours. The models behind the agents run on **NVIDIA NIM** (Nemotron). The findings and the quality gate come from **SonarQube Cloud**. The sealed cell and the scanner both ride on **Docker**. Node does the gluing.

## Running it

You will need **Node 22.18+**, **Docker**, a **SonarQube Cloud** token, and your **NVIDIA NIM** key in a local `.env` (copy `.env.example` and fill it in). Then, from the repo:

```bash
# 1. Scan the target and bring back its live security findings
bash src/crew/ranger.sh

# 2. Prove a single finding live in the sealed, network-cut sandbox
npx tsx src/crew/prove-one.ts

# 3. Run the whole crew as one resumable pass, on Omega
npx tsx src/crew/omega/run.ts

# 4. Leave it on watch overnight: fix the whole backlog, prove each fix,
#    write the morning report to .omega/crew/night-report.md
npx tsx src/crew/omega/nightshift.ts

# Pulled the plug? Carry on from the last saved step — nothing already done is redone
npx tsx src/crew/omega/resume.ts

# Regenerate the morning report from what the night already recorded, without re-running
NW_REPORT_ONLY=1 npx tsx src/crew/omega/nightshift.ts
```

Pull the plug whenever you like. Run it again and it carries on from where it fell.

### Watch the crew work

Omega ships a live dashboard. Start it against the crew and open it in your browser to watch the agents hand work to each other in real time:

```bash
npm run studio        # serves Omega Studio on http://localhost:8799
```

## Built with

This was built with **Tirion** as the main coding agent, by **Shivam**. Tirion wrote the fixes and the durable core. **Claude** helped as an orchestration and review assistant, keeping the pieces in order and checking the work. The agents run on **Omega**, the models on **NVIDIA NIM** (Nemotron), the findings and the gate on **SonarQube Cloud**. **Docker** holds up the sealed cell and the scanner. Credit where it is due.

---

<p align="center"><i>And now my watch begins. Built for WeMakeDevs Night Shift.</i></p>
