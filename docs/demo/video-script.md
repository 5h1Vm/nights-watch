# The Night's Watch, Demo Video Script and Shot Plan

Target length: 2 to 2.5 minutes. Format: 3-box split screen, time-lapsed, with your voiceover on top.

Every number below is from the verified 21 December run. Nothing here claims more than the crew proved.

---

## The three boxes

```
+---------------------------+---------------------------+
|  BOX 1                     |  BOX 2                    |
|  Omega Studio              |  Tirion terminal          |
|  (workflow graph / agents) |  (forging a fix)          |
+---------------------------+---------------------------+
|  BOX 3  (full width, bottom)                          |
|  Night-run terminal (nightshift log) + SonarCloud tab |
+-------------------------------------------------------+
```

- Box 1: Omega Studio showing the crew workflow graph lighting up.
- Box 2: the Tirion terminal while it writes a patch.
- Box 3: the night-run terminal with the log scrolling, and the SonarCloud project page showing the open-findings count.

Keep the same layout for the whole video so the time-lapse reads cleanly.

---

## Voiceover script

Read at a calm pace. The `[B1] [B2] [B3]` cues show which box the edit should feature at that moment.

**Cold open (0:00 to 0:12)**
> This is a vulnerable codebase with fifty-five open security findings. It is the middle of the night and nobody is awake. Watch what happens by morning.

**What it is (0:12 to 0:35)** `[B1]`
> This is The Night's Watch. It is an autonomous crew of agents that guards a repository while you sleep. It reads the live findings from SonarQube, fixes them, and proves every fix before it claims anything.

**The crew (0:35 to 1:05)** `[B1] then [B2]`
> Each agent is a member of the Watch. The Ranger scouts SonarCloud for open findings. The Blacksmith is Tirion, running on NVIDIA's Nemotron model, and Tirion forges every patch. The Maester proves each fix by rescanning: the finding has to disappear with no new finding introduced, or the crew reports it still open. The Lord Commander runs the whole shift on the Omega framework.

**The night, time-lapsed (1:05 to 1:45)** `[B3] with [B2] cut-ins`
> Here is a real six-hour run, sped up. On the left, the Omega workflow. In the middle, Tirion forging fix after fix. On the right, the live count on SonarCloud. Fifty-five findings, then fifty, then forty, falling through the night.

**Pull the plug (1:45 to 2:05)** `[B3]`
> At five hours and thirty-eight minutes I pulled the plug and killed the process mid-fix. It restarted, read its journal, and carried on from exactly where it stopped. No work was lost.

**The honest morning (2:05 to 2:30)** `[B3] final scoreboard`
> By dawn, fifty-two of the fifty-five findings were cleared, every one proven by a rescan. Three were left open, and the crew tells you why. A committed private key that a human has to rotate. Two findings an automated code change cannot satisfy. No fix is ever claimed without proof.

**Close (2:30 to 2:40)**
> That is the whole idea. An honest night's watch. It fixes what it can, proves what it fixes, and never lies about the rest. The realm endures.

---

## On-screen captions (optional, keep them short)

- Over the crew intro: `Ranger -> scout`, `Tirion / Blacksmith -> forge`, `Maester -> prove by rescan`, `Lord Commander -> Omega orchestration`.
- During the time-lapse: a running counter `Open findings: 55 ... 3`.
- At the kill: a bold `PLUG PULLED +5.64h` then `RESUMED, no work lost`.
- Final frame scoreboard:
  - `55 to 3 open (52 cleared)`
  - `Every fix proven by SonarQube rescan`
  - `3 left open, honestly, with reasons`

---

## How to capture the time-lapse (simple path)

1. Arrange the three windows in the layout above on one screen.
2. Record the screen normally (OBS, or any screen recorder) while you trigger a run or replay the night-run log. You do not need a full six hours of footage; a few minutes of real activity is enough to speed up.
3. Speed it up with ffmpeg (10x here; change the number to taste):

```powershell
ffmpeg -i raw-recording.mp4 -filter:v "setpts=0.1*PTS" -an nightwatch-timelapse.mp4
```

4. Record the voiceover separately and lay it over the sped-up video in any editor, or read it live while you capture.

Alternative, if you prefer stills: take a screenshot every 10 to 15 seconds, then assemble them:

```powershell
ffmpeg -framerate 12 -pattern_type glob -i "shots/*.png" -c:v libx264 -pix_fmt yuv420p nightwatch-timelapse.mp4
```

---

## Honesty checklist (so the video matches the report)

- Say "fifty-two of fifty-five cleared", not "all fixed".
- Say the three open findings are reported open with reasons; name the key as needing human rotation.
- "Proven by rescan" is true for every cleared finding. Do not say the quality gate is green: it stays red on a coverage condition the security fixes do not touch, because the target has no tests.
- The pull-the-plug was a real kill at +5.64h followed by a resume. Do not imply hours of downtime.
