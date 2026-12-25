/* ESRD — แปลงวิจัย: รายการ ค้นหา เพิ่ม/แก้ไข พิกัด GPS นำเข้าขอบเขต GeoJSON */
(function () {
  'use strict';
  var h = U.h;
  var state = { q: '', status: '', variety: '' };
  var FIELDS = [
    { key: 'code', label: 'รหัสแปลง', required: true, half: true },
    { key: 'farmer', label: 'ชื่อเกษตรกร / เจ้าของแปลง', half: true },
    { key: 'province', label: 'จังหวัด', half: true },
    { key: 'district', label: 'อำเภอ', half: true },
    { key: 'subdistrict', label: 'ตำบล', half: true },
    { key: 'area_rai', label: 'พื้นที่ (ไร่)', type: 'number', min: 0, half: true },
    { key: 'variety', label: 'พันธุ์อ้อย', half: true, list: 'variety-list' },
    { key: 'crop_type', label: 'ประเภทอ้อย', type: 'select', options: ESRDCore.CROP_TYPES, half: true },
    { key: 'plant_date', label: 'วันที่ปลูก / วันตัดอ้อยตอ', type: 'date', half: true, hint: 'ใช้คำนวณอายุอ้อยอัตโนมัติ' },
    { key: 'status', label: 'สถานะแปลง', type: 'select', options: ESRDCore.PLOT_STATUS, half: true, empty: false, default: 'ใช้งาน' },
    { key: 'lat', label: 'ละติจูด (Latitude)', type: 'number', half: true, min: -90, max: 90 },
    { key: 'lng', label: 'ลองจิจูด (Longitude)', type: 'number', half: true, min: -180, max: 180 },
    { key: 'notes', label: 'หมายเหตุ', type: 'textarea', rows: 2 }
  ];

  function render(main) {
    var pid = Data.scope();
    var all = Data.plots();
    var varieties = []; all.forEach(function (p) { if (p.variety && varieties.indexOf(p.variety) < 0) varieties.push(p.variety); }); varieties.sort();
    var list = all.map(function (p) { return { p: p, c: Data.coverage(p) }; }).filter(function (x) {
      var q = state.q.toLowerCase();
      if (q && [x.p.code, x.p.farmer, x.p.province, x.p.district, x.p.subdistrict, x.p.variety].join(' ').toLowerCase().indexOf(q) < 0) return false;
      if (state.status && x.c.status !== state.status) return false;
      if (state.variety && x.p.variety !== state.variety) return false;
      return true;
    });
    var canManage = pid && Perm.canManage(pid);
    main.innerHTML = '<div class="page-head"><div><h2>แปลงวิจัย</h2><p class="muted">' + (pid ? h(App.project().code) + ' • ' : 'ทุกโครงการ • ') + all.length + ' แปลง</p></div><div class="btn-row">' +
      (canManage ? '<button class="btn btn-ghost" id="btn-geojson">' + icon('upload', 18) + '<span>นำเข้า GeoJSON</span></button><button class="btn btn-primary" id="btn-new-plot">' + icon('plus', 18) + '<span>เพิ่มแปลง</span></button>' : '') +
      '<button class="btn btn-ghost" id="btn-plot-csv">' + icon('download', 18) + '<span>CSV</span></button></div></div>' +
      (!pid && Perm.canCreateProject() ? '<p class="note">' + icon('info', 16) + ' เลือกโครงการที่แถบด้านบนเพื่อเพิ่มแปลงหรือนำเข้า GeoJSON</p>' : '') +
      '<div class="toolbar"><label class="search">' + icon('search', 18) + '<input type="search" id="pl-q" placeholder="ค้นหารหัสแปลง เกษตรกร พื้นที่ พันธุ์" value="' + h(state.q) + '"></label>' +
      '<select id="pl-status"><option value="">ทุกสถานะการเก็บข้อมูล</option><option value="none"' + sel(state.status, 'none') + '>ยังไม่สำรวจ</option><option value="partial"' + sel(state.status, 'partial') + '>กำลังเก็บข้อมูล</option><option value="complete"' + sel(state.status, 'complete') + '>เก็บข้อมูลครบ</option></select>' +
      '<select id="pl-var"><option value="">ทุกพันธุ์</option>' + varieties.map(function (v) { return '<option' + sel(state.variety, v) + '>' + h(v) + '</option>'; }).join('') + '</select></div>' +
      (list.length ? '<div class="table-wrap"><table class="table table-cards plots-table"><thead><tr><th>รหัสแปลง</th>' + (pid ? '' : '<th>โครงการ</th>') + '<th>เกษตรกร / ที่ตั้ง</th><th>พันธุ์ / ประเภท</th><th>อายุอ้อย</th><th class="num">พื้นที่</th><th>สถานะเก็บข้อมูล</th><th></th></tr></thead><tbody>' +
        list.map(function (x) { return row(x, pid); }).join('') + '</tbody></table></div>' : UI.empty('map-pin', all.length ? 'ไม่พบแปลงตามเงื่อนไข' : 'ยังไม่มีแปลง', canManage ? 'กด "เพิ่มแปลง" หรือนำเข้าขอบเขตแปลงจากไฟล์ GeoJSON' : '')) +
      '<datalist id="variety-list">' + varieties.concat(['KK3', 'LK92-11', 'K88-92', 'UT12', 'TPJ04-768', 'KPS01-12']).filter(function (v, i, a) { return a.indexOf(v) === i; }).map(function (v) { return '<option value="' + h(v) + '">'; }).join('') + '</datalist>';

    var q = document.getElementById('pl-q');
    q.oninput = U.debounce(function () { state.q = q.value; render(main); var nq = document.getElementById('pl-q'); nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); }, 250);
    document.getElementById('pl-status').onchange = function (e) { state.status = e.target.value; render(main); };
    document.getElementById('pl-var').onchange = function (e) { state.variety = e.target.value; render(main); };
    var nb = document.getElementById('btn-new-plot'); if (nb) nb.onclick = function () { edit(null, pid); };
    var gb = document.getElementById('btn-geojson'); if (gb) gb.onclick = function () { importGeoJSON(pid); };
    document.getElementById('btn-plot-csv').onclick = function () { exportCSV(list.map(function (x) { return x.p; })); };
    main.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { var p = Data.plot(b.getAttribute('data-edit')); edit(p, p.project_id); }; });
  }
  function sel(a, b) { return a === b ? ' selected' : ''; }

  function row(x, pid) {
    var p = x.p, c = x.c, age = U.caneAge(p.plant_date);
    var proj = Data.project(p.project_id);
    var hasLayout = p.layout && p.layout.cells && p.layout.cells.length;
    return '<tr>' +
      '<td data-label="รหัสแปลง"><strong class="plot-code">' + h(p.code) + '</strong>' + (p.status !== 'ใช้งาน' ? ' <span class="chip chip-muted">' + h(p.status) + '</span>' : '') + (p._dirty ? ' ' + UI.syncChip(p) : '') + '</td>' +
      (pid ? '' : '<td data-label="โครงการ">' + h(proj ? proj.code : '-') + '</td>') +
      '<td data-label="เกษตรกร / ที่ตั้ง">' + h(p.farmer || '-') + '<br><small class="muted">' + h([p.subdistrict && 'ต.' + p.subdistrict, p.district && 'อ.' + p.district, p.province && 'จ.' + p.province].filter(Boolean).join(' ')) + '</small></td>' +
      '<td data-label="พันธุ์ / ประเภท">' + h(p.variety || '-') + '<br><small class="muted">' + h(p.crop_type || '') + '</small></td>' +
      '<td data-label="อายุอ้อย">' + h(age ? age.text : '-') + (p.plant_date ? '<br><small class="muted">ปลูก ' + h(U.fmtDate(p.plant_date)) + '</small>' : '') + '</td>' +
      '<td data-label="พื้นที่" class="num">' + (p.area_rai !== null && p.area_rai !== '' && p.area_rai !== undefined ? U.fmtNum(p.area_rai, 2) + ' ไร่' : '-') + '</td>' +
      '<td data-label="สถานะเก็บข้อมูล"><span class="cov cov-' + c.status + '">' + h(c.label) + '</span>' + (c.last ? '<br><small class="muted">ล่าสุด ' + h(U.fmtDate(c.last)) + '</small>' : '') + '</td>' +
      '<td class="actions">' +
      (Perm.canRecord(p.project_id) ? '<a class="btn btn-primary sm" href="#/record?plot=' + p.id + '">' + icon('clipboard-pen', 16) + '<span>บันทึก</span></a>' : '') +
      (hasLayout || Perm.canManage(p.project_id) ? '<a class="btn btn-ghost sm" href="#/layout?plot=' + p.id + '">' + icon('grid-3x3', 16) + '<span>ผังแปลง</span></a>' : '') +
      (Data.hasCoords(p) ? '<a class="btn btn-ghost sm" href="#/map?plot=' + p.id + '">' + icon('map', 16) + '<span>แผนที่</span></a><a class="btn btn-ghost sm" href="' + U.gmapsNavUrl(p.lat, p.lng) + '" target="_blank" rel="noopener">' + icon('navigation', 16) + '<span>นำทาง</span></a>' : '') +
      (Perm.canManage(p.project_id) ? '<button class="btn btn-ghost sm" data-edit="' + p.id + '">' + icon('pencil', 16) + '<span>แก้ไข</span></button>' : '') +
      '</td></tr>';
  }

  function edit(p, pid) {
    var isNew = !p;
    var boundary = p && p.boundary ? p.boundary : null;
    var m = UI.modal({
      title: isNew ? 'เพิ่มแปลงวิจัย' : 'แก้ไขแปลง ' + p.code, size: 'lg',
      body: UI.fields(FIELDS, p || {}) +
        '<div class="btn-row"><button type="button" class="btn btn-ghost" id="pe-gps">' + icon('locate-fixed', 18) + '<span>ใช้ตำแหน่งปัจจุบัน</span></button>' +
        '<button type="button" class="btn btn-ghost" id="pe-pick">' + icon('map', 18) + '<span>เลือกบนแผนที่</span></button>' +
        '<label class="btn btn-ghost">' + icon('upload', 18) + '<span>ขอบเขตจาก GeoJSON</span><input type="file" accept=".geojson,.json,application/geo+json,application/json" id="pe-geo" hidden></label></div>' +
        '<p class="small" id="pe-geo-info">' + boundaryInfo(boundary) + '</p>' +
        (boundary ? '<button type="button" class="btn btn-ghost sm" id="pe-geo-clear">' + icon('x', 14) + '<span>ลบขอบเขต</span></button>' : ''),
      actions: [
        !isNew ? { label: 'ลบแปลง', kind: 'danger-ghost', icon: 'trash-2', onClick: function (close) {
          var n = Data.records(p.project_id, function (r) { return r.plot_id === p.id; }).length;
          UI.confirm('ลบแปลง ' + p.code + '?', { danger: true, okLabel: 'ลบแปลง', detail: n ? 'แปลงนี้มีบันทึก ' + n + ' รายการ บันทึกจะยังอยู่แต่ไม่ผูกกับแปลงที่แสดง' : '' }).then(function (ok) {
            if (ok) Repo.del('plot', p.id).then(function () { close(); App.refresh(); UI.toast('ลบแปลงแล้ว (รอซิงค์)', 'ok'); });
          });
        } } : null,
        { label: 'ยกเลิก', onClick: function () { return true; } },
        { label: 'บันทึก', kind: 'primary', onClick: function (close) {
          var v;
          try { v = UI.readFields(m.body, FIELDS); } catch (e) { UI.toast(e.message, 'error'); return; }
          if ((v.lat === '') !== (v.lng === '')) { UI.toast('กรุณากรอกทั้งละติจูดและลองจิจูด', 'error'); return; }
          var dup = Data.plots(pid).filter(function (x) { return x.code.toLowerCase() === v.code.toLowerCase() && (!p || x.id !== p.id); });
          if (dup.length) { UI.toast('รหัสแปลงนี้มีอยู่แล้วในโครงการ', 'error'); return; }
          if (boundary && JSON.stringify(boundary).length > ESRDCore.MAX_JSON) { UI.toast('ขอบเขตแปลงมีจุดมากเกินไปสำหรับ Google Sheets กรุณาลดความละเอียดของไฟล์', 'error'); return; }
          var obj = Object.assign({}, p || { id: U.uuid(), project_id: pid }, v, { boundary: boundary });
          Repo.save('plot', obj).then(function () { close(); App.refresh(); UI.toast('บันทึกแปลงแล้ว', 'ok'); }).catch(function (e) { UI.toast(e.message, 'error'); });
        } }
      ].filter(Boolean)
    });
    var body = m.body;
    function setLL(lat, lng) { body.querySelector('[name=lat]').value = lat; body.querySelector('[name=lng]').value = lng; }
    document.getElementById('pe-gps').onclick = function (e) {
      var b = e.currentTarget; UI.busy(b, true);
      U.getPosition().then(function (pos) { UI.busy(b, false); setLL(pos.lat, pos.lng); UI.toast('ได้พิกัด ±' + pos.accuracy + ' ม.', 'ok'); }).catch(function (er) { UI.busy(b, false); UI.toast(er.message, 'error'); });
    };
    document.getElementById('pe-pick').onclick = function () {
      UI.mapPicker(body.querySelector('[name=lat]').value, body.querySelector('[name=lng]').value, 'เลือกตำแหน่งแปลง').then(function (pt) { if (pt) setLL(pt.lat, pt.lng); });
    };
    document.getElementById('pe-geo').onchange = function (e) {
      readGeo(e.target.files[0]).then(function (fc) {
        var feats = fc.features.filter(function (f) { return f.geometry && /Polygon/.test(f.geometry.type); });
        if (!feats.length) throw new Error('ไม่พบรูปหลายเหลี่ยม (Polygon) ในไฟล์');
        var code = body.querySelector('[name=code]').value.trim().toLowerCase();
        var f = feats.filter(function (x) { return featureCode(x).toLowerCase() === code; })[0] || feats[0];
        boundary = U.simplifyGeom(f.geometry, 6);
        var c = U.geomCentroid(boundary), rai = U.m2ToRai(U.geomAreaM2(boundary));
        if (!body.querySelector('[name=lat]').value) setLL(U.round(c.lat, 6), U.round(c.lng, 6));
        if (!body.querySelector('[name=area_rai]').value) body.querySelector('[name=area_rai]').value = U.round(rai, 2);
        document.getElementById('pe-geo-info').innerHTML = boundaryInfo(boundary);
        UI.toast('นำเข้าขอบเขตแล้ว' + (feats.length > 1 ? ' (ใช้รูปที่ตรงรหัสแปลงหรือรูปแรกจาก ' + feats.length + ' รูป)' : ''), 'ok');
      }).catch(function (er) { UI.toast(er.message, 'error'); });
      e.target.value = '';
    };
    var clr = document.getElementById('pe-geo-clear');
    if (clr) clr.onclick = function () { boundary = null; document.getElementById('pe-geo-info').innerHTML = boundaryInfo(null); clr.remove(); };
  }

  function boundaryInfo(b) {
    if (!b) return '<span class="muted">ยังไม่มีขอบเขตแปลง (Polygon)</span>';
    return icon('layers', 14) + ' มีขอบเขตแปลง พื้นที่ตามขอบเขต ≈ ' + U.raiText(U.round(U.m2ToRai(U.geomAreaM2(b)), 2)) + ' <span class="muted">(' + JSON.stringify(b).length.toLocaleString() + ' ตัวอักษร)</span>';
  }

  function readGeo(file) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('ไม่ได้เลือกไฟล์'));
      if (file.size > 5 * 1024 * 1024) return reject(new Error('ไฟล์ใหญ่เกิน 5 MB'));
      var r = new FileReader();
      r.onload = function () {
        try {
          var j = JSON.parse(r.result);
          if (j.type === 'Feature') j = { type: 'FeatureCollection', features: [j] };
          else if (j.type === 'Polygon' || j.type === 'MultiPolygon') j = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: j }] };
          if (j.type !== 'FeatureCollection' || !Array.isArray(j.features)) throw new Error('ไม่ใช่ไฟล์ GeoJSON ที่ถูกต้อง');
          var sample = U.geomCentroid(j.features[0] && j.features[0].geometry);
          if (sample && (Math.abs(sample.lat) > 90 || Math.abs(sample.lng) > 180)) throw new Error('พิกัดในไฟล์ไม่ใช่ WGS84 (ละติจูด/ลองจิจูด) กรุณาแปลงเป็น EPSG:4326 ก่อนนำเข้า');
          resolve(j);
        } catch (e) { reject(new Error(e.message.indexOf('JSON') >= 0 ? 'อ่านไฟล์ไม่ได้: ไม่ใช่ JSON' : e.message)); }
      };
      r.onerror = function () { reject(new Error('อ่านไฟล์ไม่ได้')); };
      r.readAsText(file);
    });
  }
  function featureCode(f) {
    var p = f.properties || {};
    var keys = ['code', 'plot_code', 'PLOT_CODE', 'Code', 'รหัสแปลง', 'plot', 'name', 'Name', 'NAME', 'id'];
    for (var i = 0; i < keys.length; i++) if (p[keys[i]] !== undefined && p[keys[i]] !== null && p[keys[i]] !== '') return String(p[keys[i]]).trim();
    return '';
  }

  function importGeoJSON(pid) {
    var m = UI.modal({ title: 'นำเข้าขอบเขตแปลงจาก GeoJSON', size: 'lg',
      body: '<p class="muted">ไฟล์ต้องเป็นพิกัด WGS84 (EPSG:4326) ระบบจะจับคู่กับแปลงเดิมจาก properties ชื่อ <code>code</code>, <code>plot_code</code>, <code>รหัสแปลง</code> หรือ <code>name</code> ถ้าไม่พบจะสร้างแปลงใหม่ได้</p>' +
        '<label class="btn btn-primary">' + icon('upload', 18) + '<span>เลือกไฟล์ .geojson</span><input type="file" accept=".geojson,.json" id="gj-file" hidden></label><div id="gj-preview"></div>' });
    var items = [];
    document.getElementById('gj-file').onchange = function (e) {
      readGeo(e.target.files[0]).then(function (fc) {
        var existing = Data.plots(pid);
        items = fc.features.filter(function (f) { return f.geometry && /Polygon/.test(f.geometry.type); }).map(function (f, i) {
          var code = featureCode(f) || ('GJ-' + U.pad(i + 1));
          var geom = U.simplifyGeom(f.geometry, 6);
          if (JSON.stringify(geom).length > ESRDCore.MAX_JSON) geom = U.simplifyGeom(f.geometry, 5);
          var match = existing.filter(function (p) { return p.code.toLowerCase() === code.toLowerCase(); })[0];
          var size = JSON.stringify(geom).length;
          return { code: code, geom: geom, match: match, props: f.properties || {}, rai: U.m2ToRai(U.geomAreaM2(geom)), tooBig: size > ESRDCore.MAX_JSON, action: size > ESRDCore.MAX_JSON ? 'skip' : match ? 'update' : 'create' };
        });
        if (!items.length) throw new Error('ไม่พบ Polygon ในไฟล์');
        drawPreview();
      }).catch(function (er) { UI.toast(er.message, 'error'); });
    };
    function drawPreview() {
      var box = document.getElementById('gj-preview');
      box.innerHTML = '<div class="table-wrap"><table class="table"><thead><tr><th>รหัส</th><th>พื้นที่</th><th>แปลงเดิม</th><th>การดำเนินการ</th></tr></thead><tbody>' + items.map(function (it, i) {
        return '<tr><td>' + h(it.code) + '</td><td>' + U.fmtNum(it.rai, 2) + ' ไร่</td><td>' + (it.match ? h(it.match.code) : '<span class="muted">-</span>') + '</td><td>' +
          (it.tooBig ? '<span class="warn-text">ละเอียดเกินไป ข้าม</span>' : '<select data-i="' + i + '"><option value="update"' + sel(it.action, 'update') + (it.match ? '' : ' disabled') + '>อัปเดตขอบเขตแปลงเดิม</option><option value="create"' + sel(it.action, 'create') + '>สร้างแปลงใหม่</option><option value="skip"' + sel(it.action, 'skip') + '>ข้าม</option></select>') + '</td></tr>';
      }).join('') + '</tbody></table></div><button class="btn btn-primary" id="gj-apply">' + icon('check', 18) + '<span>นำเข้า ' + items.length + ' รายการ</span></button>';
      box.querySelectorAll('[data-i]').forEach(function (s) { s.onchange = function () { items[+s.getAttribute('data-i')].action = s.value; }; });
      document.getElementById('gj-apply').onclick = apply;
    }
    function apply() {
      var chain = Promise.resolve(), n = 0;
      items.forEach(function (it) {
        if (it.action === 'skip') return;
        var c = U.geomCentroid(it.geom);
        chain = chain.then(function () {
          n++;
          if (it.action === 'update' && it.match) return Repo.save('plot', Object.assign({}, it.match, { boundary: it.geom, lat: it.match.lat || U.round(c.lat, 6), lng: it.match.lng || U.round(c.lng, 6), area_rai: it.match.area_rai || U.round(it.rai, 2) }));
          var code = it.code, k = 1;
          while (Data.plots(pid).some(function (p) { return p.code.toLowerCase() === code.toLowerCase(); })) code = it.code + '-' + (++k);
          return Repo.save('plot', { id: U.uuid(), project_id: pid, code: code, farmer: it.props.farmer || it.props.owner || '', province: it.props.province || '', district: it.props.district || '',
            subdistrict: it.props.subdistrict || '', variety: it.props.variety || '', lat: U.round(c.lat, 6), lng: U.round(c.lng, 6), area_rai: U.round(it.rai, 2), status: 'ใช้งาน', boundary: it.geom });
        });
      });
      chain.then(function () { m.close(); App.refresh(); UI.toast('นำเข้าแล้ว ' + n + ' รายการ', 'ok'); }).catch(function (e) { UI.toast(e.message, 'error'); });
    }
  }

  function exportCSV(plots) {
    var rows = [['รหัสแปลง', 'โครงการ', 'เกษตรกร', 'จังหวัด', 'อำเภอ', 'ตำบล', 'ละติจูด', 'ลองจิจูด', 'พื้นที่ (ไร่)', 'พันธุ์', 'ประเภท', 'วันที่ปลูก', 'อายุ (เดือน)', 'สถานะเก็บข้อมูล', 'จำนวนบันทึก']];
    plots.forEach(function (p) {
      var c = Data.coverage(p), a = U.caneAge(p.plant_date), pr = Data.project(p.project_id);
      rows.push([p.code, pr ? pr.code : '', p.farmer, p.province, p.district, p.subdistrict, p.lat, p.lng, p.area_rai, p.variety, p.crop_type, p.plant_date, a ? a.months : '', c.label, c.count]);
    });
    U.download(U.toCSV(rows), 'แปลงวิจัย_' + U.today() + '.csv', 'text/csv;charset=utf-8');
  }

  Views.plots = { render: render, readGeo: readGeo };
})();
