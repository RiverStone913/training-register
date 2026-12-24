/* 담당자 화면 */
var $ = function (x) { return document.getElementById(x); };
var app = $('app'), me = null, home = null, timer = null, turn = 0;

function toast(t) { var el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 3500); }
// 확인 창. fields 가 있으면 입력값을, 없으면 true 를 돌려줌
function ask(title, text, yes, fields) {
  var d = $('dlg');
  d.innerHTML = '<form method="dialog" class="stack"><h2>' + h(title) + '</h2><p>' + h(text) + '</p>' + (fields || []).map(function (f) { return '<label class="f">' + h(f.label) + '<input name="' + f.name + '" type="' + (f.type || 'text') + '"></label>'; }).join('') +
    '<div class="row" style="justify-content:flex-end"><button type="button" data-no>취소</button><button class="main" value="yes">' + h(yes) + '</button></div></form>';
  d.returnValue = ''; d.querySelector('[data-no]').onclick = function () { d.close('no'); }; d.showModal();
  return new Promise(function (res) {
    d.onclose = function () {
      if (d.returnValue !== 'yes') return res(null);
      if (!fields) return res(true);
      var o = {}; fields.forEach(function (f) { o[f.name] = d.querySelector('[name=' + f.name + ']').value; }); res(o);
    };
  });
}
// 버튼을 잠그고 실행, 오류는 화면에 안내
async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); }
  catch (e) {
    if (e.code === 'LOGIN') { Store.set('token', ''); me = null; toast(e.message); route(); }
    else { var box = app.querySelector('.err[data-main]'); if (box) { box.textContent = e.message; box.scrollIntoView({ block: 'center' }); } else toast(e.message); }
    if (!e.code) console.error(e);
  } finally { if (btn) btn.disabled = false; }
}
function clearErr() { var b = app.querySelector('.err[data-main]'); if (b) b.textContent = ''; }
function go(p) { if (location.hash.slice(1) === p) route(); else location.hash = p; }
function canEdit(o) { return o.ownerId === me.id || me.role === 'admin'; }

