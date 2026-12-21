# Infrastructure

The stack that runs the Night's Watch. Tirion authored the infrastructure code. This document describes each layer and how it fits together.

## Build tool: Tirion

Tirion (Sonar's coding agent) authored every component: the five-agent crew, the checkpoint-and-resume core, the risk-ordered decision matrix, and the NIM key pool. The system design and constraints were set first, then Tirion implemented them, and each change was reviewed before merge.

Tirion was also run against this repository itself. SonarQube flagged a security finding and code duplication in the project's own code. Tirion fixed both, and the quality gate now passes. The before and after is in [self-audit.md](self-audit.md).

## Orchestration: Omega

The crew executes as a single Omega workflow (Future AGI). Omega persists a checkpoint to disk after every step, which is what makes a run survive a crash.

If the host dies mid-fix, the run does not restart from zero. The next launch reloads the last checkpoint and continues from there, skipping every completed step, including the expensive patch step. A run claims a lease, so only one worker owns it at a time. A deliberate kill test confirmed exactly-once execution: the run resumed on a fresh process and executed each completed step only once.

## Inference: NVIDIA NIM with a three-key pool

The agents call models on NVIDIA NIM. The patch model is Nemotron (`nemotron-3.5-super-vl-120b-a12b`).

Inference runs through a pool of three API keys. The pool is implemented in [`src/crew/llm/keyring.ts`](../src/crew/llm/keyring.ts):

- The three keys form one pool. Any request draws the next free key.
- A token bucket paces each key to a fixed rate, 40 requests per key per minute. This keeps each key under its limit rather than tripping it.
- On an HTTP 429, the pool benches that key for 60 seconds while the others absorb the load. The benched key rejoins when its cooldown expires.

The net effect is sustained throughput across a multi-hour shift without stalling on a single key's rate limit.

## Findings and gate: SonarQube Cloud

SonarQube Cloud is the oracle, not the agent's judgment. The Ranger reads live findings from the SonarQube API. The Maester triggers a fresh analysis after each patch and reads the result. A fix is accepted only when the scan shows the target finding cleared and no new finding introduced. The quality gate is the pass or fail signal.

## Sandbox and scanner: Docker

Docker runs two workloads. It runs the SonarQube scanner that produces the findings. It also runs the network-isolated sandbox where the Maester reproduces an exploit before a fix and re-checks it after. Because the sandbox has no network, executing a real payload to confirm a vulnerability stays contained.

## Risk-ordered scheduling: the decision matrix

The crew patches by risk. Each file is scored:

```
fileScore = Σ  severityWeight(severity) × typeWeight(type)
            findings in file

severityWeight   BLOCKER 5 · CRITICAL 4 · MAJOR 3 · MINOR 2 · INFO 1
typeWeight       VULNERABILITY 3 · SECURITY_HOTSPOT 3 · BUG 2 · CODE_SMELL 1
```

Files are processed in descending `fileScore`, so vulnerabilities are cleared before code smells and a short shift still removes the most dangerous findings first. The scoring module is Tirion-authored.

## Target under test

The runs in these reports target OWASP NodeGoat, a deliberately vulnerable Node.js application. The crew runs blind: no finding list, no file names, no priors. Every issue is discovered through SonarQube.
