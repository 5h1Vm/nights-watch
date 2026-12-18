<p align="center">
  <img src="docs/img/banner.svg" alt="The Night's Watch" width="100%">
</p>

<p align="center">
  <a href="https://sonarcloud.io/summary/new_code?id=5h1vm_nights-watch"><img src="https://sonarcloud.io/api/project_badges/measure?project=5h1vm_nights-watch&metric=alert_status" alt="SonarQube Quality Gate"></a>
  <img src="https://img.shields.io/badge/built%20with-Tirion-E9573F" alt="Built with Tirion">
  <img src="https://img.shields.io/badge/runs%20on-Omega-7C4DFF" alt="Runs on Omega">
  <img src="https://img.shields.io/badge/node-22.18%2B-3C873A" alt="Node 22.18+">
  <img src="https://img.shields.io/badge/pull--the--plug-passing-2ea043" alt="Pull-the-plug passing">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License">
</p>

<p align="center">
  <b>Point it at a repository before you sleep. Wake up to code that was broken, proven broken, mended, and proven mended. With the receipts.</b>
</p>

---

Something has to hold the Wall while the realm sleeps. That is the whole idea.

Point this at a code repository before you turn in for the night. While you sleep, a small crew of agents walks the repo's security findings, works out which ones are real, mends them, and proves the mend holds before anything goes near your main branch. At dawn there is a report waiting that says what was broken, what got fixed, and exactly how it knows.

The oath is short. No finding is taken on trust, and no fix is believed without proof. If the crew cannot prove something, the report says so in plain words instead of pretending the night was quiet.

Built for the WeMakeDevs Night Shift hackathon. Built with Tirion, the coding agent from Sonar, and run on Omega, the agent framework from Future AGI.

## How a night passes

<p align="center">
  <img src="docs/img/omega-studio.jpg" alt="Omega Studio showing the night's-watch crew graph live in the browser" width="92%">
  <br>
  <sub><i>The crew on Omega Studio: Ranger to Maester to Blacksmith to Maester to Raven. The rings on each card pause the run before or after that step.</i></sub>
</p>

```mermaid
flowchart TD
  IN([Your repo]):::io --> RG
  RG["Ranger: pull SonarQube findings"]:::scout --> MB
  MB["Maester: prove it live in a sealed, network-cut sandbox"]:::prove --> BS
  BS["Blacksmith / Tirion: forge the fix, one file at a time"]:::forge --> MA
  MA["Maester: re-run the attack and the SonarQube gate, both must pass"]:::prove --> RV
  RV["Raven: write the honest morning report"]:::report --> OUT([Dawn]):::io
  LC["Lord Commander: holds the night, decides what ships"]:::cmd
  LC -. orders .-> RG

  classDef io fill:#0d1420,stroke:#5b8ea3,color:#dff2f7;
  classDef scout fill:#13233a,stroke:#4f7fb5,color:#cfe3ff;
  classDef prove fill:#102a26,stroke:#3f9d7f,color:#cdeee2;
  classDef forge fill:#2a1a12,stroke:#e9573f,color:#ffd9c9;
  classDef report fill:#241a2e,stroke:#7c4dff,color:#e5d9ff;
  classDef cmd fill:#2a240f,stroke:#d9b44a,color:#f6e9bf;
```

1. The **Ranger** reads the security findings on the repo you set the Watch to guard.
2. For anything that looks real, the **Maester** reproduces it inside a sealed cell, the door barred and no window to the outside. Network cut, filesystem read only, the target held at arm's length. Nothing live is ever in the blast radius.
3. The proven finding goes to the **Blacksmith**, who forges the fix. This is Tirion, and the steel is real.
4. The **Maester** checks it two ways, because one is never enough. The attack has to be dead when he runs it again, and the SonarQube quality gate has to go green. Both, or it does not ship.
5. The **Raven** writes it all down, and the Watch moves to the next.

A finding the crew cannot settle either way still goes in the report, marked honestly as unproven. A false all clear is worse than an open question.

## The watch on the Wall

Five of them. Small on purpose, because a small watch that finishes is worth more than a great host that wanders.

