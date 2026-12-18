// Pull-the-plug resume: re-invoking runWorkflow on the SAME threadId continues
// the thread's newest run from its last saved checkpoint, so finished steps are
// not repeated. This is Omega's own durable-resume path.
import { app, nightsWatch, runContext } from "./crew.js";

const out = await app.runWorkflow(nightsWatch, "Resume the watch.", runContext);
console.log("=== NIGHT'S WATCH (Omega) RESUMED ===");
console.log(JSON.stringify(out, null, 2).slice(0, 3000));
