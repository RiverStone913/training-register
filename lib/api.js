/* 서버 호출. 주소(config.js)가 비어 있으면 이 브라우저 안에서만 도는 체험 모드로 처리합니다. */
var DEMO = !String(window.API_URL || '').trim();

function h(v) {
  return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function dateText(d) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
  if (!m) return '';
  return +m[1] + '년 ' + +m[2] + '월 ' + +m[3] + '일(' + '일월화수목금토'[new Date(+m[1], m[2] - 1, +m[3]).getDay()] + ')';
}
function signSvg(d) {
  if (!/^M[ML0-9 ]+$/.test(d || '')) return '';
  return '<svg class="sig" viewBox="0 0 600 240" role="img" aria-label="서명"><path d="' + d + '"/></svg>';
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

// 다시 보내도 안전한 요청만 자동 재시도 (등록은 rid 로 중복을 막음)
var RETRY = { info: 1, register: 1, home: 1, session: 1, roster: 1, admin: 1 };
async function api(action, data) {
  var body = Object.assign({}, data, { action: action, token: Store.get('token') });
  if (DEMO) { await wait(60); return check(Core.handle(demoEnv(), JSON.parse(JSON.stringify(body)))); }
  var tries = RETRY[action] ? 4 : 1, out;
  for (var i = 0; i < tries; i++) {
    if (i) await wait(1000 * i + Math.random() * 2000);
    try {
      var res = await fetch(window.API_URL.trim(), { method: 'POST', body: JSON.stringify(body) });
      out = JSON.parse(await res.text());
    } catch (e) {
      out = { ok: false, code: 'NET', error: '서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.' };
    }
    if (out.ok || (out.code !== 'NET' && out.code !== 'BUSY')) break;
  }
  return check(out);
}
function check(out) {
  if (out.ok) return out;
  var e = new Error(out.error); e.code = out.code; throw e;
}
var Store = {
  get: function (k) { try { return sessionStorage.getItem('yr_' + k) || ''; } catch (e) { return ''; } },
  set: function (k, v) { try { v ? sessionStorage.setItem('yr_' + k, v) : sessionStorage.removeItem('yr_' + k); } catch (e) {} }
};

/* ── 체험 모드 저장소 (모두 가상의 이름) ── */
var demoMem = null;
function demoEnv() {
  var KEY = 'yr_demo_v1', d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  d = d || demoMem || demoSeed();
  function save() { demoMem = d; try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} }
  save();
  return {
    db: {
      all: function (t) { return d.t[t].map(function (o) { return Object.assign({}, o); }); },
      add: function (t, rows) {
        rows.forEach(function (o) { var r = {}; Core.TABLES[t].forEach(function (k) { r[k] = o[k] === undefined ? '' : String(o[k]); }); d.t[t].push(r); });
        save();
      },
      update: function (t, id, p) { d.t[t].forEach(function (o) { if (o.id === id) Core.TABLES[t].forEach(function (k) { if (p[k] !== undefined) o[k] = String(p[k]); }); }); save(); },
      removeWhere: function (t, f, v) { d.t[t] = d.t[t].filter(function (o) { return o[f] !== v; }); save(); },
      signs: function (sid) { var o = {}; d.t['서명'].forEach(function (r) { if (r.sessionId === sid) o[r.id] = r.sign; }); return o; }
    },
    hash: function (p, s) { var n = 7; (s + p).split('').forEach(function (c) { n = (n * 31 + c.charCodeAt(0)) >>> 0; }); return 'demo' + n; },
    uuid: function () { var s = ''; for (var i = 0; i < 32; i++) s += (Math.random() * 16 | 0).toString(16); return s; },
    now: function () { var t = new Date(Date.now() + 324e5).toISOString(); return t.slice(0, 10) + ' ' + t.slice(11, 19); },
    cache: { get: function (k) { return d.c[k] || null; }, put: function (k, v) { d.c[k] = v; save(); }, del: function (k) { delete d.c[k]; save(); } },
    prop: { get: function (k) { return d.p[k]; }, set: function (k, v) { d.p[k] = v; save(); } },
    lock: function (fn) { return fn(); },
    log: function (e) { console.error(e); }
  };
}
function demoSeed() {
  var t = {}; Object.keys(Core.TABLES).forEach(function (k) { t[k] = []; });
  var depts = ['교무기획부', '교육과정부', '정보부', '학생생활부', '진로진학부', '1학년부', '2학년부', '3학년부'];
  var last = '김이박최정강조윤장임한오서신권황안송류홍전고문양손배백허'.split('');
  var first = ['가온', '나래', '다솔', '라온', '마루', '보람', '새론', '아름', '이든', '자람', '초롱', '하람'];
  var today = new Date(Date.now() + 324e5).toISOString().slice(0, 10);
  t['명단'].push({ id: 'demoroster01', title: '체험용 교직원 명단', shared: 'Y', count: '40', ownerId: 'demouser0001', ownerName: '체험담당자', at: today });
  t['연수'].push({ id: 'demosession1', title: '생성형 AI 활용 수업 연수', host: '정보부', date: today, type: 'internal', askSchool: 'N', status: 'open', rosterId: 'demoroster01', depts: JSON.stringify(depts), ownerId: 'demouser0001', ownerName: '체험담당자', at: today });
  t['담당자'].push({ id: 'demouser0001', loginId: 'demo', name: '체험담당자', dept: '정보부', role: 'admin', active: 'Y', salt: '', hash: '', at: today });
  for (var i = 0; i < 40; i++) {
    var p = { dept: depts[i / 5 | 0], school: '', name: last[i % 28] + first[(i * 5 + (i / 12 | 0)) % 12] };
    t['명단원'].push(Object.assign({ id: 'p' + i, rosterId: 'demoroster01' }, p));
    if (i < 30) {
      t['대상자'].push(Object.assign({ id: 't' + i, sessionId: 'demosession1' }, p));
      if (i % 3 !== 1) {
        var s = 'M';
        for (var x = 0; x < 28; x++) s += (x ? 'L' : '') + Math.round(110 + x * 14) + ' ' + Math.round(120 + Math.sin(x * (0.7 + i % 5 / 9)) * (30 + (i * 13) % 45));
        t['등록'].push(Object.assign({ id: 'r' + i, sessionId: 'demosession1', targetId: 't' + i, at: today + ' 09:' + (10 + i) + ':00' }, p));
        t['서명'].push({ id: 'r' + i, sessionId: 'demosession1', sign: s });
      }
    }
  }
  return { t: t, c: { tok_demodemodemodemodemodemo: 'demouser0001' }, p: { SCHOOL_NAME: '한빛고등학교', JOIN_CODE: 'demo2026' } };
}
