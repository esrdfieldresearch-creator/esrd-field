/**
 * ESRD — เซิร์ฟเวอร์จำลองสำหรับโหมดเดโม (ทำงานเมื่อไม่ได้ตั้งค่า API_URL ใน js/config.js)
 * ใช้ Core logic ชุดเดียวกับ Google Apps Script (js/core.js) แต่เก็บข้อมูลใน IndexedDB ของเบราว์เซอร์
 * ข้อมูลในโหมดนี้เป็นข้อมูลตัวอย่างสมมติ ไม่ได้ส่งไปที่ใด
 */
var DemoServer = (function () {
  'use strict';

  // ---------------------------------------------------------------- SHA-256 / HMAC แบบ synchronous (Core ต้องการฟังก์ชันแบบ sync)
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length, withPad = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(withPad);
    m.set(bytes); m[l] = 0x80;
    var bits = l * 8;
    m[withPad - 4] = (bits >>> 24) & 255; m[withPad - 3] = (bits >>> 16) & 255; m[withPad - 2] = (bits >>> 8) & 255; m[withPad - 1] = bits & 255;
    m[withPad - 8] = Math.floor(bits / 4294967296) & 255;
    var w = new Uint32Array(64);
    for (var off = 0; off < withPad; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = (m[off + i * 4] << 24) | (m[off + i * 4 + 1] << 16) | (m[off + i * 4 + 2] << 8) | m[off + i * 4 + 3];
      for (i = 16; i < 64; i++) {
        var x = w[i - 15], y = w[i - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], hh = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + hh) | 0;
    }
    var out = new Uint8Array(32);
    for (i = 0; i < 8; i++) { out[i * 4] = H[i] >>> 24; out[i * 4 + 1] = (H[i] >>> 16) & 255; out[i * 4 + 2] = (H[i] >>> 8) & 255; out[i * 4 + 3] = H[i] & 255; }
    return out;
  }
  var te = new TextEncoder();
  function hmacHex(key, msg) {
    var k = te.encode(String(key)); if (k.length > 64) k = sha256(k);
    var kb = new Uint8Array(64); kb.set(k);
    var mb = te.encode(String(msg));
    var inner = new Uint8Array(64 + mb.length), outer = new Uint8Array(96);
    for (var i = 0; i < 64; i++) { inner[i] = kb[i] ^ 0x36; outer[i] = kb[i] ^ 0x5c; }
    inner.set(mb, 64);
    outer.set(sha256(inner), 64);
    return Array.prototype.map.call(sha256(outer), function (b) { return (b + 256).toString(16).slice(1); }).join('');
  }
  function randomHex(n) { var b = new Uint8Array(n); crypto.getRandomValues(b); return Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join(''); }

  // ---------------------------------------------------------------- persistence
  var DBNAME = 'esrd-demo-server';
  var state = { core: null, store: null, secrets: null, files: {}, ready: null, dirty: false };
  var OFFLINE_KEY = 'esrd-demo-offline';

  function kvdb() { return IDB.open(DBNAME, 1, function (d) { d.createObjectStore('kv', { keyPath: 'k' }); }); }
  function save() {
    if (!state.dirty) return Promise.resolve();
    state.dirty = false;
    return kvdb().then(function (d) {
      return IDB.putMany(d, 'kv', [{ k: 'tables', v: state.store.dump() }, { k: 'secrets', v: state.secrets }, { k: 'files', v: state.files }])
        .then(function () { d.close(); });
    });
  }

  function makePlatform() {
    return {
      now: function () { return Date.now(); },
      uuid: function () { return U.uuid(); },
      randomHex: randomHex,
      hmacHex: hmacHex,
      secret: function (n) { return state.secrets[n] || ''; },
      withLock: function (fn) { return fn(); },
      saveFile: function (meta, b64) { var id = 'demo-' + meta.id; state.files[id] = { mime: meta.mime, data: b64 }; return id; },
      readFile: function (id) { return state.files[id] || { mime: 'image/png', data: '' }; }
    };
  }

  function init() {
    if (state.ready) return state.ready;
    state.ready = kvdb().then(function (d) {
      return Promise.all([IDB.get(d, 'kv', 'tables'), IDB.get(d, 'kv', 'secrets'), IDB.get(d, 'kv', 'files')]).then(function (r) { d.close(); return r; });
    }).then(function (r) {
      state.secrets = r[1] ? r[1].v : { TOKEN_SECRET: randomHex(32), PEPPER: randomHex(32) };
      state.files = r[2] ? r[2].v : {};
      state.store = new MemoryStore(r[0] ? r[0].v : null, function () { state.dirty = true; });
      state.core = ESRDCore.create(makePlatform(), state.store);
      if (!r[0]) { seed(); state.dirty = true; }
      return save();
    });
    return state.ready;
  }

  function handle(req) {
    return init().then(function () {
      if (isOffline()) { var e = new Error('ไม่มีการเชื่อมต่อ (จำลองออฟไลน์)'); e.network = true; throw e; }
      var res = state.core.handle(JSON.parse(JSON.stringify(req)));
      return save().then(function () { return JSON.parse(JSON.stringify(res)); });
    });
  }

  function reset() {
    state.ready = null;
    return IDB.drop(DBNAME).then(function () {
      return Vault.listAccounts().then(function (accs) {
        return Promise.all(accs.map(function (a) { return Local.destroy(a.uid).then(function () { return Vault.removeAccount(a.code); }); }));
      });
    }).then(function () { return Vault.clearSession(); });
  }

  function isOffline() { try { return localStorage.getItem(OFFLINE_KEY) === '1'; } catch (e) { return false; } }
  function setOffline(v) { try { localStorage.setItem(OFFLINE_KEY, v ? '1' : '0'); } catch (e) {} }

  // ---------------------------------------------------------------- ข้อมูลตัวอย่าง (สมมติทั้งหมด)
  var DEMO_PASSWORD = 'demo1234';
  var DEMO_USERS = [
    { emp_code: 'admin', name: 'ผู้ดูแลระบบ ESRD', role: 'admin' },
    { emp_code: 'E1001', name: 'สุดารัตน์ วงศ์ไร่ทอง', role: 'owner' },
    { emp_code: 'E2001', name: 'ธนพล ศรีอ้อยงาม', role: 'researcher' },
    { emp_code: 'E2002', name: 'กมลวรรณ แก้วนาดี', role: 'researcher' },
    { emp_code: 'E3001', name: 'ปิยะพงษ์ ทองคำ', role: 'viewer' }
  ];

  function seed() {
    var core = state.core, rand = U.rng(20261215);
    core.ensureSchema();
    var ids = {};
    DEMO_USERS.forEach(function (u) {
      var r = core.createUserInternal({ emp_code: u.emp_code, name: u.name, role: u.role, password: DEMO_PASSWORD, skipPolicy: true, must_change: false });
      ids[u.emp_code] = r.id;
    });
    function apply(userCode, entity, data, id) {
      id = id || U.uuid();
      var res = core._processOpAs(ids[userCode], { op_id: U.uuid(), entity: entity, id: id, action: 'upsert', base_version: 0, data: data });
      if (res.status !== 'applied') throw new Error('seed ล้มเหลว: ' + entity + ' ' + (res.error && res.error.message));
      return id;
    }
    function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }
    function between(a, b) { return a + rand() * (b - a); }
    function dateBack(days) { var d = new Date(); d.setDate(d.getDate() - days); d.setHours(8 + Math.floor(rand() * 8), Math.floor(rand() * 60), 0, 0); return d.toISOString(); }
    function ymdBack(days) { var d = new Date(); d.setDate(d.getDate() - days); return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()); }

    // แม่แบบกลาง (Admin)
    Object.keys(FormTemplates).forEach(function (k) {
      var t = FormTemplates[k];
      apply('admin', 'form', { project_id: '', name: t.name, description: t.description, schema: t.schema, active: true });
    });

    var P = {
      pest: apply('E1001', 'project', { code: 'PEST-69', name: 'โครงการสำรวจโรคและแมลงศัตรูอ้อย', responsible: 'สุดารัตน์ วงศ์ไร่ทอง', status: 'ดำเนินการ',
        objective: 'ติดตามการระบาดของโรคและแมลงศัตรูอ้อยในพื้นที่ส่งเสริม เพื่อวางแผนป้องกันกำจัดได้ทันเวลา', start_date: ymdBack(200), end_date: ymdBack(-165),
        area: 'กาญจนบุรี สุพรรณบุรี นครสวรรค์ ขอนแก่น อุดรธานี ชัยภูมิ' }),
      svt: apply('E1001', 'project', { code: 'SVT-69', name: 'โครงการทดสอบพันธุ์อ้อย SVT', responsible: 'สุดารัตน์ วงศ์ไร่ทอง', status: 'ดำเนินการ',
        objective: 'เปรียบเทียบผลผลิตและคุณภาพของพันธุ์อ้อยใหม่กับพันธุ์มาตรฐาน', start_date: ymdBack(260), end_date: ymdBack(-100), area: 'สุพรรณบุรี' }),
      grw: apply('E1001', 'project', { code: 'GRW-69', name: 'โครงการบันทึกการเจริญเติบโตอ้อย', responsible: 'สุดารัตน์ วงศ์ไร่ทอง', status: 'ดำเนินการ',
        objective: 'เก็บข้อมูลการเจริญเติบโตรายเดือนเพื่อสร้างเส้นการเจริญเติบโตของพันธุ์หลัก', start_date: ymdBack(240), end_date: ymdBack(-120), area: 'ขอนแก่น ชัยภูมิ' }),
      frt: apply('admin', 'project', { code: 'FRT-69', name: 'โครงการทดลองปุ๋ย', responsible: 'ผู้ดูแลระบบ ESRD', status: 'ดำเนินการ',
        objective: 'ศึกษาอัตราปุ๋ยเคมีร่วมกับปุ๋ยอินทรีย์ต่อผลผลิตอ้อยตอ', start_date: ymdBack(180), end_date: ymdBack(-180), area: 'นครสวรรค์' }),
      yld: apply('admin', 'project', { code: 'YLD-69', name: 'โครงการประเมินผลผลิตอ้อย', responsible: 'ผู้ดูแลระบบ ESRD', status: 'วางแผน',
        objective: 'ประเมินผลผลิตก่อนเก็บเกี่ยวฤดูการผลิต 2569/70', start_date: ymdBack(10), end_date: ymdBack(-120), area: 'กาญจนบุรี' })
    };
    core._setMember(P.pest, ids.E2001, 'researcher'); core._setMember(P.pest, ids.E2002, 'researcher'); core._setMember(P.pest, ids.E3001, 'viewer');
    core._setMember(P.svt, ids.E2001, 'researcher'); core._setMember(P.svt, ids.E3001, 'viewer');
    core._setMember(P.grw, ids.E2002, 'researcher'); core._setMember(P.grw, ids.E2001, 'researcher');
    core._setMember(P.frt, ids.E2001, 'researcher'); core._setMember(P.frt, ids.E1001, 'owner');
    core._setMember(P.yld, ids.E3001, 'viewer');

    function form(owner, pid, key) { var t = FormTemplates[key]; return apply(owner, 'form', { project_id: pid, name: t.name, description: t.description, schema: t.schema, active: true }); }
    var F = { pest: form('E1001', P.pest, 'pest'), svtTrial: form('E1001', P.svt, 'trial'), svtGrowth: form('E1001', P.svt, 'growth'),
      grw: form('E1001', P.grw, 'growth'), frt: form('admin', P.frt, 'trial'), yld: form('admin', P.yld, 'yield') };

    var places = [
      ['กาญจนบุรี', 'ท่าม่วง', 'วังขนาย', 13.965, 99.633], ['กาญจนบุรี', 'พนมทวน', 'ทุ่งสมอ', 14.118, 99.702], ['สุพรรณบุรี', 'อู่ทอง', 'จรเข้สามพัน', 14.372, 99.889],
      ['สุพรรณบุรี', 'ด่านช้าง', 'หนองมะค่าโมง', 14.842, 99.698], ['นครสวรรค์', 'ตาคลี', 'หัวหวาย', 15.262, 100.341], ['ขอนแก่น', 'น้ำพอง', 'ม่วงหวาน', 16.703, 102.851],
      ['อุดรธานี', 'กุมภวาปี', 'เชียงแหว', 17.118, 103.019], ['ชัยภูมิ', 'ภูเขียว', 'ผักปัง', 16.372, 102.128]
    ];
    var varieties = ['KK3', 'LK92-11', 'K88-92', 'UT12', 'TPJ04-768', 'KPS01-12'];
    var farmers = ['นายสมพงษ์ ไร่ดี', 'นางบุญมี อ้อยหวาน', 'นายประสิทธิ์ นาคำ', 'นางสาววิไล ทองนา', 'นายเฉลิม บุญมา', 'นายอำนาจ สุขเย็น', 'นางมาลัย ศรีสุข', 'นายวีระ พรมดี'];
    var crop = ['อ้อยปลูก', 'อ้อยตอ 1', 'อ้อยตอ 2'];

    function square(lat, lng, sizeM) {
      var dLat = sizeM / 111320, dLng = sizeM / (111320 * Math.cos(lat * Math.PI / 180));
      return { type: 'Polygon', coordinates: [[[lng, lat], [lng + dLng, lat], [lng + dLng, lat + dLat * 0.8], [lng, lat + dLat * 0.8], [lng, lat]].map(function (p) { return [U.round(p[0], 6), U.round(p[1], 6)]; })] };
    }

    // แปลงสำรวจโรคแมลง
    var pestPlots = places.map(function (pl, i) {
      var lat = pl[3] + between(-0.01, 0.01), lng = pl[4] + between(-0.01, 0.01);
      var b = square(lat, lng, 120 + rand() * 80);
      return { id: apply('E1001', 'plot', { project_id: P.pest, code: 'PS-' + U.pad(i + 1), farmer: farmers[i], province: pl[0], district: pl[1], subdistrict: pl[2],
        lat: U.round(lat, 6), lng: U.round(lng, 6), area_rai: U.round(U.m2ToRai(U.geomAreaM2(b)), 2), variety: varieties[i % varieties.length],
        plant_date: ymdBack(150 + Math.floor(rand() * 120)), crop_type: crop[i % 3], status: 'ใช้งาน', boundary: b }), lat: lat, lng: lng, variety: varieties[i % varieties.length] };
    });
    // บันทึกสำรวจ: ทุก ~3 สัปดาห์ย้อนหลัง 6 เดือน (เว้นแปลงสุดท้ายไว้เป็น "ยังไม่สำรวจ")
    pestPlots.slice(0, 7).forEach(function (pp, i) {
      for (var w = 0; w < 7; w++) {
        if (rand() < 0.2) continue;
        var surveyed = 50 + Math.floor(rand() * 4) * 25;
        var trend = Math.max(0, Math.sin((w + i) / 2.2)) * 0.35 + rand() * 0.12;
        var infested = Math.min(surveyed, Math.round(surveyed * trend));
        var sev = infested === 0 ? 0 : infested / surveyed < 0.1 ? 1 : infested / surveyed < 0.2 ? 2 : infested / surveyed < 0.32 ? 3 : 4;
        var borers = {}; Presets.borers.forEach(function (bn, bi) { borers[bn] = rand() < (bi < 2 ? 0.6 : 0.25) ? Math.floor(rand() * infested * 0.5) : 0; });
        var insects = Presets.insects.filter(function (x, xi) { return rand() < (xi === 0 ? 0.7 : 0.15); });
        var diseases = Presets.diseases.filter(function (x, xi) { return rand() < (xi === 0 ? 0.35 : xi === 1 ? 0.2 : 0.08); });
        apply(i % 2 ? 'E2002' : 'E2001', 'record', { project_id: P.pest, plot_id: pp.id, form_id: F.pest, recorded_at: dateBack(180 - w * 26 - i * 2),
          lat: U.round(pp.lat + between(-0.0008, 0.0008), 6), lng: U.round(pp.lng + between(-0.0008, 0.0008), 6),
          data: { gps: { lat: U.round(pp.lat + between(-0.0008, 0.0008), 6), lng: U.round(pp.lng + between(-0.0008, 0.0008), 6), accuracy: 6 + Math.floor(rand() * 10) },
            diseases: diseases, insects: insects, borers: borers, surveyed: surveyed, infested: infested, incidence: U.round(infested / surveyed * 100, 1),
            severity: Presets.severity[sev], photos: [], note: sev >= 3 ? 'แนะนำปล่อยแตนเบียนไข่และติดตามซ้ำใน 14 วัน' : '' } });
      }
    });

    // แปลงทดสอบพันธุ์ SVT: RCBD 4 ซ้ำ x 6 พันธุ์
    var svtLayout = LayoutGen.generate({ design: 'rcbd', reps: 4, treatments: varieties, rows_per_plot: 4, row_length: 8, row_spacing: 1.5, seed: 6901 });
    var svtB = square(14.405, 99.902, 90);
    var svtPlot = apply('E1001', 'plot', { project_id: P.svt, code: 'SVT-UT-01', farmer: 'สถานีทดลองอู่ทอง (สมมติ)', province: 'สุพรรณบุรี', district: 'อู่ทอง',
      subdistrict: 'จรเข้สามพัน', lat: 14.4053, lng: 99.9024, area_rai: U.round(U.m2ToRai(U.geomAreaM2(svtB)), 2), variety: 'หลายพันธุ์ (ทดสอบ)',
      plant_date: ymdBack(250), crop_type: 'อ้อยปลูก', status: 'ใช้งาน', boundary: svtB, layout: svtLayout });
    var vBase = { 'KK3': 13.5, 'LK92-11': 12.4, 'K88-92': 11.6, 'UT12': 13.1, 'TPJ04-768': 14.2, 'KPS01-12': 12.9 };
    svtLayout.cells.forEach(function (c) {
      ['ระยะแตกกอ (3 เดือน)', 'ระยะย่างปล้อง (6 เดือน)'].forEach(function (stage, si) {
        if (si === 1 && c.rep === 4 && c.c > 2) return; // ซ้ำที่ 4 เก็บไม่ครบ
        var area = 4 * 1.5 * 8;
        var y = vBase[c.trt] * (si ? 1 : 0.4) + between(-1.2, 1.2);
        apply('E2001', 'record', { project_id: P.svt, plot_id: svtPlot, form_id: F.svtTrial, cell_id: c.id, recorded_at: dateBack(si ? 70 : 160),
          data: { trt: { cell_id: c.id, trt: c.trt, rep: c.rep }, stage: stage, germination: U.round(between(78, 96), 1), height: U.round((si ? 210 : 95) + between(-25, 25), 1),
            stalks: Math.round(between(70, 110)), plot_weight: U.round(y * area / 1.6, 1), harvest_area: area, yield: U.round(y, 2),
            brix: U.round(between(14, 20) + si * 2, 1), ccs: U.round(between(9.5, 13.5), 2), sugar_yield: U.round(y * 11.5 / 100, 2), note: '' } });
      });
    });
    apply('E1001', 'plot', { project_id: P.svt, code: 'SVT-UT-02', farmer: 'แปลงขยายพันธุ์ (สมมติ)', province: 'สุพรรณบุรี', district: 'อู่ทอง', subdistrict: 'จรเข้สามพัน',
      lat: 14.4102, lng: 99.8957, area_rai: 3.5, variety: 'TPJ04-768', plant_date: ymdBack(240), crop_type: 'อ้อยปลูก', status: 'ใช้งาน' });

    // แปลงบันทึกการเจริญเติบโต
    [['ขอนแก่น', 'น้ำพอง', 'ม่วงหวาน', 16.711, 102.862, 'KK3'], ['ขอนแก่น', 'น้ำพอง', 'บัวใหญ่', 16.652, 102.809, 'LK92-11'],
      ['ชัยภูมิ', 'ภูเขียว', 'ผักปัง', 16.381, 102.139, 'KK3'], ['ชัยภูมิ', 'ภูเขียว', 'บ้านแก้ง', 16.402, 102.101, 'UT12']].forEach(function (g, gi) {
      var plantAgo = 230 + gi * 6;
      var plotId = apply('E1001', 'plot', { project_id: P.grw, code: 'GR-' + U.pad(gi + 1), farmer: farmers[gi + 3], province: g[0], district: g[1], subdistrict: g[2],
        lat: g[3], lng: g[4], area_rai: U.round(between(5, 18), 1), variety: g[5], plant_date: ymdBack(plantAgo), crop_type: gi % 2 ? 'อ้อยตอ 1' : 'อ้อยปลูก', status: 'ใช้งาน' });
      for (var m = 2; m <= 7; m++) {
        var ageDays = m * 30, ago = plantAgo - ageDays;
        if (ago < 3) break;
        var hMean = 300 / (1 + Math.exp(-(m - 5) * 0.9)) + (g[5] === 'KK3' ? 15 : 0);
        var rows = [];
        for (var p = 0; p < 10; p++) rows.push({ height: U.round(hMean + between(-22, 22), 1), diameter: U.round(between(24, 31), 1), nodes: Math.round(m * 3 + between(-2, 3)),
          brix: m >= 5 ? U.round(between(12, 20), 1) : '', weight: m >= 5 ? U.round(between(0.8, 1.8), 2) : '' });
        var hs = U.stats(rows.map(function (r) { return r.height; })), bs = U.stats(rows.map(function (r) { return r.brix; }));
        apply(gi % 2 ? 'E2002' : 'E2001', 'record', { project_id: P.grw, plot_id: plotId, form_id: F.grw, recorded_at: dateBack(ago),
          data: { stalk_count: Math.round(between(85, 120)), plants: { rows: rows }, height_mean: U.round(hs.mean, 1), brix_mean: bs.n ? U.round(bs.mean, 1) : null, note: '' } });
      }
    });

    // แปลงทดลองปุ๋ย: Split Plot 3 ซ้ำ
    var frtLayout = LayoutGen.generate({ design: 'split', reps: 3, mains: ['N0', 'N15', 'N30'], subs: ['ไม่ใส่อินทรีย์', 'ใส่อินทรีย์'], rows_per_plot: 5, row_length: 10, row_spacing: 1.4, seed: 6902 });
    apply('admin', 'plot', { project_id: P.frt, code: 'FRT-TK-01', farmer: 'นายเฉลิม บุญมา', province: 'นครสวรรค์', district: 'ตาคลี', subdistrict: 'หัวหวาย',
      lat: 15.2702, lng: 100.3518, area_rai: 2.1, variety: 'KK3', plant_date: ymdBack(170), crop_type: 'อ้อยตอ 1', status: 'ใช้งาน', layout: frtLayout });

    // ประเมินผลผลิต
    [['กาญจนบุรี', 'ท่าม่วง', 'วังขนาย', 13.951, 99.611], ['กาญจนบุรี', 'ท่าม่วง', 'ม่วงชุม', 13.982, 99.598], ['กาญจนบุรี', 'พนมทวน', 'ดอนตาเพชร', 14.135, 99.721]].forEach(function (y, yi) {
      apply('admin', 'plot', { project_id: P.yld, code: 'YL-' + U.pad(yi + 1), farmer: farmers[yi], province: y[0], district: y[1], subdistrict: y[2], lat: y[3], lng: y[4],
        area_rai: U.round(between(8, 25), 1), variety: varieties[yi], plant_date: ymdBack(300 + yi * 10), crop_type: crop[yi], status: 'ใช้งาน' });
    });
  }

  return { init: init, handle: handle, reset: reset, isOffline: isOffline, setOffline: setOffline, DEMO_USERS: DEMO_USERS, DEMO_PASSWORD: DEMO_PASSWORD, _hmac: hmacHex, _sha256: sha256 };
})();
