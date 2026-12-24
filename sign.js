/* QR로 들어온 참석자 화면 */
(async function () {
  var app = document.getElementById('app'), id = new URLSearchParams(location.search).get('r') || '', info;
  function message(title, text) { app.innerHTML = '<div class="card stack"><h1>' + h(title) + '</h1><p>' + h(text) + '</p></div>'; }
  try { info = (await api('info', { id: id })).info; }
  catch (e) {
    return message('등록부를 열 수 없습니다', DEMO ? '지금은 체험 모드라서 등록부를 만든 컴퓨터의 브라우저에서만 열립니다. 휴대폰으로 등록받으려면 설치 안내서(README)의 순서를 마쳐 주세요.' : e.message);
  }
  document.title = info.title + ' 등록';
  if (info.status !== 'open') return message('등록이 마감되었습니다', info.title + ' 등록이 필요하면 연수 담당자(' + info.host + ')에게 문의해 주세요.');
  var ext = info.type === 'external';

  app.innerHTML =
    '<form class="stack" id="f" novalidate><header><p class="sub brand"><img class="logo" src="logo.png" alt="교표">' + h(info.schoolName) + ' 연수등록부</p><h1>' + h(info.title) + '</h1><p>' + h(dateText(info.date)) + '<br>주관: ' + h(info.host) + '</p></header>' +
    '<div class="card stack">' +
    (ext ? '' : '<label class="f">부서<select id="dept"><option value="">부서를 선택하세요</option>' + info.depts.map(function (d) { return '<option>' + h(d) + '</option>'; }).join('') + '<option value="*">목록에 없음(직접 입력)</option></select></label>' +
      '<label class="f" id="etcBox" hidden>부서 직접 입력<input id="etc" maxlength="40"></label>') +
    (info.askSchool ? '<label class="f">소속 학교<input id="school" maxlength="40" autocomplete="organization" placeholder="예: 한빛고등학교"></label>' : '') +
    '<label class="f">성명<input id="name" maxlength="40" autocomplete="name"></label>' +
    '<div><div class="row sp"><b id="sl">서명</b><button type="button" class="sm" id="clear">지우고 다시 쓰기</button></div>' +
    '<div class="pad"><canvas id="cv" aria-labelledby="sl"></canvas><span id="ph">여기에 손가락이나 펜으로 서명하세요</span></div></div></div>' +
    '<div class="card stack small"><p><b>개인정보 수집·이용 안내</b><br>항목: ' + (ext ? '' : '부서, ') + (info.askSchool ? '소속 학교, ' : '') + '성명, 서명, 등록 시각<br>목적: 연수 참석 확인<br>보유 기간: ' + h(info.keep) + '<br>동의하지 않을 수 있으며, 이 경우 QR 등록 대신 담당자에게 다른 방법을 문의해 주세요.</p>' +
    '<label class="c"><input type="checkbox" id="agree"> <b>수집·이용에 동의합니다</b></label></div>' +
    '<p class="err" id="err" role="alert"></p><button class="main" id="go">등록하기</button></form>';

  var $ = function (x) { return document.getElementById(x); };
  var err = function (t) { $('err').textContent = t; if (t) $('err').scrollIntoView({ block: 'center' }); };
  if (!ext) $('dept').onchange = function () { $('etcBox').hidden = this.value !== '*'; if (this.value === '*') $('etc').focus(); };

  /* 서명판: 600×240 좌표의 선으로 저장해 화면 크기와 상관없이 선명함 */
  var cv = $('cv'), cx = cv.getContext('2d'), strokes = [], cur = null;
  function draw() {
    var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    cx.setTransform(cv.width / 600, 0, 0, cv.height / 240, 0, 0);
    cx.lineWidth = 7; cx.lineCap = cx.lineJoin = 'round'; cx.strokeStyle = '#10202a';
    strokes.forEach(function (s) { cx.beginPath(); s.forEach(function (p, i) { i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]); }); cx.stroke(); });
    $('ph').hidden = !!strokes.length;
  }
  function pt(e) {
    var r = cv.getBoundingClientRect(), lim = function (v, m) { return Math.max(0, Math.min(m, Math.round(v))); };
    return [lim((e.clientX - r.left) / r.width * 600, 600), lim((e.clientY - r.top) / r.height * 240, 240)];
  }
  cv.onpointerdown = function (e) {
    if (cur) return;
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    var p = pt(e); cur = { id: e.pointerId, s: [p, [p[0] + 1, p[1]]] }; strokes.push(cur.s); draw();
  };
  cv.onpointermove = function (e) {
    if (!cur || e.pointerId !== cur.id) return;
    (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]).forEach(function (x) {
      var p = pt(x), l = cur.s[cur.s.length - 1];
      if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= 4) cur.s.push(p);
    });
    draw();
  };
  cv.onpointerup = cv.onpointercancel = function (e) { if (cur && e.pointerId === cur.id) cur = null; };
  $('clear').onclick = function () { strokes = []; cur = null; draw(); };
  window.addEventListener('resize', draw); draw();
  function inkLength() {
    return strokes.reduce(function (n, s) { for (var i = 1; i < s.length; i++) n += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); return n; }, 0);
  }

  var rid = '', confirmed = '';
  for (var i = 0; i < 20; i++) rid += (Math.random() * 16 | 0).toString(16);

  $('f').onsubmit = async function (e) {
    e.preventDefault(); err('');
    var d = { id: id, rid: rid, name: $('name').value.trim(), agree: $('agree').checked };
    if (!ext) { d.dept = $('dept').value === '*' ? $('etc').value.trim() : $('dept').value; if (!d.dept) return err('부서를 선택해 주세요.'); }
    if (info.askSchool) { d.school = $('school').value.trim(); if (!d.school) return err('소속 학교를 입력해 주세요.'); }
    if (d.name.length < 2) return err('성명을 입력해 주세요.');
    if (inkLength() < 80) return err('서명란에 서명해 주세요.');
    if (!d.agree) return err('개인정보 수집·이용에 동의해 주세요.');
    d.sign = strokes.map(function (s) { return 'M' + s.map(function (p) { return p[0] + ' ' + p[1]; }).join('L'); }).join('');
    var who = [d.dept, d.school, d.name].filter(Boolean).join(' ');
    d.confirmed = confirmed === who;
    $('go').disabled = true; $('go').textContent = '등록하는 중입니다';
    try {
      var r = await api('register', d);
      app.innerHTML = '<div class="card stack" style="text-align:center"><div class="stamp" aria-hidden="true">등록</div><h1>등록되었습니다</h1><p><b>' + h(who) + '</b><br>' + h(info.title) + '</p>' + signSvg(d.sign).replace('class="sig"', 'class="sig" style="width:200px;height:80px;margin:auto"') + (r.listed ? '' : '<p class="sub">명단에 없는 이름이라 담당자가 확인할 예정입니다.</p>') + '<p class="sub">이 창은 닫아도 됩니다.</p></div>';
      scrollTo(0, 0);
      return;
    } catch (x) {
      $('go').textContent = '등록하기';
      if (x.code === 'CONFIRM') {
        confirmed = who; $('go').textContent = '입력한 내용이 맞습니다. 등록하기';
        err('명단에서 "' + who + '" 선생님을 찾지 못했습니다. 부서와 성명을 확인하고, 맞으면 아래 버튼을 한 번 더 눌러 주세요.'.replace('부서와', ext ? '학교와' : '부서와'));
      } else err(x.message);
    }
    $('go').disabled = false;
  };
})();
