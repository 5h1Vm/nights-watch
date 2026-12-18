import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Runner } from "./runner.js";
import { JournalStore } from "./journal.js";

const tmp = () => mkdtempSync(join(tmpdir(), "nw-"));

describe("JournalStore", () => {
  it("returns empty/null when nothing has been written", async () => {
    const d = tmp();
    const j = new JournalStore(d);
    await j.ensureDir();
    expect(await j.readJournal()).toEqual([]);
    expect(await j.readState()).toBeNull();
    rmSync(d, { recursive: true, force: true });
  });

  it("appends/reads journal entries and roundtrips atomic state", async () => {
    const d = tmp();
    const j = new JournalStore(d);
    await j.ensureDir();
    await j.appendEntry({ stepName: "a", timestamp: 1 });
    await j.appendEntry({ stepName: "b", timestamp: 2 });
    const entries = await j.readJournal();
    expect(entries.map((e) => e.stepName)).toEqual(["a", "b"]);
    expect(j.getCompletedStepNames(entries)).toEqual(["a", "b"]);
    await j.writeState({ completedSteps: ["a", "b"] });
    expect(await j.readState()).toEqual({ completedSteps: ["a", "b"] });
    rmSync(d, { recursive: true, force: true });
  });
});

describe("Runner (durable resume)", () => {
  it("runs every step once and journals them", async () => {
    const d = tmp();
    const ran: string[] = [];
    await new Runner(d).run({
      name: "j",
      steps: [
        { name: "s1", fn: async () => { ran.push("s1"); } },
        { name: "s2", fn: async () => { ran.push("s2"); } },
      ],
    });
    expect(ran).toEqual(["s1", "s2"]);
    expect(await new JournalStore(d).readState()).toEqual({ completedSteps: ["s1", "s2"] });
    rmSync(d, { recursive: true, force: true });
  });

  it("skips journaled steps on resume (does NOT repeat finished work)", async () => {
    const d = tmp();
    const ran: string[] = [];
    await expect(
      new Runner(d).run({
        name: "j",
        steps: [
          { name: "s1", fn: async () => { ran.push("s1"); } },
          { name: "s2", fn: async () => { throw new Error("boom"); } },
        ],
      }),
    ).rejects.toThrow("boom");
    expect(ran).toEqual(["s1"]);

    ran.length = 0;
    await new Runner(d).run({
      name: "j",
      steps: [
        { name: "s1", fn: async () => { throw new Error("s1 should have been skipped"); } },
        { name: "s2", fn: async () => { ran.push("s2"); } },
        { name: "s3", fn: async () => { ran.push("s3"); } },
      ],
    });
    expect(ran).toEqual(["s2", "s3"]);
    rmSync(d, { recursive: true, force: true });
  });
});
