// Lets the test run stop the server cleanly, so its coverage is saved.
require("fs").writeFileSync(process.env.NW_PID_FILE, String(process.pid));
process.on("SIGTERM", () => process.exit(0));
