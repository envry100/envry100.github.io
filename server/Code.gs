/**
 * 독서·숙제 체크 웹앱 (구글 앱스 스크립트)
 * - 학생: 링크를 열고 내 이름을 고른 뒤 "다 읽었어요 / 숙제 다 했어요" 버튼을 누릅니다.
 * - 같은 반 친구들의 완료 여부를 서로 볼 수 있습니다.
 * - 선생님: 비밀번호를 넣으면 모든 반의 현황과 학생들이 남긴 한 줄 메모를 봅니다.
 * - 중등 2·3학년(설정 탭 '수능독해 반')은 매주 월~금 수능독해 버튼을 눌러요.
 * - 초등 4·5학년(설정 탭 '쿠폰 반')은 점수를 모을 때마다 간식 쿠폰을 1장 받고, 선생님 화면에서 사용 처리해요.
 * - 모든 데이터는 이 스크립트가 연결된 구글 시트에 저장됩니다.
 */

var APP_VERSION = '2026-12-28b'; // 서버 코드(Code.gs) 버전

var SH = { SETTINGS: '설정', CLASSES: '반', STUDENTS: '학생', TASKS: '과제', RECORDS: '기록', SUNEUNG: '수능독해', COUPON: '쿠폰' };
var HEADERS = {
  '설정': ['항목', '값', '설명'],
  '반': ['반이름', '과정', '메모'],
  '학생': ['반이름', '학생이름', '개인코드(자동)', '개인링크(자동)', '짧은링크(자동)'],
  '과제': ['과제ID(비워두면 자동)', '반이름', '수업날짜', '종류(독서/독해숙제)', '책제목 또는 숙제범위', '메모'],
  '기록': ['마지막수정', '반이름', '학생이름', '과제ID', '과제', '완료', '한줄메모', '처음완료', '읽은날짜(반복독서)'],
  '수능독해': ['주(월요일)', '반이름', '학생이름', '체크한 요일', '마지막수정'],
  '쿠폰': ['사용일', '반이름', '학생이름', '사용한 장수']
};

/* ───────── 웹앱 진입점 ───────── */

function doGet(e) {
  // 연결 확인용: 주소 끝에 ?ping=1 을 붙이면 서버 버전을 알려줘요
  if (e && e.parameter && e.parameter.ping) {
    return ContentService.createTextOutput(JSON.stringify({ ok: true, version: APP_VERSION })).setMimeType(ContentService.MimeType.JSON);
  }
  ensureSetup_();
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('슬기로운논술 · 독서·숙제 체크')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    // GitHub 다리 페이지 안에 담아서 보여줄 수 있게 허용 (구글 안내 띠가 안 나와요)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ───────── GitHub 앱 화면이 쓰는 데이터 창구 (API) ─────────
 * GitHub에 올린 앱 화면(app.html)이 이 주소로 요청을 보내 기록을 읽고 저장해요.
 * 아래 목록에 있는 기능만 부를 수 있어요.
 */
var API_FNS = {
  getClasses: function () { return getClasses(); },
  getClassData: function (a, b, code) { return ownMemosOnly_(getClassData(a, b), code); },
  getStudentHome: function (a) { return getStudentHome(a); },
  getMyStats: function (a) { return getMyStats(a); },
  setCheck: function (a, b, c, d, e) { return setCheck(a, b, c, d, e); },
  setSuneung: function (a, b, c, d) { return setSuneung(a, b, c, d); },
  getTeacherOverview: function (a, b) { return getTeacherOverview(a, b); },
  setCoupon: function (a, b, c, d, e) { return setCoupon(a, b, c, d, e); }
};

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var fn = API_FNS[req.fn];
    if (!fn) throw new Error('허용되지 않은 요청이에요.');
    out = { ok: true, data: fn.apply(null, req.args || []) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ───────── 학생·공용 함수 ───────── */

function getClasses() {
  ensureSetup_();
  ensureSchema_();
  ensureStudentCodes_();
  var list = rows_(SH.CLASSES)
    .filter(function (r) { return str_(r[0]); })
    .map(function (r) { return { name: str_(r[0]), course: str_(r[1]) }; });
  var url = '';
  try { url = ScriptApp.getService().getUrl(); } catch (e) {}
  return { classes: list, url: url };
}

function getClassData(className, month) {
  className = str_(className);
  month = str_(month) ? normMonth_(month) : defaultMonth_([className]);
  var cls = rows_(SH.CLASSES).filter(function (r) { return str_(r[0]) === className; })[0];
  if (!cls) throw new Error('"' + className + '" 반을 찾을 수 없어요.');

  ensureTaskIds_();

  var students = rows_(SH.STUDENTS)
    .filter(function (r) { return str_(r[0]) === className && str_(r[1]); })
    .map(function (r) { return str_(r[1]); });

  var snList = suneungClasses_();
  var tasks = rows_(SH.TASKS)
    .filter(function (r) { return str_(r[1]) === className && fmtDate_(r[2]).indexOf(month) === 0 && !hiddenTask_(className, r[3], snList); })
    .map(function (r) {
      return { id: str_(r[0]), date: fmtDate_(r[2]), type: normType_(r[3]), title: str_(r[4]), note: str_(r[5]) };
    })
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });

  var ids = {};
  tasks.forEach(function (t) { ids[t.id] = true; });

  var records = {};
  rows_(SH.RECORDS).forEach(function (r) {
    var tid = str_(r[3]);
    if (str_(r[1]) !== className || !ids[tid]) return;
    records[tid] = records[tid] || {};
    var dn = r[5] === true || str_(r[5]).toUpperCase() === 'TRUE';
    records[tid][str_(r[2])] = { done: dn, memo: str_(r[6]), reads: readCount_(dn, r[8]), days: readDates_(r[8]) };
  });

  var sn = null;
  if (isSuneungClass_(className, snList)) {
    var weeks = weeksOfMonth_(month), cw = weekStart_(new Date());
    if (weeks.indexOf(cw) < 0) weeks.push(cw);
    sn = { week: cw, weeks: weeks.sort(), checks: suneungChecks_(className, weeks, loadSuneung_()) };
  }
  return { className: className, course: str_(cls[1]), repeat: isRepeatCourse_(cls[1]), month: month, students: students, tasks: tasks, records: records, suneung: sn, rewards: getRewards_(className) };
}

