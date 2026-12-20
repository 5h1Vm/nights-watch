// Singleton lock: refuse a second run over the same state (a killed run's stale lock
// is reclaimed once its pid is gone). Protects the resume state.
import { openSync, writeSync, closeSync, readFileSync, unlinkSync } from "node:fs";

export function acquireLock(lockPath: string, selfMarker: string): void {
  const take = () => { const fd = openSync(lockPath, "wx"); writeSync(fd, String(process.pid)); closeSync(fd); };
  const holderAlive = (pid: number): boolean => {
    if (!(pid > 0)) return false;
    try { process.kill(pid, 0); } catch { return false; }
    // pid is alive, but the OS may have reused it for an unrelated process: confirm it is ours.
    try { return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(selfMarker); } catch { return false; }
  };
  try { take(); } catch {
    let pid = 0;
    try { pid = Number(readFileSync(lockPath, "utf8").trim()); } catch {}
    if (holderAlive(pid)) { console.error(`${selfMarker}: another instance (pid ${pid}) holds ${lockPath}; refusing to run.`); process.exit(1); }
    try { unlinkSync(lockPath); } catch {}
    take();
  }
  const release = () => { try { unlinkSync(lockPath); } catch {} };
  process.on("exit", release);
  process.on("SIGINT", () => { release(); process.exit(130); });
  process.on("SIGTERM", () => { release(); process.exit(143); });
}
