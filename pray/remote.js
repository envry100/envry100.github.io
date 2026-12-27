// 저장소 연결: 구글 시트(앱스 스크립트)와 화면을 이어 줘요. SERVER가 비어 있으면 말씀 보기만 됩니다.
const SERVER = '';
{
  const KEY = 'pray2027_code';
  let code = ''; try { code = localStorage.getItem(KEY) || ''; } catch {}
  const S = { weeks: {}, members: {}, prayers: {} }, subs = [];
  let auth = false, loaded = false, writes = 0, busy = 0, first;
  const firstLoad = new Promise(r => first = r);
  const call = async (body) => {
    const r = await fetch(SERVER, { method: 'POST', body: JSON.stringify(body) });
    const j = await r.json(); if (!j.ok) throw { code: 'unavailable', message: j.error }; return j;
  };
  const snap = c => ({ docs: Object.keys(S[c]).map(id => ({ id, data: () => S[c][id] })), metadata: { fromCache: false } });
  const fire = c => subs.filter(s => s.c === c).forEach(s => s.cb(snap(c)));
  const load = async () => {
    const n = writes; const j = await call({ op: 'load', code });
    if (busy || n !== writes) return;
    if (loaded && auth && !j.auth) return location.reload();
    auth = j.auth;
    for (const c in S) { const v = j.data[c] || {}; if (!loaded || JSON.stringify(v) !== JSON.stringify(S[c])) { S[c] = v; if (loaded) fire(c); } }
    if (!loaded) { loaded = true; first(); }
  };
  const save = async (path, data) => {
    const [c, id] = path.split('/'); writes++; busy++;
    try {
      const j = await call({ op: data ? 'set' : 'delete', code, path, data });
      if (!j.auth) throw { code: 'invalid_argument' };
      if (data) S[c][id] = data; else delete S[c][id];
    } finally { busy--; writes++; }
    fire(c);
  };
  const doc = p => ({ id: p.split('/')[1], set: d => save(p, d), delete: () => save(p, null) });
  const db = { doc, collection: c => ({
    doc: id => doc(c + '/' + (id || 'm' + Date.now().toString(36))),
    onSnapshot: cb => { subs.push({ c, cb }); setTimeout(() => cb(snap(c))); }
  }) };
  window.claude = { use: async k => { if (!SERVER) return null; await firstLoad; return k === 'db' ? db : { can: async () => auth, canEdit: async () => auth }; } };
  window.team = { on: !!SERVER, enter: async v => { const j = await call({ op: 'load', code: v }); if (j.locked) return 'locked'; if (!j.auth) return 'no'; try { localStorage.setItem(KEY, v); } catch {} location.reload(); return 'yes'; } };
  if (SERVER) { const go = () => load().catch(() => {}); go(); setInterval(() => { if (!document.hidden) go(); }, 20000); addEventListener('visibilitychange', () => { if (!document.hidden) go(); }); }
}
