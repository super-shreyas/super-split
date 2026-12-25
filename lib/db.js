/* Storage adapters. Redis over REST (Upstash, via Vercel Marketplace) in production; in-memory for tests. */
function memoryStore() {
  const kv = new Map(), exp = new Map(), hs = new Map(), ss = new Map();
  const live = (k) => { const e = exp.get(k); if (e && e < Date.now()) { kv.delete(k); exp.delete(k); return false; } return true; };
  return {
    async get(k) { return live(k) && kv.has(k) ? kv.get(k) : null; },
    async set(k, v, o) { kv.set(k, v); if (o && o.ex) exp.set(k, Date.now() + o.ex * 1000); else exp.delete(k); },
    async setnx(k, v, o) { if (live(k) && kv.has(k)) return false; kv.set(k, v); if (o && o.px) exp.set(k, Date.now() + o.px); return true; },
    async del(k) { kv.delete(k); exp.delete(k); },
    async incr(k, ttl) { const n = (live(k) && kv.has(k) ? Number(kv.get(k)) : 0) + 1; kv.set(k, String(n)); if (n === 1 && ttl) exp.set(k, Date.now() + ttl * 1000); return n; },
    async hset(k, f, v) { if (!hs.has(k)) hs.set(k, new Map()); hs.get(k).set(f, v); },
    async hgetall(k) { const m = hs.get(k); const o = {}; if (m) m.forEach((v, f) => { o[f] = v; }); return o; },
    async sadd(k, m) { if (!ss.has(k)) ss.set(k, new Set()); ss.get(k).add(m); },
    async srem(k, m) { if (ss.has(k)) ss.get(k).delete(m); },
    async smembers(k) { return ss.has(k) ? [...ss.get(k)] : []; },
    async mget(keys) { const out = []; for (const k of keys) out.push(await this.get(k)); return out; }
  };
}

function redisStore(url, token) {
  async function cmd(args) {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const j = await r.json();
    if (j.error) throw new Error('redis: ' + j.error);
    return j.result;
  }
  return {
    get: (k) => cmd(['GET', k]),
    set: (k, v, o) => cmd(o && o.ex ? ['SET', k, v, 'EX', o.ex] : ['SET', k, v]),
    setnx: async (k, v, o) => (await cmd(o && o.px ? ['SET', k, v, 'NX', 'PX', o.px] : ['SET', k, v, 'NX'])) === 'OK',
    del: (k) => cmd(['DEL', k]),
    incr: async (k, ttl) => { const n = await cmd(['INCR', k]); if (n === 1 && ttl) await cmd(['EXPIRE', k, ttl]); return n; },
    hset: (k, f, v) => cmd(['HSET', k, f, v]),
    hgetall: async (k) => { const a = await cmd(['HGETALL', k]); const o = {}; for (let i = 0; i < (a || []).length; i += 2) o[a[i]] = a[i + 1]; return o; },
    sadd: (k, m) => cmd(['SADD', k, m]),
    srem: (k, m) => cmd(['SREM', k, m]),
    smembers: (k) => cmd(['SMEMBERS', k]),
    mget: async (keys) => (keys.length ? cmd(['MGET'].concat(keys)) : [])
  };
}

let cached;
function getStore() {
  if (cached) return cached;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw Object.assign(new Error('Database not configured'), { status: 503 });
  cached = redisStore(url, token);
  return cached;
}
module.exports = { memoryStore, redisStore, getStore };
