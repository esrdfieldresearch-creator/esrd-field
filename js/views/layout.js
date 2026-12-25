/* ESRD — ผังแปลงทดลอง: แสดงเต็มพื้นที่ กดแปลงย่อยเพื่อบันทึก ออกแบบ RCBD / Split Plot / CRD / ทั่วไป */
(function () {
  'use strict';
  var h = U.h;
  var st = { zoom: 1, mode: 'trt', formId: '' };
  var miniMap = null, mainEl = null, plotId = null;

  function render(main, params) {
    mainEl = main;
    var pid = Data.scope();
    plotId = params.plot || '';
    var plot = plotId ? Data.plot(plotId) : null;
    if (!plot) {
      if (!pid) return App.needProject(main, 'ผังแปลงทดลอง');
      var plots = Data.plots(pid);
      main.innerHTML = '<div class="page-head"><div><h2>ผังแปลงทดลอง</h2><p class="muted">เลือกแปลงเพื่อดูหรือสร้างผัง RCBD / Split Plot / ผังทั่วไป</p></div></div>' +
        (plots.length ? '<div class="pick-list">' + plots.map(function (p) {
          var has = p.layout && p.layout.cells && p.layout.cells.length;
          return '<a class="pick-project" href="#/layout?plot=' + p.id + '"><strong>' + h(p.code) + '</strong><span>' + h(p.farmer || p.variety || '') + '</span>' +
            (has ? '<span class="chip chip-ok">' + h(LayoutGen.DESIGNS[p.layout.design].split(' ')[0]) + ' · ' + p.layout.cells.length + ' แปลงย่อย</span>' : '<span class="chip chip-muted">ยังไม่มีผัง</span>') + '</a>';
        }).join('') + '</div>' : UI.empty('grid-3x3', 'ยังไม่มีแปลงในโครงการนี้', 'เพิ่มแปลงที่เมนู แปลงวิจัย ก่อนสร้างผัง'));
      return;
    }
    var layout = plot.layout;
    var canManage = Perm.canManage(plot.project_id);
    var forms = Data.forms(plot.project_id);
    var layoutForms = forms.filter(function (f) { return (f.schema.settings && f.schema.settings.use_layout) || f.schema.fields.some(function (x) { return x.type === 'treatment'; }); });
    if (!st.formId || !forms.some(function (f) { return f.id === st.formId; })) st.formId = (layoutForms[0] || forms[0] || {}).id || '';

    main.innerHTML = '<div class="page-head"><div><a class="back" href="#/layout">' + icon('chevron-left', 18) + 'เลือกแปลงอื่น</a><h2>ผังแปลง ' + h(plot.code) + '</h2>' +
      '<p class="muted">' + h([plot.farmer, plot.district && 'อ.' + plot.district, plot.province && 'จ.' + plot.province].filter(Boolean).join(' · ')) + '</p></div>' +
      '<div class="btn-row">' + (canManage ? '<button class="btn ' + (layout ? 'btn-ghost' : 'btn-primary') + '" id="btn-design">' + icon(layout ? 'pencil' : 'plus', 18) + '<span>' + (layout ? 'แก้ไขผัง' : 'สร้างผังแปลง') + '</span></button>' : '') +
      (layout ? '<button class="btn btn-ghost" id="btn-print-layout">' + icon('printer', 18) + '<span>พิมพ์</span></button>' : '') + '</div></div>' +
      (layout ? layoutSummary(layout) +
        '<div class="layout-tools"><div class="seg seg-sm" role="radiogroup" aria-label="สีของแปลงย่อย">' +
        '<label class="seg-opt"><input type="radio" name="lm" value="trt"' + (st.mode === 'trt' ? ' checked' : '') + '><span>สีตามทรีตเมนต์</span></label>' +
        '<label class="seg-opt"><input type="radio" name="lm" value="status"' + (st.mode === 'status' ? ' checked' : '') + '><span>สถานะการบันทึก</span></label></div>' +
        (st.mode === 'status' ? '<select id="lm-form">' + forms.map(function (f) { return '<option value="' + f.id + '"' + (f.id === st.formId ? ' selected' : '') + '>' + h(f.name) + '</option>'; }).join('') + '</select>' : '') +
        '<div class="zoom"><button class="icon-btn" id="z-out" aria-label="ย่อ">' + icon('zoom-out') + '</button><button class="icon-btn" id="z-fit" aria-label="พอดีจอ">' + icon('maximize') + '</button><button class="icon-btn" id="z-in" aria-label="ขยาย">' + icon('zoom-in') + '</button></div></div>' +
        '<div class="field-canvas" id="field-canvas"></div><div id="layout-legend"></div>'
        : UI.empty('grid-3x3', 'แปลงนี้ยังไม่มีผังแปลงทดลอง', canManage ? 'กด "สร้างผังแปลง" เพื่อกำหนดแบบแผนการทดลอง จำนวนซ้ำ ทรีตเมนต์ และขนาดแปลงย่อย' : 'เจ้าของโครงการสร้างผังได้')) +
      '<section class="panel"><header><h3>ตำแหน่งแปลงบนแผนที่</h3>' + (Data.hasCoords(plot) ? '<small>' + Number(plot.lat).toFixed(5) + ', ' + Number(plot.lng).toFixed(5) + '</small>' : '') + '</header>' +
      (Data.hasCoords(plot) || plot.boundary ? '<div id="layout-map" class="mini-map"></div><div class="btn-row"><a class="btn btn-ghost sm" href="#/map?plot=' + plot.id + '">' + icon('map', 16) + '<span>เปิดในแผนที่ GIS</span></a>' +
        (Data.hasCoords(plot) ? '<a class="btn btn-ghost sm" target="_blank" rel="noopener" href="' + U.gmapsNavUrl(plot.lat, plot.lng) + '">' + icon('navigation', 16) + '<span>นำทางด้วย Google Maps</span></a>' : '') + '</div>'
        : '<p class="empty-inline">ยังไม่ได้กำหนดพิกัดแปลง</p>') + '</section>';

    var db = document.getElementById('btn-design'); if (db) db.onclick = function () { design(plot); };
    if (layout) {
      main.querySelectorAll('input[name=lm]').forEach(function (r) { r.onchange = function () { st.mode = r.value; render(main, params); }; });
      var lf = document.getElementById('lm-form'); if (lf) lf.onchange = function () { st.formId = lf.value; drawField(plot); };
      document.getElementById('z-in').onclick = function () { st.zoom = Math.min(3, st.zoom * 1.25); drawField(plot); };
      document.getElementById('z-out').onclick = function () { st.zoom = Math.max(0.5, st.zoom / 1.25); drawField(plot); };
      document.getElementById('z-fit').onclick = function () { st.zoom = 1; drawField(plot); };
      document.getElementById('btn-print-layout').onclick = function () { printLayout(plot); };
      drawField(plot);
    }
    setTimeout(function () { drawMiniMap(plot); }, 0);
  }

  function layoutSummary(L) {
    var d = LayoutGen.dims(L);
    var trtCount = L.design === 'split' ? L.mains.length + ' × ' + L.subs.length + ' (หลัก × รอง)' : L.treatments.length;
    return '<dl class="layout-sum"><div><dt>แบบแผน</dt><dd>' + h(LayoutGen.DESIGNS[L.design]) + '</dd></div><div><dt>ซ้ำ</dt><dd>' + L.reps + '</dd></div>' +
      '<div><dt>ทรีตเมนต์</dt><dd>' + trtCount + '</dd></div><div><dt>แปลงย่อย</dt><dd>' + L.cells.length + ' (' + d.rows + ' × ' + d.cols + ')</dd></div>' +
      '<div><dt>ขนาดแปลงย่อย</dt><dd>' + L.rows_per_plot + ' แถว × ' + L.row_length + ' ม. ระยะแถว ' + L.row_spacing + ' ม. = ' + U.fmtNum(L.plot_area_m2, 1) + ' ตร.ม.</dd></div>' +
      '<div><dt>Seed สุ่ม</dt><dd>' + L.seed + '</dd></div></dl>';
  }

  function tint(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }

  function colorMap(L) {
    var map = {}, list = L.design === 'split' ? L.mains : L.treatments;
    if (list.length <= U.SERIES.length) list.forEach(function (t, i) { map[t] = U.SERIES[i]; });
    return map;
  }

  /** สร้าง SVG ผังแปลง — แต่ละแปลงย่อยวาดเส้นแถวอ้อยตามจำนวนแถวจริง สัดส่วนตามขนาดจริง */
  function buildSVG(plot, opts) {
    var L = plot.layout, d = LayoutGen.dims(L);
    var cmap = colorMap(L);
    var recByCell = {};
    if (opts.mode === 'status') {
      Data.records(plot.project_id, function (r) { return r.plot_id === plot.id && r.form_id === opts.formId && r.cell_id; })
        .forEach(function (r) { (recByCell[r.cell_id] = recByCell[r.cell_id] || []).push(r); });
    }
    var ratio = Math.max(0.55, Math.min(2.4, L.row_length / Math.max(0.5, L.rows_per_plot * L.row_spacing)));
    var gap = 6, labelW = 54, cw = opts.cellW, ch = Math.round(cw * ratio), blockGap = L.design === 'rcbd' || L.design === 'split' ? 14 : 0;
    var W = labelW + d.cols * (cw + gap), Hh = d.rows * (ch + gap) + (d.rows - 1) * blockGap + 8;
    var out = '<svg class="field-svg" viewBox="0 0 ' + W + ' ' + Hh + '" width="' + W + '" height="' + Hh + '" role="group" aria-label="ผังแปลงทดลอง ' + h(plot.code) + '">';
    var rowsDrawn = {};
    L.cells.forEach(function (c) {
      var x = labelW + c.c * (cw + gap), y = c.r * (ch + gap + blockGap) + 4;
      if (!rowsDrawn[c.r] && (L.design === 'rcbd' || L.design === 'split')) {
        rowsDrawn[c.r] = 1;
        out += '<text class="rep-label" x="' + (labelW - 10) + '" y="' + (y + ch / 2) + '" text-anchor="end" dominant-baseline="middle">ซ้ำ ' + c.rep + '</text>';
      }
      var key = L.design === 'split' ? c.main : c.trt;
      var col = cmap[key] || '#5b7a62';
      var done = recByCell[c.id] && recByCell[c.id].length;
      var fill = opts.mode === 'status' ? (done ? '#2f8f4e' : '#ffffff') : (cmap[key] ? tint(col, 0.2) : '#f2f5f0');
      var stroke = opts.mode === 'status' ? (done ? '#1f6b38' : '#b9c6b6') : (cmap[key] ? col : '#9fb19f');
      var rowCol = opts.mode === 'status' ? (done ? 'rgba(255,255,255,.45)' : '#d7e0d3') : tint(col, 0.55);
      var ink = opts.mode === 'status' && done ? '#fff' : '#18231b';
      var fs = Math.max(10, Math.min(15, cw / 6));
      var maxChars = Math.max(3, Math.floor((cw - 10) / (fs * 0.6)));
      var fit = function (s) { s = String(s || ''); return s.length > maxChars ? s.slice(0, Math.max(1, maxChars - 1)) + '…' : s; };
      var lines;
      if (L.design === 'split') lines = [fit(c.main), fit(c.sub)];
      else if ((c.trt || '').length > maxChars && /\s/.test(c.trt)) { var sp = c.trt.lastIndexOf(' ', maxChars); sp = sp > 0 ? sp : c.trt.indexOf(' '); lines = [fit(c.trt.slice(0, sp)), fit(c.trt.slice(sp + 1))]; }
      else lines = [fit(c.trt)];
      out += '<g class="cell" tabindex="0" role="button" data-cell="' + h(c.id) + '" aria-label="แปลงย่อย ' + c.no + ' ซ้ำ ' + c.rep + ' ' + h(c.trt) + (done ? ' บันทึกแล้ว' : '') + '">' +
        '<rect x="' + x + '" y="' + y + '" width="' + cw + '" height="' + ch + '" rx="4" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.5"/>';
      var n = Math.min(L.rows_per_plot, 12);
      for (var i = 1; i <= n; i++) {
        var lx = x + (cw * i) / (n + 1);
        out += '<line x1="' + lx + '" y1="' + (y + 5) + '" x2="' + lx + '" y2="' + (y + ch - 5) + '" stroke="' + rowCol + '" stroke-width="2" stroke-linecap="round" stroke-dasharray="1 5"/>';
      }
      out += '<text class="cell-no" x="' + (x + 6) + '" y="' + (y + 14) + '" fill="' + ink + '">' + c.no + '</text>' +
        '<text class="cell-trt" x="' + (x + cw / 2) + '" y="' + (y + ch / 2 + 4 - (lines.length - 1) * fs * 0.6) + '" text-anchor="middle" fill="' + ink + '" style="font-size:' + fs + 'px">' +
          lines.map(function (ln, li) { return '<tspan x="' + (x + cw / 2) + '"' + (li ? ' dy="' + (fs * 1.25) + '"' : '') + '>' + h(ln) + '</tspan>'; }).join('') + '</text>' +
        (opts.mode === 'status' && done ? '<text class="cell-no" x="' + (x + cw - 6) + '" y="' + (y + 14) + '" text-anchor="end" fill="#fff">✓' + (done > 1 ? done : '') + '</text>' : '') + '</g>';
    });
    if (L.design === 'split') {
      var groups = U.groupBy(L.cells, function (c) { return c.rep + ':' + c.mainIdx; });
      Object.keys(groups).forEach(function (k) {
        var cs = groups[k], minC = Math.min.apply(null, cs.map(function (c) { return c.c; })), maxC = Math.max.apply(null, cs.map(function (c) { return c.c; }));
        var x = labelW + minC * (cw + gap) - 3, y = cs[0].r * (ch + gap + blockGap) + 1, w = (maxC - minC + 1) * (cw + gap) - gap + 6;
        out += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + (ch + 6) + '" rx="6" fill="none" stroke="#18231b" stroke-width="2" pointer-events="none"/>';
      });
    }
    return out + '</svg>';
  }

  function drawField(plot) {
    var box = document.getElementById('field-canvas'); if (!box) return;
    var d = LayoutGen.dims(plot.layout);
    var avail = Math.max(280, box.clientWidth - 70);
    var cellW = Math.max(52, Math.min(150, Math.floor(avail / d.cols) - 6)) * st.zoom;
    box.innerHTML = buildSVG(plot, { mode: st.mode, formId: st.formId, cellW: cellW });
    box.onclick = function (e) { var g = e.target.closest('[data-cell]'); if (g) openCell(plot, g.getAttribute('data-cell')); };
    box.onkeydown = function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-cell]')) { e.preventDefault(); openCell(plot, e.target.closest('[data-cell]').getAttribute('data-cell')); } };
    var L = plot.layout, cmap = colorMap(L), list = L.design === 'split' ? L.mains : L.treatments;
    document.getElementById('layout-legend').innerHTML = st.mode === 'status'
      ? '<div class="legend"><span><i style="background:#2f8f4e"></i>บันทึกแล้ว</span><span><i style="background:#fff;border:1px solid #b9c6b6"></i>ยังไม่บันทึก</span><span class="muted">กดแปลงย่อยเพื่อบันทึกหรือดูข้อมูล</span></div>'
      : '<div class="legend">' + (Object.keys(cmap).length ? list.map(function (t) { return '<span><i style="background:' + cmap[t] + '"></i>' + h(t) + '</span>'; }).join('') : '<span class="muted">ทรีตเมนต์มากกว่า 8 รายการ แสดงชื่อในแปลงย่อยแทนสี</span>') +
        (L.design === 'split' ? '<span class="muted">กรอบหนา = แปลงหลัก (' + h(L.mains.join(', ')) + ')</span>' : '') + '</div>';
  }

  function openCell(plot, cellId) {
    var c = plot.layout.cells.filter(function (x) { return x.id === cellId; })[0]; if (!c) return;
    var forms = Data.forms(plot.project_id);
    var recs = U.sortBy(Data.records(plot.project_id, function (r) { return r.plot_id === plot.id && r.cell_id === c.id; }), function (r) { return r.recorded_at; }, true);
    var canRec = Perm.canRecord(plot.project_id);
    UI.modal({
      title: 'แปลงย่อย ' + c.no + ' · ' + c.trt, size: 'md',
      body: '<dl class="kv"><dt>ซ้ำที่</dt><dd>' + c.rep + '</dd><dt>ทรีตเมนต์</dt><dd><strong>' + h(c.trt) + '</strong></dd>' +
        (c.main ? '<dt>ปัจจัยหลัก</dt><dd>' + h(c.main) + '</dd><dt>ปัจจัยรอง</dt><dd>' + h(c.sub) + '</dd>' : '') +
        '<dt>ตำแหน่งในผัง</dt><dd>แถว ' + (c.r + 1) + ' คอลัมน์ ' + (c.c + 1) + '</dd></dl>' +
        (canRec && forms.length ? '<h4>บันทึกข้อมูลแปลงย่อยนี้</h4><div class="btn-col">' + forms.map(function (f) {
          return '<a class="btn btn-primary btn-block" href="#/record?form=' + f.id + '&plot=' + plot.id + '&cell=' + encodeURIComponent(c.id) + '" data-close>' + icon('clipboard-pen', 18) + '<span>' + h(f.name) + '</span></a>';
        }).join('') + '</div>' : '') +
        '<h4>บันทึกที่มีอยู่ (' + recs.length + ')</h4><ul class="list compact">' + (recs.map(function (r) {
          var f = Data.form(r.form_id);
          return '<li><a href="#/history?open=' + r.id + '" data-close><span><strong>' + h(f ? f.name : '-') + '</strong><br><small class="muted">' + h(U.fmtDateTime(r.recorded_at)) + ' · ' + h(Data.userName(r.created_by)) + '</small></span>' + UI.syncChip(r) + '</a></li>';
        }).join('') || '<li class="muted">ยังไม่มีบันทึก</li>') + '</ul>'
    });
  }

  function design(plot) {
    var cur = plot.layout || { design: 'rcbd', reps: 4, treatments: [], mains: [], subs: [], rows_per_plot: 4, row_length: 8, row_spacing: 1.5, seed: Math.floor(Math.random() * 1e6) };
    var m = UI.modal({
      title: 'ออกแบบผังแปลงทดลอง · ' + plot.code, size: 'lg',
      body: '<div class="form-grid">' +
        '<label class="field half"><span>แบบแผนการทดลอง</span><select id="lg-design">' + Object.keys(LayoutGen.DESIGNS).map(function (k) { return '<option value="' + k + '"' + (k === cur.design ? ' selected' : '') + '>' + h(LayoutGen.DESIGNS[k]) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field half"><span>จำนวนซ้ำ</span><input type="number" id="lg-reps" min="1" max="20" value="' + cur.reps + '" inputmode="numeric"></label>' +
        '<label class="field full" data-show="rcbd crd grid"><span>ทรีตเมนต์ / พันธุ์ (บรรทัดละ 1 รายการ)</span><textarea id="lg-trts" rows="5" placeholder="KK3&#10;LK92-11&#10;K88-92">' + h((cur.treatments || []).join('\n')) + '</textarea></label>' +
        '<label class="field half" data-show="split"><span>ปัจจัยหลัก (แปลงหลัก) บรรทัดละ 1</span><textarea id="lg-mains" rows="4" placeholder="N0&#10;N15&#10;N30">' + h((cur.mains || []).join('\n')) + '</textarea></label>' +
        '<label class="field half" data-show="split"><span>ปัจจัยรอง (แปลงย่อย) บรรทัดละ 1</span><textarea id="lg-subs" rows="4" placeholder="ไม่ใส่อินทรีย์&#10;ใส่อินทรีย์">' + h((cur.subs || []).join('\n')) + '</textarea></label>' +
        '<label class="field half" data-show="crd grid"><span>จำนวนคอลัมน์ของผัง</span><input type="number" id="lg-cols" min="1" max="60" value="' + (cur.cols || '') + '" inputmode="numeric" placeholder="เท่ากับจำนวนทรีตเมนต์"></label>' +
        '<label class="field half"><span>จำนวนแถวอ้อยต่อแปลงย่อย</span><input type="number" id="lg-rows" min="1" max="40" value="' + cur.rows_per_plot + '" inputmode="numeric"></label>' +
        '<label class="field half"><span>ความยาวแถว (เมตร)</span><input type="number" id="lg-len" min="1" step="0.1" value="' + cur.row_length + '" inputmode="decimal"></label>' +
        '<label class="field half"><span>ระยะระหว่างแถว (เมตร)</span><input type="number" id="lg-sp" min="0.3" step="0.05" value="' + cur.row_spacing + '" inputmode="decimal"></label>' +
        '<label class="field half"><span>Seed การสุ่ม (กำหนดเพื่อสร้างผังเดิมซ้ำได้)</span><div class="inline"><input type="number" id="lg-seed" value="' + cur.seed + '" inputmode="numeric"><button type="button" class="btn btn-ghost" id="lg-reroll">' + icon('shuffle', 18) + '<span>สุ่มใหม่</span></button></div></label>' +
        '</div><div id="lg-info" class="note"></div><div id="lg-preview" class="field-canvas preview"></div>',
      actions: [
        plot.layout ? { label: 'ลบผัง', kind: 'danger-ghost', icon: 'trash-2', onClick: function (close) {
          UI.confirm('ลบผังแปลงนี้? บันทึกเดิมยังอยู่แต่จะไม่แสดงบนผัง', { danger: true, okLabel: 'ลบผัง' }).then(function (ok) {
            if (ok) Repo.save('plot', Object.assign({}, plot, { layout: null })).then(function () { close(); App.route(); });
          });
        } } : null,
        { label: 'ยกเลิก', onClick: function () { return true; } },
        { label: 'บันทึกผังแปลง', kind: 'primary', onClick: function (close) {
          var L;
          try { L = gen(); } catch (e) { UI.toast(e.message, 'error'); return; }
          var n = Data.records(plot.project_id, function (r) { return r.plot_id === plot.id && r.cell_id; }).length;
          var p = n && plot.layout && plot.layout.seed !== L.seed ? UI.confirm('แปลงนี้มีบันทึกที่ผูกกับแปลงย่อยแล้ว ' + n + ' รายการ การสุ่มผังใหม่จะเปลี่ยนทรีตเมนต์ของแต่ละแปลงย่อย ยืนยันหรือไม่?', { danger: true, okLabel: 'บันทึกผังใหม่' }) : Promise.resolve(true);
          p.then(function (ok) {
            if (!ok) return;
            if (JSON.stringify(L).length > ESRDCore.MAX_JSON) { UI.toast('ผังใหญ่เกินกว่าที่บันทึกในเซลล์เดียวของ Google Sheets ได้ กรุณาลดจำนวนแปลงย่อย', 'error'); return; }
            Repo.save('plot', Object.assign({}, plot, { layout: L })).then(function () { close(); App.route(); UI.toast('บันทึกผังแปลงแล้ว', 'ok'); });
          });
        } }
      ].filter(Boolean)
    });
    var b = m.body;
    function val(id) { return document.getElementById(id).value; }
    function gen() {
      return LayoutGen.generate({ design: val('lg-design'), reps: val('lg-reps'), treatments: val('lg-trts'), mains: val('lg-mains'), subs: val('lg-subs'), cols: val('lg-cols'),
        rows_per_plot: val('lg-rows'), row_length: val('lg-len'), row_spacing: val('lg-sp'), seed: val('lg-seed') });
    }
    function preview() {
      var dsg = val('lg-design');
      b.querySelectorAll('[data-show]').forEach(function (el) { el.hidden = el.getAttribute('data-show').split(' ').indexOf(dsg) < 0; });
      try {
        var L = gen(), d = LayoutGen.dims(L);
        document.getElementById('lg-info').innerHTML = icon('info', 16) + ' ' + L.cells.length + ' แปลงย่อย (' + d.rows + ' แถว × ' + d.cols + ' คอลัมน์) • แปลงย่อยกว้าง ' + L.plot_width_m + ' ม. × ยาว ' + L.row_length + ' ม. = ' + U.fmtNum(L.plot_area_m2, 1) + ' ตร.ม. • พื้นที่สุทธิรวม ≈ ' + U.fmtNum(L.plot_area_m2 * L.cells.length / 1600, 2) + ' ไร่';
        var pw = document.getElementById('lg-preview');
        pw.innerHTML = buildSVG({ code: plot.code, layout: L, project_id: plot.project_id, id: plot.id }, { mode: 'trt', cellW: Math.max(40, Math.min(90, Math.floor((pw.clientWidth || 600) / d.cols) - 8)) });
      } catch (e) { document.getElementById('lg-info').innerHTML = '<span class="warn-text">' + h(e.message) + '</span>'; document.getElementById('lg-preview').innerHTML = ''; }
    }
    b.addEventListener('input', U.debounce(preview, 200));
    b.addEventListener('change', preview);
    document.getElementById('lg-reroll').onclick = function () { document.getElementById('lg-seed').value = Math.floor(Math.random() * 1e6); preview(); };
    setTimeout(preview, 50);
  }

  function drawMiniMap(plot) {
    var el = document.getElementById('layout-map'); if (!el || !window.L) return;
    miniMap = L.map(el, { scrollWheelZoom: false });
    UI.baseLayer().addTo(miniMap);
    var layer = null;
    if (plot.boundary) { layer = L.geoJSON(plot.boundary, { style: { color: '#1f4d2b', weight: 2, fillColor: '#2f8f4e', fillOpacity: 0.2 } }).addTo(miniMap); }
    if (Data.hasCoords(plot)) L.marker([plot.lat, plot.lng], { icon: UI.pinIcon() }).bindTooltip(plot.code).addTo(miniMap);
    if (layer) miniMap.fitBounds(layer.getBounds(), { padding: [20, 20], maxZoom: 18 }); else miniMap.setView([plot.lat, plot.lng], 16);
  }

  function printLayout(plot) {
    var area = document.getElementById('print-area');
    var d = LayoutGen.dims(plot.layout);
    area.innerHTML = '<h1>ผังแปลงทดลอง ' + h(plot.code) + '</h1><p>' + h(Data.project(plot.project_id).name) + ' • ' + h([plot.farmer, plot.district, plot.province].filter(Boolean).join(' · ')) + '</p>' +
      layoutSummary(plot.layout) + buildSVG(plot, { mode: 'trt', cellW: Math.max(40, Math.min(110, Math.floor(680 / d.cols) - 8)) }) + document.getElementById('layout-legend').innerHTML +
      '<p class="print-foot">พิมพ์เมื่อ ' + U.fmtDateTime(new Date()) + ' • ESRD Field Research</p>';
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 100);
  }

  var resizeH = U.debounce(function () { if (App.current() === 'layout' && plotId && Data.plot(plotId) && Data.plot(plotId).layout) drawField(Data.plot(plotId)); }, 200);
  window.addEventListener('resize', resizeH);

  Views.layout = { render: render, buildSVG: buildSVG, destroy: function () { if (miniMap) { miniMap.remove(); miniMap = null; } } };
})();
