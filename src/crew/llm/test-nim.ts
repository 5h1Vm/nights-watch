import { chat, ringInfo } from './nim.js';
async function main() {
  console.log('ring:', JSON.stringify(ringInfo()));
  const seq = ['maester', 'ranger', 'maester', 'raven', 'maester', 'lord-commander'];
  const used: Record<string, number> = {};
  for (const a of seq) {
    const r = await chat(a, [{ role: 'user', content: 'Reply with exactly: OK' }], { maxTokens: 16 });
    used[r.keyName] = (used[r.keyName] || 0) + 1;
    console.log(a.padEnd(14), '-> key=' + r.keyName, '| model=' + r.model.split('/').pop(), '| reply="' + r.text.slice(0, 24).replace(/\n/g, ' ') + '"');
  }
  console.log('key usage across calls:', JSON.stringify(used));
}
main().catch(e => { console.error(e.message); process.exit(1); });