/** 감상평은 쓴 학생과 선생님만 봐요. 다른 친구들의 글은 화면으로 보내지 않아요. */
function ownMemosOnly_(d, code) {
  var me = null;
  try { me = getStudentByCode(code); } catch (e) {}
  var mine = me && me.className === d.className ? me.student : '';
  Object.keys(d.records).forEach(function (tid) {
    Object.keys(d.records[tid]).forEach(function (n) { if (n !== mine) d.records[tid][n].memo = ''; });
  });
  return d;
}

/* ───────── 수능독해 (월~금 요일 버튼) ─────────
 * '설정' 탭의 '수능독해 반'에 적은 반만 보여요. 과제 탭에 따로 적을 필요 없이 매주 자동으로 생겨요.
 * 비문학은 하루에 한 지문 하고 그날 버튼을, 문학은 그 주 분량을 다 했으면 다섯 개를 모두 눌러요.
 * 기록은 '수능독해' 탭에 학생·주마다 한 줄로 저장돼요 (예: 월, 화, 목).
 */
var SUNEUNG_DAYS = ['월', '화', '수', '목', '금'];

function suneungClasses_() {
  return classListSetting_('수능독해 반', '중등 2학년, 중등 3학년');
}
/** 설정 탭에 쉼표로 적은 반 목록 (띄어쓰기는 무시). 줄이 없으면 기본값. */
function classListSetting_(key, fallback) {
  var r = rows_(SH.SETTINGS).filter(function (x) { return str_(x[0]) === key; })[0];
  return (r ? str_(r[1]) : fallback).split(/[,，\/·]/).map(function (x) { return x.replace(/\s/g, ''); }).filter(String);
}
function isSuneungClass_(className, list) {
  return (list || suneungClasses_()).indexOf(str_(className).replace(/\s/g, '')) >= 0;
}
/** 수능독해 반은 월~금 버튼이 독해숙제를 대신해요. 과제 탭의 독해숙제 줄은 화면·점수·완료율에서 빠져요. */
function hiddenTask_(className, type, list) {
  return normType_(type) === '독해숙제' && isSuneungClass_(className, list);
}

/** 그 날짜가 속한 주의 월요일 (yyyy-MM-dd) */
function weekStart_(d) {
  var s = fmtDate_(d), p = s.split('-');
  var x = new Date(+p[0], +p[1] - 1, +p[2]);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2);
}

/** 그 달에 월요일이 있는 주들 (월요일 날짜 목록) */
function weeksOfMonth_(month) {
  var p = month.split('-'), x = new Date(+p[0], +p[1] - 1, 1), out = [];
  while (x.getDay() !== 1) x.setDate(x.getDate() + 1);
  while (x.getMonth() === +p[1] - 1) {
    out.push(x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2));
    x.setDate(x.getDate() + 7);
  }
  return out;
}

function parseDays_(v) {
  var s = str_(v);
  return SUNEUNG_DAYS.filter(function (d) { return s.indexOf(d) >= 0; });
}

function loadSuneung_() {
  ensureSuneungSheet_();
  return rows_(SH.SUNEUNG);
}

/** { '2027-01-04': { '학생이름': ['월','화'] } } */
function suneungChecks_(className, weeks, rows) {
  var out = {};
  weeks.forEach(function (w) { out[w] = {}; });
  rows.forEach(function (r) {
    var w = fmtDate_(r[0]);
    if (str_(r[1]) !== className || !out[w]) return;
    out[w][str_(r[2])] = parseDays_(r[3]);
  });
  return out;
}

function ensureSuneungSheet_() {
  var ss = SpreadsheetApp.getActive();
  if (ss.getSheetByName(SH.SUNEUNG)) return;
  var sh = ss.insertSheet(SH.SUNEUNG);
  var h = HEADERS[SH.SUNEUNG];
  sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#FFF3D6');
  sh.getRange('A:A').setNumberFormat('@'); // 날짜가 글자 그대로 저장되게
  sh.setFrozenRows(1);
}