| | Of the Watch | Keeps | What they do |
|---|---|---|---|
| 👑 | **The Lord Commander** | the order | Hands out the work, keeps the order of it, decides what is allowed to ship. He does not swing a sword. He decides. |
| 🏹 | **The Ranger** | the gate | Goes beyond the Wall and brings back word. Pulls the findings from the scanner and sorts the real threats from the noise. |
| 🔨 | **The Blacksmith** | the forge | This is **Tirion**. Writes the actual fix, one finding at a time, and nothing else. |
| ⚕️ | **The Maester** | the proof | The one who must be convinced. Reproduces the attack by hand, confirms the fix killed it, writes the proof into his chain. Until the Maester signs, nothing is done. |
| 🐦‍⬛ | **The Raven** | the word | Carries the word south at first light. Writes the morning report from everything the night recorded, and not a word more. |

## It does not quit before dawn

The Watch keeps its post through anything. Every step is written to disk the moment it finishes, so the plug can be pulled at three in the morning, the power can die, the machine can fall over, and when it comes back it carries on from exactly where it stood.

This was the first thing built and the hardest thing tested. We killed a full run in the middle on purpose, twice, and both times it woke up, skipped the work already done, right down to the costly forging, and finished the night without redoing a thing.

> In Omega Studio you can see this for yourself. Click the ring on the top of any card to pause the crew **before** a step, or the ring on the bottom to pause it **after**. Stop it at the forge, close the window, open it again, and it picks the hammer back up.

## Proof, not promises

The first real target was **OWASP NodeGoat**, a banking app left broken on purpose. The Watch found an `eval()` of raw user input in the contributions handler, which is a straight road to running commands on the server.

- The Maester proved it live in the sealed cell. A crafted input ran a command. Caught red handed. `pocReproduced = true`.
- The Blacksmith, Tirion, rewrote the three `eval()` calls into safe integer parsing, and touched nothing else.
- The Maester ran the same attack again. Dead. `pocReproduced = false`. Then a SonarQube re-scan dropped the finding from three to zero.

Here is what the Raven actually sent that morning, written from the evidence alone:

> # The Night's Watch, Morning Report
> *Dawn. The watch has ended; here is what was found and what was mended.*
>
> **Findings proven and slain this night: 1 of 1 attempted.**
>
> ## contributions-eval
> - **Verdict:** SLAIN. Vulnerability proven real, then proven dead.
> - **Before:** `pocReproduced=True` . OS command executed via `eval(req.body.preTax)`.
> - **After the Blacksmith's work:** `pocReproduced=False` . Injected payload did not execute.

```diff
- const preTax   = eval(req.body.preTax);
- const afterTax = eval(req.body.afterTax);
- const roth     = eval(req.body.roth);
+ const preTax   = parseInt(req.body.preTax, 10);
+ const afterTax = parseInt(req.body.afterTax, 10);
+ const roth     = parseInt(req.body.roth, 10);
```

The full report lives in `docs/sample-morning-report.md`.

## What it runs on

The crew is **built with Tirion**, Sonar's coding agent, and that is the main tool the project is written with. Tirion forges every fix at the Blacksmith's station, and the durable runner that survives a pulled plug was written with Tirion too. The agents run on **Omega**, Future AGI's framework for crews that keep going for hours. The models behind the agents run on **NVIDIA NIM** (Nemotron). The quality gate is **SonarQube Cloud**. The sealed cell and the scanner both ride on **Docker**. Node does the gluing.

## Running it

You will need Node 22.18+, Docker, a SonarQube Cloud token, and your NVIDIA NIM key in a local `.env` (copy `.env.example` and fill it in). Then, from the repo:

```bash
# scan the target and bring back its findings
bash src/crew/ranger.sh

# run the whole crew as one resumable night, on Omega
npx tsx src/crew/omega/run.ts

# pull the plug, then carry on from the last saved step
npx tsx src/crew/omega/resume.ts

# leave it on watch overnight (at least six hours), heartbeat to runs/
NW_WATCH_HOURS=6 npx tsx src/crew/omega/watch.ts
```

Pull the plug whenever you like. Run it again and it carries on from where it fell, skipping the work already done.

### Watch the crew work

Omega ships a live dashboard. Start it against the crew and open it in your browser to watch the agents hand work to each other in real time:

```bash
npm run studio        # serves Omega Studio on http://localhost:8799
```

## Built with

This was built with **Tirion** as the main coding agent, by **Shivam**. Tirion wrote the fixes and the durable core. **Claude** helped as an orchestration and review assistant, keeping the pieces in order and checking the work. The agents run on **Omega**, the models on **NVIDIA NIM** (Nemotron), and the quality gate is **SonarQube Cloud**. **Docker** holds up the sealed cell and the scanner. Credit where it is due.

---

<p align="center"><i>And now my watch begins. Built for WeMakeDevs Night Shift.</i></p>
