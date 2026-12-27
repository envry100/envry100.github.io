// 저장소 연결: 구글 시트(앱스 스크립트)와 화면을 이어 줘요. SERVER가 비어 있으면 말씀 보기만 됩니다.
const SERVER = 'https://script.google.com/macros/s/AKfycbwnRs5qd7-LgB9BPrcelayuxIBzuaPBkfdMLcvxSj-AqC5oH45W3mA3MYa0HIJxJG6WzQ/exec';
{
  const S = { weeks: {}, members: {}, prayers: {} }, subs = [];
  let loaded = false, writes = 0, busy = 0, first;
  const firstLoad = new Promise(r => first = r);
  const call = async body => {
    const r = await fetch(SERVER, { method: 'POST', body: JSON.stringify(body) });
    const j = await r.json(); if (!j.ok) throw { code: 'unavailable', message: j.error }; return j;
  };
  const snap = c => ({ docs: Object.keys(S[c]).map(id => ({ id, data: () => S[c][id] })), metadata: { fromCache: false } });
  const fire = c => subs.filter(s => s.c === c).forEach(s => s.cb(snap(c)));
  const load = async () => {
    const n = writes, j = await call({ op: 'load' });
    if (busy || n !== writes) return;
    for (const c in S) { const v = j.data[c] || {}; if (!loaded || JSON.stringify(v) !== JSON.stringify(S[c])) { S[c] = v; if (loaded) fire(c); } }
    if (!loaded) { loaded = true; first(); }
  };
  const save = async (path, data) => {
    const [c, id] = path.split('/'); writes++; busy++;
    try { await call({ op: data ? 'set' : 'delete', path, data }); if (data) S[c][id] = data; else delete S[c][id]; }
    finally { busy--; writes++; }
    fire(c);
  };
  const doc = p => ({ id: p.split('/')[1], set: d => save(p, d), delete: () => save(p, null) });
  const db = { doc, collection: c => ({
    doc: id => doc(c + '/' + (id || 'm' + Date.now().toString(36))),
    onSnapshot: cb => { subs.push({ c, cb }); setTimeout(() => cb(snap(c))); }
  }) };
  window.claude = { use: async k => { if (!SERVER) return null; await firstLoad; return k === 'db' ? db : { can: async () => true, canEdit: async () => true }; } };
  if (SERVER) { const go = () => load().catch(() => {}); go(); setInterval(() => { if (!document.hidden) go(); }, 20000); addEventListener('visibilitychange', () => { if (!document.hidden) go(); }); }
}