async function route() {
  clearInterval(timer); app.onclick = null; var my = ++turn;
  if (DEMO) { $('demo').hidden = false; Store.set('token', 'demodemodemodemodemodemo'); }
  if (!Store.get('token')) { $('top').hidden = true; return viewLogin(); }
  var p = location.hash.slice(1).split('/');
  await busy(null, async function () {
    if (!me) app.innerHTML = '<p class="sub">불러오는 중입니다.</p>';
    var r = await api('home');
    if (my !== turn) return;
    home = r; me = home.user;
    var tab = p[0] === 'roster' || p[0] === 'rosters' ? 'rosters' : p[0] === 'settings' ? 'settings' : '';
    $('top').hidden = false;
    $('top').innerHTML = '<div><img class="logo" src="logo.png" alt="교표"><b>' + h(home.schoolName) + ' 연수등록부</b><nav>' + [['', '등록부'], ['rosters', '명단'], ['settings', '설정']].map(function (t) { return '<a href="#' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav></div>';
    if (p[0] === 'new') return viewEdit(null, my);
    if (p[0] === 'edit') return viewEdit(p[1], my);
    if (p[0] === 's') return viewSession(p[1], my);
    if (p[0] === 'rosters') return viewRosters();
    if (p[0] === 'roster') return viewRoster(p[1], my);
    if (p[0] === 'settings') return viewSettings(my);
    viewHome();
  });
}
window.addEventListener('hashchange', route);

/* ── 로그인·가입 ── */
function viewLogin(join) {
  app.innerHTML = '<div class="narrow"><h1>연수등록부</h1><p class="sub">담당자 ' + (join ? '가입' : '로그인') + '</p><form class="card stack" id="f" style="margin-top:1rem">' +
    (join ? '<label class="f">가입코드<input name="code" required autocomplete="off"></label><label class="f">이름<input name="name" required></label><label class="f">부서<input name="dept" required></label>' : '') +
    '<label class="f">아이디<input name="loginId" required autocomplete="username" placeholder="' + (join ? '영문·숫자 4자 이상' : '') + '"></label><label class="f">비밀번호<input name="pw" type="password" required autocomplete="' + (join ? 'new-password' : 'current-password') + '" placeholder="' + (join ? '8자 이상' : '') + '"></label>' +
    (join ? '<p class="small sub">구글이나 나이스에서 쓰는 비밀번호와 다르게 정해 주세요.</p>' : '') +
    '<p class="err" data-main role="alert"></p><button class="main" style="width:100%">' + (join ? '가입하고 시작하기' : '로그인') + '</button></form><p style="text-align:center;margin-top:1rem"><button class="link" id="sw">' + (join ? '이미 가입했습니다. 로그인' : '처음이면 가입코드로 가입하기') + '</button></p></div>';
  $('sw').onclick = function () { viewLogin(!join); };
  $('f').onsubmit = function (e) {
    e.preventDefault(); clearErr();
    var d = Object.fromEntries(new FormData(e.target));
    busy(e.target.querySelector('.main'), async function () { var r = await api(join ? 'signup' : 'login', d); Store.set('token', r.token); go(''); });
  };
}

/* ── 등록부 목록 ── */
function viewHome() {
  app.innerHTML = '<div class="stack"><div class="row sp"><h1>연수등록부</h1><button class="main" id="new">새 등록부 만들기</button></div>' +
    (home.sessions.length ? '<ul class="list card">' + home.sessions.map(function (s) {
      var n = s.total ? '<b>' + s.signed + '</b> / ' + s.total + '명 등록' : '<b>' + s.extra + '</b>명 등록';
      return '<li class="row sp"><div style="flex:1 1 260px"><a href="#s/' + s.id + '" style="font-weight:700;font-size:1.08rem;color:inherit">' + h(s.title) + '</a><p class="sub small">' + h(dateText(s.date)) + ', ' + h(s.host) + (s.ownerId !== me.id ? ' (담당 ' + h(s.ownerName) + ')' : '') + '</p></div>' +
        '<div class="row num">' + (s.total && s.extra ? '<span class="tag bad">명단 외 ' + s.extra + '</span>' : '') + '<span>' + n + '</span><span class="tag ' + (s.status === 'open' ? '' : 'off') + '">' + (s.status === 'open' ? '등록 중' : '마감') + '</span>' + (canEdit(s) ? '<button class="sm bad" data-ds="' + s.id + '" aria-label="' + h(s.title) + ' 삭제">삭제</button>' : '') + '</div></li>';
    }).join('') + '</ul>' : '<div class="card stack"><h2>아직 만든 등록부가 없습니다</h2><p>' + (home.rosters.length ? '새 등록부를 만들고 참석 대상을 선택하면 QR코드가 만들어집니다.' : '먼저 엑셀이나 한글 명단을 올린 뒤 등록부를 만들어 주세요.') + '</p>' + (home.rosters.length ? '' : '<button onclick="go(\'roster/new\')">명단 올리기</button>') + '</div>') + '</div>';
  $('new').onclick = function () { go('new'); };
  // 삭제 권한은 서버에서도 다시 확인함: 총괄 관리자는 모두, 담당자는 자기가 만든 것만
  app.onclick = function (e) {
    var b = e.target.closest('[data-ds]'); if (!b) return;
    var s = home.sessions.find(function (x) { return x.id === b.dataset.ds; }), n = s.signed + s.extra;
    ask('등록부를 삭제할까요?', '"' + s.title + '"(' + dateText(s.date) + (s.ownerId !== me.id ? ', 담당 ' + s.ownerName : '') + ') 등록부' + (n ? '와 서명 ' + n + '건이' : '가') + ' 모두 지워지고 되돌릴 수 없습니다.' + (n ? ' 필요하면 먼저 PDF로 저장해 주세요.' : ''), '삭제').then(function (y) {
      if (y) busy(b, async function () { await api('deleteSession', { id: s.id }); toast('등록부를 삭제했습니다.'); route(); });
    });
  };
}

/* ── 부서 순서: 맨 앞 4개 → 나머지 가나다순 → 1·2·3학년부 → 맨 뒤 4개 (순서를 바꾸려면 여기만 고침) ── */
var DEPT_FIRST = [/^교장/, /^교감/, /^행정실장/, /^수석/], DEPT_LAST = [/^행정실/, /^급식/, /미화/, /당직/];
function deptRank(d) {
  var n = String(d || '').replace(/\s/g, ''), hit = function (list) { return list.findIndex(function (re) { return re.test(n); }); };
  if (!n || n === '(소속없음)') return 999;
  var a = hit(DEPT_FIRST); if (a >= 0) return a;
  var z = hit(DEPT_LAST); return z >= 0 ? 200 + z : /^\d+학년/.test(n) ? 150 : 100;
}
function byDept(a, b) { return deptRank(a) - deptRank(b) || String(a || '').localeCompare(String(b || ''), 'ko', { numeric: true }); }

/* ── 등록부 만들기·고치기 ── */
async function viewEdit(id, my) {
  var cur = id ? await api('session', { id: id }) : null;
  if (my !== turn) return;
  var s = cur ? cur.session : { title: '', host: me.dept, date: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), type: 'internal', askSchool: false, rosterId: '', depts: [] };
  if (!id && home.rosters.length) s.rosterId = home.rosters[0].id;
  if (s.rosterId && !home.rosters.some(function (r) { return r.id === s.rosterId; })) s.rosterId = '';
  var people = [], q = '', openGrp = {};

  app.innerHTML = '<form id="f" class="stack"><h1>' + (id ? '등록부 고치기' : '새 등록부 만들기') + '</h1>' +
    '<div class="card stack"><div class="grid"><label class="f" style="grid-column:1/-1">연수명<input name="title" required maxlength="100" value="' + h(s.title) + '" placeholder="예: 생성형 AI 활용 수업 연수"></label>' +
    '<label class="f">주관부서<input name="host" required maxlength="60" value="' + h(s.host) + '"></label><label class="f">실시 날짜<input name="date" type="date" required value="' + h(s.date) + '"></label></div>' +
    '<div class="row" role="radiogroup" aria-label="참석 대상"><label class="c"><input type="radio" name="type" value="internal"' + (s.type === 'internal' ? ' checked' : '') + '> 내부 연수(부서로 등록)</label><label class="c"><input type="radio" name="type" value="external"' + (s.type === 'external' ? ' checked' : '') + '> 외부 연수(소속 학교로 등록)</label></div>' +
    '<label class="c" id="asBox"><input type="checkbox" name="askSchool"' + (s.askSchool && s.type === 'internal' ? ' checked' : '') + '> 소속 학교도 입력받기</label></div>' +
    '<div class="card"><h2>참석 대상 선택</h2><div class="grid" style="margin-top:.8rem"><label class="f">명단<select id="ros"><option value="">명단 없이 등록받기</option>' + home.rosters.map(function (r) { return '<option value="' + r.id + '"' + (r.id === s.rosterId ? ' selected' : '') + '>' + h(r.title) + ' (' + r.count + '명)</option>'; }).join('') + '</select></label><label class="f">이름 찾기<input id="q" type="search" autocomplete="off"></label></div>' +
    '<p class="small" style="margin-top:.6rem"><a href="#roster/new">엑셀·한글 명단 올리기</a></p><div class="row sp" style="margin-top:.8rem"><b id="cnt" class="num" aria-live="polite"></b><div class="row"><button type="button" class="sm" id="all">전체 선택</button><button type="button" class="sm" id="none">전체 해제</button></div></div><div id="grp"></div></div>' +
    '<p class="err" data-main role="alert"></p><div class="row sticky"><button class="main">' + (id ? '저장하기' : '저장하고 QR 만들기') + '</button><button type="button" id="back">취소</button></div></form>';

  var f = $('f'), type = function () { return f.elements.type.value; }, gk = function (p) { return (type() === 'external' ? p.school : p.dept) || '(소속 없음)'; };
  function shown() { return people.filter(function (p) { return !q || p.name.indexOf(q) >= 0; }); }
  function groups() { var g = []; shown().forEach(function (p) { var k = gk(p), x = g.find(function (y) { return y.k === k; }); if (!x) g.push(x = { k: k, p: [] }); x.p.push(p); }); return g.sort(function (a, b) { return byDept(a.k, b.k); }); }
  function count() {
    var n = people.filter(function (p) { return p.on; }).length;
    $('cnt').textContent = people.length ? '전체 ' + people.length + '명 중 ' + n + '명 선택' : (type() === 'external' ? '명단 없이 QR로 들어온 사람을 모두 등록합니다.' : '부서 목록을 만들려면 명단을 선택해 주세요.');
    $('grp').querySelectorAll('[data-g]').forEach(function (b) {
      var g = b._g, on = g.p.filter(function (p) { return p.on; }).length;
      b.checked = on === g.p.length; b.indeterminate = on > 0 && on < g.p.length;
      b.closest('.hd').querySelector('.num').textContent = on + ' / ' + g.p.length;
    });
  }
  function draw() {
    var gs = groups(), many = gs.length > 3 && !q;
    $('grp').innerHTML = gs.map(function (g, i) {
      var op = !many || openGrp[g.k];
      return '<div class="grp"><div class="hd"><label class="c"><input type="checkbox" data-g="' + i + '"> ' + h(g.k) + '</label><span class="num sub"></span><button type="button" class="sm" data-o="' + i + '" aria-expanded="' + !!op + '">' + (op ? '접기' : '개별 선택') + '</button></div><div class="ppl"' + (op ? '' : ' hidden') + '>' +
        g.p.map(function (p, j) { return '<label class="c"><input type="checkbox" data-p="' + i + ',' + j + '"' + (p.on ? ' checked' : '') + '> ' + h(p.name) + '</label>'; }).join('') + '</div></div>';
    }).join('') || (q ? '<p class="sub">찾는 이름이 없습니다.</p>' : '');
    $('grp').querySelectorAll('[data-g]').forEach(function (b) { b._g = gs[b.dataset.g]; });
    $('grp').onchange = function (e) {
      var b = e.target;
      if (b._g) { b._g.p.forEach(function (p) { p.on = b.checked; }); b.closest('.grp').querySelectorAll('[data-p]').forEach(function (x) { x.checked = b.checked; }); }
      else if (b.dataset.p) { var ij = b.dataset.p.split(','); gs[ij[0]].p[ij[1]].on = b.checked; }
      count();
    };
    $('grp').onclick = function (e) {
      var b = e.target.closest('[data-o]'); if (!b) return;
      var box = b.closest('.grp').querySelector('.ppl'); box.hidden = !box.hidden; openGrp[gs[b.dataset.o].k] = !box.hidden;
      b.textContent = box.hidden ? '개별 선택' : '접기'; b.setAttribute('aria-expanded', !box.hidden);
    };
    count();
  }
  async function load(first) {
    var rid = $('ros').value, list = rid ? (await api('roster', { id: rid })).people : [];
    if (my !== turn || $('ros').value !== rid) return;
    people = list.map(function (p) { return { dept: p.dept, school: p.school, name: p.name, on: !id }; });
    if (first && cur) cur.targets.forEach(function (t) { // 저장된 대상자를 명단에 다시 표시, 명단에 없으면 추가
      var p = people.find(function (x) { return !x.on && x.name === t.name && x.dept === t.dept && x.school === t.school; });
      if (p) p.on = true; else people.push({ dept: t.dept, school: t.school, name: t.name, on: true });
    });
    draw();
  }
  f.addEventListener('change', function (e) { if (e.target.name === 'type') { $('asBox').hidden = type() === 'external'; draw(); } });
  $('asBox').hidden = s.type === 'external';
  $('ros').onchange = function () { busy(null, function () { return load(false); }); };
  $('q').oninput = function () { q = this.value.replace(/\s/g, ''); draw(); };
  $('q').onkeydown = function (e) { if (e.key === 'Enter') e.preventDefault(); };
  $('all').onclick = function () { shown().forEach(function (p) { p.on = true; }); draw(); };
  $('none').onclick = function () { shown().forEach(function (p) { p.on = false; }); draw(); };
  $('back').onclick = function () { go(id ? 's/' + id : ''); };
  f.onsubmit = function (e) {
    e.preventDefault(); clearErr();
    busy(f.querySelector('.main'), async function () {
      var on = people.filter(function (p) { return p.on; }).sort(function (a, b) { return byDept(gk(a), gk(b)); });
      if (people.length && !on.length) throw Object.assign(new Error('참석 대상을 한 명 이상 선택해 주세요.'), { code: 'INPUT' });
      var depts = []; people.map(function (p) { return p.dept; }).concat($('ros').value ? [] : s.depts).forEach(function (d) { if (d && depts.indexOf(d) < 0) depts.push(d); });
      depts.sort(byDept);
      var r = await api('saveSession', { id: id || undefined, people: on.map(function (p) { return { dept: p.dept, school: p.school, name: p.name }; }),
        session: { title: f.elements.title.value, host: f.elements.host.value, date: f.elements.date.value, type: type(), askSchool: f.elements.askSchool.checked, rosterId: $('ros').value, depts: depts } });
      toast('저장했습니다.'); go('s/' + r.id);
    });
  };
  await load(true);
}

/* ── 등록부 보기 ── */
function qrSvg(url) {
  var q = qrcode(0, 'M'); q.addData(url); q.make();
  var n = q.getModuleCount(), d = '';
  for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + 4) + ' ' + (r + 4) + 'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + 8) + ' ' + (n + 8) + '" shape-rendering="crispEdges" role="img" aria-label="등록 QR코드"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
}
function save(name, blob) {
  var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|#&']/g, ' ').replace(/\s+/g, ' ').trim(); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
}
function printNow(html) { $('print').innerHTML = html; setTimeout(function () { window.print(); }, 50); }
window.addEventListener('afterprint', function () { $('print').innerHTML = ''; });

