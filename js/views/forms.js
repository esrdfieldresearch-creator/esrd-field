/* ESRD — จัดการแบบฟอร์ม: สร้าง/แก้ไขแบบฟอร์มด้วยหน้าจอ ไม่ต้องเขียนโค้ด แม่แบบ นำเข้า/ส่งออก JSON */
(function () {
  'use strict';
  var h = U.h;
  var KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
  var PRESET_LABELS = { diseases: 'ชนิดโรคอ้อย', insects: 'แมลงศัตรูอ้อย', borers: 'หนอนกออ้อย 5 ชนิด', severity: 'ระดับความรุนแรง 0-4', stages: 'ระยะการเจริญเติบโต' };

  function render(main) {
    var pid = Data.scope();
    var templates = U.sortBy(Local.list('template'), function (t) { return t.name; });
    var canManage = pid && Perm.canManage(pid);
    var forms = pid ? Data.forms(pid, true) : [];
    main.innerHTML = '<div class="page-head"><div><h2>จัดการแบบฟอร์ม</h2><p class="muted">สร้างแบบฟอร์มตามประเภทโครงการได้เอง โดยไม่ต้องแก้ไขโค้ด</p></div><div class="btn-row">' +
      (canManage ? '<label class="btn btn-ghost">' + icon('upload', 18) + '<span>นำเข้า JSON</span><input type="file" accept=".json" id="fm-import" hidden></label><button class="btn btn-primary" id="fm-new">' + icon('plus', 18) + '<span>สร้างแบบฟอร์ม</span></button>' : '') + '</div></div>' +
      (pid ? '<section class="panel"><header><h3>แบบฟอร์มของโครงการ ' + h(App.project().code) + '</h3><small>' + forms.length + ' แบบฟอร์ม</small></header>' +
        (forms.length ? '<ul class="form-list">' + forms.map(function (f) { return formRow(f, 'form', canManage); }).join('') + '</ul>' : '<p class="empty-inline">ยังไม่มีแบบฟอร์ม ' + (canManage ? '— สร้างใหม่หรือใช้แม่แบบด้านล่าง' : '') + '</p>') + '</section>'
        : '<p class="note">' + icon('info', 16) + ' เลือกโครงการที่แถบด้านบนเพื่อจัดการแบบฟอร์มของโครงการ</p>') +
      '<section class="panel"><header><h3>แม่แบบกลาง</h3><small>' + (Perm.isAdmin() ? 'ผู้ดูแลระบบแก้ไขแม่แบบได้ ' : '') + 'เจ้าของโครงการคัดลอกไปใช้และปรับแก้ในโครงการของตนได้</small></header>' +
      (templates.length ? '<ul class="form-list">' + templates.map(function (t) { return formRow(t, 'template', Perm.isAdmin(), canManage); }).join('') + '</ul>' : '<p class="empty-inline">แม่แบบจะแสดงหลังซิงค์</p>') +
      (Perm.isAdmin() ? '<button class="btn btn-ghost" id="tpl-new">' + icon('plus', 18) + '<span>สร้างแม่แบบ</span></button>' : '') + '</section>';

    var nb = document.getElementById('fm-new'); if (nb) nb.onclick = function () { builder(null, 'form', pid); };
    var tn = document.getElementById('tpl-new'); if (tn) tn.onclick = function () { builder(null, 'template', ''); };
    var im = document.getElementById('fm-import'); if (im) im.onchange = function (e) { importJSON(e.target.files[0], pid); e.target.value = ''; };
    main.onclick = function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var t = b.getAttribute('data-type'), o = Local.get(t, b.getAttribute('data-id')); if (!o) return;
      var act = b.getAttribute('data-act');
      if (act === 'edit') builder(o, t, o.project_id);
      if (act === 'preview') preview(o);
      if (act === 'copy') copyTo(o, pid);
      if (act === 'json') U.download(JSON.stringify({ esrd_form: 1, name: o.name, description: o.description, schema: o.schema }, null, 2), U.safeFilename(o.name) + '.json', 'application/json');
      if (act === 'toggle') Repo.save(t, Object.assign({}, o, { active: o.active === false })).then(function () { render(main); });
      if (act === 'del') {
        var n = Data.records(o.project_id, function (r) { return r.form_id === o.id; }).length;
        UI.confirm('ลบแบบฟอร์ม "' + o.name + '"?', { danger: true, okLabel: 'ลบ', detail: n ? 'มีบันทึกที่ใช้แบบฟอร์มนี้ ' + n + ' รายการ แนะนำให้ "ปิดใช้งาน" แทนการลบ' : '' }).then(function (ok) { if (ok) Repo.del(t, o.id).then(function () { render(main); }); });
      }
    };
  }

  function formRow(f, type, canEdit, canCopy) {
    var n = (f.schema && f.schema.fields || []).length;
    var recs = type === 'form' ? Data.records(f.project_id, function (r) { return r.form_id === f.id; }).length : 0;
    return '<li><div class="fl-main"><strong>' + h(f.name) + '</strong>' + (f.active === false ? ' <span class="chip chip-muted">ปิดใช้งาน</span>' : '') + (f._dirty ? ' ' + UI.syncChip(f) : '') +
      '<span class="muted small">' + n + ' ช่องข้อมูล' + (type === 'form' ? ' • ' + recs + ' บันทึก' : '') + ' • เวอร์ชัน ' + (f.version || 0) + (f.description ? ' • ' + h(f.description) : '') + '</span></div><div class="btn-row">' +
      '<button class="btn btn-ghost sm" data-act="preview" data-type="' + type + '" data-id="' + f.id + '">' + icon('eye', 16) + '<span>ดูตัวอย่าง</span></button>' +
      (canEdit ? '<button class="btn btn-ghost sm" data-act="edit" data-type="' + type + '" data-id="' + f.id + '">' + icon('pencil', 16) + '<span>แก้ไข</span></button>' : '') +
      (type === 'template' && canCopy ? '<button class="btn btn-primary sm" data-act="copy" data-type="' + type + '" data-id="' + f.id + '">' + icon('copy', 16) + '<span>ใช้ในโครงการ</span></button>' : '') +
      (type === 'form' && canEdit ? '<button class="btn btn-ghost sm" data-act="toggle" data-type="' + type + '" data-id="' + f.id + '">' + (f.active === false ? 'เปิดใช้งาน' : 'ปิดใช้งาน') + '</button>' : '') +
      '<button class="btn btn-ghost sm" data-act="json" data-type="' + type + '" data-id="' + f.id + '" title="ส่งออก JSON">' + icon('file-json', 16) + '</button>' +
      (canEdit ? '<button class="icon-btn" data-act="del" data-type="' + type + '" data-id="' + f.id + '" aria-label="ลบ">' + icon('trash-2', 18) + '</button>' : '') + '</div></li>';
  }

  function copyTo(t, pid) {
    if (!pid) return UI.toast('เลือกโครงการก่อน', 'warn');
    Repo.save('form', { id: U.uuid(), project_id: pid, name: t.name, description: t.description || '', schema: JSON.parse(JSON.stringify(t.schema)), active: true })
      .then(function () { App.route(); UI.toast('เพิ่มแบบฟอร์ม "' + t.name + '" ในโครงการแล้ว', 'ok'); });
  }

  function preview(f) {
    var box = document.createElement('div');
    var plot = Data.plots(f.project_id)[0] || null;
    UI.modal({ title: 'ตัวอย่าง: ' + f.name, size: 'lg', body: box });
    box.innerHTML = '<p class="note">' + icon('eye', 16) + ' หน้าตัวอย่าง ทดลองกรอกได้แต่จะไม่บันทึก' + (plot ? ' (ใช้ข้อมูลแปลง ' + h(plot.code) + ' เป็นตัวอย่าง)' : '') + '</p><div id="pv-body"></div>';
    FormRender.render(box.querySelector('#pv-body'), { form: f, plot: plot, project: Data.project(f.project_id) });
  }

  function importJSON(file, pid) {
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var j = JSON.parse(r.result);
        var schema = j.schema || j;
        if (!schema.fields) throw new Error('ไฟล์ไม่มี fields');
        var err = validateSchema(schema); if (err) throw new Error(err);
        builder({ name: j.name || file.name.replace(/\.json$/, ''), description: j.description || '', schema: schema, active: true }, 'form', pid, true);
      } catch (e) { UI.toast('นำเข้าไม่ได้: ' + e.message, 'error'); }
    };
    r.readAsText(file);
  }

  function validateSchema(schema) {
    var keys = {};
    for (var i = 0; i < schema.fields.length; i++) {
      var f = schema.fields[i];
      if (!KEY_RE.test(f.key || '')) return 'รหัสช่อง "' + (f.key || '') + '" ต้องเป็นอักษรอังกฤษ ตัวเลข หรือ _ และขึ้นต้นด้วยตัวอักษร';
      if (keys[f.key]) return 'รหัสช่องซ้ำ: ' + f.key;
      keys[f.key] = 1;
      if (!f.label) return 'ช่อง ' + f.key + ' ต้องมีชื่อ';
      if (ESRDCore.FIELD_TYPES.indexOf(f.type) < 0) return 'ไม่รู้จักประเภท ' + f.type;
      if ((f.type === 'select' || f.type === 'multiselect' || f.type === 'listcount') && !(f.options || []).length) return 'ช่อง "' + f.label + '" ต้องมีตัวเลือกอย่างน้อย 1 รายการ';
      if (f.type === 'samples' && !(f.columns || []).length) return 'ตาราง "' + f.label + '" ต้องมีคอลัมน์';
      if (f.type === 'calc') { try { U.compile(f.formula); } catch (e) { return 'สูตรของ "' + f.label + '" ไม่ถูกต้อง: ' + e.message; } }
    }
    return '';
  }

  function slug(label, used) {
    var base = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!base || !/^[a-z_]/.test(base)) base = 'f' + (Object.keys(used).length + 1);
    var k = base.slice(0, 30), i = 2;
    while (used[k]) k = base.slice(0, 28) + '_' + (i++);
    return k;
  }

  // ---------------------------------------------------------------- ตัวสร้างแบบฟอร์ม
  function builder(src, type, pid, isImport) {
    var isNew = !src || !src.id;
    var draft = JSON.parse(JSON.stringify(src || { name: '', description: '', active: true, schema: { settings: { plot_required: true, use_layout: false }, fields: [] } }));
    draft.schema.settings = draft.schema.settings || { plot_required: true };
    var hasRecords = src && src.id && Data.records(src.project_id, function (r) { return r.form_id === src.id; }).length;
    var m = UI.modal({
      title: (isNew ? (type === 'template' ? 'สร้างแม่แบบ' : 'สร้างแบบฟอร์ม') : 'แก้ไข: ' + src.name), size: 'full',
      body: '<div class="builder"><div class="b-left">' +
        '<div class="form-grid"><label class="field full"><span>ชื่อแบบฟอร์ม <em class="req">*</em></span><input id="b-name" value="' + h(draft.name) + '"></label>' +
        '<label class="field full"><span>คำอธิบาย</span><input id="b-desc" value="' + h(draft.description || '') + '"></label>' +
        '<label class="check half"><input type="checkbox" id="b-plotreq"' + (draft.schema.settings.plot_required !== false ? ' checked' : '') + '><span>ต้องเลือกแปลง</span></label>' +
        '<label class="check half"><input type="checkbox" id="b-layout"' + (draft.schema.settings.use_layout ? ' checked' : '') + '><span>ใช้กับผังแปลงทดลอง (กดแปลงย่อยเพื่อกรอก)</span></label></div>' +
        (isNew && !isImport ? '<div class="tpl-start"><span class="muted small">เริ่มจากแม่แบบ:</span>' + Object.keys(FormTemplates).map(function (k) { return '<button type="button" class="btn btn-ghost sm" data-tpl="' + k + '">' + h(FormTemplates[k].name) + '</button>'; }).join('') + '</div>' : '') +
        (hasRecords ? '<p class="note note-warn">' + icon('triangle-alert', 16) + ' แบบฟอร์มนี้มีบันทึกแล้ว ' + hasRecords + ' รายการ ไม่ควรเปลี่ยน "รหัสช่อง" ของช่องเดิม (ข้อมูลเก่าจะไม่แสดง) การเพิ่มช่องใหม่ทำได้ปกติ</p>' : '') +
        '<h4>ช่องข้อมูล</h4><ol class="b-fields" id="b-fields"></ol>' +
        '<div class="b-add"><select id="b-type">' + ESRDCore.FIELD_TYPES.map(function (t) { return '<option value="' + t + '">' + h(FIELD_TYPE_LABELS[t]) + '</option>'; }).join('') + '</select>' +
        '<button type="button" class="btn btn-primary" id="b-add">' + icon('plus', 18) + '<span>เพิ่มช่องข้อมูล</span></button></div></div>' +
        '<div class="b-right"><h4>ตัวอย่างแบบฟอร์ม</h4><div id="b-preview" class="b-preview"></div></div></div>',
      actions: [
        { label: 'ยกเลิก', onClick: function () { return true; } },
        { label: 'บันทึกแบบฟอร์ม', kind: 'primary', icon: 'check', onClick: function (close) {
          collectHead();
          if (!draft.name.trim()) { UI.toast('กรุณาระบุชื่อแบบฟอร์ม', 'error'); return; }
          if (!draft.schema.fields.length) { UI.toast('เพิ่มช่องข้อมูลอย่างน้อย 1 ช่อง', 'error'); return; }
          var err = validateSchema(draft.schema); if (err) { UI.toast(err, 'error'); return; }
          if (JSON.stringify(draft.schema).length > ESRDCore.MAX_JSON) { UI.toast('แบบฟอร์มใหญ่เกินกว่าที่บันทึกในเซลล์เดียวของ Google Sheets ได้', 'error'); return; }
          var obj = Object.assign({}, src && src.id ? src : { id: U.uuid(), project_id: type === 'template' ? '' : pid }, { name: draft.name.trim(), description: draft.description, schema: draft.schema, active: draft.active !== false });
          Repo.save(type, obj).then(function () { close(); App.route(); UI.toast('บันทึกแบบฟอร์มแล้ว', 'ok'); });
        } }
      ]
    });
    var root = m.body;
    function collectHead() {
      draft.name = document.getElementById('b-name').value;
      draft.description = document.getElementById('b-desc').value;
      draft.schema.settings.plot_required = document.getElementById('b-plotreq').checked;
      draft.schema.settings.use_layout = document.getElementById('b-layout').checked;
    }
    function drawList() {
      var ol = document.getElementById('b-fields');
      ol.innerHTML = draft.schema.fields.map(function (f, i) {
        return '<li><div><strong>' + h(f.label) + '</strong>' + (f.required ? ' <em class="req">*</em>' : '') + '<br><small class="muted">' + h(FIELD_TYPE_LABELS[f.type] || f.type) + ' • <code>' + h(f.key) + '</code>' + (f.unit ? ' • ' + h(f.unit) : '') + (f.tag ? ' • ' + h(FIELD_TAG_LABELS[f.tag]) : '') + (f.type === 'calc' ? ' • = ' + h(f.formula) : '') + '</small></div>' +
          '<div class="b-ops"><button type="button" class="icon-btn sm" data-up="' + i + '" aria-label="เลื่อนขึ้น"' + (i ? '' : ' disabled') + '>' + icon('arrow-up', 16) + '</button>' +
          '<button type="button" class="icon-btn sm" data-down="' + i + '" aria-label="เลื่อนลง"' + (i < draft.schema.fields.length - 1 ? '' : ' disabled') + '>' + icon('arrow-down', 16) + '</button>' +
          '<button type="button" class="icon-btn sm" data-fedit="' + i + '" aria-label="แก้ไข">' + icon('pencil', 16) + '</button>' +
          '<button type="button" class="icon-btn sm" data-fdel="' + i + '" aria-label="ลบ">' + icon('trash-2', 16) + '</button></div></li>';
      }).join('') || '<li class="muted">ยังไม่มีช่องข้อมูล เลือกประเภทแล้วกด "เพิ่มช่องข้อมูล"</li>';
      drawPreview();
    }
    function drawPreview() {
      collectHead();
      var pv = document.getElementById('b-preview');
      try { FormRender.render(pv, { form: { schema: draft.schema }, plot: Data.plots(pid)[0] || null }); } catch (e) { pv.innerHTML = '<p class="warn-text">' + h(e.message) + '</p>'; }
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var F = draft.schema.fields, i;
      if (b.hasAttribute('data-up')) { i = +b.getAttribute('data-up'); F.splice(i - 1, 0, F.splice(i, 1)[0]); drawList(); }
      else if (b.hasAttribute('data-down')) { i = +b.getAttribute('data-down'); F.splice(i + 1, 0, F.splice(i, 1)[0]); drawList(); }
      else if (b.hasAttribute('data-fdel')) { i = +b.getAttribute('data-fdel'); UI.confirm('ลบช่อง "' + F[i].label + '"?', { danger: true }).then(function (ok) { if (ok) { F.splice(i, 1); drawList(); } }); }
      else if (b.hasAttribute('data-fedit')) { i = +b.getAttribute('data-fedit'); fieldEditor(draft, F[i], function (nf) { F[i] = nf; drawList(); }, !!hasRecords); }
      else if (b.hasAttribute('data-tpl')) {
        var t = FormTemplates[b.getAttribute('data-tpl')];
        draft.schema = JSON.parse(JSON.stringify(t.schema));
        if (!document.getElementById('b-name').value) document.getElementById('b-name').value = t.name;
        if (!document.getElementById('b-desc').value) document.getElementById('b-desc').value = t.description;
        document.getElementById('b-layout').checked = !!draft.schema.settings.use_layout;
        drawList();
      } else if (b.id === 'b-add') {
        var tp = document.getElementById('b-type').value;
        var used = {}; F.forEach(function (x) { used[x.key] = 1; });
        var nf = { key: slug(FIELD_TYPE_LABELS[tp] === tp ? tp : tp, used), label: '', type: tp };
        if (tp === 'samples') { nf.rows = 10; nf.columns = [{ key: 'height', label: 'ความสูง', unit: 'ซม.', decimals: 1, min: 0 }]; }
        if (tp === 'select' || tp === 'multiselect' || tp === 'listcount') nf.options = [];
        if (tp === 'plotinfo') nf.source = 'variety';
        fieldEditor(draft, nf, function (x) { F.push(x); drawList(); }, false, true);
      }
    });
    root.addEventListener('change', function (e) { if (e.target.closest('.b-left') && e.target.matches('#b-plotreq,#b-layout')) drawPreview(); });
    drawList();
  }

  function fieldEditor(draft, field, onSave, lockKey, isNew) {
    var f = JSON.parse(JSON.stringify(field));
    var others = draft.schema.fields.filter(function (x) { return x !== field && x.key !== field.key; });
    var t = f.type;
    var vars = ['plot.area_rai', 'plot.age_months', 'plot.age_days'];
    others.forEach(function (o) {
      if (o.type === 'number' || o.type === 'calc' || o.type === 'checkbox' || o.type === 'select') vars.push(o.key);
      if (o.type === 'listcount') vars.push(o.key + '.total');
      if (o.type === 'multiselect') vars.push(o.key + '.count');
      if (o.type === 'samples') (o.columns || []).forEach(function (c) { vars.push(o.key + '.' + c.key + '.mean', o.key + '.' + c.key + '.sd', o.key + '.' + c.key + '.n'); });
    });
    var body = '<div class="form-grid">' +
      '<label class="field half"><span>ชื่อช่อง (แสดงในแบบฟอร์ม) <em class="req">*</em></span><input id="fe-label" value="' + h(f.label) + '"></label>' +
      '<label class="field half"><span>รหัสช่อง (อังกฤษ ไม่เว้นวรรค)</span><input id="fe-key" value="' + h(f.key) + '" autocapitalize="none" spellcheck="false"' + (lockKey && !isNew ? ' readonly' : '') + '>' + (lockKey && !isNew ? '<small class="hint">ล็อกไว้เพราะมีข้อมูลแล้ว</small>' : '<small class="hint">ใช้เป็นชื่อคอลัมน์และในสูตรคำนวณ</small>') + '</label>' +
      '<label class="field half"><span>ประเภท</span><input value="' + h(FIELD_TYPE_LABELS[t]) + '" readonly></label>' +
      (['section', 'calc', 'plotinfo'].indexOf(t) < 0 ? '<label class="check half"><input type="checkbox" id="fe-req"' + (f.required ? ' checked' : '') + '><span>บังคับกรอก</span></label>' : '') +
      (['number', 'calc'].indexOf(t) >= 0 ? '<label class="field half"><span>หน่วย</span><input id="fe-unit" value="' + h(f.unit || '') + '"></label><label class="field half"><span>ทศนิยม (ตำแหน่ง)</span><input type="number" id="fe-dec" min="0" max="6" value="' + (f.decimals === undefined ? 2 : f.decimals) + '"></label>' : '') +
      (t === 'number' ? '<label class="field half"><span>ค่าต่ำสุด</span><input type="number" step="any" id="fe-min" value="' + h(f.min === undefined ? '' : f.min) + '"></label><label class="field half"><span>ค่าสูงสุด</span><input type="number" step="any" id="fe-max" value="' + h(f.max === undefined ? '' : f.max) + '"></label>' : '') +
      (t === 'listcount' ? '<label class="field half"><span>หน่วยที่นับ</span><input id="fe-unit" value="' + h(f.unit || '') + '"></label>' : '') +
      (['select', 'multiselect', 'listcount'].indexOf(t) >= 0 ? '<label class="field full"><span>ตัวเลือก (บรรทัดละ 1 รายการ) <em class="req">*</em></span><textarea id="fe-opts" rows="6">' + h((f.options || []).join('\n')) + '</textarea>' +
        '<span class="preset-row">ใส่ชุดมาตรฐาน: ' + Object.keys(Presets).map(function (k) { return '<button type="button" class="btn btn-ghost sm" data-preset="' + k + '">' + h(PRESET_LABELS[k]) + '</button>'; }).join('') + '</span>' +
        (t === 'select' ? '<small class="hint">ถ้าตัวเลือกขึ้นต้นด้วยตัวเลข (เช่น "2 - ปานกลาง") จะใช้ตัวเลขนั้นในสูตรและการระบายสีความรุนแรงได้</small>' : '') + '</label>' : '') +
      (t === 'calc' ? '<label class="field full"><span>สูตรคำนวณ <em class="req">*</em></span><input id="fe-formula" value="' + h(f.formula || '') + '" placeholder="เช่น infested / surveyed * 100" autocapitalize="none" spellcheck="false"><small class="hint" id="fe-fcheck"></small></label>' +
        '<div class="full vars"><span class="small muted">กดเพื่อแทรกตัวแปร:</span> ' + vars.map(function (v) { return '<button type="button" class="chip-btn" data-var="' + h(v) + '">' + h(v) + '</button>'; }).join('') +
        '<p class="small muted">ใช้ + − * / ^ ( ) และฟังก์ชัน round(x, ทศนิยม), min, max, abs, sqrt, if(เงื่อนไข, ค่าถ้าจริง, ค่าถ้าเท็จ), pct(a, b)</p></div>' : '') +
      (t === 'plotinfo' ? '<label class="field half"><span>ดึงข้อมูลจากแปลง</span><select id="fe-src">' + Object.keys(PLOTINFO_SOURCES).map(function (k) { return '<option value="' + k + '"' + (f.source === k ? ' selected' : '') + '>' + PLOTINFO_SOURCES[k] + '</option>'; }).join('') + '</select></label>' : '') +
      (t === 'photo' ? '<label class="field half"><span>จำนวนรูปสูงสุด</span><input type="number" id="fe-max" min="1" max="10" value="' + (f.max || 4) + '"></label>' : '') +
      (t === 'samples' ? '<label class="field half"><span>จำนวนต้นเริ่มต้น</span><input type="number" id="fe-rows" min="1" max="100" value="' + (f.rows || 10) + '"></label>' +
        '<div class="full"><h4>คอลัมน์ที่วัดรายต้น</h4><table class="table b-cols" id="fe-cols"><thead><tr><th>ชื่อ</th><th>รหัส</th><th>หน่วย</th><th>ทศนิยม</th><th>ต่ำสุด</th><th>สูงสุด</th><th></th></tr></thead><tbody></tbody></table>' +
        '<button type="button" class="btn btn-ghost sm" id="fe-addcol">' + icon('plus', 16) + '<span>เพิ่มคอลัมน์</span></button><p class="small muted">ระบบคำนวณ n ค่าเฉลี่ย และ SD ของทุกคอลัมน์อัตโนมัติ</p></div>' : '') +
      (['section'].indexOf(t) < 0 ? '<label class="field half"><span>ใช้ในการวิเคราะห์เป็น</span><select id="fe-tag">' + Object.keys(FIELD_TAG_LABELS).map(function (k) { return '<option value="' + k + '"' + ((f.tag || '') === k ? ' selected' : '') + '>' + FIELD_TAG_LABELS[k] + '</option>'; }).join('') + '</select><small class="hint">ช่วยให้ Dashboard รู้ว่าช่องนี้คือโรค แมลง ความรุนแรง ฯลฯ</small></label>' : '') +
      '<label class="field full"><span>คำอธิบายใต้ช่อง</span><input id="fe-help" value="' + h(f.help || '') + '"></label></div>';

    var m = UI.modal({ title: (isNew ? 'เพิ่ม' : 'แก้ไข') + 'ช่อง: ' + FIELD_TYPE_LABELS[t], size: 'lg', body: body, actions: [
      { label: 'ยกเลิก', onClick: function () { return true; } },
      { label: 'ตกลง', kind: 'primary', onClick: function (close) {
        var g = function (id) { var el = document.getElementById(id); return el ? el.value : undefined; };
        f.label = g('fe-label').trim();
        if (!f.label) { UI.toast('กรุณาระบุชื่อช่อง', 'error'); return; }
        f.key = g('fe-key').trim();
        if (!KEY_RE.test(f.key)) { UI.toast('รหัสช่องต้องเป็นอักษรอังกฤษ ตัวเลข หรือ _ และขึ้นต้นด้วยตัวอักษร', 'error'); return; }
        if (others.some(function (o) { return o.key === f.key; })) { UI.toast('รหัสช่องนี้ซ้ำกับช่องอื่น', 'error'); return; }
        var req = document.getElementById('fe-req'); f.required = req ? req.checked : false;
        if (g('fe-unit') !== undefined) f.unit = g('fe-unit').trim();
        if (g('fe-dec') !== undefined) f.decimals = Number(g('fe-dec')) || 0;
        if (t === 'number') { f.min = g('fe-min') === '' ? undefined : Number(g('fe-min')); f.max = g('fe-max') === '' ? undefined : Number(g('fe-max')); }
        if (t === 'photo') f.max = Number(g('fe-max')) || 4;
        if (g('fe-opts') !== undefined) { f.options = g('fe-opts').split('\n').map(function (s) { return s.trim(); }).filter(Boolean); if (!f.options.length) { UI.toast('กรุณาใส่ตัวเลือกอย่างน้อย 1 รายการ', 'error'); return; } }
        if (t === 'calc') { f.formula = g('fe-formula').trim(); try { U.compile(f.formula); } catch (e) { UI.toast('สูตรไม่ถูกต้อง: ' + e.message, 'error'); return; } }
        if (t === 'plotinfo') f.source = g('fe-src');
        if (t === 'samples') {
          f.rows = Math.max(1, Number(g('fe-rows')) || 10);
          if (!f.columns.length) { UI.toast('ตารางต้องมีอย่างน้อย 1 คอลัมน์', 'error'); return; }
          var ck = {};
          for (var i = 0; i < f.columns.length; i++) { var c = f.columns[i]; if (!c.label || !KEY_RE.test(c.key) || ck[c.key]) { UI.toast('คอลัมน์ที่ ' + (i + 1) + ': ต้องมีชื่อและรหัสภาษาอังกฤษที่ไม่ซ้ำ', 'error'); return; } ck[c.key] = 1; }
        }
        if (g('fe-tag') !== undefined) { f.tag = g('fe-tag') || undefined; if (!f.tag) delete f.tag; }
        f.help = g('fe-help').trim(); if (!f.help) delete f.help;
        Object.keys(f).forEach(function (k) { if (f[k] === undefined) delete f[k]; });
        onSave(f); close();
      } }
    ] });
    var root = m.body;
    var lab = document.getElementById('fe-label'), key = document.getElementById('fe-key');
    if (isNew) lab.oninput = function () {
      var used = {}; others.forEach(function (o) { used[o.key] = 1; });
      if (/[a-z]/i.test(lab.value)) key.value = slug(lab.value, used);
    };
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-preset')) { document.getElementById('fe-opts').value = Presets[b.getAttribute('data-preset')].join('\n'); if (!lab.value) lab.value = PRESET_LABELS[b.getAttribute('data-preset')]; if (b.getAttribute('data-preset') === 'severity') document.getElementById('fe-tag').value = 'severity'; }
      if (b.hasAttribute('data-var')) { var fi = document.getElementById('fe-formula'); var p = fi.selectionStart || fi.value.length; fi.value = fi.value.slice(0, p) + b.getAttribute('data-var') + fi.value.slice(p); fi.focus(); checkFormula(); }
      if (b.id === 'fe-addcol') { f.columns.push({ key: 'c' + (f.columns.length + 1), label: '', unit: '', decimals: 1 }); drawCols(); }
      if (b.hasAttribute('data-coldel')) { f.columns.splice(+b.getAttribute('data-coldel'), 1); drawCols(); }
    });
    function checkFormula() {
      var el = document.getElementById('fe-fcheck'), fi = document.getElementById('fe-formula'); if (!el) return;
      try {
        U.compile(fi.value);
        var unknown = (fi.value.match(/[A-Za-z_][A-Za-z0-9_.]*/g) || []).filter(function (v) { return vars.indexOf(v) < 0 && ['round', 'min', 'max', 'abs', 'sqrt', 'if', 'pct'].indexOf(v.toLowerCase()) < 0; });
        el.innerHTML = unknown.length ? '<span class="warn-text">ไม่รู้จักตัวแปร: ' + h(unknown.join(', ')) + '</span>' : '<span class="ok-text">' + icon('check', 14) + ' สูตรถูกต้อง</span>';
      } catch (e) { el.innerHTML = '<span class="warn-text">' + h(e.message) + '</span>'; }
    }
    var fi = document.getElementById('fe-formula'); if (fi) { fi.oninput = checkFormula; checkFormula(); }
    function drawCols() {
      var tb = root.querySelector('#fe-cols tbody'); if (!tb) return;
      tb.innerHTML = f.columns.map(function (c, i) {
        return '<tr><td><input data-col="' + i + '" data-p="label" value="' + h(c.label) + '"></td><td><input data-col="' + i + '" data-p="key" value="' + h(c.key) + '" autocapitalize="none"></td>' +
          '<td><input data-col="' + i + '" data-p="unit" value="' + h(c.unit || '') + '"></td><td><input type="number" data-col="' + i + '" data-p="decimals" value="' + (c.decimals === undefined ? 1 : c.decimals) + '" min="0" max="6"></td>' +
          '<td><input type="number" step="any" data-col="' + i + '" data-p="min" value="' + h(c.min === undefined ? '' : c.min) + '"></td><td><input type="number" step="any" data-col="' + i + '" data-p="max" value="' + h(c.max === undefined ? '' : c.max) + '"></td>' +
          '<td><button type="button" class="icon-btn sm" data-coldel="' + i + '" aria-label="ลบคอลัมน์">' + icon('x', 16) + '</button></td></tr>';
      }).join('');
    }
    root.addEventListener('input', function (e) {
      var el = e.target; if (!el.hasAttribute('data-col')) return;
      var c = f.columns[+el.getAttribute('data-col')], p = el.getAttribute('data-p');
      if (p === 'decimals' || p === 'min' || p === 'max') { if (el.value === '') delete c[p]; else c[p] = Number(el.value); } else c[p] = el.value.trim();
    });
    drawCols();
  }

  Views.forms = { render: render };
})();
