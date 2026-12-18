// Pooled API-key ring: both NVIDIA keys treated as one pool. Each key is paced
// by a token bucket (perKeyPerMin) so we stay UNDER its limit instead of tripping
// it; a 429 benches that key for 60s and the other carries on. Reads every env var
// named OMEGA_MODEL_API_KEY and OMEGA_MODEL_API_KEY_<n>.
export interface KeySlot { name: string; key: string; nextFreeAt: number; coolDownUntil: number; }

export class KeyRing {
  private slots: KeySlot[];
  private minIntervalMs: number;
  constructor(perKeyPerMin = 40) {
    const names = Object.keys(process.env)
      .filter(k => k === 'OMEGA_MODEL_API_KEY' || /^OMEGA_MODEL_API_KEY_[0-9]+$/.test(k))
      .sort((a, b) => a.localeCompare(b));
    this.slots = names
      .map(k => ({ name: k === 'OMEGA_MODEL_API_KEY' ? 'keyA' : 'key' + k.slice('OMEGA_MODEL_API_KEY'.length), key: String(process.env[k] || ''), nextFreeAt: 0, coolDownUntil: 0 }))
      .filter(s => s.key.length > 10);
    if (this.slots.length === 0) throw new Error('no NIM keys in env');
    this.minIntervalMs = Math.ceil(60000 / perKeyPerMin);
  }
  size() { return this.slots.length; }
  names() { return this.slots.map(s => s.name); }
  async acquire(): Promise<KeySlot> {
    for (;;) {
      const now = Date.now();
      const live = this.slots.filter(s => s.coolDownUntil <= now);
      const pool = live.length ? live : this.slots;
      pool.sort((a, b) => a.nextFreeAt - b.nextFreeAt);
      const s = pool[0];
      const wait = Math.max(s.nextFreeAt - now, s.coolDownUntil - now, 0);
      if (wait > 0) { await new Promise(r => setTimeout(r, Math.min(wait, 2000))); continue; }
      s.nextFreeAt = Date.now() + this.minIntervalMs;
      return s;
    }
  }
  markRateLimited(s: KeySlot) { s.coolDownUntil = Date.now() + 60000; }
}
