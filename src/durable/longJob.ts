import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { Job, Step } from './types.js';
import { Runner } from './runner.js';

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createSteps(runDir: string): Step[] {
  const markerPath = join(runDir, 'markers.log');

  async function appendMarker(name: string): Promise<void> {
    await fs.appendFile(markerPath, name + '\n');
  }

  const steps: Step[] = [];
  for (let i = 1; i <= 6; i++) {
    const name = `s${i}`;
    steps.push({
      name,
      fn: async () => {
        await sleep(2000);
        await appendMarker(name);
      }
    });
  }
  return steps;
}

export function createLongJob(runDir: string): Job {
  return {
    name: 'longJob',
    steps: createSteps(runDir)
  };
}

async function main(): Promise<void> {
  const runDir = process.env.RUN_DIR ?? './.runs/demo';
  const job = createLongJob(runDir);
  const runner = new Runner(runDir);
  await runner.run(job);
}

main().catch(err => {
  console.error('Job failed:', err);
  process.exit(1);
});