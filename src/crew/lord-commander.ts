import { promises as fs } from 'node:fs';
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { Job } from '../durable/types.js';
import { Runner } from '../durable/runner.js';

const CREW = '.omega/crew';
const EVID = join(CREW, 'evidence');
const FIXES = join(CREW, 'fixes');
const TARGET = process.env.NW_TARGET ?? 'targets/nodegoat';
const SLUG = 'contributions-eval';
const POC_CMD = 'node /poc/eval-injection.js /work';
const HANDLER = join(TARGET, 'app/routes/contributions.js');

function run(cmd: string, args: string[], opts: Record<string, unknown> = {}): { code: number; out: string } {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    return { code: 0, out: out ?? '' };
  } catch (e: any) {
    return { code: e.status ?? 1, out: ((e.stdout ?? '') + (e.stderr ?? '')) };
  }
}

async function main(): Promise<void> {
  await fs.mkdir(EVID, { recursive: true });
  await fs.mkdir(FIXES, { recursive: true });
  const runDir = process.env.RUN_DIR ?? '.runs/crew';

  const job: Job = {
    name: 'nights-watch-crew',
    steps: [
      { name: 'ranger', fn: async () => {
        const r = run('bash', ['src/crew/ranger.sh']);
        if (r.code !== 0) throw new Error('ranger failed: ' + r.out);
        console.log('  ranger: ' + r.out.trim());
      }},
      { name: 'maester-before', fn: async () => {
        const r = run('bash', ['src/sandbox/sandbox.sh', TARGET, POC_CMD], { env: { ...process.env, NW_POC_DIR: 'src/crew/poc' } });
        const evPath = r.out.trim().split('\n').pop() as string;
        copyFileSync(evPath, join(EVID, SLUG + '.before.json'));
        const ev = JSON.parse(readFileSync(join(EVID, SLUG + '.before.json'), 'utf-8'));
        if (!ev.pocReproduced) throw new Error('maester-before: PoC did not reproduce; finding would be gate-only');
        console.log('  maester-before: vuln reproduced in network-cut sandbox');
      }},
      { name: 'blacksmith', fn: async () => {
        const src = readFileSync(HANDLER, 'utf-8');
        if (!/eval\(req\.body/.test(src)) { console.log('  blacksmith: no eval sink; already safe, skipping Tirion'); return; }
        const prompt = 'In the file app/routes/contributions.js, and ONLY that file, replace each eval(req.body.X) call (preTax, afterTax, roth) with parseInt(req.body.X, 10). Change nothing else, create no files, and run no shell or git commands.';
        run('tirion', ['--prompt', prompt], { cwd: join(process.cwd(), TARGET), timeout: 180000, env: { ...process.env, TIRION_BUILD_PROVIDER_PROFILE: 'openai_compatible', TIRION_BUILD_BASE_MODEL: 'nvidia/nemotron-3-ultra-550b-a55b' } });
        const after = readFileSync(HANDLER, 'utf-8');
        if (/eval\(req\.body/.test(after)) throw new Error('blacksmith: eval sink still present after Tirion');
        const diff = run('git', ['-C', TARGET, '--no-pager', 'diff', '--', 'app/routes/contributions.js']);
        writeFileSync(join(FIXES, SLUG + '.diff'), diff.out);
        console.log('  blacksmith (Tirion): fix applied');
      }},
      { name: 'maester-after', fn: async () => {
        const r = run('bash', ['src/sandbox/sandbox.sh', TARGET, POC_CMD], { env: { ...process.env, NW_POC_DIR: 'src/crew/poc' } });
        const evPath = r.out.trim().split('\n').pop() as string;
        copyFileSync(evPath, join(EVID, SLUG + '.after.json'));
        const ev = JSON.parse(readFileSync(join(EVID, SLUG + '.after.json'), 'utf-8'));
        if (ev.pocReproduced) throw new Error('maester-after: PoC STILL reproduces — fix failed');
        const gate = run('bash', ['src/crew/rescan-gate.sh', 'javascript:S1523']);
        if (gate.code !== 0) throw new Error('maester-after: static gate not green: ' + gate.out);
        console.log('  maester-after: vuln dead + ' + gate.out.trim());
      }},
      { name: 'raven', fn: async () => {
        const r = run('bash', ['src/crew/raven.sh']);
        if (r.code !== 0) throw new Error('raven failed: ' + r.out);
        console.log('  raven: ' + r.out.trim());
      }},
    ],
  };

  const runner = new Runner(runDir);
  await runner.run(job);
}

main().catch(err => { console.error('crew failed:', err.message); process.exit(1); });
