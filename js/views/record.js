/* ESRD — บันทึกข้อมูล: เลือกแบบฟอร์ม/แปลง/แปลงย่อย กรอกข้อมูล บันทึกลงเครื่องทันที แล้วซิงค์อัตโนมัติ */
(function () {
  'use strict';
  var h = U.h;
  var ctrl = null, dirty = false, state = {};

  function distKm(a, b) {
    var R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }

  function render(main, params) {
    destroy();
    dirty = false;
    var rec = params.id ? Local.get('record', params.id) : null;
    if (params.id && !rec) { main.innerHTML = UI.empty('circle-alert', 'ไม่พบบันทึกนี้', 'อาจถูกลบหรือยังไม่ได้ซิงค์มาที่เครื่องนี้'); return; }
    if (rec && rec.project_id !== Local.meta.currentProject) { Local.meta.currentProject = rec.project_id; Local.saveMeta(); }
    var pid = rec ? rec.project_id : (params.plot && Data.plot(params.plot) ? Data.plot(params.plot).project_id : Data.scope());
    if (params.plot && pid && pid !== Local.meta.currentProject) { Local.meta.currentProject = pid; Local.saveMeta(); }
    if (!pid) return App.needProject(main, 'บันทึกข้อมูล');
    var project = Data.project(pid);
    var forms = Data.forms(pid);
    var canRec = Perm.canRecord(pid);
    var readOnly = rec ? !Perm.canEditRecord(rec) : !canRec;

    if (!rec && !canRec) {
      main.innerHTML = UI.empty('lock', 'สิทธิ์ของคุณในโครงการนี้คือ "' + (Perm.LABELS[Perm.role(pid)] || 'ไม่มีสิทธิ์') + '"', 'ผู้ชมดูข้อมูลและรายงานได้ แต่บันทึกข้อมูลไม่ได้');
      return;
    }
    if (!forms.length) {
      main.innerHTML = UI.empty('list-checks', 'โครงการนี้ยังไม่มีแบบฟอร์ม', Perm.canManage(pid) ? 'สร้างแบบฟอร์มหรือคัดลอกจากแม่แบบที่เมนู จัดการแบบฟอร์ม' : 'ติดต่อเจ้าของโครงการเพื่อเพิ่มแบบฟอร์ม') +
        (Perm.canManage(pid) ? '<p class="center"><a class="btn btn-primary" href="#/forms">' + icon('list-checks', 18) + '<span>จัดการแบบฟอร์ม</span></a></p>' : '');
      return;
    }
    var form = (rec && Data.form(rec.form_id)) || Data.form(params.form) || forms[0];
    if (!form) { main.innerHTML = UI.empty('circle-alert', 'ไม่พบแบบฟอร์มของบันทึกนี้', ''); return; }
    var plots = Data.plots(pid);
    state = { pid: pid, form: form, plotId: rec ? rec.plot_id : (params.plot || ''), cellId: rec ? rec.cell_id : (params.cell || ''), at: rec ? rec.recorded_at : new Date().toISOString(), rec: rec, readOnly: readOnly };
    var settings = form.schema.settings || {};

    main.innerHTML = '<div class="page-head"><div>' + (rec ? '<a class="back" href="#/history">' + icon('chevron-left', 18) + 'ประวัติการบันทึก</a>' : '') +
      '<h2>' + (rec ? (readOnly ? 'ดูบันทึก' : 'แก้ไขบันทึก') : 'บันทึกข้อมูล') + '</h2><p class="muted">' + h(project.code + ' · ' + project.name) + '</p></div>' +
      (rec ? UI.syncChip(rec) : '') + '</div>' +
      (rec && rec._state === 'conflict' ? '<div class="note note-warn">' + icon('git-merge', 18) + ' บันทึกนี้มีความขัดแย้งกับข้อมูลบนเซิร์ฟเวอร์ <a href="#/history?open=' + rec.id + '">ตรวจสอบและเลือกเวอร์ชัน</a></div>' : '') +
      (readOnly && rec ? '<div class="note">' + icon('lock', 16) + ' ' + (Perm.role(pid) === 'researcher' ? 'นักวิจัยแก้ไขได้เฉพาะบันทึกของตนเอง' : 'สิทธิ์ของคุณดูข้อมูลได้อย่างเดียว') + '</div>' : '') +
      '<section class="panel rec-head"><div class="form-grid">' +
      '<label class="field half"><span>แบบฟอร์ม</span><select id="r-form"' + (rec ? ' disabled' : '') + '>' + forms.map(function (f) { return '<option value="' + f.id + '"' + (f.id === form.id ? ' selected' : '') + '>' + h(f.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field half"><span>วันเวลาที่สำรวจ/บันทึก <em class="req">*</em></span><input type="datetime-local" id="r-at" value="' + U.toLocalInput(state.at) + '"' + (readOnly ? ' disabled' : '') + '></label>' +
      '<label class="field full"><span>แปลง' + (settings.plot_required !== false ? ' <em class="req">*</em>' : '') + '</span><div class="inline"><select id="r-plot"' + (readOnly ? ' disabled' : '') + '><option value="">— เลือกแปลง —</option>' +
      plots.map(function (p) { return '<option value="' + p.id + '"' + (p.id === state.plotId ? ' selected' : '') + '>' + h(p.code + (p.farmer ? ' · ' + p.farmer : '') + (p.variety ? ' · ' + p.variety : '')) + '</option>'; }).join('') + '</select>' +
      (readOnly ? '' : '<button type="button" class="btn btn-ghost" id="r-near" title="เลือกแปลงที่ใกล้ตำแหน่งปัจจุบันที่สุด">' + icon('crosshair', 18) + '<span>แปลงใกล้ฉัน</span></button>') + '</div></label>' +
      '</div><div id="r-plotinfo" class="plot-strip"></div></section>' +
      '<section class="panel"><header><h3>' + h(form.name) + '</h3>' + (form.description ? '<small>' + h(form.description) + '</small>' : '') + '</header><div id="r-form-body"></div></section>' +
      (readOnly ? '' : '<div class="save-bar"><span class="save-hint" id="save-hint">' + icon(API.online() ? 'wifi' : 'wifi-off', 16) + (API.online() ? 'บันทึกลงเครื่องแล้วซิงค์ทันที' : 'ออฟไลน์: บันทึกลงเครื่อง ซิงค์ภายหลัง') + '</span>' +
        (rec && Perm.canEditRecord(rec) ? '<button class="btn btn-danger-ghost" id="r-del">' + icon('trash-2', 18) + '<span>ลบ</span></button>' : '') +
        '<button class="btn btn-primary btn-lg" id="r-save">' + icon('check', 20) + '<span>' + (rec ? 'บันทึกการแก้ไข' : 'บันทึกข้อมูล') + '</span></button></div>');

    ctrl = FormRender.render(document.getElementById('r-form-body'), {
      form: form, project: project, plot: Data.plot(state.plotId), record: rec, readOnly: readOnly, at: state.at,
      cell: cellOf(state.plotId, state.cellId),
      onChange: function () { dirty = true; },
      onCell: function (c) { state.cellId = c ? c.id : ''; showPlotInfo(); }
    });
    dirty = false;
    showPlotInfo();

    var fsel = document.getElementById('r-form');
    fsel.onchange = function () {
      var to = fsel.value;
      var go = function () { dirty = false; App.go('record', { form: to, plot: state.plotId }); };
      if (!dirty) return go();
      fsel.value = form.id;
      UI.confirm('ข้อมูลที่กรอกจะหายเมื่อเปลี่ยนแบบฟอร์ม ต้องการเปลี่ยนหรือไม่?', { okLabel: 'เปลี่ยนแบบฟอร์ม', danger: true }).then(function (ok) { if (ok) go(); });
    };
    var psel = document.getElementById('r-plot');
    psel.onchange = function () { state.plotId = psel.value; state.cellId = ''; ctrl.setContext({ plot: Data.plot(state.plotId), cell: null }); showPlotInfo(); dirty = true; };
    var at = document.getElementById('r-at');
    at.onchange = function () { state.at = U.fromLocalInput(at.value); ctrl.setContext({ at: state.at }); dirty = true; };
    var near = document.getElementById('r-near');
    if (near) near.onclick = function () {
      UI.busy(near, true);
      U.getPosition().then(function (pos) {
        UI.busy(near, false);
        var withC = plots.filter(Data.hasCoords).map(function (p) { return { p: p, d: distKm(pos, { lat: +p.lat, lng: +p.lng }) }; }).sort(function (a, b) { return a.d - b.d; });
        if (!withC.length) return UI.toast('แปลงในโครงการนี้ยังไม่มีพิกัด', 'warn');
        UI.modal({ title: 'แปลงใกล้ตำแหน่งของคุณ', size: 'sm', body: '<p class="muted small">ตำแหน่งปัจจุบัน ±' + pos.accuracy + ' ม.</p><ul class="list compact">' + withC.slice(0, 6).map(function (x) {
          return '<li><button class="link-row" data-pick="' + x.p.id + '"><span><strong>' + h(x.p.code) + '</strong> <span class="muted">' + h(x.p.farmer || '') + '</span></span><span>' + (x.d < 1 ? Math.round(x.d * 1000) + ' ม.' : U.fmtNum(x.d, 1) + ' กม.') + '</span></button></li>';
        }).join('') + '</ul>', onOpen: function (el, api) {
          el.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { psel.value = b.getAttribute('data-pick'); psel.onchange(); api.close(); }; });
        } });
      }).catch(function (e) { UI.busy(near, false); UI.toast(e.message, 'error'); });
    };
    var sv = document.getElementById('r-save'); if (sv) sv.onclick = function () { save(sv); };
    var del = document.getElementById('r-del'); if (del) del.onclick = function () {
      UI.confirm('ลบบันทึกนี้?', { danger: true, okLabel: 'ลบบันทึก', detail: 'ถ้าซิงค์แล้ว ระบบจะทำเครื่องหมายว่าลบบนเซิร์ฟเวอร์ (กู้คืนได้จากชีตโดยผู้ดูแล)' }).then(function (ok) {
        if (ok) Repo.del('record', rec.id).then(function () { dirty = false; UI.toast('ลบบันทึกแล้ว', 'ok'); App.go('history'); });
      });
    };
  }

  function cellOf(plotId, cellId) {
    var p = Data.plot(plotId);
    if (!p || !p.layout || !cellId) return null;
    return p.layout.cells.filter(function (c) { return c.id === cellId; })[0] || null;
  }

  function showPlotInfo() {
    var el = document.getElementById('r-plotinfo'); if (!el) return;
    var p = Data.plot(state.plotId);
    if (!p) { el.innerHTML = '<span class="muted">เลือกแปลงเพื่อแสดงพันธุ์ อายุอ้อย และพิกัด</span>'; return; }
    var age = U.caneAge(p.plant_date, state.at), c = cellOf(p.id, state.cellId);
    var prev = Data.records(p.project_id, function (r) { return r.plot_id === p.id && r.form_id === state.form.id && (!state.rec || r.id !== state.rec.id); }).length;
    el.innerHTML = '<span><b>พันธุ์</b> ' + h(p.variety || '-') + '</span><span><b>ประเภท</b> ' + h(p.crop_type || '-') + '</span><span><b>อายุ</b> ' + h(age ? age.text : '-') + '</span>' +
      '<span><b>พื้นที่</b> ' + (p.area_rai ? U.fmtNum(p.area_rai, 2) + ' ไร่' : '-') + '</span>' + (c ? '<span class="cell-pill"><b>แปลงย่อย</b> ' + h(c.no) + ' · ซ้ำ ' + c.rep + ' · ' + h(c.trt) + '</span>' : '') +
      (prev ? '<span class="muted">เคยบันทึกแบบฟอร์มนี้ ' + prev + ' ครั้ง</span>' : '') +
      (p.layout ? '<a href="#/layout?plot=' + p.id + '">' + icon('grid-3x3', 14) + ' ผังแปลง</a>' : '') +
      (Data.hasCoords(p) ? '<a href="' + U.gmapsNavUrl(p.lat, p.lng) + '" target="_blank" rel="noopener">' + icon('navigation', 14) + ' นำทาง</a>' : '');
  }

  function save(btn) {
    var form = state.form, settings = form.schema.settings || {};
    if (settings.plot_required !== false && !state.plotId) { UI.toast('กรุณาเลือกแปลง', 'error'); document.getElementById('r-plot').focus(); return; }
    var errs = ctrl.validate();
    if (errs.length) { UI.toast('กรอกข้อมูลไม่ครบหรือไม่ถูกต้อง ' + errs.length + ' ช่อง: ' + errs[0], 'error'); return; }
    var data = ctrl.values();
    var trtField = form.schema.fields.filter(function (f) { return f.type === 'treatment'; })[0];
    var cellId = (trtField && data[trtField.key] && data[trtField.key].cell_id) || state.cellId || '';
    var gps = ctrl.gps();
    var id = state.rec ? state.rec.id : U.uuid();
    var rec = Object.assign({}, state.rec || {}, {
      id: id, project_id: state.pid, plot_id: state.plotId, form_id: form.id, form_version: form.version || 0, cell_id: cellId,
      recorded_at: state.at, lat: gps && gps.lat !== undefined && gps.lat !== null ? gps.lat : '', lng: gps && gps.lng !== undefined && gps.lng !== null ? gps.lng : '',
      device_id: Local.meta.deviceId, data: data
    });
    UI.busy(btn, true);
    var files = ctrl.newFiles();
    Promise.all(Object.keys(files).filter(function (fid) { return JSON.stringify(data).indexOf(fid) >= 0; }).map(function (fid) {
      return Local.putFile(fid, files[fid], { project_id: state.pid, record_id: id, name: fid + '.jpg', uploaded: false });
    })).then(function () { return Repo.save('record', rec); }).then(function () {
      dirty = false;
      UI.busy(btn, false);
      afterSave(rec);
    }).catch(function (e) { UI.busy(btn, false); UI.toast('บันทึกในเครื่องไม่สำเร็จ: ' + e.message, 'error'); });
  }

  function afterSave(rec) {
    var main = document.getElementById('main');
    var plot = Data.plot(rec.plot_id), cell = cellOf(rec.plot_id, rec.cell_id);
    var nextCell = null;
    if (cell && plot.layout) {
      var sorted = U.sortBy(plot.layout.cells, function (c) { return c.no; });
      var i = sorted.findIndex(function (c) { return c.id === cell.id; });
      nextCell = sorted[i + 1] || null;
    }
    var plots = Data.plots(rec.project_id), pi = plots.findIndex(function (p) { return p.id === rec.plot_id; });
    var nextPlot = plots[pi + 1];
    var online = API.online();
    main.innerHTML = '<section class="saved">' + icon('circle-check', 56) + '<h2>บันทึกลงเครื่องแล้ว</h2>' +
      '<p>' + (online ? 'กำลังซิงค์ขึ้นเซิร์ฟเวอร์ สถานะจะเปลี่ยนเป็น "ซิงค์แล้ว" เมื่อเซิร์ฟเวอร์ยืนยันการบันทึก' : 'ขณะนี้ออฟไลน์ ข้อมูลอยู่ในเครื่องอย่างปลอดภัย จะซิงค์อัตโนมัติเมื่อมีอินเทอร์เน็ต') + '</p>' +
      '<p class="saved-meta">' + h(Data.form(rec.form_id).name) + ' • ' + h(plot ? plot.code : '') + (cell ? ' • แปลงย่อย ' + h(cell.no) : '') + ' • บันทึกเมื่อ ' + U.fmtDateTime(new Date()) + '</p>' +
      '<div class="btn-col">' +
      (nextCell ? '<a class="btn btn-primary btn-lg" href="#/record?form=' + rec.form_id + '&plot=' + rec.plot_id + '&cell=' + encodeURIComponent(nextCell.id) + '">' + icon('chevron-right', 20) + '<span>แปลงย่อยถัดไป ' + h(nextCell.no) + ' · ' + h(nextCell.trt) + '</span></a>' : '') +
      (!cell && nextPlot ? '<a class="btn btn-primary btn-lg" href="#/record?form=' + rec.form_id + '&plot=' + nextPlot.id + '">' + icon('chevron-right', 20) + '<span>แปลงถัดไป ' + h(nextPlot.code) + '</span></a>' : '') +
      '<a class="btn btn-ghost" href="#/record?form=' + rec.form_id + '&plot=' + rec.plot_id + '&_=' + Date.now() + '">' + icon('plus', 18) + '<span>บันทึกแปลงเดิมอีกครั้ง</span></a>' +
      (cell ? '<a class="btn btn-ghost" href="#/layout?plot=' + rec.plot_id + '">' + icon('grid-3x3', 18) + '<span>กลับไปผังแปลง</span></a>' : '') +
      '<a class="btn btn-ghost" href="#/history?open=' + rec.id + '">' + icon('history', 18) + '<span>ดูบันทึกนี้</span></a></div></section>';
  }

  function destroy() { if (ctrl) { ctrl.destroy(); ctrl = null; } }
  window.addEventListener('beforeunload', function (e) { if (dirty && App.current() === 'record') { e.preventDefault(); e.returnValue = ''; } });

  Views.record = { render: render, destroy: destroy, keepOnSync: true, isDirty: function () { return dirty; }, clearDirty: function () { dirty = false; } };
})();