/** 학생이 요일 버튼을 눌렀을 때: on=true 체크, false 취소. 이번 주와 지난주만 고칠 수 있어요. */
function setSuneung(code, week, day, on) {
  var me = getStudentByCode(code);
  if (!isSuneungClass_(me.className)) throw new Error('우리 반은 수능독해 체크가 없어요.');
  day = str_(day);
  if (SUNEUNG_DAYS.indexOf(day) < 0) throw new Error('요일이 맞지 않아요.');
  var cw = weekStart_(new Date());
  var lw = weekStart_(new Date(new Date().getTime() - 7 * 86400000));
  week = fmtDate_(week);
  if (week !== cw && week !== lw) throw new Error('지난 주는 고칠 수 없어요. 새로고침 해 주세요.');

  ensureSuneungSheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  fresh_();
  var days;
  try {
    var sh = sheet_(SH.SUNEUNG);
    var values = sh.getDataRange().getValues();
    var rowIndex = -1;
    for (var i = 1; i < values.length; i++) {
      if (fmtDate_(values[i][0]) === week && str_(values[i][1]) === me.className && str_(values[i][2]) === me.student) { rowIndex = i; break; }
    }
    days = rowIndex > 0 ? parseDays_(values[rowIndex][3]) : [];
    if (on && days.indexOf(day) < 0) days.push(day);
    if (!on) days = days.filter(function (d) { return d !== day; });
    days = SUNEUNG_DAYS.filter(function (d) { return days.indexOf(d) >= 0; });
    var row = [week, me.className, me.student, days.join(', '), new Date()];
    if (rowIndex > 0) sh.getRange(rowIndex + 1, 1, 1, row.length).setValues([row]);
    else { sh.appendRow(row); sh.getRange(sh.getLastRow(), 1).setNumberFormat('@').setValue(week); }
    SpreadsheetApp.flush(); // 여러 요일을 빠르게 눌러도 앞의 기록이 덮이지 않게, 저장을 마친 뒤 잠금을 풀어요
  } finally {
    fresh_();
    lock.releaseLock();
  }
  return { week: week, days: days };
}

/** 학생이 개인 링크로 들어와 완료/취소를 누르거나 한 줄 메모를 저장할 때 호출됩니다. memo가 null이면 기존 메모를 유지합니다. */
function setCheck(code, taskId, done, memo, readDelta) {
  var me = getStudentByCode(code);
  var className = me.className, student = me.student;
  taskId = str_(taskId);

  var task = rows_(SH.TASKS).filter(function (r) { return str_(r[0]) === taskId && str_(r[1]) === className; })[0];
  if (!task) throw new Error('과제를 찾을 수 없어요. 새로고침 해 주세요.');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  fresh_();
  try {
    var sh = sheet_(SH.RECORDS);
    var values = sh.getDataRange().getValues();
    var rowIndex = -1;
    for (var i = 1; i < values.length; i++) {
      if (str_(values[i][1]) === className && str_(values[i][2]) === student && str_(values[i][3]) === taskId) { rowIndex = i; break; }
    }
    var keepMemo = rowIndex > 0 ? str_(values[rowIndex][6]) : '';
    var firstDone = rowIndex > 0 && values[rowIndex][7] ? values[rowIndex][7] : '';
    if (done && !firstDone) firstDone = new Date();
    var newMemo = (memo === null || memo === undefined) ? keepMemo : safeText_(String(memo).slice(0, 200));
    var label = fmtDate_(task[2]) + ' ' + normType_(task[3]) + ' · ' + str_(task[4]);

    // 읽은 날짜 (독서 과제): 처음 완료 = 1번, '한 번 더' = +1, '빼기' = -1
    var wasDone = rowIndex > 0 && (values[rowIndex][5] === true || str_(values[rowIndex][5]).toUpperCase() === 'TRUE');
    var dates = rowIndex > 0 ? readDates_(values[rowIndex][8]) : [];
    if (wasDone && !dates.length) dates = [fmtDate_(firstDone || new Date())];
    var todayStr = fmtDate_(new Date());
    if (normType_(task[3]) === '독서') {
      if (!done) dates = [];
      else if (!wasDone && !dates.length) dates = [todayStr];
      else if (Number(readDelta) > 0) dates.push(todayStr);
      else if (Number(readDelta) < 0) { dates.pop(); if (!dates.length) done = false; }
    }
    if (!done) dates = [];
    var row = [new Date(), className, student, taskId, safeText_(label), !!done, newMemo, firstDone, dates.join(', ')];
    if (rowIndex > 0) sh.getRange(rowIndex + 1, 1, 1, row.length).setValues([row]);
    else sh.appendRow(row);
    SpreadsheetApp.flush();
  } finally {
    fresh_();
    lock.releaseLock();
  }
  return getMyStats(code);
}

/* ───────── 성취·포인트 ───────── */

var POINT = { DONE: 10, EARLY: 5, MEMO: 5 };

/** 초등 반은 책마다 읽은 횟수를 기록해요. 하루에 몇 번이든 기록할 수 있어요. */
function isRepeatCourse_(course) { return str_(course).indexOf('초등') === 0; }
/** 반복 독서 점수. second: 2번째 읽었을 때, more: 3번째부터 한 번마다, max: 책마다 점수를 주는 최대 횟수(버튼만 여러 번 눌러 점수를 쌓지 못하게) */
function rereadPoints_(course) {
  return str_(course) === '초등고학년' ? { second: 10, more: 0, max: 1 } : { second: 3, more: 3, max: 5 };
}

