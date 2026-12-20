# Results

The crew runs blind. It gets no list of findings and no hints. It reads the live findings from SonarQube, writes a fix for each one with Tirion, and proves the fix with a new scan before it keeps it.

## Runs

| Run | Target | Findings | Fixed and proven |
| --- | --- | --- | --- |
| Blind run (latest) | OWASP NodeGoat | 39 to 10 | 29 (74%) |
| Overnight campaign | NodeGoat and DVNA | 59 to 19 | 40 (68%) |
| Endurance | continuous watch | | 7.06 hours, no crash |

Every "fixed" above was confirmed by a fresh SonarQube scan, not claimed on trust.

The findings left open are the hard ones: a committed key, Docker setup, SSRF. The crew does not call these fixed when it cannot prove them.

## Deep proof: a real attack, stopped

The crew found an `eval()` call on raw user input in a contributions handler. An attacker could run commands on the server with it. The Maester ran the attack in a sandbox with no network, so the test was safe. Tirion changed the code to parse integers instead. The same attack then failed.

Before:

```js
const preTax = eval(req.body.preTax);
```

After:

```js
const preTax = parseInt(req.body.preTax, 10);
```

The crew did not just say the bug was fixed. It ran the attack, watched it work, applied the fix, and ran the attack again to watch it fail.
