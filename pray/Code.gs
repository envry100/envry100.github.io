/**
 * @OnlyCurrentDoc
 * 여선교회 말씀기도 공지: 사이트에서 적은 내용을 이 구글 시트에 저장합니다.
 * '저장' 탭에는 지금 내용이, '이전 기록' 탭에는 고치기 전 내용이 남습니다.
 */
function doGet() {
  return ContentService.createTextOutput('연결되었습니다.');
}

function doPost(e) {
  var out;
  try { out = handle_(JSON.parse(e.postData.contents)); }
  catch (err) { out = { ok: false, error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

// 저장할 수 있는 칸과 글자 수
var FIELDS = {
  weeks: { head: 300, open: 1500, close: 3000 },
  members: { name: 30, role: 30 },
  prayers: { member: 40, name: 30, role: 30, text: 3000, close: 3000 }
};

function clean_(kind, d) {
  var out = {}, f = FIELDS[kind];
  for (var k in f) if (typeof d[k] === 'string') out[k] = d[k].slice(0, f[k]);
  if (kind === 'members') { out.order = Number(d.order) || 0; if (!out.name) throw new Error('이름이 비었어요.'); }
  if (kind === 'weeks' && d.days) {
    out.days = {};
    for (var day in d.days) if (/^2027-\d\d-\d\d$/.test(day)) out.days[day] = String(d.days[day]).slice(0, 200);
  }
  return out;
}

function handle_(q) {
  if (q.op === 'load') return { ok: true, data: read_() };
  var p = String(q.path), kind = p.split('/')[0];
  if (!/^((weeks|prayers)\/202[67]-\d\d-\d\d|members\/m[a-z0-9]{1,20})$/.test(p)) throw new Error('잘못된 위치예요.');
  if (q.op !== 'set' && q.op !== 'delete') throw new Error('알 수 없는 요청이에요.');
  var text = q.op === 'set' ? JSON.stringify(clean_(kind, q.data || {})) : '';
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var st = sheet_('저장'), n = st.getLastRow(), row = 0, count = 0;
    var rows = n > 1 ? st.getRange(2, 1, n - 1, 2).getValues() : [];
    rows.forEach(function (r, i) {
      if (String(r[0]) === p) row = i + 2;
      if (String(r[0]).indexOf('members/') === 0) count++;
    });
    if (!row && kind === 'members' && q.op === 'set' && count >= 60) throw new Error('회원이 너무 많아요.');
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    if (row && rows[row - 2][1] !== text) {
      var log = sheet_('이전 기록'), m = log.getLastRow();
      if (m > 5000) { log.deleteRows(2, 1000); m -= 1000; }
      if (m >= log.getMaxRows()) log.insertRowsAfter(m, 200);
      log.getRange(m + 1, 1, 1, 3).setNumberFormat('@').setValues([[p, rows[row - 2][1], now]]);
    }
    if (q.op === 'delete') { if (row) st.deleteRow(row); }
    else {
      if (!row && n >= st.getMaxRows()) st.insertRowsAfter(n, 50);
      st.getRange(row || n + 1, 1, 1, 3).setNumberFormat('@').setValues([[p, text, now]]);
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return { ok: true };
}

function read_() {
  var out = { weeks: {}, members: {}, prayers: {} }, st = sheet_('저장'), n = st.getLastRow();
  if (n < 2) return out;
  st.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) {
    var p = String(r[0]).split('/');
    if (!out[p[0]] || !p[1]) return;
    try { out[p[0]][p[1]] = JSON.parse(r[1]); } catch (x) {}
  });
  return out;
}