/** 날짜가 하나뿐이면 시트가 글자를 날짜로 바꿔 저장해서, 그때는 날짜를 다시 글자로 읽어요. */
function readDates_(v) { if (Object.prototype.toString.call(v) === '[object Date]') return [fmtDate_(v)]; return str_(v) ? str_(v).split(',').map(function (x) { return x.trim(); }).filter(String) : []; }
function readCount_(done, v) { var n = readDates_(v).length; return done ? Math.max(1, n) : 0; }

/** 개인 링크로 처음 열 때 한 번에 필요한 것: 성취 + 이번 주차 반 현황 (서버를 한 번만 불러 빨라요) */
function getStudentHome(code) {
  var st = getMyStats(code);
  return { stats: st, data: ownMemosOnly_(getClassData(st.className, ''), code) };
}

/** 개인 링크 학생의 전체 기간 성취(포인트, 책장, 연속 완주 등)와 쿠폰 장수를 돌려줍니다. */
function getMyStats(code) {
  var me = getStudentByCode(code);
  var all = loadAll_();
  var st = computeStats_(me.className, me.student, all);
  st.className = me.className;
  st.student = me.student;
  var per = couponPoints_(me.className);
  st.coupon = per ? couponOf_(me.className, me.student, st.points, per, rows_(SH.COUPON)) : null;
  return st;
}

/* ───────── 간식 쿠폰 ─────────
 * '설정' 탭의 '쿠폰 반'에 적은 반만 보여요. 반이름 뒤 숫자만큼 점수를 모을 때마다 1장씩 자동으로 생겨요.
 * 쓴 쿠폰은 선생님 화면에서 표시하고, '쿠폰' 탭에 한 줄씩 저장돼요. 쿠폰을 써도 점수와 레벨은 줄지 않아요.
 */
var COUPON_CLASSES = '초등 4학년: 100, 초등 5학년: 50';
var COUPON_USE = '쿠폰을 쓰면 간식을 더 많이 받아요!';

/** 쿠폰 1장에 필요한 점수. 쿠폰을 쓰지 않는 반이면 0. (숫자를 안 적으면 100점) */
function couponPoints_(className, list) {
  var name = str_(className).replace(/\s/g, '');
  var hit = (list || classListSetting_('쿠폰 반', COUPON_CLASSES))
    .map(function (x) { return x.split(/[:：]/); })
    .filter(function (x) { return x[0] === name; })[0];
  return hit ? parseInt(hit[1], 10) || 100 : 0;
}

function couponOf_(className, student, points, per, rows) {
  var earned = Math.floor(points / per);
  var used = 0, last = '';
  rows.forEach(function (r) {
    if (str_(r[1]) !== className || str_(r[2]) !== student) return;
    used += Number(r[3]) || 0;
    last = fmtDate_(r[0]);
  });
  return { per: per, toNext: per - points % per, used: used, left: Math.max(0, earned - used), last: last };
}

/** 선생님이 쿠폰 1장을 사용 처리(use=true)하거나 마지막 사용을 되돌려요(use=false). seenUsed는 화면에 보이던 사용 장수예요. */
function setCoupon(pin, className, student, use, seenUsed) {
  if (!checkPin_(pin)) throw new Error('비밀번호가 맞지 않아요.');
  className = str_(className); student = str_(student);
  var per = couponPoints_(className);
  if (!per) throw new Error('쿠폰을 쓰는 반이 아니에요.');
  var known = rows_(SH.STUDENTS).some(function (r) { return str_(r[0]) === className && str_(r[1]) === student; });
  if (!known) throw new Error('학생을 찾을 수 없어요. 새로고침 해 주세요.');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  fresh_();
  try {
    var ss = SpreadsheetApp.getActive();
    var sh = ss.getSheetByName(SH.COUPON);
    if (!sh) {
      sh = ss.insertSheet(SH.COUPON);
      sh.getRange(1, 1, 1, HEADERS[SH.COUPON].length).setValues([HEADERS[SH.COUPON]]).setFontWeight('bold').setBackground('#FFF3D6');
      sh.setFrozenRows(1);
    }
    var points = computeStats_(className, student, loadAll_()).points;
    var now = couponOf_(className, student, points, per, rows_(SH.COUPON));
    // 응답이 끊겨 다시 눌렀을 때 두 번 처리되지 않게, 화면과 시트가 다르면 최신 장수만 돌려줘요
    if (now.used !== Number(seenUsed)) return now;
    if (use) {
      if (now.left < 1) throw new Error('남은 쿠폰이 없어요.');
      sh.appendRow([new Date(), className, student, 1]);
    } else {
      var values = sh.getDataRange().getValues();
      for (var i = values.length - 1; i > 0; i--) {
        if (str_(values[i][1]) === className && str_(values[i][2]) === student) { sh.deleteRow(i + 1); break; }
      }
    }
    SpreadsheetApp.flush();
    fresh_();
    return couponOf_(className, student, points, per, rows_(SH.COUPON));
  } finally {
    fresh_();
    lock.releaseLock();
  }
}

