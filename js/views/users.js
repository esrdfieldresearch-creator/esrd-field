/* ESRD — จัดการผู้ใช้งาน (เฉพาะผู้ดูแลระบบ ทำงานออนไลน์ ตรวจสิทธิ์ที่เซิร์ฟเวอร์) */
(function () {
  'use strict';
  var h = U.h;
  var users = [], main = null;

  function genPw() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', b = new Uint8Array(10), s = '';
    crypto.getRandomValues(b); for (var i = 0; i < 10; i++) s += chars[b[i] % chars.length];
    return s;
  }

  function render(el) {
    main = el;
    if (!API.online()) { el.innerHTML = '<div class="page-head"><div><h2>จัดการผู้ใช้งาน</h2></div></div>' + UI.empty('wifi-off', 'ต้องเชื่อมต่ออินเทอร์เน็ต', 'การจัดการผู้ใช้ทำที่เซิร์ฟเวอร์โดยตรงเพื่อความปลอดภัย'); return; }
    el.innerHTML = '<div class="page-head"><div><h2>จัดการผู้ใช้งาน</h2><p class="muted">รหัสผ่านถูกเก็บแบบเข้ารหัสทางเดียว (hash) ผู้ดูแลระบบไม่สามารถดูรหัสผ่านเดิมได้ ทำได้เพียงตั้งรหัสใหม่</p></div>' +
      '<button class="btn btn-primary" id="u-new">' + icon('user-plus', 18) + '<span>เพิ่มผู้ใช้</span></button></div><div id="u-body">' + UI.loading() + '</div>' +
      '<section class="panel"><header><h3>บันทึกการใช้งานล่าสุด (Audit log)</h3></header><div id="u-audit"><button class="btn btn-ghost" id="u-load-audit">' + icon('history', 18) + '<span>โหลดบันทึกการใช้งาน</span></button></div></section>';
    document.getElementById('u-new').onclick = function () { edit(null); };
    document.getElementById('u-load-audit').onclick = loadAudit;
    load();
  }

  function load() {
    API.call('users.list', {}).then(function (r) { users = U.sortBy(r.users, function (u) { return u.emp_code; }); draw(); })
      .catch(function (e) { document.getElementById('u-body').innerHTML = '<p class="warn-text">' + h(e.message) + '</p>'; });
  }

  function draw() {
    var me = Auth.user().id;
    document.getElementById('u-body').innerHTML = '<div class="table-wrap"><table class="table table-cards"><thead><tr><th>รหัสพนักงาน</th><th>ชื่อ</th><th>สิทธิ์</th><th>สถานะ</th><th>เข้าระบบล่าสุด</th><th></th></tr></thead><tbody>' +
      users.map(function (u) {
        var locked = u.locked_until && Date.parse(u.locked_until) > Date.now();
        return '<tr><td data-label="รหัสพนักงาน"><strong>' + h(u.emp_code) + '</strong>' + (u.id === me ? ' <span class="chip chip-info">คุณ</span>' : '') + '</td><td data-label="ชื่อ">' + h(u.name) + '</td>' +
          '<td data-label="สิทธิ์">' + UI.roleChip(u.role) + '</td>' +
          '<td data-label="สถานะ">' + (u.active ? (locked ? '<span class="chip chip-warn">ล็อกชั่วคราว</span>' : '<span class="chip chip-ok">ใช้งาน</span>') : '<span class="chip chip-muted">ปิดใช้งาน</span>') + (u.must_change ? ' <span class="chip chip-pending">รอเปลี่ยนรหัส</span>' : '') + '</td>' +
          '<td data-label="เข้าระบบล่าสุด">' + h(u.last_login ? U.fmtDateTime(u.last_login) : '-') + '</td>' +
          '<td class="actions"><button class="btn btn-ghost sm" data-edit="' + u.id + '">' + icon('pencil', 16) + '<span>แก้ไข</span></button>' +
          '<button class="btn btn-ghost sm" data-reset="' + u.id + '">' + icon('key-round', 16) + '<span>ตั้งรหัสใหม่</span></button>' +
          (locked ? '<button class="btn btn-ghost sm" data-unlock="' + u.id + '">ปลดล็อก</button>' : '') +
          (u.id !== me ? '<button class="btn btn-ghost sm" data-revoke="' + u.id + '" title="ออกจากระบบทุกอุปกรณ์">' + icon('log-out', 16) + '<span>ออกทุกเครื่อง</span></button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    var body = document.getElementById('u-body');
    body.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { edit(find(b.getAttribute('data-edit'))); }; });
    body.querySelectorAll('[data-reset]').forEach(function (b) { b.onclick = function () { reset(find(b.getAttribute('data-reset'))); }; });
    body.querySelectorAll('[data-unlock]').forEach(function (b) { b.onclick = function () { act('users.save', { user: { id: b.getAttribute('data-unlock'), unlock: true } }, 'ปลดล็อกแล้ว'); }; });
    body.querySelectorAll('[data-revoke]').forEach(function (b) {
      b.onclick = function () { UI.confirm('บังคับให้ผู้ใช้นี้ออกจากระบบทุกอุปกรณ์? (ข้อมูลที่ยังไม่ซิงค์ในเครื่องของผู้ใช้จะไม่หาย ต้องเข้าสู่ระบบใหม่เพื่อซิงค์)', { okLabel: 'ยืนยัน' }).then(function (ok) { if (ok) act('users.revokeSessions', { user_id: b.getAttribute('data-revoke') }, 'ยกเลิกการเข้าสู่ระบบทุกอุปกรณ์แล้ว'); }); };
    });
  }
  function find(id) { return users.filter(function (u) { return u.id === id; })[0]; }
  function act(action, payload, msg) {
    return API.call(action, payload).then(function () { UI.toast(msg, 'ok'); load(); }).catch(function (e) { UI.toast(e.message, 'error'); });
  }

  function edit(u) {
    var isNew = !u, pw = genPw();
    var defs = [
      { key: 'emp_code', label: 'รหัสพนักงาน', required: true, half: true, autocomplete: 'off' },
      { key: 'name', label: 'ชื่อ-นามสกุล', required: true, half: true },
      { key: 'role', label: 'สิทธิ์ระดับระบบ', type: 'select', empty: false, required: true, half: true, default: 'researcher',
        options: ESRDCore.GLOBAL_ROLES.map(function (r) { return { value: r, label: Perm.LABELS[r] }; }) }
    ];
    if (!isNew) defs.push({ key: 'active', label: 'เปิดใช้งานบัญชี', type: 'checkbox', half: true });
    var body = UI.fields(defs, u || {}) +
      '<dl class="kv small"><dt>ผู้ดูแลระบบ</dt><dd>จัดการทุกโครงการ ผู้ใช้งาน และข้อมูลทั้งหมด</dd><dt>เจ้าของโครงการ</dt><dd>สร้างโครงการ แปลงทดลอง และแบบฟอร์มของตัวเอง</dd>' +
      '<dt>นักวิจัย</dt><dd>บันทึก แก้ไข และดูข้อมูลเฉพาะโครงการที่ได้รับสิทธิ์</dd><dt>ผู้ชม</dt><dd>ดูข้อมูลและรายงานโดยแก้ไขไม่ได้</dd></dl>' +
      (isNew ? '<label class="field"><span>รหัสผ่านเริ่มต้น (ผู้ใช้ต้องเปลี่ยนเมื่อเข้าสู่ระบบครั้งแรก)</span><div class="inline"><input id="u-pw" value="' + pw + '" autocomplete="off"><button type="button" class="btn btn-ghost" id="u-gen">' + icon('shuffle', 18) + '<span>สุ่มใหม่</span></button></div><small class="hint">แจ้งรหัสนี้ให้ผู้ใช้ทางช่องทางที่ปลอดภัย ระบบจะไม่แสดงซ้ำ</small></label>' : '');
    var m = UI.modal({ title: isNew ? 'เพิ่มผู้ใช้งาน' : 'แก้ไขผู้ใช้ ' + u.emp_code, size: 'md', body: body, actions: [
      { label: 'ยกเลิก', onClick: function () { return true; } },
      { label: 'บันทึก', kind: 'primary', onClick: function (close, btn) {
        var v; try { v = UI.readFields(m.body, defs); } catch (e) { UI.toast(e.message, 'error'); return; }
        var payload = { user: isNew ? { emp_code: v.emp_code, name: v.name, role: v.role } : { id: u.id, name: v.name, role: v.role, active: v.active } };
        if (isNew) payload.password = document.getElementById('u-pw').value;
        if (!isNew) delete payload.user.emp_code;
        UI.busy(btn, true);
        API.call('users.save', payload).then(function () {
          close(); UI.toast(isNew ? 'เพิ่มผู้ใช้ ' + v.emp_code + ' แล้ว' : 'บันทึกแล้ว', 'ok'); load();
          if (isNew) UI.modal({ title: 'ข้อมูลเข้าสู่ระบบของผู้ใช้ใหม่', size: 'sm', body: '<p>รหัสพนักงาน: <strong>' + h(v.emp_code) + '</strong></p><p>รหัสผ่านเริ่มต้น: <code class="big">' + h(payload.password) + '</code></p><p class="muted small">ผู้ใช้จะถูกบังคับให้เปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก จากนั้นเพิ่มผู้ใช้เข้าทีมของโครงการที่เมนู โครงการวิจัย → ทีมวิจัย</p>' });
        }).catch(function (e) { UI.busy(btn, false); UI.toast(e.message, 'error'); });
      } }
    ] });
    var g = document.getElementById('u-gen'); if (g) g.onclick = function () { document.getElementById('u-pw').value = genPw(); };
    if (!isNew) m.body.querySelector('[name=emp_code]').readOnly = true;
  }

  function reset(u) {
    var pw = genPw();
    UI.modal({ title: 'ตั้งรหัสผ่านใหม่ให้ ' + u.emp_code, size: 'sm',
      body: '<p class="muted">ผู้ใช้จะถูกออกจากระบบทุกอุปกรณ์และต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบ ข้อมูลที่ยังไม่ซิงค์ในเครื่องของผู้ใช้ยังกู้คืนได้เมื่อเข้าสู่ระบบออนไลน์ด้วยรหัสใหม่</p>' +
        '<label class="field"><span>รหัสผ่านใหม่</span><input id="rs-pw" value="' + pw + '" autocomplete="off"></label>',
      actions: [{ label: 'ยกเลิก', onClick: function () { return true; } }, { label: 'ตั้งรหัสใหม่', kind: 'primary', onClick: function (close, btn) {
        var npw = document.getElementById('rs-pw').value;
        UI.busy(btn, true);
        API.call('users.resetPassword', { user_id: u.id, new_password: npw }).then(function () {
          close(); load();
          UI.modal({ title: 'ตั้งรหัสผ่านใหม่แล้ว', size: 'sm', body: '<p>' + h(u.emp_code) + ' · ' + h(u.name) + '</p><p>รหัสผ่านชั่วคราว: <code class="big">' + h(npw) + '</code></p>' });
        }).catch(function (e) { UI.busy(btn, false); UI.toast(e.message, 'error'); });
      } }] });
  }

  function loadAudit() {
    var box = document.getElementById('u-audit');
    box.innerHTML = UI.loading();
    var names = {}; users.forEach(function (u) { names[u.id] = u.emp_code; });
    API.call('audit.list', { limit: 150 }).then(function (r) {
      box.innerHTML = '<div class="table-wrap"><table class="table small"><thead><tr><th>เวลา</th><th>ผู้ใช้</th><th>การกระทำ</th><th>รายการ</th></tr></thead><tbody>' + r.items.map(function (a) {
        return '<tr><td>' + h(U.fmtDateTime(a.ts)) + '</td><td>' + h(names[a.user_id] || (a.user_id || '').slice(0, 8)) + '</td><td>' + h(a.action) + '</td><td class="muted">' + h(a.entity) + ' ' + h((a.entity_id || '').slice(0, 8)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }).catch(function (e) { box.innerHTML = '<p class="warn-text">' + h(e.message) + '</p>'; });
  }

  Views.users = { render: render };
})();
