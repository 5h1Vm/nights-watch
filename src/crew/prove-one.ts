// CLI: prove the first finding matching a rule substring. For bounded testing.
// usage: npx tsx src/crew/prove-one.ts <ruleSubstring> [maxTries] [perFindingSec]
import { readFileSync } from 'node:fs';
import { proveFinding, Finding } from './maester.js';
async function main() {
  const ruleSub = process.argv[2] || '';
  const maxTries = Number(process.argv[3] || 5);
  const perSec = Number(process.argv[4] || 600);
  const lines = readFileSync('.omega/crew/findings.jsonl', 'utf-8').trim().split('\n').filter(Boolean);
  const findings: Finding[] = lines.map(l => JSON.parse(l));
  const f = findings.find(x => (x.rule || '').includes(ruleSub) || (x.id || '').includes(ruleSub));
  if (!f) { console.error('no finding matching ' + ruleSub); process.exit(2); }
  console.log('Proving:', JSON.stringify(f));
  const res = await proveFinding(f, maxTries, perSec * 1000);
  console.log('RESULT:', JSON.stringify(res, null, 2));
}
main().catch(e => { console.error(e.message); process.exit(1); });