function loadAll_() {
  ensureTaskIds_();
  var snList = suneungClasses_();
  var tasks = rows_(SH.TASKS)
    .filter(function (r) { return str_(r[0]) && str_(r[1]) && !hiddenTask_(str_(r[1]), r[3], snList); })
    .map(function (r) { return { id: str_(r[0]), cls: str_(r[1]), date: fmtDate_(r[2]), type: normType_(r[3]), title: str_(r[4]) }; });
  var recs = {};
  rows_(SH.RECORDS).forEach(function (r) {
    var key = str_(r[1]) + '|' + str_(r[2]) + '|' + str_(r[3]);
    var dn = r[5] === true || str_(r[5]).toUpperCase() === 'TRUE';
    recs[key] = { done: dn, memo: str_(r[6]), first: r[7] ? fmtDate_(r[7]) : '', reads: readCount_(dn, r[8]) };
  });
  return { tasks: tasks, recs: recs };
}

function computeStats_(className, student, all) {
  var today = fmtDate_(new Date());
  var thisMonth = today.slice(0, 7);
  var points = 0, early = 0, memos = 0, books = [], hwDone = 0, hwTotal = 0, doneCount = 0, totalReads = 0, bestReads = 0;
  var cls = rows_(SH.CLASSES).filter(function (r) { return str_(r[0]) === className; })[0];
  var repeat = !!cls && isRepeatCourse_(cls[1]);
  var rr = rereadPoints_(cls ? cls[1] : '');
  var months = {};
  all.tasks.filter(function (t) { return t.cls === className; })
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; })
    .forEach(function (t) {
      var m = t.date.slice(0, 7);
      months[m] = months[m] || { total: 0, done: 0 };
      months[m].total++;
      if (t.type === '독해숙제') hwTotal++;
      var r = all.recs[className + '|' + student + '|' + t.id];
      if (!r || !r.done) return;
      months[m].done++;
      doneCount++;
      points += POINT.DONE;
      if (r.first && r.first < t.date) { early++; points += POINT.EARLY; }
      if (r.memo) { memos++; points += POINT.MEMO; }
      if (t.type === '독서') {
        books.push({ title: t.title, date: t.date, reads: r.reads });
        totalReads += r.reads;
        bestReads = Math.max(bestReads, r.reads);
        var again = Math.min(r.reads - 1, rr.max);
        if (repeat && again > 0) points += rr.second + (again - 1) * rr.more;
      }
      else hwDone++;
    });

  // 완주한 달, 가장 긴 연속 완주, 현재 연속 완주
  var keys = Object.keys(months).sort();
  var full = keys.filter(function (k) { return months[k].total > 0 && months[k].done >= months[k].total; });
  var longest = 0, run = 0, prev = '';
  keys.forEach(function (k) {
    if (full.indexOf(k) >= 0) { run = (prev && nextMonth_(prev) === k && run) ? run + 1 : 1; longest = Math.max(longest, run); }
    else run = 0;
    prev = k;
  });
  var current = 0, cur = thisMonth;
  if (full.indexOf(cur) < 0) cur = prevMonth_(cur); // 이번 달은 아직 진행 중일 수 있어요
  while (full.indexOf(cur) >= 0) { current++; cur = prevMonth_(cur); }

  return {
    points: points, doneCount: doneCount, early: early, memos: memos,
    books: books, hwDone: hwDone, hwTotal: hwTotal, repeat: repeat, reread: repeat ? rr : null, totalReads: totalReads, bestReads: bestReads,
    fullMonths: full.length, longestStreak: longest, currentStreak: current
  };
}

function nextMonth_(m) { var y = +m.slice(0, 4), mo = +m.slice(5, 7) + 1; if (mo > 12) { y++; mo = 1; } return y + '-' + ('0' + mo).slice(-2); }
function prevMonth_(m) { var y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1; if (mo < 1) { y--; mo = 12; } return y + '-' + ('0' + mo).slice(-2); }

/** '설정' 탭의 공유 링크 주소 (GitHub 다리 페이지). 없으면 빈 값. */
function getShareBase_() {
  var r = rows_(SH.SETTINGS).filter(function (x) { return str_(x[0]) === '공유 링크 주소'; })[0];
  var v = r ? str_(r[1]) : '';
  if (!/^https:\/\/[^\s]+$/.test(v)) return '';
  return v.split('?')[0].replace(/\/?$/, '/');
}

/** 보상 문구. 쿠폰을 쓰지 않는 반(6학년·중등)에는 반 목표만 보내고 보상 문구는 보내지 않아요. */
function getRewards_(className) {
  var get = function (k) { var r = rows_(SH.SETTINGS).filter(function (x) { return str_(x[0]) === k; })[0]; return r ? str_(r[1]) : ''; };
  var on = couponPoints_(className) > 0;
  return {
    classGoal: Number(get('반 목표(%)')) || 0,
    personal: on ? get('개인 완주 보상') : '',
    classReward: on ? get('반 목표 보상') : '',
    couponUse: on ? get('쿠폰 사용 안내') : ''
  };
}

