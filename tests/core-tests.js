/**
 * ชุดทดสอบ Core logic — รันได้ทั้งใน Node.js และในเบราว์เซอร์ (tests.html)
 * ทดสอบ: สิทธิ์, การแยกโครงการ, CRUD, กันข้อมูลซ้ำ, ตรวจจับความขัดแย้ง, ซิงค์, ไฟล์, ความปลอดภัย token
 */
var ESRDCoreTests = (function () {
  'use strict';

  function run(ESRDCore, MemoryStore, platform) {
    var results = [];
    var store = new MemoryStore();
    var core = ESRDCore.create(platform, store);
    var uuid = platform.uuid;

    function test(name, fn) {
      try { fn(); results.push({ name: name, ok: true }); }
      catch (e) { results.push({ name: name, ok: false, error: e && e.message ? e.message : String(e) }); }
    }
    function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'ค่าไม่ตรง') + ': ได้ ' + JSON.stringify(a) + ' ต้องการ ' + JSON.stringify(b)); }
    function ok(v, msg) { if (!v) throw new Error(msg || 'เงื่อนไขไม่เป็นจริง'); }
    function call(action, token, payload) { return core.handle({ action: action, token: token, payload: payload || {} }); }
    function must(res) { if (!res.ok) throw new Error('คำขอล้มเหลว: ' + res.error.code + ' ' + res.error.message); return res.data; }
    function push(token, ops) { return must(call('sync.push', token, { ops: ops })).results; }
    function op(entity, id, data, base, extra) {
      var o = { op_id: uuid(), entity: entity, id: id, action: 'upsert', base_version: base || 0, data: data };
      if (extra) for (var k in extra) o[k] = extra[k];
      return o;
    }
    function login(code, pw) { return must(call('auth.login', null, { emp_code: code, password: pw })).token; }

    var T = {};   // tokens
    var U = {};   // user ids
    var adminPw = 'Init-Admin-99';

    test('ติดตั้งระบบและสร้างผู้ดูแลระบบ', function () {
      var a = core.bootstrapAdmin(adminPw, 'admin');
      ok(a && a.role === 'admin', 'ต้องสร้าง admin');
      eq(core.bootstrapAdmin('x'), null, 'ไม่สร้าง admin ซ้ำ');
      eq(must(call('system.ping')).setup, true);
    });

    test('รหัสผ่านผิดถูกปฏิเสธ และไม่บอกว่าผู้ใช้มีอยู่หรือไม่', function () {
      var r1 = call('auth.login', null, { emp_code: 'admin', password: 'wrong' });
      var r2 = call('auth.login', null, { emp_code: 'nobody', password: 'wrong' });
      eq(r1.ok, false); eq(r1.error.code, 'LOGIN_FAILED');
      eq(r2.error.message, r1.error.message, 'ข้อความต้องเหมือนกัน');
    });

    test('รหัสผ่านไม่ถูกเก็บเป็นข้อความธรรมดา', function () {
      var row = store.all('users')[0];
      ok(row.pw_hash.indexOf(adminPw) < 0 && /^v1\$\d+\$[0-9a-f]+\$[0-9a-f]{64}$/.test(row.pw_hash), 'ต้องเป็น hash');
    });

    test('บังคับเปลี่ยนรหัสผ่านครั้งแรก และ token เก่าถูกยกเลิก', function () {
      var t = login('admin', adminPw);
      var r = call('users.list', t);
      eq(r.error && r.error.code, 'MUST_CHANGE_PASSWORD');
      var d = must(call('auth.changePassword', t, { old_password: adminPw, new_password: 'Admin-Strong-2026' }));
      T.admin = d.token;
      eq(call('auth.me', t).error.code, 'AUTH_REVOKED', 'token เก่าต้องใช้ไม่ได้');
      must(call('users.list', T.admin));
    });

    test('ผู้ดูแลสร้างผู้ใช้ 4 ระดับ และปฏิเสธรหัสผ่านที่ง่ายเกินไป', function () {
      var weak = call('users.save', T.admin, { user: { emp_code: 'E9', name: 'x', role: 'viewer' }, password: '123456' });
      eq(weak.ok, false);
      [['owner1', 'owner'], ['owner2', 'owner'], ['res1', 'researcher'], ['res2', 'researcher'], ['view1', 'viewer']].forEach(function (p) {
        var u = must(call('users.save', T.admin, { user: { emp_code: p[0], name: 'ผู้ใช้ ' + p[0], role: p[1] }, password: 'Pass-' + p[0] + '-1' })).user;
        U[p[0]] = u.id;
        var t0 = login(p[0], 'Pass-' + p[0] + '-1');
        T[p[0]] = must(call('auth.changePassword', t0, { old_password: 'Pass-' + p[0] + '-1', new_password: 'Field-' + p[0] + '-2' })).token;
      });
      eq(call('users.save', T.admin, { user: { emp_code: 'owner1', name: 'dup', role: 'viewer' }, password: 'Abcdef-12' }).ok, false, 'รหัสพนักงานซ้ำ');
    });

    test('ผู้ที่ไม่ใช่ admin จัดการผู้ใช้ไม่ได้', function () {
      eq(call('users.list', T.owner1).error.code, 'FORBIDDEN');
      eq(call('users.save', T.res1, { user: { emp_code: 'hack', name: 'h', role: 'admin' }, password: 'Abcdef-12' }).error.code, 'FORBIDDEN');
    });

    var PA = uuid(), PB = uuid(), PLOT = uuid(), FORM = uuid(), REC = uuid();
    var schema = { settings: { plot_required: true }, fields: [
      { key: 'surveyed', label: 'จำนวนต้นที่สำรวจ', type: 'number', required: true },
      { key: 'infested', label: 'จำนวนต้นที่พบ', type: 'number', required: true },
      { key: 'note', label: 'หมายเหตุ', type: 'note' }
    ] };

    test('Project Owner สร้างโครงการได้ / นักวิจัยสร้างไม่ได้', function () {
      var r = push(T.owner1, [op('project', PA, { code: 'PA', name: 'โครงการ A', status: 'ดำเนินการ' })]);
      eq(r[0].status, 'applied'); eq(r[0].item.version, 1);
      var r2 = push(T.owner2, [op('project', PB, { code: 'PB', name: 'โครงการ B' })]);
      eq(r2[0].status, 'applied');
      var r3 = push(T.res1, [op('project', uuid(), { code: 'PX', name: 'X' })]);
      eq(r3[0].status, 'rejected'); eq(r3[0].error.code, 'FORBIDDEN');
    });

    test('รหัสโครงการซ้ำถูกปฏิเสธ', function () {
      eq(push(T.owner2, [op('project', uuid(), { code: 'pa', name: 'ซ้ำ' })])[0].status, 'rejected');
    });

    test('แต่ละโครงการแยกข้อมูลกัน (owner1 ไม่เห็นโครงการ B)', function () {
      var d = must(call('sync.pull', T.owner1, {}));
      eq(d.projects.length, 1); eq(d.projects[0].id, PA);
      ok(!d.changes[PB], 'ต้องไม่มีข้อมูลโครงการ B');
      var a = must(call('sync.pull', T.admin, {}));
      eq(a.projects.length, 2, 'admin เห็นทุกโครงการ');
      ok(store.hasTable(must(call('sync.pull', T.admin, {})).projects[0].records_table) === false, 'ไม่เปิดเผยชื่อชีตภายใน');
    });

    test('เจ้าของโครงการเพิ่มทีม และจำกัดบทบาทไม่เกินสิทธิ์ระดับระบบ', function () {
      must(call('members.set', T.owner1, { project_id: PA, user_id: U.res1, role: 'researcher' }));
      must(call('members.set', T.owner1, { project_id: PA, user_id: U.res2, role: 'researcher' }));
      must(call('members.set', T.owner1, { project_id: PA, user_id: U.view1, role: 'viewer' }));
      eq(call('members.set', T.owner1, { project_id: PA, user_id: U.view1, role: 'owner' }).ok, false, 'viewer เป็น owner ไม่ได้');
      eq(call('members.set', T.owner2, { project_id: PA, user_id: U.owner2, role: 'owner' }).error.code, 'FORBIDDEN', 'คนนอกเพิ่มตัวเองไม่ได้');
      eq(call('members.set', T.res1, { project_id: PA, user_id: U.res1, role: 'owner' }).error.code, 'FORBIDDEN');
    });

    test('เพิ่มแปลงและแบบฟอร์ม (เฉพาะ owner)', function () {
      var r = push(T.owner1, [
        op('plot', PLOT, { project_id: PA, code: 'P-01', variety: 'KK3', lat: 14.02, lng: 99.53, crop_type: 'อ้อยปลูก', plant_date: '2026-01-15' }),
        op('form', FORM, { project_id: PA, name: 'สำรวจ', schema: schema, active: true })
      ]);
      eq(r[0].status, 'applied'); eq(r[1].status, 'applied');
      eq(push(T.res1, [op('plot', uuid(), { project_id: PA, code: 'P-02' })])[0].error.code, 'FORBIDDEN');
      eq(push(T.owner1, [op('plot', uuid(), { project_id: PA, code: 'p-01' })])[0].status, 'rejected', 'รหัสแปลงซ้ำ');
    });

    test('ย้ายแปลงข้ามโครงการไม่ได้', function () {
      eq(push(T.admin, [op('plot', PLOT, { project_id: PB, code: 'P-01' }, 1)])[0].status, 'rejected');
    });

    var recData = { project_id: PA, plot_id: PLOT, form_id: FORM, recorded_at: '2026-12-01T03:00:00.000Z', data: { surveyed: 50, infested: 5 } };
    var firstOp;

    test('นักวิจัยบันทึกข้อมูล และส่งซ้ำไม่เกิดข้อมูลซ้ำ (idempotent)', function () {
      firstOp = op('record', REC, recData, 0);
      var r = push(T.res1, [firstOp]);
      eq(r[0].status, 'applied'); eq(r[0].item.version, 1);
      var again = push(T.res1, [firstOp]);
      eq(again[0].status, 'duplicate');
      var pr = store.all('projects').filter(function (p) { return p.id === PA; })[0];
      eq(store.all(pr.records_table).length, 1, 'ต้องมี 1 แถว');
    });

    test('ตรวจช่องบังคับกรอกที่เซิร์ฟเวอร์', function () {
      var bad = push(T.res1, [op('record', uuid(), { project_id: PA, plot_id: PLOT, form_id: FORM, recorded_at: '2026-12-01T03:00:00Z', data: { surveyed: 10 } })]);
      eq(bad[0].status, 'rejected'); ok(bad[0].error.message.indexOf('จำนวนต้นที่พบ') >= 0);
    });

    test('ผู้ชม (Viewer) และคนนอกโครงการบันทึกไม่ได้', function () {
      eq(push(T.view1, [op('record', uuid(), recData)])[0].error.code, 'FORBIDDEN');
      eq(push(T.owner2, [op('record', uuid(), recData)])[0].error.code, 'FORBIDDEN');
    });

    test('นักวิจัยแก้ไขข้อมูลของคนอื่นไม่ได้', function () {
      var d = JSON.parse(JSON.stringify(recData)); d.data.surveyed = 99;
      eq(push(T.res2, [op('record', REC, d, 1)])[0].error.code, 'FORBIDDEN');
    });

    test('ตรวจพบความขัดแย้งเมื่อแก้ไขจากสองเครื่อง', function () {
      var d1 = JSON.parse(JSON.stringify(recData)); d1.data.infested = 6;
      eq(push(T.res1, [op('record', REC, d1, 1)])[0].item.version, 2);
      var d2 = JSON.parse(JSON.stringify(recData)); d2.data.infested = 7;
      var c = push(T.owner1, [op('record', REC, d2, 1)]);
      eq(c[0].status, 'conflict'); eq(c[0].item.version, 2); eq(c[0].item.data.infested, 6);
      var resolved = push(T.owner1, [op('record', REC, d2, 2)]);
      eq(resolved[0].status, 'applied'); eq(resolved[0].item.version, 3);
    });

    test('คำตอบหายระหว่างทาง แล้วแก้ไขต่อ ไม่ถูกนับเป็นความขัดแย้ง', function () {
      var lost = op('record', REC, JSON.parse(JSON.stringify(recData)), 3);
      eq(push(T.owner1, [lost])[0].item.version, 4);          // เซิร์ฟเวอร์บันทึกแล้ว แต่สมมติว่าเครื่องไม่ได้รับคำตอบ
      var next = op('record', REC, JSON.parse(JSON.stringify(recData)), 3, { prior_op_ids: [lost.op_id] });
      var r = push(T.owner1, [next]);
      eq(r[0].status, 'applied'); eq(r[0].item.version, 5);
    });

    test('ดึงข้อมูลแบบส่วนต่าง (cursor) ส่งเฉพาะที่เปลี่ยน', function () {
      var full = must(call('sync.pull', T.res1, {}));
      eq(full.changes[PA].records.length, 1);
      eq(full.roles[PA], 'researcher');
      var cur = {}; cur[PA] = full.changes[PA].cursor + 120000; // หลังการเปลี่ยนแปลงทั้งหมด
      var delta = must(call('sync.pull', T.res1, { cursors: cur }));
      eq(delta.changes[PA].records.length, 0);
      eq(delta.changes[PA].plots.length, 0);
    });

    test('ลบข้อมูลแบบ soft delete และอุปกรณ์อื่นได้รับรายการที่ถูกลบ', function () {
      var cur = must(call('sync.pull', T.owner1, {})).changes[PA].records[0];
      var r = push(T.owner1, [{ op_id: uuid(), entity: 'record', id: REC, action: 'delete', base_version: cur.version, data: { project_id: PA } }]);
      eq(r[0].status, 'applied'); eq(r[0].item.deleted, true);
      var after = must(call('sync.pull', T.res1, {}));
      eq(after.changes[PA].records[0].deleted, true);
    });

    test('แบบฟอร์มแม่แบบ: admin สร้างได้ / owner สร้างไม่ได้', function () {
      eq(push(T.owner1, [op('form', uuid(), { project_id: '', name: 'แม่แบบ', schema: schema })])[0].error.code, 'FORBIDDEN');
      eq(push(T.admin, [op('form', uuid(), { project_id: '', name: 'แม่แบบ', schema: schema })])[0].status, 'applied');
      eq(must(call('sync.pull', T.view1, {})).templates.length, 1);
    });

    test('ข้อมูล JSON ใหญ่เกินเซลล์ของ Sheets ถูกปฏิเสธพร้อมคำอธิบาย', function () {
      var big = { type: 'Polygon', coordinates: [[]] };
      for (var i = 0; i < 4000; i++) big.coordinates[0].push([99.123456 + i / 1e6, 14.123456]);
      var r = push(T.owner1, [op('plot', uuid(), { project_id: PA, code: 'BIG', boundary: big })]);
      eq(r[0].status, 'rejected'); ok(r[0].error.message.indexOf('Google Sheets') >= 0);
    });

    test('อัปโหลดรูป: กันซ้ำ และตรวจสิทธิ์การดู', function () {
      var fid = uuid();
      var png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
      var u1 = must(call('files.upload', T.res1, { id: fid, project_id: PA, record_id: REC, mime: 'image/png', data: png }));
      eq(u1.duplicate, false);
      eq(must(call('files.upload', T.res1, { id: fid, project_id: PA, record_id: REC, mime: 'image/png', data: png })).duplicate, true);
      eq(must(call('files.get', T.view1, { id: fid })).data, png, 'viewer ในโครงการดูได้');
      eq(call('files.get', T.owner2, { id: fid }).error.code, 'FORBIDDEN', 'คนนอกดูไม่ได้');
      eq(call('files.upload', T.view1, { id: uuid(), project_id: PA, mime: 'image/png', data: png }).error.code, 'FORBIDDEN');
    });

    test('token ที่ถูกแก้ไขใช้ไม่ได้', function () {
      var parts = T.res1.split('.');
      parts[0] = U.admin || store.all('users')[0].id;
      eq(call('sync.pull', parts.join('.')).error.code, 'AUTH_INVALID');
      eq(call('sync.pull', 'garbage').error.code, 'AUTH_REQUIRED');
    });

    test('ล็อกบัญชีหลังใส่รหัสผิด 5 ครั้ง', function () {
      for (var i = 0; i < 5; i++) call('auth.login', null, { emp_code: 'res2', password: 'nope' });
      eq(call('auth.login', null, { emp_code: 'res2', password: 'Field-res2-2' }).error.code, 'LOCKED');
      must(call('users.save', T.admin, { user: { id: U.res2, unlock: true } }));
      ok(call('auth.login', null, { emp_code: 'res2', password: 'Field-res2-2' }).ok, 'ปลดล็อกแล้วต้องเข้าได้');
    });

    test('ถอดสมาชิกออก แล้วมองไม่เห็นโครงการทันที', function () {
      must(call('members.remove', T.owner1, { project_id: PA, user_id: U.res1 }));
      eq(must(call('sync.pull', T.res1, {})).projects.length, 0);
      eq(push(T.res1, [op('record', uuid(), recData)])[0].error.code, 'FORBIDDEN');
    });

    test('ปิดบัญชีผู้ใช้ ทำให้ token เดิมใช้ไม่ได้', function () {
      must(call('users.save', T.admin, { user: { id: U.view1, active: false } }));
      eq(call('sync.pull', T.view1).ok, false);
      eq(call('users.save', T.admin, { user: { id: store.all('users')[0].id, active: false } }).ok, false, 'ปิด admin คนสุดท้ายไม่ได้');
    });

    test('ดึงข้อมูลจำนวนมากแบ่งเป็นหน้า (pagination)', function () {
      var ops = [], i, total = 1600;
      for (i = 0; i < total; i++) ops.push(op('record', uuid(), { project_id: PA, plot_id: PLOT, form_id: FORM, recorded_at: '2026-12-02T03:00:00Z', data: { surveyed: i, infested: 1 } }));
      for (i = 0; i < ops.length; i += 50) push(T.owner1, ops.slice(i, i + 50)).forEach(function (r) { if (r.status !== 'applied') throw new Error(r.error.message); });
      var got = {}, cursors = {}, loops = 0, more = true;
      while (more && loops < 10) {
        var d = must(call('sync.pull', T.owner1, { cursors: cursors }));
        d.changes[PA].records.forEach(function (r) { got[r.id] = 1; });
        cursors[PA] = d.changes[PA].cursor;
        more = d.changes[PA].more;
        loops++;
      }
      ok(loops >= 2, 'ต้องแบ่งหน้าอย่างน้อย 2 รอบ');
      ok(Object.keys(got).length >= total, 'ต้องได้ครบ ' + total + ' รายการ (ได้ ' + Object.keys(got).length + ')');
    });

    test('ทดสอบเขียน-อ่านกลับฐานข้อมูล (selftest)', function () {
      var d = must(call('system.selftest', T.admin));
      eq(d.write_ok, true); eq(d.read_back_ok, true);
      eq(call('system.selftest', T.owner1).error.code, 'FORBIDDEN');
    });

    return results;
  }

  return { run: run };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ESRDCoreTests;
