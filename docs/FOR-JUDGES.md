# The Night's Watch — a 90-second read for judges

> **An autonomous crew that works the night shift so your developers don't.**
> It reads a repo's live SonarQube findings, has **Tirion** forge each fix, and refuses to claim any fix it can't **prove** with a clean rescan. Built on **Omega's** durable runtime — pull the plug mid-fix and it resumes from the last proven step. Game of Thrones on the outside, rigorous security engineering on the inside.

---

## The chore we automated
Security debt piles up faster than teams burn it down, and overnight nobody is watching. **The Night's Watch holds the wall while you sleep** — and hands you an honest report at dawn.

## The crew — five agents on Omega
| Agent | Role | Powered by |
|---|---|---|
| 👑 **Lord Commander** | Orchestrates the shift, holds the clock, decides what ships | Omega workflow |
| 🏹 **Ranger** | Scouts live SonarQube findings — the crew's eyes on the wall | SonarCloud API |
| 🔨 **Blacksmith** | Forges the fix, one file at a time | **Tirion** |
| ⚕️ **Maester** | Proves every mend by rescan — or reverts it | SonarQube rescan |
| 🐦‍⬛ **Raven** | Writes the honest morning report | deterministic |

Each agent is a **durable Omega step** that hands work to the next. Clear roles, real handoffs — not one monolithic prompt.

## Tirion — the forge (our main build tool)
Every code fix is forged by **Tirion** (`tirion --prompt`, headless) running on NVIDIA NIM. We lean on Tirion so hard that we use it to build the **crew's own logic** too — for example the priority decision-matrix below was *implemented by Tirion*, not hand-written. Tirion writes the code; the humans give the orders.

## SonarQube — the oracle that keeps us honest
SonarQube plays two roles: the **to-do list** (the Ranger pulls open findings) and the **referee** (the Maester rescans after every fix). A fix only counts if SonarQube confirms the finding is gone **and** no new finding appeared.

## The iron law: no proof, no claim
The crew never claims a fix it cannot prove.
- Rescan still shows the finding → the report says **"left open — no proof, no claim."**
- A fix would introduce a *new* finding → the Maester **reverts the file**.

We would rather report 29 proven fixes than brag about 39 unproven ones. That honesty is the whole point of leaving an agent running unattended.

## Durable by design — the pull-the-plug test (✅ PASS)
Omega checkpoints before every step with `durability: "sync"`. We **SIGKILL the crew mid-fix** and restart it: it resumes from the last proven step and **never repeats finished work**.
Verified in our harness: the killed process (pid A) and the resumed process (pid B) are different, and the completed Ranger step executes **exactly once**.

## The decision matrix — fix the worst first
The crew prioritizes by risk, so if the night runs short the most dangerous holes close first:

```
score(file) = Σ  severity(BLOCKER 5 · CRITICAL 4 · MAJOR 3 · MINOR 2 · INFO 1)
                 ×  type(vulnerability 3 · hotspot 3 · bug 2 · code-smell 1)
```

Files are worked **highest-score first**. Blocker vulnerabilities (NoSQL injection, SSRF, committed keys) lead the charge; **code smells are the final clean-sweep pass** so the SonarQube project ends spotless, not just secure.

## Picking the right smith
We benchmarked the available NIM models in parallel (3 API keys, one survey) and chose **nemotron-super-vl-120b** as the Blacksmith for its fix quality and tool-calling reliability.

## Results — honest, and proven
On a **fully blind** run — the crew got *no finding list, no filenames, no hints*; it discovered everything itself through SonarQube — against the genuine OWASP **NodeGoat**:

- **39 → 10** open security findings: **29 proven-fixed (74%)**, zero crashes, fully autonomous.
- Every "mended" confirmed by a SonarQube rescan.
- The hard classes (committed TLS key, Docker hardening, SSRF) **honestly reported as left-open** rather than faked.
- The same crew generalized **unchanged to a second repo** in one night.

## How this maps to your scorecard
| Criterion | Where we shine |
|---|---|
| **Tirion + SonarQube** (25) | Every fix forged by Tirion, proven by SonarQube; findings visibly drop on real code |
| **Omega** (25) | Five durable agents with real handoffs; pull-the-plug resume with no repeated work |
| **Tools working together** (20) | The crew *depends* on both — Tirion to fix, SonarQube to prove |
| **Would a team leave it running?** (20) | Honest reporting + revert-on-regression = trustworthy overnight |
| **Demo** (10) | Tirion building, agents on Omega, and a live pull-the-plug |

---

*No finding taken on trust. No fix believed without proof.* 🐺❄️
