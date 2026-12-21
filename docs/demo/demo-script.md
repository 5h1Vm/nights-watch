# Demo video script (3 minutes)

The hackathon requires a demo of 3 minutes or less. It must show three things:

1. Tirion building the project.
2. The agents running on Omega.
3. The pull-the-plug test (kill, then resume).

This script covers all three, plus the morning report for the AirPods prize. Record your screen with OBS or Windows Game Bar. Read the voiceover lines over each shot. Keep each shot tight.

Before you record:
- Reset NodeGoat to fully vulnerable so the findings start high.
- Start Omega Studio so the live agent view is ready.
- Have the two terminal windows open: one for the run, one for the pull-the-plug test.

---

## Shot list

### 0:00 to 0:20 — Hook
**Show:** the README top, then the NodeGoat SonarQube issues page with a high finding count.
**Say:** "This is the Night's Watch. I point it at a code repository before I sleep. By morning the security bugs are found, fixed, and proven by a scan."

### 0:20 to 0:55 — Agents on Omega
**Show:** Omega Studio. Start one run. Switch to the Map view. The agent cards turn green in order: Ranger, Maester, Blacksmith, Maester, Raven.
**Say:** "Five agents run as one Omega workflow. The Ranger pulls the live findings. The Blacksmith forges a fix with Tirion. The Maester proves the fix by rescanning. Each step is saved to disk."

### 0:55 to 1:30 — Tirion building
**Show:** the run terminal. The log line "Handing to Tirion", then Tirion editing a file. Then cut to the self-audit: Tirion fixing this project's own code and the gate turning green.
**Say:** "Tirion writes every fix. I even pointed the crew at its own repository. SonarQube flagged a bug and code duplication in my code. Tirion fixed both, and the quality gate passed."

### 1:30 to 2:05 — Proof at scale (time-lapse B-roll)
**Show:** the time-lapse of the SonarQube finding count dropping during a real run. Then the results table from the README.
**Say:** "On OWASP NodeGoat the crew runs blind, with no hints. The finding count drops through the night. Every fix is confirmed by a fresh scan, never claimed on trust."

### 2:05 to 2:40 — Pull-the-plug
**Show:** the pull-the-plug terminal. Start the run, kill it mid-fix, restart it, and show the "exactly once" assertion pass.
**Say:** "Kill the process at three in the morning and it resumes from the last checkpoint. It finishes the night and runs each completed step exactly once."

### 2:40 to 3:00 — Morning report
**Show:** the morning report. Scroll past the fixed findings and the honest not-fixed list.
**Say:** "In the morning, one honest report. What it fixed, what it proved, and what it could not. No finding taken on trust."

---

## Commands to show on screen

Start the watch:
```bash
npx --no-install tsx src/crew/omega/nightshift.ts
```

Watch the agents live in Omega Studio:
```bash
npm run studio
```

Run the pull-the-plug test:
```bash
bash src/crew/omega/pullplug.sh
```

Open the morning report:
```bash
cat reports/results.md
```

## Notes

- Keep it under 3 minutes. The judges stop at 3 minutes.
- Do not stage or fake anything. Faked logs or staged demos cause disqualification.
- The pull-the-plug test must appear in the video, not only in the README.
