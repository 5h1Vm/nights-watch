# Pull-the-plug test

This test verifies the crew loses no work when the host dies. The procedure: kill a running crew mid-fix, relaunch it on a new process, and confirm no completed step executes twice (exactly-once semantics).

## How it works

Omega persists a durable checkpoint to disk the moment a step finishes. On restart, the crew reloads the last checkpoint and continues from there. The restart is an explicit command, not a background service. Running the resume script continues the crew from the last checkpoint.

## The latest run

```
pid 51922  ranger_pull      (read findings)
pid 51922  maester_prove    (prove the bug is real)
pid 51922  blacksmith_fix   (start the fix)   <-- killed here
pid 52266  blacksmith_fix   (resumed on a new process)
pid 52266  maester_verify   (prove the fix)
pid 52266  raven_report     (write the report)
```

## Result

- Ranger ran **once**. The finished step was not repeated on resume.
- The step that was cut off (the fix) was retried, as it should be.
- **PULL-THE-PLUG PASS.**

This run was taken after the code was deduplicated (shared lock module and shared fix helper), so it also proves the cleanup did not break the restart.
