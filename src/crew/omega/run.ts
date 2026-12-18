import { app, nightsWatch, runContext } from "./crew.js";

const out = await app.runWorkflow(nightsWatch, "Hold the Wall until dawn.", runContext);
console.log("=== NIGHT'S WATCH (Omega) run complete ===");
console.log(JSON.stringify(out, null, 2).slice(0, 3000));
