import { Job, Step } from './types.js';
import { JournalStore } from './journal.js';

export class Runner {
  private journalStore: JournalStore;

  constructor(runDir: string) {
    this.journalStore = new JournalStore(runDir);
  }

  async run(job: Job): Promise<void> {
    await this.journalStore.ensureDir();

    const journal = await this.journalStore.readJournal();
    const completedSteps = new Set(this.journalStore.getCompletedStepNames(journal));

    for (const step of job.steps) {
      if (completedSteps.has(step.name)) {
        console.log(`[${job.name}] Skipping completed step: ${step.name}`);
        continue;
      }

      console.log(`[${job.name}] Running step: ${step.name}`);
      await step.fn();

      const entry = { stepName: step.name, timestamp: Date.now() };
      await this.journalStore.appendEntry(entry);
      completedSteps.add(step.name);

      await this.journalStore.writeState({ completedSteps: Array.from(completedSteps) });
      console.log(`[${job.name}] Completed step: ${step.name}`);
    }

    console.log(`[${job.name}] Job completed successfully`);
  }
}