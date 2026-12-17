# The Night's Watch — Work Log

Single trace of what was built, why, and the decisions. Newest entries at the bottom.
Claude (Opus) orchestrates; Tirion (NVIDIA Nemotron) writes the code.

## What this is
Overnight security-fix agent crew for the WeMakeDevs Night Shift hackathon. While you sleep it reads
a repo's security findings, proves each real one in a disposable sandbox, hands the fix to Tirion,
and keeps the change only if the exploit is dead AND the SonarQube gate is green. Honest morning report.

## Stack
- Omega (@future-agi/omega-core) = agent runtime
- Tirion = the coding agent that writes fixes (hackathon qualification requirement)
- SonarQube Cloud = quality gate (second, independent proof)
- NVIDIA NIM = models (free tier); Node + Docker; repo lives in WSL ~/nights-watch

## Models
- Primary: nvidia/nemotron-3-ultra-550b-a55b (free NIM, tested)
- Alternates: qwen4-35b-a3b, nemotron-3.5-lightning-30b
- Candidate for guardrail-sensitive work: minimax-m3.1-flash (cyber-tuned, free)
- Fallback: local Ollama (not set up yet)
- Note: Mistral Large and DeepSeek left the free NIM tier (410 EOL / 404). Key sees 32 free models.

## Key decisions
1. Self-contained hackathon project. The CVE-feed engine is a FUTURE project, NOT built in here.
2. PoC runs before AND after a patch, but only in a disposable, network-cut Docker sandbox with fake
   data. No runnable PoC -> degrade to "gate-verified only", reported honestly. Before-run proves the
   vuln was real; after-run proves it is dead.
3. Built in WSL home (clean path), not the Windows apostrophe path, for reliability.
4. .env holds the NIM key; gitignored; never committed.
5. Tirion registered as the openai_compatible provider pointing at the NIM base URL.

## Timeline
- [done] Repo created public; housekeeping commit.
- [done] README written in a human voice; pushed (7e39f15).
- [done] Tirion wired to NIM; headless generation + autonomous file-write verified.
- [done] Omega project scaffolded via `omega init`; installed; typecheck clean (d7979ae).
- [wip]  Durable pull-the-plug core: resumable job runner, disk journal, atomic state, idempotent
         resume. Pure Node/fs so it runs without an LLM and is fully testable. Built by Tirion.

## Durable pull-the-plug core — DONE and verified (2026-12-17 00:17)
- Built by Tirion (Nemotron): src/durable/{types,journal,runner,longJob}.ts + "demo" npm script.
- JournalStore = append-only JSONL journal + atomic state file (temp -> fsync -> rename).
  Runner skips any step already in the journal on restart (idempotent resume).
- Pull-the-plug test (Claude ran it, not just Tirion's word): 6-step ~12s job, hard kill -9 at 7s
  (3 steps done), restarted same RUN_DIR -> resumed at step 4 -> completed. markers.log = s1..s6
  exactly once; journal = 6 entries. Passes.
- Decision: a step is journaled only after it finishes, so a crash between a step's side-effect and
  its journal line could re-run that step (at-least-once). Fine for the demo; real fix-steps must be
  idempotent. Noted.

## Note on pushing
- Pushing is gated (auto mode + "approved changes only"). All work is committed LOCALLY in
  ~/nights-watch. On wake, approve the push and everything goes up at once.
