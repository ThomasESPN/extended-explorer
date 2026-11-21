const UPSTREAM = 'https://explorer.arc.extended.exchange/api/positions/';
const MAX_IDS = 100;
const cache = new Map();

async function ownerOf(id) {
  if (cache.has(id)) return cache.get(id);
  const r = await fetch(UPSTREAM + id, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error('upstream ' + r.status);
  const p = (await r.json()).position;
  const owner = p ? p.owner_address || p.owner_public_key || null : null;
  cache.set(id, owner);
  return owner;
}

export async function handleOwners(url, res) {
  const ids = [...new Set((new URL(url, 'http://x').searchParams.get('ids') || '')
    .split(',').filter(s => /^\d{1,12}$/.test(s)))].slice(0, MAX_IDS);
  const out = {};
  await Promise.all(ids.map(async id => {
    try { out[id] = await ownerOf(id); } catch {}
  }));
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(out));
}
