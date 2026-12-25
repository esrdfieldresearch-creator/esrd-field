/* ESRD — ฟังก์ชันช่วยทั่วไป */
var U = (function () {
  'use strict';
  var TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var TH_MONTHS_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

  function h(v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var x = Array.prototype.map.call(b, function (n) { return (n + 256).toString(16).slice(1); }).join('');
    return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseDate(v) {
    if (!v) return null;
    if (v instanceof Date) return v;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { var p = v.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
    var d = new Date(v); return isNaN(d) ? null : d;
  }
  function fmtDate(v, full) {
    var d = parseDate(v); if (!d) return '-';
    return d.getDate() + ' ' + (full ? TH_MONTHS_FULL : TH_MONTHS)[d.getMonth()] + ' ' + (d.getFullYear() + 543);
  }
  function fmtDateTime(v) {
    var d = parseDate(v); if (!d) return '-';
    return fmtDate(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' น.';
  }
  function fmtRel(v) {
    var d = parseDate(v); if (!d) return 'ยังไม่เคย';
    var s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 45) return 'เมื่อสักครู่';
    if (s < 3600) return Math.round(s / 60) + ' นาทีที่แล้ว';
    if (s < 86400) return Math.round(s / 3600) + ' ชั่วโมงที่แล้ว';
    if (s < 86400 * 7) return Math.round(s / 86400) + ' วันที่แล้ว';
    return fmtDate(d);
  }
  function monthKey(v) { var d = parseDate(v); return d ? d.getFullYear() + '-' + pad(d.getMonth() + 1) : ''; }
  function monthLabel(key) { var p = key.split('-'); return TH_MONTHS[+p[1] - 1] + ' ' + String(+p[0] + 543).slice(2); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function toLocalInput(v) {
    var d = parseDate(v) || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fromLocalInput(s) { var d = new Date(s); return isNaN(d) ? new Date().toISOString() : d.toISOString(); }

  /** อายุอ้อยจากวันที่ปลูก (หรือวันตัดอ้อยตอ) ถึงวันที่อ้างอิง */
  function caneAge(plantDate, at) {
    var p = parseDate(plantDate), a = parseDate(at) || new Date();
    if (!p) return null;
    var days = Math.floor((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - p) / 86400000);
    if (days < 0) return { days: days, months: 0, text: 'ยังไม่ถึงวันปลูก' };
    var months = (a.getFullYear() - p.getFullYear()) * 12 + (a.getMonth() - p.getMonth());
    if (a.getDate() < p.getDate()) months--;
    var anchor = new Date(p.getFullYear(), p.getMonth() + months, p.getDate());
    var rem = Math.floor((a - anchor) / 86400000);
    return { days: days, months: months, rem: rem, text: months + ' เดือน' + (rem > 0 ? ' ' + rem + ' วัน' : '') };
  }

  function num(v) { if (v === '' || v === null || v === undefined) return null; var n = Number(v); return isFinite(n) ? n : null; }
  function round(v, d) { if (v === null || !isFinite(v)) return null; var f = Math.pow(10, d === undefined ? 2 : d); return Math.round(v * f) / f; }
  function fmtNum(v, d) {
    if (v === null || v === undefined || v === '' || !isFinite(v)) return '-';
    return Number(v).toLocaleString('th-TH', { maximumFractionDigits: d === undefined ? 2 : d, minimumFractionDigits: 0 });
  }
  function stats(values) {
    var a = values.map(num).filter(function (x) { return x !== null; });
    var n = a.length;
    if (!n) return { n: 0, mean: null, sd: null, se: null, min: null, max: null, sum: 0, cv: null };
    var sum = a.reduce(function (s, x) { return s + x; }, 0), mean = sum / n;
    var sd = n > 1 ? Math.sqrt(a.reduce(function (s, x) { return s + (x - mean) * (x - mean); }, 0) / (n - 1)) : null;
    return { n: n, mean: mean, sd: sd, se: sd !== null ? sd / Math.sqrt(n) : null, min: Math.min.apply(null, a), max: Math.max.apply(null, a),
      sum: sum, cv: sd !== null && mean ? sd / mean * 100 : null };
  }

  // ---------------------------------------------------------------- สูตรคำนวณ (ปลอดภัย ไม่ใช้ eval)
  var FUNCS = {
    round: function (x, d) { return round(x, d === undefined ? 0 : d); },
    min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt,
    if: function (c, a, b) { return c ? a : b; },
    pct: function (a, b) { return b ? a / b * 100 : null; }
  };
  function tokenize(src) {
    var t = [], i = 0, m;
    while (i < src.length) {
      var c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if ((m = /^(\d+(\.\d+)?|\.\d+)/.exec(src.slice(i)))) { t.push({ k: 'n', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*/.exec(src.slice(i)))) { t.push({ k: 'id', v: m[0] }); i += m[0].length; continue; }
      if ((m = /^(>=|<=|==|!=|[-+*/^(),<>])/.exec(src.slice(i)))) { t.push({ k: 'op', v: m[0] }); i += m[0].length; continue; }
      throw new Error('สูตรมีอักขระที่ไม่รู้จัก: ' + c);
    }
    return t;
  }
  function compile(src) {
    var toks = tokenize(String(src || '')), pos = 0;
    function peek() { return toks[pos]; }
    function eat(v) { var t = toks[pos]; if (!t || (v && t.v !== v)) throw new Error('สูตรไม่ถูกต้องใกล้ตำแหน่ง ' + (pos + 1)); pos++; return t; }
    function cmp() {
      var l = add();
      while (peek() && /^(>=|<=|==|!=|<|>)$/.test(peek().v)) {
        var o = eat().v, r = add();
        l = (function (l, r, o) { return function (v) { var a = l(v), b = r(v); return o === '>' ? +(a > b) : o === '<' ? +(a < b) : o === '>=' ? +(a >= b) : o === '<=' ? +(a <= b) : o === '==' ? +(a === b) : +(a !== b); }; })(l, r, o);
      }
      return l;
    }
    function add() {
      var l = mul();
      while (peek() && (peek().v === '+' || peek().v === '-')) {
        var o = eat().v, r = mul();
        l = (function (l, r, o) { return function (v) { var a = l(v), b = r(v); if (a === null || b === null) return null; return o === '+' ? a + b : a - b; }; })(l, r, o);
      }
      return l;
    }
    function mul() {
      var l = pow();
      while (peek() && (peek().v === '*' || peek().v === '/')) {
        var o = eat().v, r = pow();
        l = (function (l, r, o) { return function (v) { var a = l(v), b = r(v); if (a === null || b === null) return null; if (o === '/') return b === 0 ? null : a / b; return a * b; }; })(l, r, o);
      }
      return l;
    }
    function pow() {
      var l = unary();
      if (peek() && peek().v === '^') { eat(); var r = pow(); return function (v) { var a = l(v), b = r(v); return a === null || b === null ? null : Math.pow(a, b); }; }
      return l;
    }
    function unary() {
      if (peek() && peek().v === '-') { eat(); var e = unary(); return function (v) { var a = e(v); return a === null ? null : -a; }; }
      return primary();
    }
    function primary() {
      var t = peek();
      if (!t) throw new Error('สูตรไม่สมบูรณ์');
      if (t.k === 'n') { eat(); return function () { return t.v; }; }
      if (t.v === '(') { eat('('); var e = cmp(); eat(')'); return e; }
      if (t.k === 'id') {
        eat();
        if (peek() && peek().v === '(') {
          var fn = FUNCS[t.v.toLowerCase()];
          if (!fn) throw new Error('ไม่รู้จักฟังก์ชัน ' + t.v);
          eat('(');
          var args = [];
          if (peek() && peek().v !== ')') { args.push(cmp()); while (peek() && peek().v === ',') { eat(','); args.push(cmp()); } }
          eat(')');
          return function (v) {
            var vals = args.map(function (a) { return a(v); });
            if (t.v.toLowerCase() !== 'if' && vals.some(function (x) { return x === null; })) return null;
            var r = fn.apply(null, vals); return isFinite(r) ? r : null;
          };
        }
        return function (v) { var x = v[t.v]; return x === undefined || x === null || x === '' || !isFinite(x) ? null : Number(x); };
      }
      throw new Error('สูตรไม่ถูกต้องที่ "' + t.v + '"');
    }
    var fn = cmp();
    if (pos < toks.length) throw new Error('สูตรมีส่วนเกินที่ "' + toks[pos].v + '"');
    return fn;
  }
  function evalFormula(src, vars) {
    try { var r = compile(src)(vars || {}); return r === null || !isFinite(r) ? null : r; } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- พื้นที่และพิกัด
  function ringAreaM2(ring) {
    // สูตรพื้นที่บนทรงกลม (เหมือน Turf/Leaflet.GeometryUtil) — ring = [[lng,lat],...]
    var R = 6378137, area = 0, n = ring.length;
    if (n < 3) return 0;
    for (var i = 0; i < n; i++) {
      var p1 = ring[i], p2 = ring[(i + 1) % n];
      area += (p2[0] - p1[0]) * Math.PI / 180 * (2 + Math.sin(p1[1] * Math.PI / 180) + Math.sin(p2[1] * Math.PI / 180));
    }
    return Math.abs(area * R * R / 2);
  }
  function geomAreaM2(g) {
    if (!g) return 0;
    if (g.type === 'Feature') return geomAreaM2(g.geometry);
    if (g.type === 'Polygon') return ringAreaM2(g.coordinates[0]) - g.coordinates.slice(1).reduce(function (s, r) { return s + ringAreaM2(r); }, 0);
    if (g.type === 'MultiPolygon') return g.coordinates.reduce(function (s, p) { return s + geomAreaM2({ type: 'Polygon', coordinates: p }); }, 0);
    return 0;
  }
  function geomCentroid(g) {
    if (!g) return null;
    if (g.type === 'Feature') return geomCentroid(g.geometry);
    var pts = [];
    (function walk(c) { if (typeof c[0] === 'number') pts.push(c); else c.forEach(walk); })(g.coordinates || []);
    if (!pts.length) return null;
    var lng = 0, lat = 0;
    pts.forEach(function (p) { lng += p[0]; lat += p[1]; });
    return { lat: lat / pts.length, lng: lng / pts.length };
  }
  function simplifyGeom(g, decimals) {
    var f = Math.pow(10, decimals || 6);
    return JSON.parse(JSON.stringify(g, function (k, v) { return typeof v === 'number' ? Math.round(v * f) / f : v; }));
  }
  function m2ToRai(m2) { return m2 / 1600; }
  function raiText(rai) {
    if (rai === null || rai === undefined || rai === '') return '-';
    var r = Math.floor(rai), ngan = Math.floor((rai - r) * 4), wa = Math.round(((rai - r) * 4 - ngan) * 100);
    return fmtNum(rai, 2) + ' ไร่' + (rai % 1 ? ' (' + r + '-' + ngan + '-' + wa + ')' : '');
  }

  // ---------------------------------------------------------------- สุ่มแบบกำหนด seed (ทำซ้ำได้)
  function rng(seed) {
    var a = seed >>> 0;
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function shuffle(arr, rand) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ---------------------------------------------------------------- ไฟล์และข้อมูล
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;   // กัน formula injection ใน Excel
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function toCSV(rows) { return '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'); }
  function download(content, filename, mime) {
    var blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function safeFilename(s) { return String(s || 'export').replace(/[^\wก-๙.-]+/g, '_').slice(0, 80); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, me = this; clearTimeout(t); t = setTimeout(function () { fn.apply(me, a); }, ms); }; }
  function groupBy(arr, fn) { var o = {}; arr.forEach(function (x) { var k = fn(x); (o[k] = o[k] || []).push(x); }); return o; }
  function sortBy(arr, fn, desc) { return arr.slice().sort(function (a, b) { var x = fn(a), y = fn(b); return (x > y ? 1 : x < y ? -1 : 0) * (desc ? -1 : 1); }); }

  function bufToB64(buf) {
    var bytes = new Uint8Array(buf), bin = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }
  function b64ToBuf(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  function blobToB64(blob) { return blob.arrayBuffer().then(bufToB64); }

  /** ย่อรูปก่อนเก็บ (ด้านยาวสุด 1600px, JPEG 0.75) ลดขนาดจากหลาย MB เหลือ ~200-400 KB */
  function compressImage(file, maxSide, quality) {
    maxSide = maxSide || 1600; quality = quality || 0.75;
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, hh = img.naturalHeight, scale = Math.min(1, maxSide / Math.max(w, hh));
        var c = document.createElement('canvas');
        c.width = Math.round(w * scale); c.height = Math.round(hh * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('แปลงรูปไม่สำเร็จ')); }, 'image/jpeg', quality);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('เปิดไฟล์รูปไม่ได้')); };
      img.src = url;
    });
  }

  function getPosition(opts) {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) return reject(new Error('อุปกรณ์นี้ไม่รองรับ GPS'));
      navigator.geolocation.getCurrentPosition(function (p) {
        resolve({ lat: round(p.coords.latitude, 7), lng: round(p.coords.longitude, 7), accuracy: Math.round(p.coords.accuracy), at: new Date().toISOString() });
      }, function (e) {
        var m = e.code === 1 ? 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง กรุณาอนุญาตในการตั้งค่าเบราว์เซอร์' : e.code === 3 ? 'หาตำแหน่งไม่ทันเวลา ลองออกไปที่โล่งแล้วกดใหม่' : 'หาตำแหน่งไม่ได้';
        reject(new Error(m));
      }, Object.assign({ enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 }, opts || {}));
    });
  }
  function gmapsUrl(lat, lng) { return 'https://www.google.com/maps/search/?api=1&query=' + lat + ',' + lng; }
  function gmapsNavUrl(lat, lng) { return 'https://www.google.com/maps/dir/?api=1&destination=' + lat + ',' + lng; }

  // ระดับความรุนแรง 0-4 (ลำดับต่อเนื่อง เขียว→แดงเข้ม) ใช้คู่กับตัวเลขและข้อความเสมอ
  var SEVERITY = [
    { level: 0, label: 'ไม่พบ', color: '#2f8f4e' },
    { level: 1, label: 'น้อย', color: '#c9b100' },
    { level: 2, label: 'ปานกลาง', color: '#e8890c' },
    { level: 3, label: 'รุนแรง', color: '#d4421f' },
    { level: 4, label: 'รุนแรงมาก', color: '#8e1b1b' }
  ];
  // ชุดสีจำแนกประเภท (ตรวจสอบความแตกต่างสำหรับผู้มีภาวะตาบอดสีแล้ว ใช้ตามลำดับ ห้ามวนซ้ำ)
  var SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

  return {
    h: h, uuid: uuid, pad: pad, parseDate: parseDate, fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtRel: fmtRel, monthKey: monthKey,
    monthLabel: monthLabel, today: today, toLocalInput: toLocalInput, fromLocalInput: fromLocalInput, caneAge: caneAge, num: num, round: round,
    fmtNum: fmtNum, stats: stats, compile: compile, evalFormula: evalFormula, geomAreaM2: geomAreaM2, geomCentroid: geomCentroid,
    simplifyGeom: simplifyGeom, m2ToRai: m2ToRai, raiText: raiText, rng: rng, shuffle: shuffle, toCSV: toCSV, download: download,
    safeFilename: safeFilename, debounce: debounce, groupBy: groupBy, sortBy: sortBy, bufToB64: bufToB64, b64ToBuf: b64ToBuf,
    blobToB64: blobToB64, compressImage: compressImage, getPosition: getPosition, gmapsUrl: gmapsUrl, gmapsNavUrl: gmapsNavUrl,
    SEVERITY: SEVERITY, SERIES: SERIES, TH_MONTHS: TH_MONTHS, TH_MONTHS_FULL: TH_MONTHS_FULL
  };
})();
