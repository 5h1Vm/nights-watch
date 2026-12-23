// Lets the test run stop the server cleanly, so its coverage is saved.
require("fs").writeFileSync("/tmp/server.pid", String(process.pid));
process.on("SIGTERM", () => process.exit(0));
