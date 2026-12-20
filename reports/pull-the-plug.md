# Pull-the-plug test

This proves the crew does not lose work when the machine dies. We kill a running crew in the middle of a fix, start it again on a new process, and check that no finished step runs twice.

## How it works

Every step is saved to disk the moment it finishes (Omega durable checkpoints). On restart, the crew reads the last saved step and continues from there. The restart is a normal command, not a background service: you run the resume script and the crew picks up where it stopped.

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
