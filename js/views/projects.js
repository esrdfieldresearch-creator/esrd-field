/* ESRD — โครงการวิจัย: รายการ เพิ่ม แก้ไข ทีมวิจัย */
(function () {
  'use strict';
  var h = U.h;
  var FIELDS = [
    { key: 'code', label: 'รหัสโครงการ', required: true, half: true, placeholder: 'เช่น PEST-69' },
    { key: 'status', label: 'สถานะโครงการ', type: 'select', options: ESRDCore.PROJECT_STATUS, required: true, half: true, empty: false, default: 'ดำเนินการ' },
    { key: 'name', label: 'ชื่อโครงการ', required: true },
    { key: 'responsible', label: 'ผู้รับผิดชอบ', half: true },
    { key: 'area', label: 'พื้นที่ดำเนินการ', half: true, placeholder: 'จังหวัด/อำเภอ' },
    { key: 'start_date', label: 'วันที่เริ่มต้น', type: 'date', half: true },
    { key: 'end_date', label: 'วันที่สิ้นสุด', type: 'date', half: true },
    { key: 'objective', label: 'วัตถุประสงค์', type: 'textarea', rows: 3 },
    { key: 'description', label: 'รายละเอียดเพิ่มเติม', type: 'textarea', rows: 2 }
  ];
  var STATUS_TONE = { 'วางแผน': 'muted', 'ดำเนินการ': 'ok', 'เสร็จสิ้น': 'info', 'ระงับ': 'warn' };

  function render(main) {
    var list = App.projects();
    var cur = Local.meta.currentProject;
    main.innerHTML = '<div class="page-head"><div><h2>โครงการวิจัย</h2><p class="muted">' + list.length + ' โครงการที่คุณมีสิทธิ์เข้าถึง แต่ละโครงการแยกข้อมูลกันชัดเจน</p></div>' +
      (Perm.canCreateProject() ? '<button class="btn btn-primary" id="btn-new-project">' + icon('plus', 18) + '<span>สร้างโครงการ</span></button>' : '') + '</div>' +
      (list.length ? '<div class="proj-list">' + list.map(function (p) {
        var plots = Data.plots(p.id).length, forms = Data.forms(p.id).length, recs = Data.records(p.id).length, team = Data.members(p.id).length;
        return '<article class="proj' + (p.id === cur ? ' is-current' : '') + '">' +
          '<div class="proj-main"><div class="proj-title"><span class="proj-code">' + h(p.code) + '</span><span class="chip chip-' + (STATUS_TONE[p.status] || 'muted') + '">' + h(p.status) + '</span>' + UI.roleChip(Perm.role(p.id)) + (p._dirty ? UI.syncChip(p) : '') + '</div>' +
          '<h3>' + h(p.name) + '</h3>' +
          '<p class="muted small">' + h([p.responsible && 'ผู้รับผิดชอบ ' + p.responsible, p.area].filter(Boolean).join(' • ')) + '</p>' +
          '<p class="small">' + icon('calendar', 14) + ' ' + h(p.start_date ? U.fmtDate(p.start_date) : '-') + ' – ' + h(p.end_date ? U.fmtDate(p.end_date) : '-') + '</p></div>' +
          '<dl class="proj-nums"><div><dt>แปลง</dt><dd>' + plots + '</dd></div><div><dt>แบบฟอร์ม</dt><dd>' + forms + '</dd></div><div><dt>บันทึก</dt><dd>' + recs + '</dd></div><div><dt>ทีม</dt><dd>' + team + '</dd></div></dl>' +
          '<div class="proj-actions">' +
          (p.id === cur ? '<span class="chip chip-ok">' + icon('check', 14) + 'โครงการที่เลือก</span>' : '<button class="btn btn-primary sm" data-select="' + p.id + '">เลือกโครงการนี้</button>') +
          '<button class="btn btn-ghost sm" data-detail="' + p.id + '">' + icon('info', 16) + '<span>รายละเอียด</span></button>' +
          (Perm.canManage(p.id) ? '<button class="btn btn-ghost sm" data-team="' + p.id + '">' + icon('users', 16) + '<span>ทีมวิจัย</span></button><button class="btn btn-ghost sm" data-edit="' + p.id + '">' + icon('pencil', 16) + '<span>แก้ไข</span></button>' : '') +
          '</div></article>';
      }).join('') + '</div>' : UI.empty('folder-kanban', 'ยังไม่มีโครงการ', Perm.canCreateProject() ? 'เริ่มจากสร้างโครงการแรก แล้วเพิ่มแปลงและแบบฟอร์ม' : 'ติดต่อเจ้าของโครงการเพื่อเพิ่มคุณเข้าทีม'));

    var nb = document.getElementById('btn-new-project');
    if (nb) nb.onclick = function () { edit(null); };
    main.querySelectorAll('[data-select]').forEach(function (b) { b.onclick = function () { App.setProject(b.getAttribute('data-select')); UI.toast('เลือกโครงการแล้ว', 'ok'); }; });
    main.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { edit(Local.get('project', b.getAttribute('data-edit'))); }; });
    main.querySelectorAll('[data-detail]').forEach(function (b) { b.onclick = function () { detail(Local.get('project', b.getAttribute('data-detail'))); }; });
    main.querySelectorAll('[data-team]').forEach(function (b) { b.onclick = function () { team(Local.get('project', b.getAttribute('data-team'))); }; });
  }

  function edit(p) {
    var isNew = !p;
    var m = UI.modal({
      title: isNew ? 'สร้างโครงการวิจัย' : 'แก้ไขโครงการ ' + p.code, size: 'lg',
      body: UI.fields(FIELDS, p || {}) + (isNew ? '<label class="check"><input type="checkbox" id="np-forms" checked><span>เพิ่มแบบฟอร์มจากแม่แบบทั้งหมดให้โครงการนี้ (แก้ไข/ลบภายหลังได้)</span></label>' : ''),
      actions: [
        !isNew ? { label: 'ลบโครงการ', kind: 'danger-ghost', icon: 'trash-2', onClick: function (close) {
          UI.confirm('ลบโครงการ "' + p.name + '"? สมาชิกทุกคนจะมองไม่เห็นโครงการนี้', { danger: true, okLabel: 'ลบโครงการ', detail: 'ข้อมูลในชีตยังถูกเก็บไว้ (soft delete) ผู้ดูแลระบบกู้คืนได้จาก Google Sheets' }).then(function (ok) {
            if (!ok) return;
            Repo.del('project', p.id).then(function () { if (Local.meta.currentProject === p.id) App.setProject(''); close(); App.refresh(); UI.toast('ลบโครงการแล้ว (รอซิงค์)', 'ok'); });
          });
        } } : null,
        { label: 'ยกเลิก', onClick: function () { return true; } },
        { label: isNew ? 'สร้างโครงการ' : 'บันทึก', kind: 'primary', onClick: function (close) {
          var v;
          try { v = UI.readFields(m.body, FIELDS); } catch (e) { UI.toast(e.message, 'error'); return; }
          if (v.start_date && v.end_date && v.end_date < v.start_date) { UI.toast('วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น', 'error'); return; }
          var dup = Data.projects().filter(function (x) { return x.code.toLowerCase() === v.code.toLowerCase() && (!p || x.id !== p.id); });
          if (dup.length) { UI.toast('รหัสโครงการนี้ถูกใช้แล้ว', 'error'); return; }
          var obj = Object.assign({}, p || { id: U.uuid() }, v);
          var withForms = isNew && document.getElementById('np-forms') && document.getElementById('np-forms').checked;
          Repo.save('project', obj).then(function (saved) {
            if (isNew) { Local.meta.roles[saved.id] = 'owner'; Local.meta.currentProject = saved.id; }
            var chain = Promise.resolve();
            if (withForms) {
              var tpls = Local.list('template');
              var src = tpls.length ? tpls.map(function (t) { return { name: t.name, description: t.description, schema: t.schema }; }) : Object.keys(FormTemplates).map(function (k) { return FormTemplates[k]; });
              src.forEach(function (t) { chain = chain.then(function () { return Repo.save('form', { id: U.uuid(), project_id: saved.id, name: t.name, description: t.description || '', schema: JSON.parse(JSON.stringify(t.schema)), active: true }); }); });
            }
            return chain.then(function () { return Local.saveMeta(); }).then(function () {
              close(); App.refresh(); UI.toast(isNew ? 'สร้างโครงการแล้ว — ' + (API.online() ? 'กำลังซิงค์' : 'จะซิงค์เมื่อออนไลน์') : 'บันทึกแล้ว', 'ok');
            });
          }).catch(function (e) { UI.toast(e.message, 'error'); });
        } }
      ].filter(Boolean)
    });
  }

  function detail(p) {
    var forms = Data.forms(p.id, true), members = Data.members(p.id);
    UI.modal({
      title: p.code + ' · ' + p.name, size: 'lg',
      body: '<dl class="kv">' +
        '<dt>สถานะ</dt><dd>' + h(p.status) + '</dd><dt>ผู้รับผิดชอบ</dt><dd>' + h(p.responsible || '-') + '</dd>' +
        '<dt>ระยะเวลา</dt><dd>' + h(U.fmtDate(p.start_date, true)) + ' – ' + h(U.fmtDate(p.end_date, true)) + '</dd>' +
        '<dt>พื้นที่ดำเนินการ</dt><dd>' + h(p.area || '-') + '</dd><dt>วัตถุประสงค์</dt><dd class="pre">' + h(p.objective || '-') + '</dd>' +
        (p.description ? '<dt>รายละเอียด</dt><dd class="pre">' + h(p.description) + '</dd>' : '') +
        '<dt>สิทธิ์ของคุณ</dt><dd>' + UI.roleChip(Perm.role(p.id)) + '</dd></dl>' +
        '<h4>ทีมวิจัย (' + members.length + ')</h4><ul class="list compact">' + (members.map(function (m) { return '<li><span><strong>' + h(m.name || m.emp_code) + '</strong> <span class="muted">' + h(m.emp_code) + '</span></span>' + UI.roleChip(m.role) + '</li>'; }).join('') || '<li class="muted">ข้อมูลทีมจะแสดงหลังซิงค์</li>') + '</ul>' +
        '<h4>แบบฟอร์มที่ใช้ (' + forms.length + ')</h4><ul class="list compact">' + (forms.map(function (f) { return '<li><span>' + h(f.name) + '</span>' + (f.active === false ? '<span class="chip chip-muted">ปิดใช้งาน</span>' : '<span class="chip chip-ok">ใช้งาน</span>') + '</li>'; }).join('') || '<li class="muted">ยังไม่มีแบบฟอร์ม</li>') + '</ul>'
    });
  }

  function team(p) {
    if (!API.online()) return UI.toast('การจัดการทีมต้องเชื่อมต่ออินเทอร์เน็ต', 'warn');
    var m = UI.modal({ title: 'ทีมวิจัย · ' + p.code, size: 'lg', body: UI.loading('กำลังโหลดรายชื่อ…') });
    var directory = [];
    function draw() {
      var members = Data.members(p.id);
      var inTeam = {}; members.forEach(function (x) { inTeam[x.user_id] = true; });
      var candidates = directory.filter(function (u) { return !inTeam[u.id] && u.role !== 'admin'; });
      m.body.innerHTML = '<p class="muted small">บทบาทในโครงการจะไม่เกินสิทธิ์ระดับระบบของผู้ใช้ (เช่น ผู้ใช้ระดับนักวิจัยเป็นเจ้าของโครงการไม่ได้) ผู้ดูแลระบบเห็นทุกโครงการโดยอัตโนมัติ</p>' +
        '<table class="table"><thead><tr><th>ชื่อ</th><th>สิทธิ์ระบบ</th><th>บทบาทในโครงการ</th><th></th></tr></thead><tbody>' + members.map(function (x) {
          return '<tr><td><strong>' + h(x.name) + '</strong><br><small class="muted">' + h(x.emp_code) + '</small></td><td>' + h(Perm.LABELS[x.global_role] || x.global_role) + '</td>' +
            '<td><select data-role="' + x.user_id + '">' + ESRDCore.PROJECT_ROLES.map(function (r) { return '<option value="' + r + '"' + (r === x.role ? ' selected' : '') + '>' + Perm.LABELS[r] + '</option>'; }).join('') + '</select></td>' +
            '<td><button class="icon-btn" data-remove="' + x.user_id + '" aria-label="นำออกจากทีม">' + icon('trash-2', 18) + '</button></td></tr>';
        }).join('') + '</tbody></table>' +
        '<h4>เพิ่มสมาชิก</h4>' + (candidates.length ? '<div class="form-grid"><label class="field half"><span>ผู้ใช้</span><select id="tm-user">' + candidates.map(function (u) { return '<option value="' + u.id + '">' + h(u.name + ' (' + u.emp_code + ') · ' + (Perm.LABELS[u.role] || u.role)) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field half"><span>บทบาท</span><select id="tm-role"><option value="researcher">นักวิจัย</option><option value="viewer">ผู้ชม</option><option value="owner">เจ้าของโครงการ</option></select></label></div>' +
        '<button class="btn btn-primary" id="tm-add">' + icon('user-plus', 18) + '<span>เพิ่มเข้าทีม</span></button>' : '<p class="muted">ไม่มีผู้ใช้ที่เพิ่มได้ (ผู้ดูแลระบบสร้างผู้ใช้ได้ที่เมนู จัดการผู้ใช้งาน)</p>');
      var add = document.getElementById('tm-add');
      if (add) add.onclick = function () { act('members.set', { project_id: p.id, user_id: document.getElementById('tm-user').value, role: document.getElementById('tm-role').value }, add); };
      m.body.querySelectorAll('[data-role]').forEach(function (s) { s.onchange = function () { act('members.set', { project_id: p.id, user_id: s.getAttribute('data-role'), role: s.value }, s); }; });
      m.body.querySelectorAll('[data-remove]').forEach(function (b) {
        b.onclick = function () { UI.confirm('นำผู้ใช้นี้ออกจากทีม? ผู้ใช้จะมองไม่เห็นข้อมูลโครงการนี้ทันทีที่ซิงค์', { danger: true, okLabel: 'นำออก' }).then(function (ok) { if (ok) act('members.remove', { project_id: p.id, user_id: b.getAttribute('data-remove') }, b); }); };
      });
    }
    function act(action, payload, el) {
      UI.busy(el, true);
      API.call(action, payload).then(function (r) {
        Local.meta.members = (Local.meta.members || []).filter(function (x) { return x.project_id !== p.id; }).concat(r.members);
        return Local.saveMeta();
      }).then(function () { UI.toast('บันทึกทีมแล้ว', 'ok'); draw(); }).catch(function (e) { UI.busy(el, false); UI.toast(e.message, 'error'); draw(); });
    }
    if (p._dirty && !p.version) { m.body.innerHTML = '<p>ต้องซิงค์โครงการนี้ขึ้นเซิร์ฟเวอร์ก่อนจึงจะเพิ่มทีมได้</p>'; return; }
    API.call('users.directory', {}).then(function (r) { directory = r.users; draw(); }).catch(function (e) { m.body.innerHTML = '<p class="warn-text">' + h(e.message) + '</p>'; });
  }

  Views.projects = { render: render };
})();
