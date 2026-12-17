import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { JournalEntry } from './types.js';

export class JournalStore {
  private runDir: string;
  private journalPath: string;
  private statePath: string;

  constructor(runDir: string) {
    this.runDir = runDir;
    this.journalPath = join(runDir, 'journal.jsonl');
    this.statePath = join(runDir, 'state.json');
  }

  async ensureDir(): Promise<void> {
    await fs.mkdir(this.runDir, { recursive: true });
  }

  async readJournal(): Promise<JournalEntry[]> {
    try {
      const content = await fs.readFile(this.journalPath, 'utf-8');
      if (!content.trim()) return [];
      return content.trim().split('\n').map(line => JSON.parse(line));
    } catch (err: unknown) {
      if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
        return [];
      }
      throw err;
    }
  }

  async appendEntry(entry: JournalEntry): Promise<void> {
    const line = JSON.stringify(entry) + '\n';
    const fd = await fs.open(this.journalPath, 'a');
    try {
      await fd.write(line);
      await fd.sync();
    } finally {
      await fd.close();
    }
  }

  async writeState(state: { completedSteps: string[] }): Promise<void> {
    const tempPath = this.statePath + '.tmp';
    const fd = await fs.open(tempPath, 'w');
    try {
      await fd.write(JSON.stringify(state, null, 2));
      await fd.sync();
    } finally {
      await fd.close();
    }
    await fs.rename(tempPath, this.statePath);
  }

  async readState(): Promise<{ completedSteps: string[] } | null> {
    try {
      const content = await fs.readFile(this.statePath, 'utf-8');
      return JSON.parse(content);
    } catch (err: unknown) {
      if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  getCompletedStepNames(entries: JournalEntry[]): string[] {
    return entries.map(e => e.stepName);
  }
}