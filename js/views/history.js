/* ESRD — ประวัติการบันทึก + ศูนย์ซิงค์: สถานะรายรายการ เวลาบันทึก/ซิงค์ แก้ความขัดแย้ง */
(function () {
  'use strict';
  var h = U.h;
  var f = { form: '', plot: '', state: '', mine: false, q: '', limit: 60 };
  var TYPE_LABEL = { project: 'โครงการ', plot: 'แปลง', form: 'แบบฟอร์ม', template: 'แม่แบบ', record: 'บันทึก' };

  function stateOf(o) { return o._dirty ? (o._state || 'pending') : 'synced'; }

  function render(main, params) {
    var pid = Data.scope();
    var forms = Data.forms(pid, true), plots = Data.plots(pid);
    var me = Auth.user().id;
    var all = Local.all('record').filter(function (r) { return (!pid || r.project_id === pid) && (L_alive(r) || r._dirty); });
    var list = all.filter(function (r) {
      if (f.form && r.form_id !== f.form) return false;
      if (f.plot && r.plot_id !== f.plot) return false;
      if (f.state && stateOf(r) !== f.state) return false;
      if (f.mine && r.created_by !== me) return false;
      if (f.q) { var p = Data.plot(r.plot_id), fm = Data.form(r.form_id); if ([p && p.code, fm && fm.name, Data.userName(r.created_by), r.cell_id].join(' ').toLowerCase().indexOf(f.q.toLowerCase()) < 0) return false; }
      return true;
    });
    list = U.sortBy(list, function (r) { return (r._dirty ? '1' : '0') + (r.recorded_at || ''); }, true);
    var c = Sync.counts();
    var others = [];
    ['project', 'plot', 'form', 'template'].forEach(function (t) { Local.all(t).forEach(function (o) { if (o._dirty) others.push({ t: t, o: o }); }); });

    main.innerHTML = '<div class="page-head"><div><h2>ประวัติการบันทึก</h2><p class="muted">ซิงค์ล่าสุด ' + h(U.fmtRel(Local.meta.lastSync)) + (Local.meta.lastSync ? ' (' + h(U.fmtDateTime(Local.meta.lastSync)) + ')' : '') + '</p></div>' +
      '<div class="btn-row">' + (c.error ? '<button class="btn btn-ghost" id="h-retry">' + icon('rotate-ccw', 18) + '<span>ส่งรายการที่ผิดพลาดใหม่</span></button>' : '') +
      '<button class="btn btn-primary" id="h-sync">' + icon('refresh-cw', 18) + '<span>ซิงค์ตอนนี้</span></button></div></div>' +
      '<div class="sync-summary">' +
      sumBox('cloud-upload', c.pending, 'รอซิงค์', 'pending') + sumBox('image', c.files, 'รูปรออัปโหลด', 'pending') + sumBox('git-merge', c.conflict, 'ขัดแย้ง ต้องเลือกเวอร์ชัน', 'conflict') +
      sumBox('circle-alert', c.error, 'ถูกเซิร์ฟเวอร์ปฏิเสธ', 'error') + '</div>' +
      (Local.meta.lastSyncError ? '<div class="note note-warn">' + icon('triangle-alert', 16) + ' ซิงค์ครั้งล่าสุดไม่สำเร็จ: ' + h(Local.meta.lastSyncError) + ' — ข้อมูลในเครื่องยังอยู่ครบ</div>' : '') +
      (others.length ? '<section class="panel"><header><h3>ข้อมูลอื่นที่รอซิงค์</h3></header><ul class="list compact">' + others.map(function (x) {
        return '<li><button class="link-row" data-other="' + x.t + ':' + x.o.id + '"><span><strong>' + TYPE_LABEL[x.t] + '</strong> ' + h(x.o.code || x.o.name || '') + (x.o._action === 'delete' ? ' (ลบ)' : '') +
          (x.o._error ? '<br><small class="warn-text">' + h(x.o._error) + '</small>' : '') + '</span>' + UI.syncChip(x.o) + '</button></li>';
      }).join('') + '</ul></section>' : '') +
      '<div class="toolbar"><label class="search">' + icon('search', 18) + '<input type="search" id="h-q" placeholder="ค้นหาแปลง แบบฟอร์ม ผู้บันทึก" value="' + h(f.q) + '"></label>' +
      '<select id="h-form"><option value="">ทุกแบบฟอร์ม</option>' + forms.map(function (x) { return '<option value="' + x.id + '"' + (x.id === f.form ? ' selected' : '') + '>' + h(x.name) + '</option>'; }).join('') + '</select>' +
      '<select id="h-plot"><option value="">ทุกแปลง</option>' + plots.map(function (x) { return '<option value="' + x.id + '"' + (x.id === f.plot ? ' selected' : '') + '>' + h(x.code) + '</option>'; }).join('') + '</select>' +
      '<select id="h-state"><option value="">ทุกสถานะ</option>' + Object.keys(UI.STATE_LABEL).map(function (k) { return '<option value="' + k + '"' + (k === f.state ? ' selected' : '') + '>' + UI.STATE_LABEL[k] + '</option>'; }).join('') + '</select>' +
      '<label class="check"><input type="checkbox" id="h-mine"' + (f.mine ? ' checked' : '') + '><span>เฉพาะของฉัน</span></label></div>' +
      '<p class="small muted">แสดง ' + Math.min(list.length, f.limit) + ' จาก ' + list.length + ' รายการ</p>' +
      (list.length ? '<ul class="rec-list">' + list.slice(0, f.limit).map(item).join('') + '</ul>' + (list.length > f.limit ? '<p class="center"><button class="btn btn-ghost" id="h-more">แสดงเพิ่ม</button></p>' : '')
        : UI.empty('history', 'ยังไม่มีบันทึก', 'บันทึกที่สร้างจะแสดงที่นี่พร้อมสถานะการซิงค์'));

    document.getElementById('h-sync').onclick = function () { Sync.run({}); };
    var rt = document.getElementById('h-retry'); if (rt) rt.onclick = function () { Sync.run({ retryErrors: true }); };
    var q = document.getElementById('h-q');
    q.oninput = U.debounce(function () { f.q = q.value; render(main, {}); var n = document.getElementById('h-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300);
    document.getElementById('h-form').onchange = function (e) { f.form = e.target.value; render(main, {}); };
    document.getElementById('h-plot').onchange = function (e) { f.plot = e.target.value; render(main, {}); };
    document.getElementById('h-state').onchange = function (e) { f.state = e.target.value; render(main, {}); };
    document.getElementById('h-mine').onchange = function (e) { f.mine = e.target.checked; render(main, {}); };
    var more = document.getElementById('h-more'); if (more) more.onclick = function () { f.limit += 60; render(main, {}); };
    main.querySelectorAll('[data-open]').forEach(function (b) { b.onclick = function () { detail(b.getAttribute('data-open')); }; });
    main.querySelectorAll('[data-other]').forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-other').split(':'); otherDetail(p[0], p[1]); }; });
    if (params && params.open) setTimeout(function () { detail(params.open); history.replaceState(null, '', '#/history'); }, 0);
  }
  function L_alive(r) { return Local.alive(r); }

  function sumBox(ic, n, label, tone) { return '<div class="sum sum-' + (n ? tone : 'zero') + '">' + icon(ic, 18) + '<strong>' + n + '</strong><span>' + h(label) + '</span></div>'; }

  function item(r) {
    var fm = Data.form(r.form_id), p = Data.plot(r.plot_id);
    var cell = p && p.layout && r.cell_id ? p.layout.cells.filter(function (c) { return c.id === r.cell_id; })[0] : null;
    var sev = fm ? FormRender.severityOf(fm, r.data) : null;
    return '<li><button class="rec" data-open="' + r.id + '">' +
      '<span class="rec-main"><strong>' + h(fm ? fm.name : 'แบบฟอร์มที่ถูกลบ') + '</strong>' +
      '<span>' + h(p ? p.code : '-') + (cell ? ' · แปลงย่อย ' + h(cell.no) + ' (' + h(cell.trt) + ')' : '') + (sev !== null ? ' · <span class="sev-dot" style="--sev:' + U.SEVERITY[sev].color + '"></span>ระดับ ' + sev : '') + '</span>' +
      '<small class="muted">สำรวจ ' + h(U.fmtDateTime(r.recorded_at)) + ' · โดย ' + h(Data.userName(r.created_by)) + '</small>' +
      (r._error ? '<small class="warn-text">' + h(r._error) + '</small>' : '') + '</span>' +
      '<span class="rec-side">' + UI.syncChip(r) + '<small class="muted">' + (r._dirty ? 'บันทึก ' + h(U.fmtRel(r._saved_at)) : 'ซิงค์ ' + h(U.fmtRel(r._synced_at || r.updated_at))) + '</small></span></button></li>';
  }

  function detail(id) {
    var r = Local.get('record', id);
    if (!r) return UI.toast('ไม่พบบันทึกนี้ในเครื่อง', 'warn');
    var fm = Data.form(r.form_id), p = Data.plot(r.plot_id), pr = Data.project(r.project_id);
    var st = stateOf(r), canEdit = Perm.canEditRecord(r);
    var meta = '<dl class="kv meta"><dt>โครงการ</dt><dd>' + h(pr ? pr.code : '-') + '</dd><dt>แปลง</dt><dd>' + h(p ? p.code + (p.farmer ? ' · ' + p.farmer : '') : '-') + '</dd>' +
      (r.cell_id ? '<dt>แปลงย่อย</dt><dd>' + h(r.cell_id) + '</dd>' : '') +
      '<dt>วันเวลาที่สำรวจ</dt><dd>' + h(U.fmtDateTime(r.recorded_at)) + '</dd><dt>ผู้บันทึก</dt><dd>' + h(Data.userName(r.created_by)) + '</dd>' +
      (r.updated_by && r.updated_by !== r.created_by ? '<dt>แก้ไขล่าสุดโดย</dt><dd>' + h(Data.userName(r.updated_by)) + '</dd>' : '') +
      '<dt>บันทึกในเครื่องเมื่อ</dt><dd>' + h(U.fmtDateTime(r._saved_at || r.created_at)) + '</dd>' +
      '<dt>ซิงค์ล่าสุด</dt><dd>' + (r._synced_at ? h(U.fmtDateTime(r._synced_at)) : '<span class="muted">ยังไม่ซิงค์</span>') + '</dd>' +
      '<dt>เวอร์ชันบนเซิร์ฟเวอร์</dt><dd>' + (r.version || '<span class="muted">ยังไม่มี</span>') + '</dd><dt>สถานะ</dt><dd>' + UI.syncChip(r) + '</dd>' +
      (r._error ? '<dt>เหตุผลที่ถูกปฏิเสธ</dt><dd class="warn-text">' + h(r._error) + '</dd>' : '') + '</dl>';
    var body = (st === 'conflict' ? conflictHtml(r, fm) : '') + meta + '<h4>ข้อมูล</h4>' + (fm ? FormRender.display(fm, r) : '<p class="muted">ไม่พบแบบฟอร์ม</p>');
    var actions = [];
    if (st === 'conflict') {
      actions.push({ label: 'ใช้ข้อมูลเซิร์ฟเวอร์', onClick: function (close) { Sync.resolve('record', r.id, 'server').then(function () { close(); App.refresh(); UI.toast('ใช้ข้อมูลจากเซิร์ฟเวอร์แล้ว', 'ok'); }); } });
      actions.push({ label: 'ใช้ข้อมูลเครื่องนี้ (เขียนทับ)', kind: 'primary', onClick: function (close) { Sync.resolve('record', r.id, 'local').then(function () { close(); App.refresh(); UI.toast('จะเขียนทับข้อมูลบนเซิร์ฟเวอร์เมื่อซิงค์', 'ok'); }); } });
    } else {
      if (st === 'error') {
        actions.push({ label: 'ยกเลิกการแก้ไขในเครื่อง', kind: 'danger-ghost', onClick: function (close) { UI.confirm('ทิ้งการแก้ไขที่ยังไม่ซิงค์ของรายการนี้?', { danger: true }).then(function (ok) { if (ok) Sync.discard('record', r.id).then(function () { close(); App.refresh(); }); }); } });
        actions.push({ label: 'ส่งใหม่', icon: 'rotate-ccw', onClick: function (close) { close(); Sync.retry('record', r.id); } });
      }
      if (canEdit && r._action !== 'delete') actions.push({ label: 'แก้ไข', kind: 'primary', icon: 'pencil', onClick: function (close) { close(); App.go('record', { id: r.id }); } });
    }
    var m = UI.modal({ title: (fm ? fm.name : 'บันทึก'), size: 'lg', body: body, actions: actions });
    Photos.hydrate(m.body);
    m.body.addEventListener('click', function (e) { var b = e.target.closest('[data-photo-view]'); if (b) Photos.view(b.getAttribute('data-photo-view')); });
  }

  function conflictHtml(r, fm) {
    var s = r._server || {};
    var rows = [];
    function add(label, a, b) { rows.push('<tr' + (a !== b ? ' class="diff"' : '') + '><th>' + h(label) + '</th><td>' + h(a) + '</td><td>' + h(b) + '</td></tr>'); }
    add('วันเวลาที่สำรวจ', U.fmtDateTime(r.recorded_at), U.fmtDateTime(s.recorded_at));
    add('แปลง', (Data.plot(r.plot_id) || {}).code || '-', (Data.plot(s.plot_id) || {}).code || '-');
    if (s.deleted) add('สถานะ', 'มีอยู่', 'ถูกลบบนเซิร์ฟเวอร์');
    ((fm && fm.schema.fields) || []).forEach(function (fl) {
      if (fl.type === 'section') return;
      add(fl.label, FormRender.valueText(fl, (r.data || {})[fl.key]), FormRender.valueText(fl, (s.data || {})[fl.key]));
    });
    return '<div class="note note-warn">' + icon('git-merge', 18) + ' <div><strong>ข้อมูลนี้ถูกแก้ไขจากอุปกรณ์อื่น</strong> โดย ' + h(Data.userName(s.updated_by)) + ' เมื่อ ' + h(U.fmtDateTime(s.updated_at)) + ' (เวอร์ชัน ' + h(s.version) + ') ระหว่างที่เครื่องนี้แก้ไขอยู่ กรุณาเลือกเวอร์ชันที่ถูกต้อง แถวที่ไฮไลต์คือค่าที่ต่างกัน</div></div>' +
      '<div class="table-wrap"><table class="table conflict"><thead><tr><th>ช่องข้อมูล</th><th>เครื่องนี้</th><th>เซิร์ฟเวอร์</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  }

  function otherDetail(t, id) {
    var o = Local.get(t, id); if (!o) return;
    var st = stateOf(o);
    var body = '<dl class="kv"><dt>ประเภท</dt><dd>' + TYPE_LABEL[t] + '</dd><dt>ชื่อ</dt><dd>' + h(o.code || o.name || '-') + '</dd><dt>สถานะ</dt><dd>' + UI.syncChip(o) + '</dd>' +
      '<dt>บันทึกในเครื่องเมื่อ</dt><dd>' + h(U.fmtDateTime(o._saved_at)) + '</dd>' + (o._error ? '<dt>เหตุผล</dt><dd class="warn-text">' + h(o._error) + '</dd>' : '') + '</dl>';
    if (st === 'conflict' && o._server) {
      var keys = Object.keys(o).filter(function (k) { return k.charAt(0) !== '_' && ['version', 'updated_at', 'updated_by', 'last_op_id', 'created_at', 'created_by'].indexOf(k) < 0; });
      body += '<div class="table-wrap"><table class="table conflict"><thead><tr><th>ฟิลด์</th><th>เครื่องนี้</th><th>เซิร์ฟเวอร์</th></tr></thead><tbody>' + keys.map(function (k) {
        var a = typeof o[k] === 'object' ? JSON.stringify(o[k]) : o[k], b = typeof o._server[k] === 'object' ? JSON.stringify(o._server[k]) : o._server[k];
        a = a === undefined || a === null ? '' : String(a); b = b === undefined || b === null ? '' : String(b);
        return '<tr' + (a !== b ? ' class="diff"' : '') + '><th>' + h(k) + '</th><td>' + h(a.slice(0, 120)) + '</td><td>' + h(b.slice(0, 120)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }
    var actions = [];
    if (st === 'conflict') {
      actions.push({ label: 'ใช้ข้อมูลเซิร์ฟเวอร์', onClick: function (c) { Sync.resolve(t, id, 'server').then(function () { c(); App.refresh(); }); } });
      actions.push({ label: 'ใช้ข้อมูลเครื่องนี้', kind: 'primary', onClick: function (c) { Sync.resolve(t, id, 'local').then(function () { c(); App.refresh(); }); } });
    } else if (st === 'error') {
      actions.push({ label: 'ทิ้งการแก้ไขในเครื่อง', kind: 'danger-ghost', onClick: function (c) { Sync.discard(t, id).then(function () { c(); App.refresh(); }); } });
      actions.push({ label: 'ส่งใหม่', kind: 'primary', onClick: function (c) { c(); Sync.retry(t, id); } });
    }
    UI.modal({ title: 'รายการรอซิงค์', size: 'md', body: body, actions: actions });
  }

  Views.history = { render: render, detail: detail };
})();
