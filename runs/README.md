# Run logs

The date in a file name is the start time in UTC. 22 December 22:19 UTC is 23 December 3:49 AM in India.

| File | What it is |
|---|---|
| [nightshift-2026-12-22T22-19-46-955Z.log](nightshift-2026-12-22T22-19-46-955Z.log) | The final 6.04-hour run. One line per event |
| [detailed-2026-12-22T22-19-46-955Z.log](detailed-2026-12-22T22-19-46-955Z.log) | The same run in detail, with every step the live log showed |
| [demo-2026-12-22T22-19-46-955Z.jsonl](demo-2026-12-22T22-19-46-955Z.jsonl) | The same run as a recording. The dashboard replays it |
| [pull-the-plug-2026-12-22T22-10-20-109Z.log](pull-the-plug-2026-12-22T22-10-20-109Z.log) | The kill test from the video. Look for the RESUME line |
| [older](older) | Earlier runs that the reports use |

To replay the final run, start `npm run dashboard` and open http://127.0.0.1:8790/?speed=360
