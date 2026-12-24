/* 연수등록부 공통 처리 (core)
 * 구글 Apps Script(서버)와 체험 모드(브라우저)가 똑같이 쓰는 부분입니다.
 * env: db(all/add/update/removeWhere/signs), hash, uuid, now, cache(get/put/del), prop(get/set), lock */
var Core = (function () {
  var LIMIT = { targets: 1500, regs: 2000, sign: 30000 };

  function Fail(msg, code) { this.message = msg; this.code = code || 'ERROR'; this.friendly = true; }
  function fail(msg, code) { throw new Fail(msg, code); }

  // 시트에서 수식으로 실행되지 않도록 앞의 = + - @ 를 떼고, 제어문자를 지우고, 길이를 제한
  function clean(v, max) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^[=+\-@'\s]+/, '').slice(0, max || 60);
  }
  function cleanName(v) {
    var s = clean(v, 40);
    return /^[가-힣\s]+$/.test(s) ? s.replace(/\s/g, '') : s;
  }
  function norm(v) { return String(v || '').replace(/\s/g, '').toLowerCase(); }
  function normSchool(v) {
    return norm(v).replace(/초등학교$/, '초').replace(/중학교$/, '중').replace(/고등학교$/, '고');
  }
  function yes(v) { return v === true || v === 'Y'; }
  function yn(v) { return v ? 'Y' : 'N'; }

  // 같은 소속·이름인지 비교하는 열쇠: 외부 연수는 학교, 내부 연수는 부서 기준
  function keyOf(s, p) {
    return (s.type === 'external' ? normSchool(p.school) : norm(p.dept)) + '|' + norm(p.name);
  }

  function handle(env, req) {
    try {
      var fn = actions[req && req.action];
      if (!fn) fail('알 수 없는 요청입니다.');
      var run = function () {
        var user = null;
        if (!fn.open) user = auth(env, req.token);
        if (fn.admin && user.role !== 'admin') fail('총괄 관리자만 할 수 있습니다.');
        var out = fn(env, req, user) || {};
        out.ok = true;
        return out;
      };
      return fn.write ? env.lock(run) : run();
    } catch (e) {
      if (e && e.friendly) return { ok: false, error: e.message, code: e.code };
      if (env.log) env.log(e);
      return { ok: false, error: '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', code: 'SERVER' };
    }
  }

  function auth(env, token) {
    var id = token && /^[a-z0-9]{20,}$/.test(token) ? env.cache.get('tok_' + token) : null;
    var u = id && find(env.db.all('담당자'), id);
    if (!u || u.active !== 'Y') fail('로그인 시간이 지났습니다. 다시 로그인해 주세요.', 'LOGIN');
    return u;
  }
  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function newId(env, n) { return env.uuid().replace(/-/g, '').slice(0, n || 12); }
  function login(env, u) {
    var t = newId(env, 32) + newId(env, 32);
    env.cache.put('tok_' + t, u.id, 21600);
    return { token: t, user: { id: u.id, name: u.name, dept: u.dept, role: u.role } };
  }
  function throttle(env, key, max) {
    var n = Number(env.cache.get('try_' + key) || 0);
    if (n >= max) fail('여러 번 틀렸습니다. 10분 뒤에 다시 시도해 주세요.');
    return function () { env.cache.put('try_' + key, String(n + 1), 600); };
  }
  function checkPw(pw) {
    if (typeof pw !== 'string' || pw.length < 8 || pw.length > 100) fail('비밀번호는 8자 이상으로 정해 주세요.');
  }

  function mySession(env, user, id) {
    var s = find(env.db.all('연수'), id);
    if (!s) fail('등록부를 찾을 수 없습니다.');
    if (s.ownerId !== user.id && user.role !== 'admin') fail('이 등록부를 만든 담당자만 볼 수 있습니다.');
    return s;
  }
  function of(list, field, value) { return list.filter(function (x) { return x[field] === value; }); }
  function viewSession(s) {
    return { id: s.id, title: s.title, host: s.host, date: s.date, type: s.type, askSchool: yes(s.askSchool),
      status: s.status, ownerId: s.ownerId, ownerName: s.ownerName, rosterId: s.rosterId,
      depts: s.depts ? JSON.parse(s.depts) : [] };
  }
  function readSession(req, old) {
    var d = req.session || {};
    var out = { title: clean(d.title, 100), host: clean(d.host, 60), date: String(d.date || ''),
      type: d.type === 'external' ? 'external' : 'internal' };
    out.askSchool = yn(out.type === 'external' || d.askSchool);
    if (!out.title) fail('연수명을 입력해 주세요.');
    if (!out.host) fail('주관부서를 입력해 주세요.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(out.date)) fail('실시 날짜를 선택해 주세요.');
    out.rosterId = clean(d.rosterId, 20);
    var depts = [];
    (Array.isArray(d.depts) ? d.depts : []).slice(0, 150).forEach(function (x) {
      x = clean(x, 40);
      if (x && depts.indexOf(x) < 0) depts.push(x);
    });
    out.depts = out.type === 'external' ? '[]' : JSON.stringify(depts);
    if (out.type === 'internal' && !depts.length) fail('부서 목록이 없습니다. 부서가 들어 있는 명단을 선택해 주세요.');
    return out;
  }
  function readPeople(list, max) {
    if (!Array.isArray(list)) return [];
    if (list.length > max) fail('한 번에 ' + max + '명까지 넣을 수 있습니다.');
    return list.map(function (p) {
      return { dept: clean(p.dept, 40), school: clean(p.school, 40), name: cleanName(p.name) };
    }).filter(function (p) { return p.name; });
  }
  function publicInfo(env, id) {
    if (!/^[a-z0-9]{8,20}$/.test(String(id || ''))) return null;
    var hit = env.cache.get('pub_' + id);
    if (hit) return JSON.parse(hit);
    var s = find(env.db.all('연수'), id);
    if (!s) return null;
    var v = viewSession(s);
    var info = { id: v.id, title: v.title, host: v.host, date: v.date, type: v.type, askSchool: v.askSchool,
      status: v.status, depts: v.depts, schoolName: env.prop.get('SCHOOL_NAME') || '',
      keep: env.prop.get('KEEP_TEXT') || '연수 실적 확인이 끝날 때까지' };
    env.cache.put('pub_' + id, JSON.stringify(info), 300);
    return info;
  }
  function openTarget(targets, regs, test) {
    var used = {};
    regs.forEach(function (r) { if (r.targetId) used[r.targetId] = 1; });
    return targets.filter(function (t) { return !used[t.id] && test(t); });
  }

  var actions = {
    /* ── 누구나 (QR 접속자) ── */
    info: function (env, req) {
      var i = publicInfo(env, req.id);
      if (!i) fail('등록부를 찾을 수 없습니다. QR코드를 다시 찍어 주세요.', 'NOTFOUND');
      return { info: i };
    },

    register: function (env, req) {
      var i = publicInfo(env, req.id);
      if (!i) fail('등록부를 찾을 수 없습니다. QR코드를 다시 찍어 주세요.', 'NOTFOUND');
      if (i.status !== 'open') fail('등록이 마감되었습니다. 연수 담당자에게 문의해 주세요.', 'CLOSED');
      var p = { dept: i.type === 'external' ? '' : clean(req.dept, 40), school: i.askSchool ? clean(req.school, 40) : '', name: cleanName(req.name) };
      if (i.type !== 'external' && !p.dept) fail('부서를 선택해 주세요.');
      if (i.type === 'external' && !p.school) fail('소속 학교를 입력해 주세요.');
      if (p.name.length < 2) fail('성명을 정확히 입력해 주세요.');
      if (req.agree !== true) fail('개인정보 수집·이용에 동의해 주세요.');
      var sign = String(req.sign || '');
      if (sign.length < 20) fail('서명란에 서명해 주세요.');
      if (sign.length > LIMIT.sign) fail('서명이 너무 복잡합니다. 지우고 다시 서명해 주세요.');
      if (!/^M[ML0-9 ]+$/.test(sign)) fail('서명을 읽을 수 없습니다. 지우고 다시 서명해 주세요.');
      var rid = /^[a-z0-9]{12,32}$/.test(String(req.rid || '')) ? req.rid : newId(env, 16);

      var regs = of(env.db.all('등록'), 'sessionId', i.id);
      if (find(regs, rid)) return { name: p.name, listed: !!find(regs, rid).targetId }; // 통신 재시도로 두 번 온 경우
      if (regs.length >= LIMIT.regs) fail('등록 인원이 가득 찼습니다. 연수 담당자에게 문의해 주세요.');
      var targets = of(env.db.all('대상자'), 'sessionId', i.id);
      var k = keyOf(i, p);
      var hit = openTarget(targets, regs, function (t) { return keyOf(i, t) === k; })[0];
      if (!hit) {
        if (regs.some(function (r) { return keyOf(i, r) === k; }))
          fail(p.name + ' 선생님은 이미 등록되어 있습니다. 본인이 등록한 것이 아니면 연수 담당자에게 알려 주세요.', 'DUP');
        if (!req.confirmed && targets.length)
          fail('명단에서 찾지 못했습니다. 입력한 내용이 맞는지 확인해 주세요.', 'CONFIRM');
      }
      env.db.add('등록', [{ id: rid, sessionId: i.id, targetId: hit ? hit.id : '', dept: p.dept, school: p.school || (hit ? hit.school : ''), name: p.name, at: env.now() }]);
      env.db.add('서명', [{ id: rid, sessionId: i.id, sign: sign }]);
      return { name: p.name, listed: !!hit || !targets.length };
    },

    /* ── 담당자 가입·로그인 ── */
    signup: function (env, req) {
      var miss = throttle(env, 'join', 30);
      var code = String(req.code || '').trim(), role = '';
      if (code && code === env.prop.get('ADMIN_CODE')) role = 'admin';
      else if (code && code === env.prop.get('JOIN_CODE')) role = 'manager';
      else { miss(); fail('가입코드가 맞지 않습니다. 총괄 관리자에게 확인해 주세요.'); }
      var loginId = String(req.loginId || '').trim().toLowerCase();
      if (!/^[a-z0-9._@\-]{4,50}$/.test(loginId) || /^[=+\-@]/.test(loginId)) fail('아이디는 영문·숫자 4자 이상으로 정해 주세요.');
      checkPw(req.pw);
      var u = { id: newId(env), loginId: loginId, name: cleanName(req.name), dept: clean(req.dept, 40), role: role, salt: newId(env, 16), active: 'Y', at: env.now() };
      if (!u.name || !u.dept) fail('이름과 부서를 입력해 주세요.');
      if (of(env.db.all('담당자'), 'loginId', loginId).length) fail('이미 쓰고 있는 아이디입니다. 다른 아이디를 입력해 주세요.');
      u.hash = env.hash(req.pw, u.salt);
      env.db.add('담당자', [u]);
      if (role === 'admin') env.prop.set('ADMIN_CODE', ''); // 총괄 코드는 한 번만 사용
      return login(env, u);
    },
    login: function (env, req) {
      var id = String(req.loginId || '').trim().toLowerCase().slice(0, 50);
      var miss = throttle(env, 'login_' + id, 5);
      var u = of(env.db.all('담당자'), 'loginId', id)[0];
      if (!u || u.hash !== env.hash(String(req.pw || '').slice(0, 100), u.salt)) { miss(); fail('아이디나 비밀번호가 맞지 않습니다.'); }
      if (u.active !== 'Y') fail('사용이 중지된 계정입니다. 총괄 관리자에게 문의해 주세요.');
      return login(env, u);
    },
    logout: function (env, req) { env.cache.del('tok_' + String(req.token)); },
    changePw: function (env, req, user) {
      checkPw(req.pw);
      if (user.hash !== env.hash(String(req.old || ''), user.salt)) fail('현재 비밀번호가 맞지 않습니다.');
      var salt = newId(env, 16);
      env.db.update('담당자', user.id, { salt: salt, hash: env.hash(req.pw, salt) });
    },

    /* ── 처음 화면 ── */
    home: function (env, req, user) {
      var counts = {}, done = {};
      var ss = env.db.all('연수').filter(function (s) { return user.role === 'admin' || s.ownerId === user.id; });
      env.db.all('대상자').forEach(function (t) { counts[t.sessionId] = (counts[t.sessionId] || 0) + 1; });
      env.db.all('등록').forEach(function (r) {
        var d = done[r.sessionId] || (done[r.sessionId] = { in: 0, out: 0 });
        if (r.targetId) d.in++; else d.out++;
      });
      return {
        user: { id: user.id, name: user.name, dept: user.dept, role: user.role },
        schoolName: env.prop.get('SCHOOL_NAME') || '',
        sessions: ss.map(function (s) {
          var v = viewSession(s), d = done[s.id] || { in: 0, out: 0 };
          v.total = counts[s.id] || 0; v.signed = d.in; v.extra = d.out;
          return v;
        }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }),
        rosters: env.db.all('명단').filter(function (r) { return yes(r.shared) || r.ownerId === user.id || user.role === 'admin'; })
          .map(function (r) { return { id: r.id, title: r.title, count: Number(r.count), shared: yes(r.shared), ownerId: r.ownerId, ownerName: r.ownerName, at: r.at }; })
      };
    },

    /* ── 명단 ── */
    roster: function (env, req, user) {
      var r = canSee(env, user, req.id);
      return { roster: { id: r.id, title: r.title, shared: yes(r.shared) }, people: of(env.db.all('명단원'), 'rosterId', r.id) };
    },
    saveRoster: function (env, req, user) {
      var people = readPeople(req.people, LIMIT.targets), title = clean(req.title, 60);
      if (!title) fail('명단 이름을 입력해 주세요.');
      if (!people.length) fail('명단에 사람이 없습니다.');
      var id = req.id, row = { title: title, shared: yn(req.shared), count: String(people.length), at: env.now() };
      if (id) {
        canEdit(env, user, id);
        env.db.update('명단', id, row);
        env.db.removeWhere('명단원', 'rosterId', id);
      } else {
        id = row.id = newId(env); row.ownerId = user.id; row.ownerName = user.name;
        env.db.add('명단', [row]);
      }
      env.db.add('명단원', people.map(function (p) { p.id = newId(env); p.rosterId = id; return p; }));
      return { id: id };
    },
    deleteRoster: function (env, req, user) {
      canEdit(env, user, req.id);
      env.db.removeWhere('명단원', 'rosterId', req.id);
      env.db.removeWhere('명단', 'id', req.id);
    },

    /* ── 등록부 ── */
    session: function (env, req, user) {
      var s = mySession(env, user, req.id);
      var out = { session: viewSession(s), targets: of(env.db.all('대상자'), 'sessionId', s.id), regs: of(env.db.all('등록'), 'sessionId', s.id) };
      if (req.signs) out.signs = env.db.signs(s.id);
      return out;
    },
    saveSession: function (env, req, user) {
      var id = req.id, old = id ? mySession(env, user, id) : null;
      var row = readSession(req), people = readPeople(req.people, LIMIT.targets);
      if (old && old.type !== row.type && of(env.db.all('등록'), 'sessionId', id).length)
        fail('이미 등록한 사람이 있어 내부·외부 구분은 바꿀 수 없습니다.');
      if (old) env.db.update('연수', id, row);
      else {
        id = row.id = newId(env); row.ownerId = user.id; row.ownerName = user.name; row.status = 'open'; row.at = env.now();
        env.db.add('연수', [row]);
      }
      // 이미 있던 대상자는 번호를 유지해 서명과의 연결이 끊어지지 않게 함
      var before = old ? of(env.db.all('대상자'), 'sessionId', id) : [], pool = {};
      before.forEach(function (t) { var k = keyOf(row, t); (pool[k] = pool[k] || []).push(t.id); });
      var next = people.map(function (p) {
        var ids = pool[keyOf(row, p)];
        return { id: ids && ids.length ? ids.shift() : newId(env), sessionId: id, dept: p.dept, school: p.school, name: p.name };
      });
      if (before.length) env.db.removeWhere('대상자', 'sessionId', id);
      if (next.length) env.db.add('대상자', next);
      if (old) relink(env, row, id, next);
      env.cache.del('pub_' + id);
      return { id: id };
    },
    setStatus: function (env, req, user) {
      var s = mySession(env, user, req.id);
      env.db.update('연수', s.id, { status: req.status === 'open' ? 'open' : 'closed' });
      env.cache.del('pub_' + s.id);
    },
    deleteSession: function (env, req, user) {
      var s = mySession(env, user, req.id);
      ['서명', '등록', '대상자'].forEach(function (t) { env.db.removeWhere(t, 'sessionId', s.id); });
      env.db.removeWhere('연수', 'id', s.id);
      env.cache.del('pub_' + s.id);
    },
    // '명단 외' 등록자를 명단에 포함: 같은 이름의 미등록 대상자가 한 명이면 그 사람과 연결, 아니면 새 대상자로 추가
    includeReg: function (env, req, user) {
      var s = mySession(env, user, req.id);
      var regs = of(env.db.all('등록'), 'sessionId', s.id), r = find(regs, req.regId);
      if (!r) fail('등록 기록을 찾을 수 없습니다.');
      if (r.targetId) return;
      var tid;
      if (req.targetId) {
        var t = openTarget(of(env.db.all('대상자'), 'sessionId', s.id), regs, function (x) { return x.id === req.targetId; })[0];
        if (!t) fail('이미 다른 등록과 연결된 대상자입니다.');
        tid = t.id;
      } else {
        tid = newId(env);
        env.db.add('대상자', [{ id: tid, sessionId: s.id, dept: r.dept, school: r.school, name: r.name }]);
      }
      env.db.update('등록', r.id, { targetId: tid });
    },
    deleteReg: function (env, req, user) {
      var s = mySession(env, user, req.id);
      if (!find(of(env.db.all('등록'), 'sessionId', s.id), req.regId)) fail('등록 기록을 찾을 수 없습니다.');
      env.db.removeWhere('서명', 'id', req.regId);
      env.db.removeWhere('등록', 'id', req.regId);
    },

    /* ── 총괄 관리자 ── */
    admin: function (env) {
      return {
        schoolName: env.prop.get('SCHOOL_NAME') || '', keep: env.prop.get('KEEP_TEXT') || '연수 실적 확인이 끝날 때까지', joinCode: env.prop.get('JOIN_CODE') || '',
        users: env.db.all('담당자').map(function (u) { return { id: u.id, loginId: u.loginId, name: u.name, dept: u.dept, role: u.role, active: u.active === 'Y' }; })
      };
    },
    saveAdmin: function (env, req) {
      var code = String(req.joinCode || '').trim();
      if (!/^[A-Za-z0-9가-힣]{6,30}$/.test(code)) fail('가입코드는 공백·기호 없이 6자 이상으로 정해 주세요.');
      env.prop.set('JOIN_CODE', code);
      env.prop.set('SCHOOL_NAME', clean(req.schoolName, 40));
      env.prop.set('KEEP_TEXT', clean(req.keep, 80));
      env.db.all('연수').forEach(function (s) { env.cache.del('pub_' + s.id); });
    },
    setUser: function (env, req, user) {
      var u = find(env.db.all('담당자'), req.userId);
      if (!u) fail('담당자를 찾을 수 없습니다.');
      if (req.pw !== undefined) {
        checkPw(req.pw);
        var salt = newId(env, 16);
        env.db.update('담당자', u.id, { salt: salt, hash: env.hash(req.pw, salt) });
      }
      if (req.active !== undefined) {
        if (u.id === user.id) fail('자기 계정은 중지할 수 없습니다.');
        env.db.update('담당자', u.id, { active: yn(req.active) });
      }
    },
    // 담당자 삭제: 만든 등록부와 명단은 지우지 않고 삭제한 총괄 관리자에게 넘김
    deleteUser: function (env, req, user) {
      var u = find(env.db.all('담당자'), req.userId);
      if (!u) fail('담당자를 찾을 수 없습니다.');
      if (u.id === user.id) fail('자기 계정은 삭제할 수 없습니다.');
      ['연수', '명단'].forEach(function (t) {
        of(env.db.all(t), 'ownerId', u.id).forEach(function (x) { env.db.update(t, x.id, { ownerId: user.id, ownerName: user.name }); });
      });
      env.db.removeWhere('담당자', 'id', u.id);
    }
  };

  function canSee(env, user, id) {
    var r = find(env.db.all('명단'), id);
    if (!r || !(yes(r.shared) || r.ownerId === user.id || user.role === 'admin')) fail('명단을 찾을 수 없습니다.');
    return r;
  }
  function canEdit(env, user, id) {
    var r = canSee(env, user, id);
    if (r.ownerId !== user.id && user.role !== 'admin') fail('명단을 올린 담당자만 고칠 수 있습니다.');
    return r;
  }
  // 대상자를 바꾼 뒤 서명 기록과 다시 맞춤
  function relink(env, s, id, targets) {
    var alive = {}, regs = of(env.db.all('등록'), 'sessionId', id);
    targets.forEach(function (t) { alive[t.id] = 1; });
    regs.forEach(function (r) {
      if (r.targetId && !alive[r.targetId]) { r.targetId = ''; env.db.update('등록', r.id, { targetId: '' }); }
    });
    regs.forEach(function (r) {
      if (r.targetId) return;
      var t = openTarget(targets, regs, function (x) { return keyOf(s, x) === keyOf(s, r); })[0];
      if (t) { r.targetId = t.id; env.db.update('등록', r.id, { targetId: t.id }); }
    });
  }

  ['info', 'register', 'signup', 'login', 'logout'].forEach(function (a) { actions[a].open = true; });
  ['admin', 'saveAdmin', 'setUser', 'deleteUser'].forEach(function (a) { actions[a].admin = true; });
  ['register', 'signup', 'changePw', 'saveRoster', 'deleteRoster', 'saveSession', 'setStatus', 'deleteSession', 'includeReg', 'deleteReg', 'saveAdmin', 'setUser', 'deleteUser']
    .forEach(function (a) { actions[a].write = true; });

  return {
    handle: handle, clean: clean, cleanName: cleanName, norm: norm,
    TABLES: {
      '담당자': ['id', 'loginId', 'name', 'dept', 'role', 'active', 'salt', 'hash', 'at'],
      '명단': ['id', 'title', 'shared', 'count', 'ownerId', 'ownerName', 'at'],
      '명단원': ['id', 'rosterId', 'dept', 'school', 'name'],
      '연수': ['id', 'title', 'host', 'date', 'type', 'askSchool', 'status', 'rosterId', 'depts', 'ownerId', 'ownerName', 'at'],
      '대상자': ['id', 'sessionId', 'dept', 'school', 'name'],
      '등록': ['id', 'sessionId', 'targetId', 'dept', 'school', 'name', 'at'],
      '서명': ['id', 'sessionId', 'sign']
    }
  };
})();
