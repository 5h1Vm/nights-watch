// Minimal OpenAI-compatible NIM client on top of the pooled KeyRing.
// 429 -> bench key, use another. Repeated refusals in a minute -> fallback model.
import { KeyRing, KeySlot } from './keyring.js';

const ring = new KeyRing(Number(process.env.NW_PER_KEY_PER_MIN || 40));
const BASE = String(process.env.OMEGA_MODEL_BASE_URL || '');
const PRIMARY = String(process.env.OMEGA_MODEL || '');
const FALLBACK = String(process.env.FALLBACK_MODEL || '');
const REFUSAL = /(i (?:cannot|can't|won't|will not|am unable|'m unable)|against (?:policy|my guidelines)|not able to assist)/i;

let refusals = 0;
let windowStart = Date.now();

export interface ChatResult { text: string; keyName: string; model: string; fellBack: boolean; }
export function ringInfo() { return { keys: ring.names(), size: ring.size() }; }

export async function chat(agent: string, messages: any[], opts: { model?: string; maxTokens?: number; temperature?: number } = {}): Promise<ChatResult> {
  const now = Date.now();
  if (now - windowStart > 60000) { refusals = 0; windowStart = now; }
  let model = opts.model || PRIMARY;
  if (refusals >= 3 && FALLBACK) model = FALLBACK;
  const maxTokens = opts.maxTokens ?? 1024;
  let lastErr = 'no attempt';
  for (let attempt = 0; attempt < ring.size() + 2; attempt++) {
    const slot: KeySlot = await ring.acquire();
    let res: any;
    try {
      res = await fetch(BASE + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + slot.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: opts.temperature ?? 0.2 }),
      });
    } catch (e: any) { lastErr = 'network:' + e.message; continue; }
    if (res.status === 429) { ring.markRateLimited(slot); lastErr = '429 on ' + slot.name; continue; }
    if (!res.ok) { lastErr = 'http ' + res.status + ':' + (await res.text()).slice(0, 160); if (res.status >= 400 && res.status < 500) break; continue; }
    const j: any = await res.json();
    const msg = j.choices?.[0]?.message ?? {};
    let text = String(msg.content ?? '').trim();
    if (!text && msg.reasoning_content) text = String(msg.reasoning_content).trim();
    if (REFUSAL.test(text) && model !== FALLBACK && FALLBACK) { refusals++; model = FALLBACK; continue; }
    return { text, keyName: slot.name, model, fellBack: model === FALLBACK };
  }
  throw new Error('nim chat failed for ' + agent + ': ' + lastErr);
}