async function viewSession(id, my) {
  var d = await api('session', { id: id, signs: true });
  if (my !== turn) return;
  var s = d.session, tab = 'all', url = new URL('sign.html?r=' + s.id, location.href.split('#')[0]).href, qr = qrSvg(url), ext = s.type === 'external';
  var org = function (p) { return ext ? p.school : p.dept; };

  app.innerHTML = '<div class="stack"><p><a href="#">등록부 목록</a></p><div class="row sp"><div><h1>' + h(s.title) + '</h1><p class="sub">' + h(dateText(s.date)) + ', 주관 ' + h(s.host) + ', ' + (ext ? '외부 연수' : '내부 연수') + '</p></div><div class="row"><button id="edit">내용·대상자 고치기</button><button id="st"></button></div></div>' +
    '<div class="detail"><div class="card stack qr"><div id="qr">' + qr + '</div><a href="' + h(url) + '" target="_blank" rel="noopener">등록 화면 열어 보기</a><div class="row"><button class="sm" id="qp">QR 안내문 인쇄</button><button class="sm" id="qd">QR 그림 저장</button><button class="sm" id="qc">주소 복사</button></div>' + (location.protocol === 'file:' && !DEMO ? '<p class="err">이 컴퓨터의 파일로 열어 QR 주소를 휴대폰에서 열 수 없습니다. 인터넷에 올린 주소로 접속해 주세요.</p>' : '') + '</div>' +
    '<div class="stack"><div class="card stack"><div id="sum" class="stack"></div><div class="row"><button class="main" id="pr">등록부 인쇄·PDF 저장</button><button id="xl">엑셀로 받기</button></div><label class="c small"><input type="checkbox" id="blank" checked> 인쇄할 때 미등록자도 빈 서명 칸으로 넣기</label></div>' +
    '<div id="extra"></div><div class="card"><div class="row" id="tabs"></div><div class="tw" id="tb"></div></div><p><button class="link bad" id="del">이 등록부와 서명 모두 삭제</button></p></div></div></div>';

  function sorted() { // 명단 순서대로, 등록 기록을 붙임
    var by = {}; d.regs.forEach(function (r) { if (r.targetId) by[r.targetId] = r; });
    return d.targets.length ? d.targets.map(function (t) { return { t: t, r: by[t.id] }; }) : d.regs.map(function (r) { return { t: r, r: r }; });
  }
  function extras() { return d.targets.length ? d.regs.filter(function (r) { return !r.targetId; }) : []; }
  function draw() {
    var rows = sorted(), done = rows.filter(function (x) { return x.r; }).length, ex = extras();
    $('st').textContent = s.status === 'open' ? '등록 마감하기' : '등록 다시 열기';
    $('sum').innerHTML = '<div class="row sp"><h2 class="num">' + (d.targets.length ? done + ' / ' + rows.length + '명 등록' : done + '명 등록') + '</h2><span class="tag ' + (s.status === 'open' ? '' : 'off') + '">' + (s.status === 'open' ? '등록 중' : '마감') + '</span></div>' + (d.targets.length ? '<div class="bar"><i style="width:' + (done / rows.length * 100) + '%"></i></div>' : '');
    $('extra').innerHTML = ex.length ? '<div class="card"><h2>명단 외 등록 ' + ex.length + '명</h2><p class="sub small">확인한 뒤 명단에 포함하거나 삭제해 주세요. 포함하지 않으면 인쇄와 엑셀에 나오지 않습니다.</p><ul class="list">' + ex.map(function (r) {
      var like = rows.filter(function (x) { return !x.r && Core.norm(x.t.name) === Core.norm(r.name); });
      return '<li class="row sp"><div class="row">' + signSvg(d.signs[r.id]) + '<div><b>' + h(r.name) + '</b> <span class="sub">' + h(org(r)) + '</span></div></div><div class="row">' +
        like.map(function (x) { return '<button class="sm main" data-inc="' + r.id + '" data-t="' + x.t.id + '">명단의 ' + h(org(x.t)) + ' ' + h(x.t.name) + ' 선생님과 같은 사람</button>'; }).join('') +
        '<button class="sm" data-inc="' + r.id + '">명단에 추가</button><button class="sm bad" data-del="' + r.id + '">삭제</button></div></li>';
    }).join('') + '</ul></div>' : '';
    $('tabs').innerHTML = [['all', '전체 ' + rows.length], ['no', '미등록 ' + (rows.length - done)], ['yes', '등록 ' + done]].map(function (t) { return '<button class="sm ' + (tab === t[0] ? 'main' : '') + '" data-tab="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + '</button>'; }).join('');
    var list = rows.filter(function (x) { return tab === 'all' || !!x.r === (tab === 'yes'); });
    $('tb').innerHTML = list.length ? '<table class="t"><thead><tr><th>' + (ext ? '소속 학교' : '부서') + '</th>' + (!ext && s.askSchool ? '<th>소속 학교</th>' : '') + '<th>성명</th><th>서명</th><th>등록 시각</th><th></th></tr></thead><tbody>' + list.map(function (x) {
      return '<tr><td>' + h(org(x.t)) + '</td>' + (!ext && s.askSchool ? '<td>' + h(x.r ? x.r.school : x.t.school) + '</td>' : '') + '<td><b>' + h(x.t.name) + '</b></td><td>' + (x.r ? signSvg(d.signs[x.r.id]) : '<span class="tag off">미등록</span>') + '</td><td class="num sub small">' + (x.r ? h(x.r.at.slice(5, 16)) : '') + '</td><td>' + (x.r ? '<button class="sm bad" data-del="' + x.r.id + '">서명 삭제</button>' : '') + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p class="sub" style="padding-top:1rem">해당하는 사람이 없습니다.</p>';
  }
  async function reload() { var n = await api('session', { id: id, signs: true }); if (my !== turn) return; d = n; s = d.session; draw(); }
  draw();
  timer = setInterval(function () { if (!document.hidden && !$('dlg').open && s.status === 'open') reload().catch(function (e) { if (e.code === 'LOGIN') { clearInterval(timer); Store.set('token', ''); me = null; route(); } }); }, 15000);

  app.onclick = function (e) {
    var b = e.target.closest('button'); if (!b || my !== turn) return;
    if (b.dataset.tab) { tab = b.dataset.tab; return draw(); }
    if (b.dataset.inc) return busy(b, async function () { await api('includeReg', { id: id, regId: b.dataset.inc, targetId: b.dataset.t }); await reload(); toast('명단에 포함했습니다.'); });
    if (b.dataset.del) return ask('서명을 삭제할까요?', '삭제한 서명은 되돌릴 수 없습니다. 본인이 QR로 다시 등록할 수 있습니다.', '삭제').then(function (y) { if (y) busy(b, async function () { await api('deleteReg', { id: id, regId: b.dataset.del }); await reload(); }); });
  };
  $('edit').onclick = function () { go('edit/' + id); };
  $('st').onclick = function () { busy(this, async function () { await api('setStatus', { id: id, status: s.status === 'open' ? 'closed' : 'open' }); await reload(); }); };
  $('del').onclick = function () { ask('등록부를 삭제할까요?', '"' + s.title + '" 등록부와 서명 ' + d.regs.length + '건이 모두 지워지고 되돌릴 수 없습니다.', '모두 삭제').then(function (y) { if (y) busy($('del'), async function () { await api('deleteSession', { id: id }); toast('삭제했습니다.'); go(''); }); }); };
  $('qc').onclick = function () { navigator.clipboard.writeText(url).then(function () { toast('등록 주소를 복사했습니다.'); }, function () { toast('복사하지 못했습니다. 등록 화면을 열어 주소를 복사해 주세요.'); }); };
  $('qd').onclick = function () {
    var im = new Image(); im.onload = function () {
      var c = document.createElement('canvas'); c.width = c.height = 1000; var x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(im, 0, 0, 1000, 1000);
      c.toBlob(function (b) { save('QR ' + s.title + '.png', b); });
    };
    im.src = 'data:image/svg+xml,' + encodeURIComponent(qr.replace('<svg ', '<svg width="1000" height="1000" '));
  };
  $('qp').onclick = function () { printNow('<div class="poster"><h1>' + h(s.title) + '</h1><p>' + h(dateText(s.date)) + '<br>주관: ' + h(s.host) + '</p>' + qr + '<p>휴대폰 카메라로 QR코드를 찍어 등록해 주세요</p></div>'); };
  $('pr').onclick = function () { printNow(printBook(s, sorted().filter(function (x) { return x.r || $('blank').checked; }), d.signs)); };
  $('xl').onclick = function () {
    var head = ['연번'].concat(ext ? ['소속 학교'] : s.askSchool ? ['부서', '소속 학교'] : ['부서'], ['성명', '등록 여부', '등록 시각']);
    var rows = sorted().map(function (x, i) { var sc = x.r && x.r.school || x.t.school; return [i + 1].concat(ext ? [sc] : s.askSchool ? [x.t.dept, sc] : [x.t.dept], [x.t.name, x.r ? '등록' : '미등록', x.r ? x.r.at : '']); });
    var ws = XLSX.utils.aoa_to_sheet([[s.title], ['주관부서: ' + s.host, '', '', '실시 날짜: ' + dateText(s.date)], head].concat(rows));
    ws['!cols'] = head.map(function (x) { return { wch: x === '연번' ? 6 : x === '등록 시각' ? 20 : 16 }; });
    var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '등록부');
    save('연수등록부 ' + s.title + ' ' + s.date + '.xlsx', new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })]));
  };
}
// 인쇄용: 한 쪽에 22줄, 열이 넉넉하면 좌우 2단
function printBook(s, rows, signs) {
  var ext = s.type === 'external', both = !ext && s.askSchool, side = both ? 1 : 2, per = 22 * side, out = '', pages = Math.max(1, Math.ceil(rows.length / per));
  var head = '<th style="width:11mm">연번</th>' + (both ? '<th>부서</th>' : '') + (ext || both ? '<th>소속 학교</th>' : '<th>부서</th>') + '<th>성명</th><th>서명</th>';
  var cell = function (x, i) {
    if (!x) return '<td></td><td></td><td></td><td></td>' + (both ? '<td></td>' : '');
    var sc = x.r && x.r.school || x.t.school;
    return '<td>' + (i + 1) + '</td>' + (both ? '<td>' + h(x.t.dept) + '</td>' : '') + '<td>' + h(ext || both ? sc : x.t.dept) + '</td><td>' + h(x.t.name) + '</td><td>' + (x.r ? signSvg(signs[x.r.id]) : '') + '</td>';
  };
  for (var p = 0; p < pages; p++) {
    var body = '', n = Math.min(22, Math.max(1, rows.length - p * per));
    for (var r = 0; r < n; r++) { body += '<tr>'; for (var k = 0; k < side; k++) { var i = p * per + k * 22 + r; body += cell(rows[i], i); } body += '</tr>'; }
    out += '<div class="pg"><h1>' + h(s.title) + ' 등록부</h1><div class="meta"><span>주관부서: ' + h(s.host) + '</span><span>실시 날짜: ' + h(dateText(s.date)) + '</span></div><table><thead><tr>' + (side === 2 ? head + head : head) + '</tr></thead><tbody>' + body + '</tbody></table><p class="no">' + (p + 1) + ' / ' + pages + '</p></div>';
  }
  return out;
}

