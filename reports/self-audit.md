# Self-audit: the crew on its own repository

The Night's Watch was run against its own code. SonarQube Cloud analyzes this repository on every push. Before this fix the quality gate was failing on two conditions. Tirion fixed both. The gate now passes.

## Before: gate failing

Two conditions failed on new code:

- **Security**, rating C. One finding, rule `shell:S6505` in `src/crew/campaign.sh`. The `npx tsx` command could install packages on demand and run their setup scripts.
- **Duplication**, 6.7% on new code. The limit is 3%.

![before: gate failing](../docs/img/self-gate-before.jpg)

## What Tirion changed

Security fix in `campaign.sh`:

```diff
- npx tsx src/crew/omega/nightshift.ts
+ npx --no-install tsx src/crew/omega/nightshift.ts
```

Duplication fix:

- Moved the shared singleton-lock code out of two entry points (`nightshift.ts` and `watch.ts`) into one new file, `src/crew/omega/lock.ts`.
- Moved the shared "fix one file, verify by rescan, log the verdict" block out of the backlog loop and the watch loop into one helper function.

## Honest record

This took two passes. In pass 1, Tirion proved the security fix, but its file-read tool kept failing, so it stopped before the duplication was done. In pass 2 it finished the duplication. A review then caught a save-order change that could re-run one file after a crash, and fixed it so the exactly-once restart guarantee still holds.

The change was not trusted on its own:

- Type check passes.
- The pull-the-plug test still passes (see [pull-the-plug.md](pull-the-plug.md)). The cleanup did not break the restart.

## After: gate passing

All five conditions pass. Security rating A. Duplication on new code 3.0% (limit 3%).

![after: gate passing](../docs/img/self-gate-after.jpg)
