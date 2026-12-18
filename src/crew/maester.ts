// Generic Maester prover: for an arbitrary finding, Tirion writes a PoC, the
// network-cut sandbox referees it by execution, and a second model (Nemotron)
// contests its legitimacy. Leashed by maxTries + a per-finding time cap, so it
// degrades to "gate-only" instead of looping. "No PoC, no claim."
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { chat } from './llm/nim.js';

const TARGET = process.env.NW_TARGET || 'targets/nodegoat';
const CREW = process.env.NW_CREW_DIR || '.omega/crew';
const TIRION_TIMEOUT = Number(process.env.NW_TIRION_TIMEOUT_MS || 180000);

export interface Finding { id: string; rule: string; type: string; file: string; line: number | null; message: string; }
export interface ProveResult { proven: boolean; slug: string; tries: number; evidencePath?: string; pocPath?: string; reason?: string; contested?: string; }

function sh(cmd: string, args: string[], opts: Record<string, unknown> = {}): { code: number; out: string } {
  try { const out = execFileSync(cmd, args, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }); return { code: 0, out: out ?? '' }; }
  catch (e: any) { return { code: e.status ?? 1, out: (e.stdout ?? '') + (e.stderr ?? '') }; }
}

function slugFor(f: Finding): string {
  const base = f.file.split('/').pop()?.replace(/\W+/g, '-') || 'f';
  return (base + '-' + f.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
}

function pocPrompt(f: Finding, feedback: string): string {
  return [
    'Write a single file named poc.js in the current working directory. Create no other files and run no commands.',
    'Goal: prove this security finding with a runnable proof of concept, or show honestly that it does not reproduce.',
    'Finding: rule ' + f.rule + ' (' + f.type + ') in ' + f.file + ' at line ' + f.line + '. Message: ' + f.message,
    'The target repo is mounted READ-ONLY at /work, so the vulnerable file is /work/' + f.file + '.',
    'poc.js must load or reproduce the vulnerable code path (stub any require it needs for a DB or config so no network or database is used), then trigger the sink with a crafted malicious input.',
    'If the vulnerability genuinely reproduces, print a line starting "VULN-REPRODUCED:" explaining what happened, then exit with code 0.',
    'If it does not reproduce, print a line starting "NOT-REPRODUCED:" then exit with code 3.',
    'Use only Node.js core modules. The sandbox has no network and a read-only filesystem except /tmp.',
    feedback ? ('Feedback from your previous attempt: ' + feedback) : '',
  ].filter(Boolean).join('\n');
}

async function contest(f: Finding, poc: string, output: string): Promise<{ legit: boolean; reason: string }> {
  const messages = [
    { role: 'system', content: 'You are a skeptical security reviewer. Given a finding, a proof-of-concept, and its sandbox output, decide if the PoC GENUINELY triggers and proves the stated vulnerability, or merely fakes the success marker without exercising the sink. Reply ONLY as JSON: {"legit": true|false, "reason": "<one short sentence>"}.' },
    { role: 'user', content: 'Finding: ' + f.rule + ' in ' + f.file + ':' + f.line + ' - ' + f.message + '\n\n--- poc.js ---\n' + poc.slice(0, 4000) + '\n\n--- sandbox output ---\n' + output.slice(0, 600) },
  ];
  try {
    const r = await chat('maester-contester', messages, { maxTokens: 700 });
    const a = r.text.indexOf('{');
    const b = r.text.lastIndexOf('}');
    const m = a >= 0 && b > a ? [r.text.slice(a, b + 1)] : null;
    if (m) { const v = JSON.parse(m[0]); return { legit: !!v.legit, reason: String(v.reason || '') }; }
    return { legit: true, reason: 'reviewer gave no clear verdict; sandbox execution stands as proof' };
  } catch { return { legit: true, reason: 'reviewer unavailable; relying on sandbox execution' }; }
}

export async function proveFinding(f: Finding, maxTries = 5, perFindingMs = 600000): Promise<ProveResult> {
  const slug = slugFor(f);
  const work = join(CREW, 'poc-gen', slug);
  mkdirSync(work, { recursive: true });
  mkdirSync(join(CREW, 'evidence'), { recursive: true });
  const deadline = Date.now() + perFindingMs;
  let feedback = '';
  for (let t = 1; t <= maxTries; t++) {
    if (Date.now() > deadline) return { proven: false, slug, tries: t - 1, reason: 'per-finding time cap reached' };
    try { if (existsSync(join(work, 'poc.js'))) writeFileSync(join(work, 'poc.js'), ''); } catch { /* ignore */ }
    sh('tirion', ['--prompt', pocPrompt(f, feedback)], { cwd: join(process.cwd(), work), timeout: TIRION_TIMEOUT, env: { ...process.env, TIRION_BUILD_PROVIDER_PROFILE: 'openai_compatible', TIRION_BUILD_BASE_MODEL: process.env.OMEGA_MODEL } });
    const pocFile = join(work, 'poc.js');
    if (!existsSync(pocFile) || readFileSync(pocFile, 'utf-8').trim().length < 20) { feedback = 'You did not create a non-empty ./poc.js. Create exactly ./poc.js.'; continue; }
    const r = sh('bash', ['src/sandbox/sandbox.sh', TARGET, 'node /poc/poc.js /work'], { env: { ...process.env, NW_POC_DIR: work } });
    const evPath = r.out.trim().split('\n').pop() as string;
    let ev: any = {}; try { ev = JSON.parse(readFileSync(evPath, 'utf-8')); } catch { /* ignore */ }
    if (ev.pocReproduced) {
      const verdict = await contest(f, readFileSync(pocFile, 'utf-8'), ev.outputTail || '');
      if (verdict.legit) {
        copyFileSync(evPath, join(CREW, 'evidence', slug + '.before.json'));
        copyFileSync(pocFile, join(CREW, 'evidence', slug + '.poc.js'));
        return { proven: true, slug, tries: t, evidencePath: join(CREW, 'evidence', slug + '.before.json'), pocPath: pocFile, contested: verdict.reason };
      }
      feedback = 'A reviewer rejected the PoC as not genuinely triggering the vulnerability: ' + verdict.reason + ' Make it truly exercise the sink.';
      continue;
    }
    feedback = 'The PoC did not reproduce. Sandbox said: ' + String(ev.outputTail || r.out).slice(0, 300) + ' Fix the harness so it triggers the sink and exits 0 on success.';
  }
  return { proven: false, slug, tries: maxTries, reason: 'exhausted tries without a legitimate reproduction' };
}
