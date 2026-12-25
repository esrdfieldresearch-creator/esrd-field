/* ESRD — ตั้งค่าระบบ: บัญชี ซิงค์ พื้นที่จัดเก็บ ทดสอบการเชื่อมต่อ ติดตั้งแอป สำรองข้อมูล โหมดเดโม */
(function () {
  'use strict';
  var h = U.h;
  var deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; });

  function render(main) {
    var u = Auth.user(), c = Sync.counts();
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    main.innerHTML = '<div class="page-head"><div><h2>ตั้งค่าระบบ</h2><p class="muted">ESRD Field Research เวอร์ชัน ' + API.VERSION + (API.isDemo ? ' • โหมดเดโม' : '') + '</p></div></div>' +
      '<div class="grid-2">' +
      '<section class="panel"><header><h3>บัญชีของฉัน</h3></header><dl class="kv"><dt>ชื่อ</dt><dd>' + h(u.name) + '</dd><dt>รหัสพนักงาน</dt><dd>' + h(u.emp_code) + '</dd><dt>สิทธิ์ระดับระบบ</dt><dd>' + UI.roleChip(u.role) + '</dd></dl>' +
      '<div class="btn-row"><button class="btn btn-ghost" id="s-pw">' + icon('key-round', 18) + '<span>เปลี่ยนรหัสผ่าน</span></button><button class="btn btn-danger-ghost" id="s-logout">' + icon('log-out', 18) + '<span>ออกจากระบบ</span></button></div></section>' +

      '<section class="panel"><header><h3>การซิงค์ข้อมูล</h3></header><dl class="kv"><dt>การเชื่อมต่อ</dt><dd>' + (API.online() ? '<span class="ok-text">' + icon('wifi', 14) + ' ออนไลน์</span>' : '<span class="warn-text">' + icon('wifi-off', 14) + ' ออฟไลน์</span>') + '</dd>' +
      '<dt>ซิงค์สำเร็จล่าสุด</dt><dd>' + (Local.meta.lastSync ? h(U.fmtDateTime(Local.meta.lastSync)) : 'ยังไม่เคย') + '</dd>' +
      '<dt>รอซิงค์</dt><dd>' + c.pending + ' รายการ • รูป ' + c.files + ' รูป</dd><dt>ขัดแย้ง / ถูกปฏิเสธ</dt><dd>' + c.conflict + ' / ' + c.error + '</dd>' +
      (Local.meta.lastSyncError ? '<dt>ข้อผิดพลาดล่าสุด</dt><dd class="warn-text">' + h(Local.meta.lastSyncError) + '</dd>' : '') + '</dl>' +
      '<label class="check"><input type="checkbox" id="s-auto"' + (Local.meta.settings.autoSync !== false ? ' checked' : '') + '><span>ซิงค์อัตโนมัติเมื่อออนไลน์ (หลังบันทึก และทุก ' + (ESRD_CONFIG.AUTO_SYNC_MINUTES || 5) + ' นาที)</span></label>' +
      '<div class="btn-row"><button class="btn btn-primary" id="s-sync">' + icon('refresh-cw', 18) + '<span>ซิงค์ตอนนี้</span></button><button class="btn btn-ghost" id="s-full">' + icon('download', 18) + '<span>ดาวน์โหลดข้อมูลใหม่ทั้งหมด</span></button></div></section>' +

      '<section class="panel"><header><h3>ทดสอบการเชื่อมต่อเซิร์ฟเวอร์</h3></header><p class="muted small">' + (API.isDemo ? 'โหมดเดโม: ทดสอบกับเซิร์ฟเวอร์จำลองในเบราว์เซอร์' : 'ปลายทาง: ' + h(ESRD_CONFIG.API_URL.replace(/\/macros\/s\/(.{8}).*(\/exec)/, '/macros/s/$1…$2'))) + '</p>' +
      '<div class="btn-row"><button class="btn btn-ghost" id="s-ping">' + icon('wifi', 18) + '<span>ทดสอบการเชื่อมต่อ</span></button>' + (Perm.isAdmin() ? '<button class="btn btn-ghost" id="s-self">' + icon('database', 18) + '<span>ทดสอบเขียน-อ่านฐานข้อมูล</span></button>' : '') + '</div><div id="s-test-out" class="test-out"></div></section>' +

      '<section class="panel"><header><h3>ติดตั้งเป็นแอป (PWA)</h3></header>' + (standalone ? '<p class="ok-text">' + icon('circle-check', 16) + ' เปิดใช้งานแบบแอปที่ติดตั้งแล้ว ใช้งานออฟไลน์ได้</p>' :
        '<p>ติดตั้งบนหน้าจอหลักเพื่อเปิดได้แม้ไม่มีอินเทอร์เน็ต</p>' + (ios ? '<ol class="steps"><li>เปิดหน้านี้ด้วย Safari</li><li>กดปุ่มแชร์ ' + icon('upload', 14) + '</li><li>เลือก "เพิ่มไปยังหน้าจอโฮม"</li></ol>' :
          '<button class="btn btn-primary" id="s-install">' + icon('smartphone', 18) + '<span>ติดตั้งแอป</span></button><p class="small muted">ถ้าไม่มีปุ่ม ให้เปิดเมนูเบราว์เซอร์ (⋮) แล้วเลือก "ติดตั้งแอป" หรือ "เพิ่มไปยังหน้าจอหลัก"</p>')) +
      '<p class="small muted">ต้องเปิดแอปขณะออนไลน์อย่างน้อย 1 ครั้งหลังติดตั้ง เพื่อเก็บไฟล์แอปและข้อมูลไว้ใช้ออฟไลน์</p></section>' +

      '<section class="panel"><header><h3>พื้นที่จัดเก็บในเครื่อง</h3></header><div id="s-storage">' + UI.loading() + '</div>' +
      '<div class="btn-row"><button class="btn btn-ghost" id="s-backup">' + icon('download', 18) + '<span>สำรองข้อมูลที่ยังไม่ซิงค์ (JSON)</span></button>' +
      '<button class="btn btn-danger-ghost" id="s-wipe">' + icon('trash-2', 18) + '<span>ล้างข้อมูลในเครื่องและออกจากระบบ</span></button></div></section>' +
      '</div>' +
      (API.isDemo ? '<section class="panel demo-panel"><header><h3>เครื่องมือโหมดเดโม</h3><small>สำหรับทดลองระบบออฟไลน์และการซิงค์โดยไม่ต้องปิดอินเทอร์เน็ตจริง</small></header>' +
        '<label class="check"><input type="checkbox" id="s-offline"' + (DemoServer.isOffline() ? ' checked' : '') + '><span>จำลองการออฟไลน์ (เซิร์ฟเวอร์ติดต่อไม่ได้)</span></label>' +
        '<div class="btn-row"><button class="btn btn-ghost" id="s-conflict">' + icon('git-merge', 18) + '<span>จำลองการแก้ไขจากอีกเครื่อง (สร้างความขัดแย้ง)</span></button>' +
        '<a class="btn btn-ghost" href="tests.html" target="_blank" rel="noopener">' + icon('circle-check', 18) + '<span>รันชุดทดสอบระบบ</span></a>' +
        '<button class="btn btn-danger-ghost" id="s-reset">' + icon('rotate-ccw', 18) + '<span>รีเซ็ตข้อมูลเดโม</span></button></div></section>' : '');

    document.getElementById('s-pw').onclick = changePw;
    document.getElementById('s-logout').onclick = function () { document.getElementById('btn-logout').click(); };
    document.getElementById('s-auto').onchange = function (e) { Local.meta.settings.autoSync = e.target.checked; Local.saveMeta(); UI.toast(e.target.checked ? 'เปิดซิงค์อัตโนมัติ' : 'ปิดซิงค์อัตโนมัติ (กดซิงค์เองที่ปุ่มด้านบน)', 'ok'); };
    document.getElementById('s-sync').onclick = function () { Sync.run({}); };
    document.getElementById('s-full').onclick = function () { Local.meta.cursors = {}; Local.saveMeta().then(function () { Sync.run({}); }); };
    document.getElementById('s-ping').onclick = ping;
    var sf = document.getElementById('s-self'); if (sf) sf.onclick = selftest;
    var ib = document.getElementById('s-install'); if (ib) ib.onclick = function () {
      if (!deferredInstall) return UI.toast('ใช้เมนูของเบราว์เซอร์เพื่อติดตั้ง หรือแอปอาจติดตั้งแล้ว', 'info');
      deferredInstall.prompt(); deferredInstall.userChoice.then(function () { deferredInstall = null; });
    };
    document.getElementById('s-backup').onclick = backup;
    document.getElementById('s-wipe').onclick = wipe;
    if (API.isDemo) {
      document.getElementById('s-offline').onchange = function (e) { DemoServer.setOffline(e.target.checked); Sync.emit(); App.renderSync(); UI.toast(e.target.checked ? 'จำลองออฟไลน์: ลองบันทึกข้อมูล แล้วปิดสวิตช์นี้เพื่อดูการซิงค์' : 'กลับมาออนไลน์ กำลังซิงค์', e.target.checked ? 'warn' : 'ok'); if (!e.target.checked) Sync.run({}); };
      document.getElementById('s-conflict').onclick = simulateConflict;
      document.getElementById('s-reset').onclick = function () {
        UI.confirm('ล้างข้อมูลเดโมทั้งหมดและเริ่มใหม่ด้วยข้อมูลตัวอย่าง?', { danger: true, okLabel: 'รีเซ็ต' }).then(function (ok) {
          if (!ok) return;
          Sync.stopAuto(); Local.close();
          DemoServer.reset().then(function () { location.hash = ''; location.reload(); });
        });
      };
    }
    storage();
  }

  function storage() {
    var el = document.getElementById('s-storage');
    var counts = Local.TYPES.map(function (t) { return Local.all(t).length; });
    var files = Object.keys(Local.files).length;
    var p = navigator.storage && navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve(null);
    var pp = navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(null);
    Promise.all([p, pp]).then(function (r) {
      var est = r[0];
      el.innerHTML = '<dl class="kv"><dt>รายการในเครื่อง</dt><dd>โครงการ ' + counts[0] + ' • แปลง ' + counts[1] + ' • แบบฟอร์ม ' + counts[2] + ' • บันทึก ' + counts[3] + ' • รูป ' + files + '</dd>' +
        (est ? '<dt>ใช้พื้นที่</dt><dd>' + U.fmtNum(est.usage / 1048576, 1) + ' MB จากที่เบราว์เซอร์อนุญาต ~' + U.fmtNum(est.quota / 1048576, 0) + ' MB</dd>' : '') +
        '<dt>ป้องกันการลบอัตโนมัติ</dt><dd>' + (r[1] === true ? '<span class="ok-text">เปิดแล้ว</span>' : r[1] === false ? 'ยังไม่ได้รับอนุญาต (ติดตั้งเป็นแอปจะช่วยให้ข้อมูลไม่ถูกเบราว์เซอร์ลบ)' : 'ไม่ทราบ') + '</dd>' +
        '<dt>การเข้ารหัส</dt><dd>AES-GCM 256 บิต ล็อกด้วยรหัสผ่านของคุณ</dd></dl>';
    });
  }

  function changePw() {
    if (!API.online()) return UI.toast('การเปลี่ยนรหัสผ่านต้องเชื่อมต่ออินเทอร์เน็ต', 'warn');
    var m = UI.modal({ title: 'เปลี่ยนรหัสผ่าน', size: 'sm', body: '<label class="field"><span>รหัสผ่านปัจจุบัน</span><input type="password" id="c-old" autocomplete="current-password"></label>' +
      '<label class="field"><span>รหัสผ่านใหม่ (อย่างน้อย ' + ESRDCore.MIN_PASSWORD + ' ตัว)</span><input type="password" id="c-new" autocomplete="new-password"></label><label class="field"><span>ยืนยันรหัสผ่านใหม่</span><input type="password" id="c-new2" autocomplete="new-password"></label>',
      actions: [{ label: 'ยกเลิก', onClick: function () { return true; } }, { label: 'บันทึก', kind: 'primary', onClick: function (close, btn) {
        var n = document.getElementById('c-new').value;
        if (n !== document.getElementById('c-new2').value) { UI.toast('รหัสผ่านใหม่ไม่ตรงกัน', 'error'); return; }
        UI.busy(btn, true);
        Auth.changePassword(document.getElementById('c-old').value, n).then(function () { close(); UI.toast('เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นจะต้องเข้าสู่ระบบใหม่', 'ok'); })
          .catch(function (e) { UI.busy(btn, false); UI.toast(e.message, 'error'); });
      } }] });
    return m;
  }

  function out(html) { document.getElementById('s-test-out').innerHTML = html; }
  function ping() {
    var t0 = performance.now();
    out(UI.loading('กำลังทดสอบ…'));
    API.call('system.ping', {}, { token: '' }).then(function (d) {
      out('<p class="ok-text">' + icon('circle-check', 16) + ' เชื่อมต่อสำเร็จใน ' + Math.round(performance.now() - t0) + ' ms • ' + h(d.service) + ' v' + h(d.version) + (d.setup ? '' : ' • <span class="warn-text">ยังไม่ได้รัน setup()</span>') + '</p>');
    }).catch(function (e) { out('<p class="warn-text">' + icon('circle-alert', 16) + ' ' + h(e.message) + '</p>' + (e.network ? '<p class="small muted">ตรวจสอบอินเทอร์เน็ต และ URL ใน js/config.js ต้องลงท้ายด้วย /exec</p>' : '')); });
  }
  function selftest() {
    out(UI.loading('กำลังเขียนและอ่านกลับ…'));
    API.call('system.selftest', {}).then(function (d) {
      out(d.write_ok && d.read_back_ok ? '<p class="ok-text">' + icon('circle-check', 16) + ' เขียนลงชีต audit และอ่านกลับได้ตรงกัน (probe ' + h(d.probe_id.slice(0, 8)) + ')</p>' : '<p class="warn-text">เขียนหรืออ่านกลับไม่สำเร็จ</p>');
    }).catch(function (e) { out('<p class="warn-text">' + h(e.message) + '</p>'); });
  }

  function backup() {
    var items = [];
    Local.TYPES.forEach(function (t) { Local.all(t).forEach(function (o) { if (o._dirty) items.push({ type: t, item: o }); }); });
    if (!items.length) return UI.toast('ไม่มีข้อมูลที่ยังไม่ซิงค์', 'info');
    UI.confirm('ไฟล์สำรองเป็นข้อความที่ไม่เข้ารหัส เก็บรักษาให้ปลอดภัยและลบเมื่อซิงค์สำเร็จแล้ว', { okLabel: 'ดาวน์โหลด' }).then(function (ok) {
      if (ok) U.download(JSON.stringify({ exported_at: new Date().toISOString(), user: Auth.user().emp_code, items: items }, null, 2), 'esrd_unsynced_' + U.today() + '.json', 'application/json');
    });
  }

  function wipe() {
    var c = Sync.counts(), n = c.pending + c.conflict + c.error;
    UI.confirm(n ? 'มีข้อมูลที่ยังไม่ซิงค์ ' + n + ' รายการ ซึ่งจะหายถาวร! ต้องการล้างจริงหรือไม่?' : 'ล้างข้อมูลทั้งหมดของบัญชีนี้ในเครื่อง และออกจากระบบ? (ข้อมูลบนเซิร์ฟเวอร์ไม่ได้รับผลกระทบ)', { danger: true, okLabel: 'ล้างข้อมูล' }).then(function (ok) {
      if (ok) Auth.logout({ wipe: true });
    });
  }

  function simulateConflict() {
    var recs = Data.records(undefined, function (r) { return !r._dirty && r.version && Perm.canEditRecord(r); });
    if (!recs.length) return UI.toast('ไม่มีบันทึกที่ซิงค์แล้วและคุณแก้ไขได้ ลองซิงค์ก่อน', 'warn');
    var r = recs[0], fm = Data.form(r.form_id);
    var nf = fm.schema.fields.filter(function (f) { return f.type === 'number'; })[0] || fm.schema.fields.filter(function (f) { return f.type === 'note'; })[0];
    if (!nf) return UI.toast('ไม่พบช่องที่ใช้จำลองได้', 'warn');
    var serverData = Object.assign({}, r.data); serverData[nf.key] = nf.type === 'number' ? (U.num(r.data[nf.key]) || 0) + 7 : 'แก้ไขจากอีกเครื่อง';
    var localData = Object.assign({}, r.data); localData[nf.key] = nf.type === 'number' ? (U.num(r.data[nf.key]) || 0) + 3 : 'แก้ไขจากเครื่องนี้';
    var payload = Repo.payload('record', Object.assign({}, r, { data: serverData }));
    API.call('sync.push', { ops: [{ op_id: U.uuid(), entity: 'record', id: r.id, action: 'upsert', base_version: r.version, data: payload }] }).then(function (res) {
      if (res.results[0].status !== 'applied') throw new Error(res.results[0].error ? res.results[0].error.message : res.results[0].status);
      return Repo.save('record', Object.assign({}, r, { data: localData }));
    }).then(function () {
      UI.toast('จำลองแล้ว: อีกเครื่องแก้ "' + nf.label + '" ในบันทึกนี้ และเครื่องนี้ก็แก้ด้วย กดซิงค์เพื่อดูการตรวจพบความขัดแย้ง', 'ok');
    }).catch(function (e) { UI.toast(e.message, 'error'); });
  }

  Views.settings = { render: render };
})();
