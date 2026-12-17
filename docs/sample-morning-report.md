# The Night's Watch — Morning Report

*Dawn of 2026-12-17. The watch has ended; here is what was found and what was mended.*

**Findings proven and slain this night: 1 of 1 attempted.**

Every claim below is backed by a proof run in a disposable, network-severed sandbox. No proof, no claim — that is the law of this watch.

## contributions-eval

- **Verdict:** SLAIN — vulnerability proven real, then proven dead.
- **Before (the raven saw it live):** `pocReproduced=True`, network cut = `True`
    - VULN-REPRODUCED: OS command executed via eval(req.body.preTax) => NW-RCE-1797512205239
- **After the Blacksmith's work:** `pocReproduced=False`
    - NOT-REPRODUCED: injected payload did not execute. __NW_RCE=null
- **The fix** (`.omega/crew/fixes/contributions-eval.diff`):

```diff
diff --git a/app/routes/contributions.js b/app/routes/contributions.js
index 7f68170..531f612 100644
--- a/app/routes/contributions.js
+++ b/app/routes/contributions.js
@@ -29,9 +29,9 @@ function ContributionsHandler(db) {
 
         /*jslint evil: true */
         // Insecure use of eval() to parse inputs
-        const preTax = eval(req.body.preTax);
-        const afterTax = eval(req.body.afterTax);
-        const roth = eval(req.body.roth);
+        const preTax = parseInt(req.body.preTax, 10);
+        const afterTax = parseInt(req.body.afterTax, 10);
+        const roth = parseInt(req.body.roth, 10);
 
         /*
         //Fix for A1 -1 SSJS Injection attacks - uses alternate method to eval
```

---
*Only findings with a runnable proof of concept are judged here. Findings without one are not dressed up as victories; they wait for a waking hand.*