/* ── 명단 ── */
function viewRosters() {
  app.innerHTML = '<div class="stack"><div class="row sp"><h1>명단</h1><button class="main" id="new">엑셀·한글 명단 올리기</button></div>' + (home.rosters.length ? '<ul class="list card">' + home.rosters.map(function (r) {
    return '<li class="row sp"><div style="flex:1 1 240px"><b>' + h(r.title) + '</b> <span class="num">' + r.count + '명</span><p class="sub small">' + h(r.ownerName) + ' 올림, ' + h(r.at.slice(0, 10)) + '</p></div><div class="row"><span class="tag ' + (r.shared ? '' : 'off') + '">' + (r.shared ? '모든 담당자와 함께 사용' : '나만 사용') + '</span>' + (canEdit(r) ? '<button class="sm" data-e="' + r.id + '">고치기</button><button class="sm bad" data-d="' + r.id + '">삭제</button>' : '') + '</div></li>';
  }).join('') + '</ul>' : '<p class="card">올린 명단이 없습니다. 부서와 성명이 표로 정리된 파일을 올려 주세요.</p>') + '</div>';
  $('new').onclick = function () { go('roster/new'); };
  app.onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.e) go('roster/' + b.dataset.e);
    if (b.dataset.d) ask('명단을 삭제할까요?', '이미 만든 등록부의 대상자와 서명은 그대로 남습니다.', '삭제').then(function (y) { if (y) busy(b, async function () { await api('deleteRoster', { id: b.dataset.d }); route(); }); });
  };
}
async function viewRoster(id, my) {
  var isNew = id === 'new', cur = isNew ? { roster: { title: '', shared: true }, people: [] } : await api('roster', { id: id });
  if (my !== turn) return;
  var people = cur.people.map(function (p) { return { dept: p.dept, school: p.school, name: p.name }; }), q = '', dirty = false;
  var mine = home.rosters.filter(canEdit);
  app.onclick = null;
  app.innerHTML = '<form id="f" class="stack"><h1>엑셀·한글 명단 올리기</h1>' +
    '<div class="card stack"><label class="f">작업할 명단<select id="which"><option value="new">새 명단 만들기</option>' + mine.map(function (r) { return '<option value="' + r.id + '"' + (r.id === id ? ' selected' : '') + '>' + h(r.title) + ' (' + r.count + '명) 고치기</option>'; }).join('') + '</select></label>' +
    '<div class="drop" id="drop"><p><b>명단 파일을 여기에 끌어다 놓으세요</b></p><p class="sub small" style="margin:.4rem 0 .8rem">엑셀(.xlsx, .xls, .csv), 한글(.hwp, .hwpx)<br>파일은 전송되지 않고, 읽은 이름과 소속만 저장됩니다.</p><button type="button" id="pick">파일 고르기</button><input type="file" id="file" accept=".xlsx,.xls,.xlsm,.csv,.hwp,.hwpx" hidden></div><div id="map" class="stack"></div></div>' +
    '<div class="card stack"><div class="grid"><label class="f">명단 이름<input id="title" maxlength="60" value="' + h(cur.roster.title) + '" placeholder="예: 2027 교직원 명단"></label><label class="f">이름·소속 찾기<input id="q" type="search" autocomplete="off"></label></div><label class="c"><input type="checkbox" id="shared"' + (cur.roster.shared ? ' checked' : '') + '> 모든 담당자와 함께 사용</label>' +
    '<div class="row sp"><h2 id="n" class="num" aria-live="polite"></h2><div class="row"><button type="button" class="sm" id="add">한 명 추가</button><button type="button" class="sm bad" id="delSel" disabled>선택한 사람 삭제</button></div></div><p class="err" id="warn"></p><div class="tw" id="tb" style="max-height:60vh;overflow:auto"></div></div>' +
    '<p class="err" data-main role="alert"></p><div class="row sticky"><button class="main" id="ok">명단 저장하기</button><button type="button" id="back">명단 목록으로</button><span class="sub small">추가·수정·삭제한 내용은 저장해야 반영됩니다.</span></div>' +
    (isNew ? '' : '<p><button type="button" class="link bad" id="delAll">이 명단 전체 삭제</button></p>') + '</form>';

  function shown() { return people.filter(function (p) { return p.fresh || !q || (p.dept + p.school + p.name).replace(/\s/g, '').indexOf(q) >= 0; }); }
  function cnt() {
    var x = people.filter(function (p) { return p.name && !p.dept && !p.school; }).length, s = people.filter(function (p) { return p.sel; }).length;
    $('n').textContent = people.filter(function (p) { return p.name; }).length + '명';
    $('warn').textContent = x ? '부서나 소속 학교가 비어 있는 사람이 ' + x + '명 있습니다. 채워 넣어야 QR 등록 때 명단과 맞춰집니다.' : '';
    $('delSel').disabled = !s; $('delSel').textContent = s ? '선택한 ' + s + '명 삭제' : '선택한 사람 삭제';
    var all = $('selAll'), v = shown(), on = v.filter(function (p) { return p.sel; }).length;
    if (all) { all.checked = on > 0 && on === v.length; all.indeterminate = on > 0 && on < v.length; }
  }
  function table() {
    var v = shown();
    $('tb').innerHTML = v.length ? '<table class="t"><thead><tr><th><input type="checkbox" id="selAll" aria-label="보이는 사람 모두 선택"></th><th>부서</th><th>소속 학교</th><th>성명</th><th></th></tr></thead><tbody>' + v.map(function (p) {
      var i = people.indexOf(p);
      return '<tr><td><input type="checkbox" data-s="' + i + '" aria-label="' + h(p.name) + ' 선택"' + (p.sel ? ' checked' : '') + '></td>' + [['dept', '부서'], ['school', '소속 학교'], ['name', '성명']].map(function (k) { return '<td style="min-width:120px"><input data-i="' + i + '" data-k="' + k[0] + '" aria-label="' + k[1] + '" value="' + h(p[k[0]]) + '"></td>'; }).join('') + '<td><button type="button" class="sm bad" data-x="' + i + '">삭제</button></td></tr>';
    }).join('') + '</tbody></table>' : '<p class="sub">' + (people.length ? '찾는 사람이 없습니다.' : '파일을 올리거나 ‘한 명 추가’를 눌러 명단을 만드세요.') + '</p>';
    cnt();
  }
  $('tb').oninput = function (e) { var t = e.target; if (!t.dataset.k) return; people[t.dataset.i][t.dataset.k] = t.value; dirty = true; cnt(); };
  $('tb').onchange = function (e) {
    var t = e.target;
    if (t.id === 'selAll') { shown().forEach(function (p) { p.sel = t.checked; }); table(); }
    else if (t.dataset.s) { people[t.dataset.s].sel = t.checked; cnt(); }
  };
  $('tb').onkeydown = function (e) { if (e.key === 'Enter' && e.target.dataset.k) e.preventDefault(); };
  $('tb').onclick = function (e) { var b = e.target.closest('[data-x]'); if (b) { people.splice(b.dataset.x, 1); dirty = true; table(); } };
  $('q').oninput = function () { q = this.value.replace(/\s/g, ''); people.forEach(function (p) { p.fresh = false; p.sel = false; }); table(); };
  $('q').onkeydown = function (e) { if (e.key === 'Enter') e.preventDefault(); };
  $('add').onclick = function () {
    q = $('q').value = ''; people.push({ dept: '', school: '', name: '', fresh: true }); dirty = true; table();
    $('tb').querySelector('tbody tr:last-child [data-k]').focus();
  };
  $('delSel').onclick = function () { people = people.filter(function (p) { return !p.sel; }); dirty = true; table(); };
  table();

  function leave(to) { if (!dirty) return go(to); return ask('저장하지 않고 나갈까요?', '추가·수정·삭제한 내용이 저장되지 않습니다.', '저장하지 않고 나가기').then(function (y) { if (y) go(to); return y; }); }
  $('which').onchange = function () { var s = this, r = leave('roster/' + s.value); if (r) r.then(function (y) { if (!y) s.value = id; }); };
  $('back').onclick = function () { leave('rosters'); };
  if (!isNew) $('delAll').onclick = function () { ask('명단을 삭제할까요?', '"' + cur.roster.title + '" 명단 전체가 지워집니다. 이미 만든 등록부의 대상자와 서명은 그대로 남습니다.', '삭제').then(function (y) { if (y) busy($('delAll'), async function () { await api('deleteRoster', { id: id }); toast('명단을 삭제했습니다.'); go('rosters'); }); }); };

  function mapping(tables, fname) {
    var gs = tables.map(function (t) { return FileRead.guess(t.grid); }), best = 0, most = -1, mode = 'add';
    var base = people.filter(function (p) { return p.name || p.dept || p.school; });
    tables.forEach(function (t, i) { var n = FileRead.extract(t.grid, gs[i], true).length; if (n > most) { most = n; best = i; } });
    function show(i) {
      var g = tables[i].grid, m = gs[i], w = Math.max.apply(null, g.map(function (r) { return r.length; }));
      var hd = m.head >= 0 ? g[m.head] : g[0], b = m.blocks[0], opts = function (v, none) { var o = '<option value="-1">' + none + '</option>'; for (var c = 0; c < w; c++) o += '<option value="' + c + '"' + (c === v ? ' selected' : '') + '>' + (c + 1) + '번째 열' + (hd[c] ? ': ' + h(hd[c].slice(0, 14)) : '') + '</option>'; return o; };
      $('map').innerHTML = '<p><b>' + h(fname) + '</b> <span id="res" class="sub"></span></p>' +
        (base.length ? '<div class="modes" role="radiogroup" aria-label="파일을 넣는 방법"><label class="c"><input type="radio" name="mode" value="add"' + (mode === 'add' ? ' checked' : '') + '> <span><b>추가</b>: 명단에 없는 사람만 넣기</span></label><label class="c"><input type="radio" name="mode" value="over"' + (mode === 'over' ? ' checked' : '') + '> <span><b>덮어쓰기</b>: 이름이 같으면 부서·학교를 파일 내용으로 고치고, 없는 사람은 넣기</span></label><label class="c"><input type="radio" name="mode" value="new"' + (mode === 'new' ? ' checked' : '') + '> <span><b>모두 바꾸기</b>: 지금 명단을 지우고 파일 내용만 남기기</span></label></div>' : '') +
        '<div class="grid">' + (tables.length > 1 ? '<label class="f">명단이 있는 표<select id="mt">' + tables.map(function (t, k) { return '<option value="' + k + '"' + (k === i ? ' selected' : '') + '>' + h(t.name) + ' (' + t.grid.length + '줄)</option>'; }).join('') + '</select></label>' : '') +
        '<label class="f">성명 열<select data-m="name">' + opts(b.name, '선택하세요') + '</select></label><label class="f">부서 열<select data-m="dept">' + opts(b.dept, '없음') + '</select></label><label class="f">소속 학교 열<select data-m="school">' + opts(b.school, '없음') + '</select></label></div>' +
        '<label class="c"><input type="checkbox" id="fill" checked> 비어 있는 소속은 바로 위 사람과 같게 채우기</label>' + (m.blocks.length > 1 ? '<p class="small sub">옆으로 나뉜 명단 ' + m.blocks.length + '묶음을 함께 읽었습니다.</p>' : '');
      function apply() {
        var read = FileRead.extract(g, m, $('fill').checked).map(function (p) { return { dept: Core.clean(p.dept, 40), school: Core.clean(p.school, 40), name: p.name }; });
        var key = function (p) { return Core.norm(p.dept) + '|' + Core.norm(p.school) + '|' + Core.norm(p.name); }, have = {}, add = read;
        var keep = [], fixed = 0, twins = {};
        if (base.length && mode !== 'new') {
          keep = base.map(function (p) { return Object.assign({}, p, { sel: false, fresh: false }); });
          keep.forEach(function (p) { have[key(p)] = 1; });
          add = read.filter(function (p) { return !have[key(p)]; });
          if (mode === 'over') {
            // 동명이인은 누구를 고칠지 알 수 없으므로 덮어쓰지 않고 추가
            var many = function (list) { var o = {}; list.forEach(function (p) { var n = Core.norm(p.name); o[n] = (o[n] || 0) + 1; }); return o; }, inBase = many(keep), inFile = many(read);
            add = add.filter(function (p) {
              var n = Core.norm(p.name);
              if (!inBase[n]) return true;
              if (inBase[n] > 1 || inFile[n] > 1) { twins[p.name] = 1; return true; }
              var o = keep.find(function (x) { return Core.norm(x.name) === n; }), was = key(o);
              if (p.dept) o.dept = p.dept;
              if (p.school) o.school = p.school;
              if (key(o) !== was) fixed++;
              return false;
            });
          }
        }
        people = keep.concat(add); dirty = true;
        var same = read.length - add.length - fixed, tw = Object.keys(twins);
        $('res').textContent = !keep.length ? read.length + '명을 읽었습니다.' : '추가 ' + add.length + '명' + (mode === 'over' ? ', 고침 ' + fixed + '명' : '') + ', 이미 같은 내용 ' + same + '명입니다.' + (tw.length ? ' 이름이 같은 사람이 여럿이라 고치지 않고 추가했습니다. 확인해 주세요: ' + tw.join(', ') : '');
        clearErr(); q = $('q').value = ''; table();
        if (!read.length) app.querySelector('.err[data-main]').textContent = '이름을 찾지 못했습니다. 성명 열을 직접 골라 주세요.';
        else if (b.dept < 0 && b.school < 0) app.querySelector('.err[data-main]').textContent = '부서나 소속 학교 열을 찾지 못했습니다. 위에서 열을 골라 주세요.';
      }
      if ($('mt')) $('mt').onchange = function () { show(+this.value); };
      $('fill').onchange = apply;
      $('map').querySelectorAll('[name=mode]').forEach(function (x) { x.onchange = function () { mode = x.value; apply(); }; });
      $('map').querySelectorAll('[data-m]').forEach(function (x) { x.onchange = function () { m.blocks = [b]; b[x.dataset.m] = +x.value; apply(); }; });
      apply();
    }
    if (!$('title').value) $('title').value = fname.replace(/\.[^.]+$/, '');
    show(best);
  }
  function take(file) { if (file) { clearErr(); busy($('pick'), async function () { mapping(await FileRead.read(file), file.name); }); } }
  $('pick').onclick = function () { $('file').click(); };
  $('file').onchange = function () { take(this.files[0]); this.value = ''; };
  var dr = $('drop');
  dr.ondragover = function (e) { e.preventDefault(); dr.classList.add('over'); };
  dr.ondragleave = function () { dr.classList.remove('over'); };
  dr.ondrop = function (e) { e.preventDefault(); dr.classList.remove('over'); take(e.dataTransfer.files[0]); };
  $('f').onsubmit = function (e) {
    e.preventDefault(); clearErr();
    busy($('ok'), async function () {
      var half = people.filter(function (p) { return !p.name.trim() && (p.dept.trim() || p.school.trim()); }).length;
      if (half) throw Object.assign(new Error('성명이 비어 있는 줄이 ' + half + '개 있습니다. 채우거나 삭제해 주세요.'), { code: 'INPUT' });
      var r = await api('saveRoster', { id: isNew ? undefined : id, title: $('title').value, shared: $('shared').checked, people: people.map(function (p) { return { dept: p.dept, school: p.school, name: p.name }; }) });
      dirty = false;
      // 같은 화면에 머물면서 저장된 내용으로 새로 고침
      var y = window.scrollY, ty = $('tb').scrollTop;
      history.replaceState(null, '', '#roster/' + r.id);
      await route();
      if ($('tb')) { $('tb').scrollTop = ty; window.scrollTo(0, y); }
      toast('명단을 저장했습니다.');
    });
  };
}

