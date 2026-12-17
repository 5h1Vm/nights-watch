# The Night's Watch

Something has to hold the Wall while the realm sleeps. That is the whole idea.

Point this at a code repository before you turn in for the night. While you sleep, a small crew of agents walks the repo's security findings, works out which ones are real, mends them, and proves the mend holds before anything goes near your main branch. At dawn there is a report waiting that says what was broken, what got fixed, and exactly how it knows.

The oath is short. No finding is taken on trust, and no fix is believed without proof. If the crew cannot prove something, the report says so in plain words instead of pretending the night was quiet.

## The watch on the Wall

Five of them. Small on purpose, because a small watch that finishes is worth more than a great host that wanders.

- **The Lord Commander** holds the night. He hands out the work, keeps the order of it, and decides what is allowed to ship. He does not swing a sword. He decides.
- **The Ranger** goes beyond the Wall and brings back word of what is out there. He pulls the findings from the scanner and sorts the real threats from the noise.
- **The Blacksmith** does the mending at the forge. This is Tirion, and the steel is real. He writes the actual fix, one finding at a time, and nothing else.
- **The Maester** is the one who must be convinced. He reproduces the attack with his own hands, confirms the fix killed it, and writes the proof into his chain. Until the Maester signs, nothing is done.
- **The Raven** carries the word south at first light. It writes the morning report from everything the night recorded, and not a word more.

## How a night passes

1. The Ranger reads the security findings on the repo you set the Watch to guard.
2. For anything that looks real, the Maester reproduces it inside a sealed cell, the door barred and no window to the outside. Network cut, filesystem read only, the target held at arm's length. Nothing live is ever in the blast radius.
3. The proven finding goes to the Blacksmith, who forges the fix.
4. The Maester checks it two ways, because one is never enough. The attack has to be dead when he runs it again, and the SonarQube quality gate has to go green. Both, or it does not ship.
5. The Raven writes it all down, and the Watch moves to the next.

A finding the crew cannot settle either way still goes in the report, marked honestly as unproven. A false all clear is worse than an open question.

## It does not quit before dawn

The Watch keeps its post through anything. Every step is written to disk the moment it finishes, so the plug can be pulled at three in the morning, the power can die, the machine can fall over, and when it comes back it carries on from exactly where it stood. This was the first thing built and the hardest thing tested. We killed a full run in the middle on purpose, twice, and both times it woke up, skipped the work already done, right down to the costly forging, and finished the night without redoing a thing.

## Proof, not promises

The first real target was OWASP NodeGoat, a banking app left broken on purpose. The Watch found an `eval()` of raw user input in the contributions handler, which is a straight road to running commands on the server.

- The Maester proved it live in the sealed cell. A crafted input ran a command. Caught red handed.
- The Blacksmith, Tirion, rewrote the three `eval()` calls into safe integer parsing, and touched nothing else.
- The Maester ran the same attack again. Dead. Then a SonarQube re-scan dropped the finding from three to zero.

That night's report lives in `docs/sample-morning-report.md`, written from the evidence alone.

## What it runs on

The crew is orchestrated on a small durable runner of our own, the part that survives the pulled plug. The Blacksmith is Tirion. The thinking runs on NVIDIA NIM. The quality gate is SonarQube Cloud. The sealed cell and the scanner both ride on Docker. Node does the gluing, and Omega holds up the agent side.

## Running it

You will need Node, Docker, a SonarQube Cloud token, and your NVIDIA NIM key in a local `.env` (copy `.env.example` and fill it in). Then, from the repo:

```
# scan the target and bring back its findings
bash src/crew/ranger.sh

# run the whole crew as one resumable night
RUN_DIR=.runs/crew npx tsx src/crew/lord-commander.ts
```

Pull the plug whenever you like. Run it again with the same `RUN_DIR` and it carries on from where it fell.

## Built with

Claude did the orchestration and the plumbing. Tirion wrote the fixes. The thinking runs on NVIDIA NIM (Nemotron). The gate is SonarQube Cloud. Omega and Docker hold up the rest. Credit where it is due.

---

And now my watch begins. Built for WeMakeDevs Night Shift.