/** 예전에 만든 시트에도 새 칸·새 설정이 생기도록 맞춥니다. */
function ensureSchema_() {
  var rec = sheet_(SH.RECORDS);
  if (rec && str_(rec.getDataRange().getValues()[0][8]) === '') {
    rec.getRange(1, 1, 1, HEADERS[SH.RECORDS].length).setValues([HEADERS[SH.RECORDS]]);
  }
  var set = sheet_(SH.SETTINGS);
  if (!set) return;
  var have = {};
  rows_(SH.SETTINGS).forEach(function (r) { have[str_(r[0])] = true; });
  [['개인 완주 보상', '', '한 달 과제를 모두 끝낸 학생에게 따로 주는 보상 (쿠폰 반 학생 화면에만 보여요. 비워두면 안 보여요)'],
   ['반 목표(%)', '90', '반 전체 완료율이 이 숫자를 넘으면 반 보상 (숫자만)'],
   ['반 목표 보상', '', '반 목표를 달성하면 받는 보상 (쿠폰 반 학생 화면에만 보여요. 비워두면 안 보여요)'],
   ['쿠폰 반', COUPON_CLASSES, '간식 쿠폰을 쓰는 반과 쿠폰 1장에 필요한 점수 (예: 초등 4학년: 100. 쉼표로 구분, 반 탭의 반이름과 똑같이)'],
   ['쿠폰 사용 안내', COUPON_USE, '쿠폰으로 무엇을 할 수 있는지 (쿠폰 반 학생 화면에 보여요)'],
   ['공유 링크 주소', '', 'GitHub 다리 페이지 주소 (예: https://아이디.github.io/). 넣으면 학생 링크가 이 주소로 바뀌고 카톡에 썸네일이 떠요'],
   ['수능독해 반', '중등 2학년, 중등 3학년', '월~금 수능독해 버튼이 보이는 반 (쉼표로 구분, 반 탭의 반이름과 똑같이)']
  ].forEach(function (r) { if (!have[r[0]]) { set.appendRow(r); fresh_(); } });
}

/** 개인코드로 학생을 찾습니다. */
function getStudentByCode(code) {
  code = str_(code).toLowerCase();
  if (!code) throw new Error('개인 링크가 아니에요. 선생님께 받은 내 링크로 들어와 주세요.');
  var row = rows_(SH.STUDENTS).filter(function (r) { return str_(r[2]).toLowerCase() === code && str_(r[1]); })[0];
  if (!row) throw new Error('링크가 맞지 않아요. 선생님께 내 링크를 다시 받아 주세요.');
  return { className: str_(row[0]), student: str_(row[1]) };
}

/** 학생 탭에서 개인코드·개인링크 칸이 비어 있으면 자동으로 채웁니다. */
function ensureStudentCodes_() {
  var sh = sheet_(SH.STUDENTS);
  if (!sh) return;
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  var values = sh.getDataRange().getValues();
  var need = false;
  for (var i = 1; i < values.length; i++) {
    if (str_(values[i][1]) && (!str_(values[i][2]) || (url && str_(values[i][3]) !== url + '?s=' + str_(values[i][2])))) { need = true; break; }
  }
  if (!need && str_(values[0][4])) return;

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  fresh_();
  try {
    sh.getRange(1, 1, 1, 5).setValues([HEADERS[SH.STUDENTS]]);
    values = sh.getDataRange().getValues();
    var used = {};
    values.forEach(function (r) { if (str_(r[2])) used[str_(r[2]).toLowerCase()] = true; });
    for (var j = 1; j < values.length; j++) {
      if (!str_(values[j][1])) continue;
      var code = str_(values[j][2]);
      if (!code) {
        do { code = newCode_(); } while (used[code]);
        used[code] = true;
        sh.getRange(j + 1, 3).setValue(code);
      }
      if (url && str_(values[j][3]) !== url + '?s=' + code) {
        sh.getRange(j + 1, 4).setValue(url + '?s=' + code);
        sh.getRange(j + 1, 5).setValue(''); // 긴 링크가 바뀌면 짧은 링크도 새로 만들어요
      }
    }
  } finally {
    fresh_();
    lock.releaseLock();
  }
}

/**
 * [편집기에서 직접 실행] 짧은 링크를 지금 바로 만들어요.
 * 함수 선택 칸에서 makeShortLinks 를 고르고 ▷ 실행을 누르세요.
 * 처음 한 번은 '외부 서비스에 연결' 권한을 허용해야 해요.
 */
function makeShortLinks() {
  var test = UrlFetchApp.fetch('https://is.gd/create.php?format=simple&url=' + encodeURIComponent('https://www.google.com'), { muteHttpExceptions: true });
  console.log('is.gd 응답: ' + test.getResponseCode() + ' ' + test.getContentText().slice(0, 80));
  // 예전 TinyURL 짧은 링크는 지우고 is.gd로 새로 만들어요 (예전 링크도 계속 열리긴 해요)
  var sh = sheet_(SH.STUDENTS);
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (str_(values[i][4]).indexOf('tinyurl.com') >= 0) sh.getRange(i + 1, 5).setValue('');
  }
  ensureShortLinks_();
  var filled = rows_(SH.STUDENTS).filter(function (r) { return str_(r[1]) && str_(r[4]); }).length;
  var total = rows_(SH.STUDENTS).filter(function (r) { return str_(r[1]); }).length;
  console.log('짧은 링크: ' + filled + ' / ' + total + '명 완료');
}

