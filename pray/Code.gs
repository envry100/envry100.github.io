/**
 * 여선교회 말씀기도 공지 - 저장용 구글 앱스 스크립트
 * 이 스크립트가 붙어 있는 구글 시트에 고친 문구, 회원 명단, 기도제목을 저장합니다.
 * 팀 비밀번호는 시트의 '설정' 탭 B1 칸에 있고, 거기서 바꾸면 바로 적용됩니다.
 */

// 처음 한 번만 쓰는 회원 명단: [이름, 직분]. 공개 저장소에는 이름을 올리지 않습니다.
var MEMBERS = [];

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

/** 처음 한 번 실행: 비밀번호와 회원 명단을 준비합니다. */
function setup() {
  var conf = sheet_('설정');
  conf.getRange('B1:B1').setNumberFormat('@');
  if (!conf.getRange('B1').getDisplayValue()) {
    conf.getRange('A1:C1').setValues([['팀 비밀번호', String(100000 + Math.floor(Math.random() * 900000)), '이 숫자를 바꾸면 바로 적용돼요']]);
  }
  var st = sheet_('저장');
  if (st.getLastRow() === 0) {
    st.getRange('A:C').setNumberFormat('@');
    var rows = [['위치', '내용', '저장한 때']];
    MEMBERS.forEach(function (m, i) {
      rows.push(['members/m' + ('0' + (i + 1)).slice(-2), JSON.stringify({ name: m[0], role: m[1], order: i + 1 }), new Date().toISOString()]);
    });
    st.getRange(1, 1, rows.length, 3).setValues(rows);
  }
}

function doGet() {
  return ContentService.createTextOutput('연결되었습니다.');
}

function doPost(e) {
  var out;
  try { out = handle_(JSON.parse(e.postData.contents)); }
  catch (err) { out = { ok: false, error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(q) {
  var code = String(q.code || ''), auth = false, locked = false;
  if (code) {
    var cache = CacheService.getScriptCache(), bad = Number(cache.get('bad') || 0);
    var real = String(sheet_('설정').getRange('B1').getDisplayValue()).trim();
    locked = bad >= 20;
    auth = !locked && real !== '' && code === real;
    if (!auth && !locked) cache.put('bad', String(bad + 1), 600);
  }
  if (q.op === 'load') return { ok: true, auth: auth, locked: locked, data: read_(auth) };
  if (!auth) return { ok: true, auth: false };
  if (!/^(weeks|members|prayers)\/[A-Za-z0-9_-]{1,40}$/.test(String(q.path))) throw new Error('잘못된 위치예요.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var st = sheet_('저장'), n = st.getLastRow(), row = 0;
    var keys = n > 1 ? st.getRange(2, 1, n - 1, 1).getDisplayValues() : [];
    for (var i = 0; i < keys.length; i++) if (keys[i][0] === q.path) { row = i + 2; break; }
    if (q.op === 'delete') { if (row) st.deleteRow(row); }
    else if (q.op === 'set') {
      var text = JSON.stringify(q.data);
      if (!text || text.charAt(0) !== '{' || text.length > 20000) throw new Error('내용이 너무 길어요.');
      st.getRange(row || n + 1, 1, 1, 3).setNumberFormat('@').setValues([[q.path, text, new Date().toISOString()]]);
    } else throw new Error('알 수 없는 요청이에요.');
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return { ok: true, auth: true };
}

function read_(auth) {
  var out = { weeks: {} }, st = sheet_('저장'), n = st.getLastRow();
  if (auth) { out.members = {}; out.prayers = {}; }
  if (n < 2) return out;
  st.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) {
    var p = String(r[0]).split('/');
    if (!out[p[0]]) return;
    try { out[p[0]][p[1]] = JSON.parse(r[1]); } catch (x) {}
  });
  return out;
}