/* ── 설정 ── */
async function viewSettings(my) {
  var a = me.role === 'admin' ? await api('admin') : null;
  if (my !== turn) return;
  app.innerHTML = '<div class="stack"><div class="row sp"><h1>설정</h1></div><p class="err" data-main role="alert"></p><div class="card stack"><h2>내 계정</h2><p>' + h(me.dept) + ' ' + h(me.name) + (a ? ' (총괄 관리자)' : '') + '</p><div class="row"><button id="pw">비밀번호 바꾸기</button><button id="out">로그아웃</button></div></div>' +
    (a ? '<form class="card stack" id="af"><h2>학교 설정</h2><div class="grid"><label class="f">학교 이름<input name="schoolName" value="' + h(a.schoolName) + '"></label><label class="f">담당자 가입코드<input name="joinCode" value="' + h(a.joinCode) + '"></label></div><label class="f">서명 보유 기간(등록 화면 안내문에 표시)<input name="keep" value="' + h(a.keep) + '"></label><p class="small sub">가입코드를 아는 사람은 승인 없이 바로 담당자로 가입됩니다. 코드가 알려지면 여기서 바꿔 주세요.</p><button class="main">저장하기</button></form>' +
      '<div class="card"><h2>담당자</h2><ul class="list">' + a.users.map(function (u) { return '<li class="row sp"><div><b>' + h(u.name) + '</b> ' + h(u.dept) + ' <span class="sub small">' + h(u.loginId) + '</span>' + (u.role === 'admin' ? ' <span class="tag">총괄</span>' : '') + (u.active ? '' : ' <span class="tag bad">사용 중지</span>') + '</div>' + (u.id === me.id ? '' : '<div class="row"><button class="sm" data-pw="' + u.id + '">비밀번호 재설정</button><button class="sm" data-ac="' + u.id + '" data-v="' + (u.active ? '' : '1') + '">' + (u.active ? '사용 중지' : '다시 사용') + '</button><button class="sm bad" data-du="' + u.id + '">삭제</button></div>') + '</li>'; }).join('') + '</ul></div>' : '') + '</div>';
  $('out').onclick = function () { busy(this, async function () { await api('logout'); Store.set('token', ''); me = null; go(''); }); };
  $('pw').onclick = function () { ask('비밀번호 바꾸기', '새 비밀번호는 8자 이상으로 정해 주세요.', '바꾸기', [{ name: 'old', label: '현재 비밀번호', type: 'password' }, { name: 'pw', label: '새 비밀번호', type: 'password' }]).then(function (v) { if (v) busy(null, async function () { await api('changePw', v); clearErr(); toast('비밀번호를 바꿨습니다.'); }); }); };
  if (!a) return;
  $('af').onsubmit = function (e) { e.preventDefault(); clearErr(); busy(e.target.querySelector('.main'), async function () { await api('saveAdmin', Object.fromEntries(new FormData(e.target))); toast('저장했습니다.'); route(); }); };
  app.onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pw) ask('비밀번호 재설정', '임시 비밀번호를 정해 담당자에게 알려 주세요.', '재설정', [{ name: 'pw', label: '임시 비밀번호(8자 이상)' }]).then(function (v) { if (v) busy(b, async function () { await api('setUser', { userId: b.dataset.pw, pw: v.pw }); clearErr(); toast('비밀번호를 재설정했습니다.'); }); });
    if (b.dataset.du) {
      var u = a.users.find(function (x) { return x.id === b.dataset.du; }), own = function (x) { return x.ownerId === u.id; };
      var ns = home.sessions.filter(own).length, nr = home.rosters.filter(own).length, what = [ns ? '등록부 ' + ns + '개' : '', nr ? '명단 ' + nr + '개' : ''].filter(Boolean).join('와 ');
      ask('담당자를 삭제할까요?', u.dept + ' ' + u.name + '(' + u.loginId + ') 계정이 지워지고 더는 로그인할 수 없습니다. ' + (what ? '만든 ' + what + '는 서명까지 그대로 두고 ' + me.name + ' 선생님에게 넘깁니다. ' : '') + '삭제는 되돌릴 수 없습니다.', '삭제').then(function (y) {
        if (y) busy(b, async function () { await api('deleteUser', { userId: u.id }); toast('담당자를 삭제했습니다.'); route(); });
      });
    }
    if (b.dataset.ac) busy(b, async function () { await api('setUser', { userId: b.dataset.ac, active: !!b.dataset.v }); route(); });
  };
}
route();