/** 개인링크가 있는데 짧은링크가 비어 있으면 TinyURL(안 되면 is.gd)로 짧은 링크를 만듭니다. 선생님 화면을 열 때 실행돼요. */
function ensureShortLinks_() {
  var sh = sheet_(SH.STUDENTS);
  if (!sh) return;
  var values = sh.getDataRange().getValues();
  var made = 0;
  for (var i = 1; i < values.length && made < 40; i++) {
    var longUrl = str_(values[i][3]);
    if (!str_(values[i][1]) || !longUrl || str_(values[i][4])) continue;
    var short = shortUrl_(longUrl);
    if (!short) break; // 단축 서비스가 응답하지 않으면 다음에 다시 시도해요
    sh.getRange(i + 1, 5).setValue(short);
    fresh_();
    made++;
  }
}

function shortUrl_(longUrl) {
  // is.gd: 중간 안내 화면 없이 바로 넘어가요. 안 되면 v.gd, 그다음 TinyURL을 써요.
  var services = [
    'https://is.gd/create.php?format=simple&url=',
    'https://v.gd/create.php?format=simple&url=',
    'https://tinyurl.com/api-create.php?url='
  ];
  for (var k = 0; k < services.length; k++) {
    try {
      var res = UrlFetchApp.fetch(services[k] + encodeURIComponent(longUrl), { muteHttpExceptions: true });
      var text = str_(res.getContentText());
      if (res.getResponseCode() === 200 && /^https:\/\/[^\s]+$/.test(text) && text.length < 60) return text;
    } catch (e) { console.log('짧은 링크 만들기 실패: ' + e.message); }
  }
  return '';
}

function newCode_() {
  var chars = 'abcdefghjkmnpqrstuvwxyz23456789', out = '';
  for (var i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
  return out;
}

/* ───────── 선생님 함수 ───────── */

function getTeacherOverview(pin, month) {
  if (!checkPin_(pin)) throw new Error('비밀번호가 맞지 않아요.');
  var info = getClasses();
  month = str_(month) ? normMonth_(month) : defaultMonth_(null);
  try { ensureShortLinks_(); } catch (e) {}
  var all = loadAll_();
  var couponList = classListSetting_('쿠폰 반', COUPON_CLASSES), couponRows = rows_(SH.COUPON);
  var codes = {};
  rows_(SH.STUDENTS).forEach(function (r) {
    if (!str_(r[1])) return;
    (codes[str_(r[0])] = codes[str_(r[0])] || []).push({ name: str_(r[1]), code: str_(r[2]), short: str_(r[4]) });
  });
  return {
    url: info.url,
    version: APP_VERSION,
    shareBase: getShareBase_(),
    month: normMonth_(month),
    classes: info.classes.map(function (c) {
      var d = getClassData(c.name, month);
      d.links = codes[c.name] || [];
      d.points = {};
      var per = couponPoints_(c.name, couponList);
      d.coupons = per ? {} : null;
      d.couponPer = per;
      d.students.forEach(function (n) {
        var st = computeStats_(c.name, n, all);
        d.points[n] = st.points;
        if (d.coupons) d.coupons[n] = couponOf_(c.name, n, st.points, per, couponRows);
      });
      return d;
    })
  };
}

function checkPin_(pin) {
  var row = rows_(SH.SETTINGS).filter(function (r) { return str_(r[0]) === '교사 비밀번호'; })[0];
  return !!row && str_(row[1]) !== '' && str_(row[1]) === str_(pin);
}

/* ───────── 처음 실행 시 시트 자동 만들기 ───────── */

function setup() { ensureSetup_(); }

function ensureSetup_() {
  var ss = SpreadsheetApp.getActive();
  if (ss.getSheetByName(SH.CLASSES)) return;

  Object.keys(HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]);
    sh.getRange(1, 1, 1, HEADERS[name].length).setFontWeight('bold').setBackground('#FFF3D6');
    sh.setFrozenRows(1);
  });

  sheet_(SH.SETTINGS).appendRow(['교사 비밀번호', '1234', '선생님 화면 비밀번호예요. 꼭 바꿔 주세요.']);

  var CLASS_LIST = [
    ['초등 4학년', '초등저학년', '매주 1권 · 월 4권'],
    ['초등 5학년', '초등고학년', '2주에 1권 · 월 2권'],
    ['초등 6학년A', '초등고학년', '2주에 1권 · 월 2권'],
    ['초등 6학년B', '초등고학년', '2주에 1권 · 월 2권'],
    ['중등 1학년', '중등', '매주 독해문제집 · 독서는 달마다 다름'],
    ['중등 2학년', '중등', '매주 독해문제집 · 독서는 달마다 다름'],
    ['중등 3학년', '중등', '매주 독해문제집 · 독서는 달마다 다름']
  ];
  CLASS_LIST.forEach(function (r) { sheet_(SH.CLASSES).appendRow(r); });

  // 학생 명단 예시 (실제 이름으로 바꿔 주세요)
  CLASS_LIST.forEach(function (c) {
    sheet_(SH.STUDENTS).appendRow([c[0], '(예시) 학생1']);
    sheet_(SH.STUDENTS).appendRow([c[0], '(예시) 학생2']);
  });

  // 이번 달 예시 과제: 매주 같은 요일 4회 수업
  var tz = ss.getSpreadsheetTimeZone();
  var now = new Date();
  var first = new Date(now.getFullYear(), now.getMonth(), 1);
  while (first.getDay() !== 1) first.setDate(first.getDate() + 1); // 첫 월요일
  var d = [0, 7, 14, 21].map(function (n) {
    var x = new Date(first); x.setDate(first.getDate() + n);
    return Utilities.formatDate(x, tz, 'yyyy-MM-dd');
  });
  var t = sheet_(SH.TASKS);
  CLASS_LIST.forEach(function (c) {
    var name = c[0], course = c[1];
    if (course === '초등저학년') {
      for (var i = 0; i < 4; i++) t.appendRow(['', name, d[i], '독서', '(예시) ' + (i + 1) + '주차 책 제목', '']);
    } else if (course === '초등고학년') {
      t.appendRow(['', name, d[0], '독서', '(예시) 1~2주차 책 제목', '']);
      t.appendRow(['', name, d[2], '독서', '(예시) 3~4주차 책 제목', '']);
    } else {
      for (var j = 0; j < 4; j++) t.appendRow(['', name, d[j], '독해숙제', '(예시) 독해문제집 ' + (j * 2 + 1) + '~' + (j * 2 + 2) + '강', '']);
      t.appendRow(['', name, d[1], '독서', '(예시) 이번 달 토론 책 (없는 달은 이 줄을 지우세요)', '']);
    }
  });
  ensureTaskIds_();
  ensureSchema_();
  ensureStudentCodes_();
}

