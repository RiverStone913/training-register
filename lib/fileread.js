/* 명단 파일 읽기: 엑셀(.xlsx .xls .csv), 한글(.hwp .hwpx) → 표(2차원 배열) 목록. 모두 브라우저 안에서 처리합니다. */
var FileRead = (function () {
  var U16 = function (b, o) { return b[o] | b[o + 1] << 8; };
  var U32 = function (b, o) { return (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0; };

  async function read(file) {
    var ext = (file.name.split('.').pop() || '').toLowerCase();
    var buf = new Uint8Array(await file.arrayBuffer()), out;
    if (['xlsx', 'xls', 'xlsm', 'csv'].indexOf(ext) >= 0) out = excel(buf, ext);
    else if (ext === 'hwpx') out = hwpx(buf);
    else if (ext === 'hwp') out = (buf[0] === 0x50 && buf[1] === 0x4b) ? hwpx(buf) : await hwp(buf);
    else throw new Error('엑셀(.xlsx, .xls, .csv)이나 한글(.hwp, .hwpx) 파일을 올려 주세요.');
    out = out.map(function (t) {
      return { name: t.name, grid: t.grid.map(function (r) { return Array.from(r, function (c) { return String(c === undefined || c === null ? '' : c).replace(/\s+/g, ' ').trim(); }); }).filter(function (r) { return r.some(Boolean); }) };
    }).filter(function (t) { return t.grid.length > 1; });
    if (!out.length) throw new Error('파일에서 표를 찾지 못했습니다. 명단이 표로 되어 있는지 확인해 주세요.');
    return out;
  }

  function excel(buf, ext) {
    var wb;
    try {
      if (ext === 'csv') {
        var s;
        try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { s = new TextDecoder('euc-kr').decode(buf); }
        wb = XLSX.read(s, { type: 'string', raw: true });
      } else wb = XLSX.read(buf, { type: 'array' });
    } catch (e) { throw new Error('엑셀 파일을 열지 못했습니다. 암호가 걸려 있으면 풀어서 다시 저장해 주세요.'); }
    return wb.SheetNames.map(function (n) {
      var ws = wb.Sheets[n], grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true });
      var base = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s : { r: 0, c: 0 };
      (ws['!merges'] || []).forEach(function (m) {
        var r0 = m.s.r - base.r, c0 = m.s.c - base.c, v = grid[r0] && grid[r0][c0];
        // 세로로 합친 칸(부서 등)은 아래 행까지 같은 값으로 채움
        for (var r = r0 + 1; r <= m.e.r - base.r; r++) if (grid[r]) grid[r][c0] = v;
      });
      return { name: n, grid: grid };
    });
  }

  function put(grid, row, col, rs, text) {
    for (var r = row; r < row + Math.max(1, rs); r++) { while (grid.length <= r) grid.push([]); grid[r][col] = text; }
  }

  function hwpx(buf) {
    var zip;
    try { zip = XLSX.CFB.read(buf, { type: 'array' }); } catch (e) { throw new Error('한글 파일을 열지 못했습니다. 한글에서 다시 저장한 뒤 올려 주세요.'); }
    var secs = [];
    zip.FullPaths.forEach(function (p, i) { var m = /Contents\/section(\d+)\.xml$/i.exec(p); if (m) secs.push([+m[1], zip.FileIndex[i].content]); });
    secs.sort(function (a, b) { return a[0] - b[0]; });
    var out = [];
    secs.forEach(function (s) {
      var xml = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(new Uint8Array(s[1])), 'text/xml');
      if (xml.getElementsByTagName('parsererror').length) throw new Error('한글 파일에 암호가 걸려 있거나 손상되었습니다. 암호를 풀어 다시 저장해 주세요.');
      var all = function (el, n) { return Array.from(el.getElementsByTagNameNS('*', n)); };
      var near = function (el, n) { el = el.parentNode; while (el && el.localName !== n) el = el.parentNode; return el; };
      all(xml, 'tbl').forEach(function (tbl) {
        var grid = [];
        all(tbl, 'tc').forEach(function (tc) {
          if (near(tc, 'tbl') !== tbl) return;
          var kid = function (n) { return Array.from(tc.children).filter(function (x) { return x.localName === n; })[0]; };
          var a = kid('cellAddr'), sp = kid('cellSpan');
          if (!a) return;
          var text = all(tc, 'p').filter(function (p) { return near(p, 'tc') === tc; }).map(function (p) {
            return all(p, 't').filter(function (t) { return near(t, 'p') === p; }).map(function (t) { return t.textContent; }).join('');
          }).join(' ');
          put(grid, +a.getAttribute('rowAddr'), +a.getAttribute('colAddr'), sp ? +sp.getAttribute('rowSpan') : 1, text);
        });
        out.push({ name: '표 ' + (out.length + 1), grid: grid });
      });
    });
    return out;
  }

  async function inflate(u8) {
    if (!window.DecompressionStream) throw new Error('이 브라우저에서는 .hwp를 읽을 수 없습니다. 크롬이나 엣지를 최신으로 업데이트해 주세요.');
    var rd = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [], n = 0;
    try { for (;;) { var x = await rd.read(); if (x.done) break; parts.push(x.value); n += x.value.length; } }
    catch (e) { if (!n) throw e; } // 압축 뒤에 남는 바이트가 붙어 있는 파일은 앞부분이 정상
    var out = new Uint8Array(n), o = 0;
    parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }

  async function hwp(buf) {
    var cfb;
    try { cfb = XLSX.CFB.read(buf, { type: 'array' }); } catch (e) { throw new Error('한글 파일을 열지 못했습니다. 한글에서 다시 저장한 뒤 올려 주세요.'); }
    var head = XLSX.CFB.find(cfb, 'FileHeader');
    if (!head) throw new Error('지원하지 않는 옛 한글 형식입니다. 한글에서 .hwpx로 저장한 뒤 올려 주세요.');
    var flag = U32(new Uint8Array(head.content), 36);
    if (flag & 2) throw new Error('암호가 걸린 한글 파일입니다. 암호를 풀어 저장한 뒤 올려 주세요.');
    if (flag & 4) throw new Error('배포용 한글 문서는 읽을 수 없습니다. 일반 문서로 저장한 뒤 올려 주세요.');
    var secs = [];
    cfb.FullPaths.forEach(function (p, i) { var m = /BodyText\/Section(\d+)$/i.exec(p); if (m) secs.push([+m[1], cfb.FileIndex[i].content]); });
    secs.sort(function (a, b) { return a[0] - b[0]; });
    var out = [];
    for (var i = 0; i < secs.length; i++) {
      var d = new Uint8Array(secs[i][1]);
      records(flag & 1 ? await inflate(d) : d, out);
    }
    return out;
  }

  // HWP 5.0 본문 기록에서 표(TABLE=77) → 칸(LIST_HEADER=72) → 글자(PARA_TEXT=67)를 읽음
  function records(b, out) {
    var o = 0, stack = [];
    while (o + 4 <= b.length) {
      var hd = U32(b, o), tag = hd & 0x3ff, lv = hd >>> 10 & 0x3ff, size = hd >>> 20; o += 4;
      if (size === 0xfff) { size = U32(b, o); o += 4; }
      while (stack.length && lv < stack[stack.length - 1].lv) stack.pop();
      var top = stack[stack.length - 1];
      if (tag === 77) {
        if (top && top.lv === lv) stack.pop();
        var t = { lv: lv, cell: null, grid: [] };
        stack.push(t); out.push({ name: '표 ' + (out.length + 1), grid: t.grid });
      } else if (tag === 72 && top && top.lv === lv && size >= 16) {
        top.cell = { row: U16(b, o + 10), col: U16(b, o + 8), rs: U16(b, o + 14), text: '' };
      } else if (tag === 71 && top && lv === top.lv) {
        top.cell = null;
      } else if (tag === 67 && top && top.cell && lv === top.lv + 1) {
        var c = top.cell; c.text += (c.text ? ' ' : '') + paraText(b, o, size);
        put(top.grid, c.row, c.col, c.rs, c.text);
      }
      o += size;
    }
  }
  function paraText(b, o, size) {
    var s = '', end = o + size;
    while (o + 1 < end) {
      var c = U16(b, o);
      if (c > 31) { s += String.fromCharCode(c); o += 2; }
      else if (c === 0 || c === 10 || c === 13 || c >= 24) { s += ' '; o += 2; }
      else { if (c === 9) s += ' '; o += 16; }
    }
    return s;
  }

  /* 제목 줄에서 성명·부서·학교 열 찾기. 옆으로 나뉜 명단(2단)도 묶음별로 찾음 */
  var NAME = /^(성명|이름|성함|교사명|교원명|교직원명)(\(.*\))?$/, DEPT = /^(업무|담당|소속)?부서명?$|^(소속|부)$/, SCHOOL = /^(소속|근무)?(학교|교|학교명|기관|기관명)$/;
  function guess(grid) {
    for (var r = 0; r < Math.min(grid.length, 30); r++) {
      var cells = grid[r].map(function (c) { return c.replace(/\s/g, ''); }), names = [];
      cells.forEach(function (c, i) { if (NAME.test(c)) names.push(i); });
      if (!names.length) continue;
      var hit = function (re, a, z) { for (var i = a; i < z; i++) if (re.test(cells[i])) return i; return -1; };
      // 성명 열이 여러 개면 첫 묶음 안에서 부서가 성명 앞에 있는지 뒤에 있는지에 따라 묶음을 나눔
      var gap = names.length > 1 ? names[1] - names[0] : 0;
      var ds = hit(DEPT, 0, names[0]), ss = hit(SCHOOL, 0, names[0]);
      return { head: r, blocks: names.map(function (n, k) {
        var z = names.length > 1 ? n + gap : cells.length, a = k ? names[k - 1] + 1 : 0;
        return { name: n, dept: ds >= 0 ? hit(DEPT, a, n) : hit(DEPT, n, z), school: ss >= 0 ? hit(SCHOOL, a, n) : hit(SCHOOL, n, z) };
      }) };
    }
    return { head: -1, blocks: [{ name: -1, dept: -1, school: -1 }] };
  }
  function extract(grid, map, fill) {
    var out = [];
    var last = { dept: '', school: '' }; // 옆 묶음으로 넘어가도 앞 묶음 마지막 부서를 이어받음
    map.blocks.forEach(function (b) {
      if (b.name < 0) return;
      for (var r = map.head + 1; r < grid.length; r++) {
        var get = function (c) { return c >= 0 ? grid[r][c] || '' : ''; };
        var p = { dept: get(b.dept), school: get(b.school), name: Core.cleanName(get(b.name)) };
        ['dept', 'school'].forEach(function (k) { if (p[k]) last[k] = p[k]; else if (fill) p[k] = last[k]; });
        if (!p.name || NAME.test(p.name) || /^(합계|총계|소계|계|이하여백|이하빈칸)$/.test(p.name.replace(/\s/g, '')) || /^[\d\s.\-]+(명)?$/.test(p.name)) continue;
        out.push(p);
      }
    });
    return out;
  }
  return { read: read, guess: guess, extract: extract };
})();