/** 과제ID 칸이 비어 있는 줄에 ID를 자동으로 채웁니다. */
function ensureTaskIds_() {
  var missing = rows_(SH.TASKS).some(function (r) { return !str_(r[0]) && (str_(r[1]) || str_(r[4])); });
  if (!missing) return;
  var sh = sheet_(SH.TASKS), values;
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  fresh_();
  try {
    values = sh.getDataRange().getValues();
    for (var j = 1; j < values.length; j++) {
      if (!str_(values[j][0]) && (str_(values[j][1]) || str_(values[j][4]))) {
        sh.getRange(j + 1, 1).setValue('T' + Utilities.getUuid().replace(/-/g, '').slice(0, 8));
      }
    }
  } finally {
    fresh_();
    lock.releaseLock();
  }
}

/* ───────── 도우미 ───────── */

function sheet_(name) { return SpreadsheetApp.getActive().getSheetByName(name); }
/**
 * 시트 읽기가 가장 느려서, 한 번의 요청 안에서는 같은 탭을 한 번만 읽어요 (요청이 끝나면 사라져요).
 * 시트에 무언가를 쓴 뒤에는 꼭 fresh_()를 불러서 다시 읽게 해요.
 */
var ROWS_ = {}, TZ_ = '';
function fresh_() { ROWS_ = {}; }
function rows_(name) {
  if (ROWS_[name]) return ROWS_[name];
  var sh = sheet_(name);
  if (!sh) return [];
  var v = sh.getDataRange().getValues();
  v.shift();
  return (ROWS_[name] = v);
}
function tz_() { return TZ_ || (TZ_ = SpreadsheetApp.getActive().getSpreadsheetTimeZone()); }
function str_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function fmtDate_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  }
  var s = str_(v).replace(/[.\/]/g, '-').replace(/\s/g, '');
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : s;
}
/**
 * 달을 정하지 않았을 때 보여줄 달.
 * 학생(반 지정): 다가오는 수업이 있는 달 → 이번 달 말에 수업이 다 끝났으면 다음 달 첫 주차가 보여요.
 * 선생님(반 지정 없음): 이번 달에 과제가 있으면 이번 달, 없으면 가장 가까운 다음 달.
 */
function defaultMonth_(classNames) {
  var now = normMonth_('');
  var todayStr = fmtDate_(new Date());
  var dates = rows_(SH.TASKS)
    .filter(function (r) { return !classNames || classNames.indexOf(str_(r[1])) >= 0; })
    .map(function (r) { return fmtDate_(r[2]); })
    .filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); })
    .sort();
  if (classNames) {
    var up = dates.filter(function (d) { return d >= todayStr; })[0];
    if (up) return up.slice(0, 7);
  }
  var months = dates.map(function (d) { return d.slice(0, 7); });
  if (months.indexOf(now) >= 0) return now;
  var future = months.filter(function (m) { return m > now; });
  return future.length ? future[0] : now;
}

function normMonth_(m) {
  var s = str_(m);
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM');
}
function normType_(v) {
  var s = str_(v);
  return s.indexOf('숙제') >= 0 || s.indexOf('독해') >= 0 || s.indexOf('문제') >= 0 ? '독해숙제' : '독서';
}
/** 시트에 수식으로 들어가지 않도록 = + - @ 로 시작하는 글을 막습니다. */
function safeText_(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }
