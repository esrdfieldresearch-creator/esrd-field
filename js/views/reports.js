/* ESRD — รายงานและวิเคราะห์: สถิติแยกกลุ่ม เปรียบเทียบพันธุ์/ทรีตเมนต์ ส่งออก CSV / Excel / PDF (ฟรี ทำในเครื่อง) */
(function () {
  'use strict';
  var h = U.h;
  var s = { formId: '', metric: '', group: 'variety', from: '', to: '', plot: '' };
  var GROUPS = { variety: 'พันธุ์', treatment: 'ทรีตเมนต์', plot: 'แปลง', rep: 'ซ้ำ', month: 'เดือน', year: 'ปี', user: 'ผู้บันทึก', province: 'จังหวัด' };
  var lastChart = null;

  function availableForms() {
    var pid = Data.scope();
    return Data.forms(pid, true).filter(function (f) { return Data.records(f.project_id, function (r) { return r.form_id === f.id; }).length || f.project_id === pid; });
  }

  function filtered(form) {
    return Data.records(form.project_id, function (r) {
      if (r.form_id !== form.id) return false;
      var d = (r.recorded_at || '').slice(0, 10);
      if (s.from && d < s.from) return false;
      if (s.to && d > s.to) return false;
      if (s.plot && r.plot_id !== s.plot) return false;
      return true;
    });
  }

  function groupKey(r) {
    var p = Data.plot(r.plot_id) || {}, d = U.parseDate(r.recorded_at), trt = findTrt(r);
    switch (s.group) {
      case 'variety': return (trt && Data.form(r.form_id).schema.settings && Data.form(r.form_id).schema.settings.use_layout ? trt.trt : '') || p.variety || 'ไม่ระบุ';
      case 'treatment': return trt ? trt.trt || 'ไม่ระบุ' : 'ไม่ระบุ';
      case 'rep': return trt && trt.rep ? 'ซ้ำที่ ' + trt.rep : 'ไม่ระบุ';
      case 'plot': return p.code || 'ไม่ระบุ';
      case 'month': return U.monthKey(r.recorded_at);
      case 'year': return d ? String(d.getFullYear() + 543) : '';
      case 'user': return Data.userName(r.created_by);
      case 'province': return p.province || 'ไม่ระบุ';
    }
    return '';
  }
  function findTrt(r) {
    var f = Data.form(r.form_id); if (!f) return null;
    var tf = f.schema.fields.filter(function (x) { return x.type === 'treatment'; })[0];
    return tf ? (r.data || {})[tf.key] : null;
  }

  function render(main) {
    var forms = availableForms();
    if (!forms.length) { main.innerHTML = '<div class="page-head"><div><h2>รายงานและวิเคราะห์</h2></div></div>' + UI.empty('chart-column', 'ยังไม่มีแบบฟอร์มหรือข้อมูล', 'เลือกโครงการและเริ่มบันทึกข้อมูลเพื่อดูรายงาน'); return; }
    if (!forms.some(function (f) { return f.id === s.formId; })) s.formId = forms[0].id;
    var form = Data.form(s.formId);
    var metrics = FormRender.numericMetrics(form);
    if (!metrics.some(function (m) { return m.id === s.metric; })) s.metric = metrics.length ? metrics[0].id : '';
    var metric = metrics.filter(function (m) { return m.id === s.metric; })[0];
    var recs = filtered(form);
    var plots = Data.plots(form.project_id);
    var multi = !Data.scope();

    main.innerHTML = '<div class="page-head"><div><h2>รายงานและวิเคราะห์</h2><p class="muted">คำนวณจากข้อมูลในเครื่อง ทำงานได้แม้ออฟไลน์</p></div><div class="btn-row">' +
      '<button class="btn btn-ghost" id="ex-csv">' + icon('file-text', 18) + '<span>CSV</span></button>' +
      '<button class="btn btn-ghost" id="ex-xlsx">' + icon('file-spreadsheet', 18) + '<span>Excel</span></button>' +
      '<button class="btn btn-primary" id="ex-pdf">' + icon('printer', 18) + '<span>รายงาน PDF</span></button></div></div>' +
      '<div class="toolbar wrap">' +
      '<label class="field inline-field"><span>แบบฟอร์ม</span><select id="rp-form">' + forms.map(function (f) { var pr = Data.project(f.project_id); return '<option value="' + f.id + '"' + (f.id === s.formId ? ' selected' : '') + '>' + h((multi && pr ? pr.code + ' · ' : '') + f.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field inline-field"><span>ตั้งแต่</span><input type="date" id="rp-from" value="' + s.from + '"></label>' +
      '<label class="field inline-field"><span>ถึง</span><input type="date" id="rp-to" value="' + s.to + '"></label>' +
      '<label class="field inline-field"><span>แปลง</span><select id="rp-plot"><option value="">ทุกแปลง</option>' + plots.map(function (p) { return '<option value="' + p.id + '"' + (p.id === s.plot ? ' selected' : '') + '>' + h(p.code) + '</option>'; }).join('') + '</select></label></div>' +
      '<p class="small muted">' + recs.length + ' บันทึกตามเงื่อนไข</p>' +
      (metrics.length ? '<section class="panel"><header><h3>สถิติแยกกลุ่ม</h3><small>ค่าเฉลี่ย ± SD ของค่าที่เลือก</small></header>' +
        '<div class="toolbar"><label class="field inline-field"><span>ค่าที่วิเคราะห์</span><select id="rp-metric">' + metrics.map(function (m) { return '<option value="' + m.id + '"' + (m.id === s.metric ? ' selected' : '') + '>' + h(m.label + (m.unit ? ' (' + m.unit + ')' : '')) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field inline-field"><span>แยกตาม</span><select id="rp-group">' + Object.keys(GROUPS).map(function (k) { return '<option value="' + k + '"' + (k === s.group ? ' selected' : '') + '>' + GROUPS[k] + '</option>'; }).join('') + '</select></label></div>' +
        '<div class="chart-box tall"><canvas id="rp-chart"></canvas></div><div id="rp-table"></div></section>'
        : '<p class="note">แบบฟอร์มนี้ไม่มีช่องตัวเลขให้วิเคราะห์ ส่งออกข้อมูลดิบได้ด้วยปุ่มด้านบน</p>') +
      '<section class="panel"><header><h3>สรุปรายเดือนและรายปี</h3></header>' + periodTable(recs) + '</section>';

    document.getElementById('rp-form').onchange = function (e) { s.formId = e.target.value; s.metric = ''; s.plot = ''; render(main); };
    document.getElementById('rp-from').onchange = function (e) { s.from = e.target.value; render(main); };
    document.getElementById('rp-to').onchange = function (e) { s.to = e.target.value; render(main); };
    document.getElementById('rp-plot').onchange = function (e) { s.plot = e.target.value; render(main); };
    var ms = document.getElementById('rp-metric'); if (ms) ms.onchange = function (e) { s.metric = e.target.value; render(main); };
    var gs = document.getElementById('rp-group'); if (gs) gs.onchange = function (e) { s.group = e.target.value; render(main); };
    document.getElementById('ex-csv').onclick = function () { exportCSV(form, recs); };
    document.getElementById('ex-xlsx').onclick = function () { exportXLSX(form, recs, metric); };
    document.getElementById('ex-pdf').onclick = function () { exportPDF(form, recs, metric); };
    if (metric) drawStats(recs, metric);
  }

  function groupStats(recs, metric) {
    var g = U.groupBy(recs, groupKey);
    var rows = Object.keys(g).map(function (k) {
      var st = U.stats(g[k].map(function (r) { return metric.get(r.data || {}); }));
      return { key: k, label: s.group === 'month' ? U.monthLabel(k) : k, st: st };
    }).filter(function (r) { return r.st.n; });
    if (s.group === 'month' || s.group === 'year' || s.group === 'rep') rows.sort(function (a, b) { return a.key < b.key ? -1 : 1; });
    else rows.sort(function (a, b) { return b.st.mean - a.st.mean; });
    return rows;
  }

  function drawStats(recs, metric) {
    var rows = groupStats(recs, metric);
    var d = metric.decimals === undefined ? 2 : metric.decimals;
    var overall = U.stats(recs.map(function (r) { return metric.get(r.data || {}); }));
    document.getElementById('rp-table').innerHTML = rows.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>' + GROUPS[s.group] + '</th><th class="num">n</th><th class="num">เฉลี่ย</th><th class="num">SD</th><th class="num">SE</th><th class="num">ต่ำสุด</th><th class="num">สูงสุด</th><th class="num">CV%</th></tr></thead><tbody>' +
      rows.map(function (r) { return statRow(r.label, r.st, d); }).join('') + '</tbody><tfoot>' + statRow('รวมทั้งหมด', overall, d) + '</tfoot></table></div>' +
      '<p class="small muted">SD = ส่วนเบี่ยงเบนมาตรฐาน (n−1), SE = ความคลาดเคลื่อนมาตรฐาน, CV = สัมประสิทธิ์ความแปรปรวน • ตารางนี้เป็นสถิติพรรณนา ไม่ใช่การวิเคราะห์ความแปรปรวน (ANOVA) — ส่งออก Excel เพื่อวิเคราะห์ต่อในโปรแกรมสถิติ</p>'
      : '<p class="empty-inline">ไม่มีค่าตัวเลขในช่วงที่เลือก</p>';
    if (!rows.length) return;
    var el = document.getElementById('rp-chart');
    var line = s.group === 'month';
    lastChart = UI.chart(el, { type: line ? 'line' : 'bar', data: { labels: rows.map(function (r) { return r.label; }), datasets: [{ label: metric.label, data: rows.map(function (r) { return U.round(r.st.mean, d); }),
      backgroundColor: '#2f7d46', borderColor: '#2f7d46', borderRadius: 4, maxBarThickness: 44, borderWidth: line ? 2 : 0, pointRadius: 4, tension: 0.25 }] },
      options: { maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { var r = rows[c.dataIndex]; return U.fmtNum(r.st.mean, d) + ' ' + metric.unit + ' • SD ' + (r.st.sd === null ? '-' : U.fmtNum(r.st.sd, d)) + ' • n=' + r.st.n; } } } },
        scales: { y: { beginAtZero: true, title: { display: !!metric.unit, text: metric.unit } }, x: { grid: { display: false } } } } });
  }
  function statRow(label, st, d) {
    function f(v, dd) { return v === null || v === undefined ? '-' : U.fmtNum(v, dd === undefined ? d : dd); }
    return '<tr><th>' + h(label) + '</th><td class="num">' + st.n + '</td><td class="num"><strong>' + f(st.mean) + '</strong></td><td class="num">' + f(st.sd) + '</td><td class="num">' + f(st.se) + '</td><td class="num">' + f(st.min) + '</td><td class="num">' + f(st.max) + '</td><td class="num">' + f(st.cv, 1) + '</td></tr>';
  }

  function periodTable(recs) {
    if (!recs.length) return '<p class="empty-inline">ไม่มีข้อมูล</p>';
    var byM = U.groupBy(recs, function (r) { return U.monthKey(r.recorded_at); });
    var byY = U.groupBy(recs, function (r) { var d = U.parseDate(r.recorded_at); return d ? d.getFullYear() : 0; });
    return '<div class="grid-2 tight"><table class="table"><thead><tr><th>ปี (พ.ศ.)</th><th class="num">บันทึก</th><th class="num">แปลง</th></tr></thead><tbody>' + Object.keys(byY).sort().reverse().map(function (y) {
      return '<tr><td>' + (Number(y) + 543) + '</td><td class="num">' + byY[y].length + '</td><td class="num">' + uniq(byY[y], 'plot_id') + '</td></tr>';
    }).join('') + '</tbody></table><table class="table"><thead><tr><th>เดือน</th><th class="num">บันทึก</th><th class="num">แปลง</th></tr></thead><tbody>' + Object.keys(byM).sort().reverse().map(function (m) {
      return '<tr><td>' + U.monthLabel(m) + '</td><td class="num">' + byM[m].length + '</td><td class="num">' + uniq(byM[m], 'plot_id') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function uniq(arr, k) { var o = {}; arr.forEach(function (x) { o[x[k]] = 1; }); return Object.keys(o).length; }

  // ---------------------------------------------------------------- ส่งออก
  function baseColumns() {
    return [
      { label: 'รหัสบันทึก', get: function (r) { return r.id; } },
      { label: 'โครงการ', get: function (r) { var p = Data.project(r.project_id); return p ? p.code : ''; } },
      { label: 'รหัสแปลง', get: function (r) { var p = Data.plot(r.plot_id); return p ? p.code : ''; } },
      { label: 'เกษตรกร', get: function (r) { var p = Data.plot(r.plot_id); return p ? p.farmer : ''; } },
      { label: 'จังหวัด', get: function (r) { var p = Data.plot(r.plot_id); return p ? p.province : ''; } },
      { label: 'อำเภอ', get: function (r) { var p = Data.plot(r.plot_id); return p ? p.district : ''; } },
      { label: 'ตำบล', get: function (r) { var p = Data.plot(r.plot_id); return p ? p.subdistrict : ''; } },
      { label: 'พันธุ์ (แปลง)', get: function (r) { var p = Data.plot(r.plot_id); return p ? p.variety : ''; } },
      { label: 'ประเภทอ้อย', get: function (r) { var p = Data.plot(r.plot_id); return p ? p.crop_type : ''; } },
      { label: 'อายุอ้อย ณ วันสำรวจ (เดือน)', get: function (r) { var p = Data.plot(r.plot_id); var a = p && U.caneAge(p.plant_date, r.recorded_at); return a ? a.months : ''; } },
      { label: 'แปลงย่อย', get: function (r) { return r.cell_id || ''; } },
      { label: 'วันที่สำรวจ', get: function (r) { var d = U.parseDate(r.recorded_at); return d ? d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()) : ''; } },
      { label: 'เวลา', get: function (r) { var d = U.parseDate(r.recorded_at); return d ? U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()) : ''; } },
      { label: 'ผู้บันทึก', get: function (r) { return Data.userName(r.created_by); } },
      { label: 'สถานะซิงค์', get: function (r) { return UI.STATE_LABEL[r._dirty ? r._state || 'pending' : 'synced']; } }
    ];
  }
  function table(form, recs) {
    var base = baseColumns(), fc = FormRender.flatColumns(form);
    var rows = [base.map(function (c) { return c.label; }).concat(fc.map(function (c) { return c.label; }))];
    U.sortBy(recs, function (r) { return r.recorded_at; }).forEach(function (r) {
      rows.push(base.map(function (c) { return c.get(r); }).concat(fc.map(function (c) { return c.get(r.data || {}); })));
    });
    return rows;
  }
  function fname(form, ext) { var p = Data.project(form.project_id); return U.safeFilename((p ? p.code + '_' : '') + form.name + '_' + U.today()) + '.' + ext; }

  function exportCSV(form, recs) {
    if (!recs.length) return UI.toast('ไม่มีข้อมูลให้ส่งออก', 'warn');
    U.download(U.toCSV(table(form, recs)), fname(form, 'csv'), 'text/csv;charset=utf-8');
    UI.toast('ส่งออก CSV ' + recs.length + ' รายการ', 'ok');
  }

  function exportXLSX(form, recs, metric) {
    if (!window.XLSX) return UI.toast('ไลบรารี Excel ยังโหลดไม่เสร็จ ลองใหม่อีกครั้ง', 'warn');
    if (!recs.length) return UI.toast('ไม่มีข้อมูลให้ส่งออก', 'warn');
    var wb = XLSX.utils.book_new();
    var main = table(form, recs);
    var ws = XLSX.utils.aoa_to_sheet(main);
    ws['!cols'] = main[0].map(function (hd) { return { wch: Math.min(40, Math.max(10, String(hd).length + 2)) }; });
    ws['!freeze'] = { xSplit: 3, ySplit: 1 };
    XLSX.utils.book_append_sheet(wb, ws, 'ข้อมูล');
    // ตารางรายต้น (รูปแบบยาว เหมาะกับโปรแกรมสถิติ)
    form.schema.fields.filter(function (f) { return f.type === 'samples'; }).forEach(function (f) {
      var head = ['รหัสบันทึก', 'รหัสแปลง', 'แปลงย่อย', 'วันที่สำรวจ', 'ต้นที่'].concat(f.columns.map(function (c) { return c.label + (c.unit ? ' (' + c.unit + ')' : ''); }));
      var rows = [head];
      recs.forEach(function (r) {
        var p = Data.plot(r.plot_id);
        (((r.data || {})[f.key] || {}).rows || []).forEach(function (row, i) {
          rows.push([r.id, p ? p.code : '', r.cell_id || '', (r.recorded_at || '').slice(0, 10), i + 1].concat(f.columns.map(function (c) { return row[c.key] === undefined ? '' : row[c.key]; })));
        });
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), ('รายต้น ' + f.label).slice(0, 31).replace(/[\\/?*\[\]:]/g, ''));
    });
    if (metric) {
      var sum = [['สถิติ: ' + metric.label + (metric.unit ? ' (' + metric.unit + ')' : '') + ' แยกตาม' + GROUPS[s.group]], [GROUPS[s.group], 'n', 'เฉลี่ย', 'SD', 'SE', 'ต่ำสุด', 'สูงสุด', 'CV%']];
      groupStats(recs, metric).forEach(function (r) { sum.push([r.label, r.st.n, U.round(r.st.mean, 4), U.round(r.st.sd, 4), U.round(r.st.se, 4), r.st.min, r.st.max, U.round(r.st.cv, 2)]); });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), 'สรุปสถิติ');
    }
    XLSX.writeFile(wb, fname(form, 'xlsx'));
    UI.toast('ส่งออก Excel แล้ว', 'ok');
  }

  function exportPDF(form, recs, metric) {
    var pr = Data.project(form.project_id);
    var img = lastChart && document.getElementById('rp-chart') ? document.getElementById('rp-chart').toDataURL('image/png') : '';
    var statsHtml = metric ? document.getElementById('rp-table').innerHTML : '';
    var cols = baseColumns().filter(function (c) { return ['รหัสแปลง', 'พันธุ์ (แปลง)', 'แปลงย่อย', 'วันที่สำรวจ', 'ผู้บันทึก'].indexOf(c.label) >= 0; });
    var fc = FormRender.flatColumns(form).slice(0, 8);
    var area = document.getElementById('print-area');
    area.innerHTML = '<h1>รายงาน: ' + h(form.name) + '</h1><p>' + h(pr ? pr.code + ' · ' + pr.name : '') + '</p>' +
      '<p class="print-meta">ช่วงข้อมูล: ' + (s.from ? h(U.fmtDate(s.from)) : 'เริ่มต้น') + ' – ' + (s.to ? h(U.fmtDate(s.to)) : 'ล่าสุด') + ' • จำนวนบันทึก ' + recs.length + ' รายการ • จัดทำโดย ' + h(Auth.user().name) + ' • ' + U.fmtDateTime(new Date()) + '</p>' +
      (metric ? '<h2>' + h(metric.label) + ' แยกตาม' + GROUPS[s.group] + '</h2>' + (img ? '<img class="print-chart" src="' + img + '" alt="กราฟ">' : '') + statsHtml : '') +
      '<h2>สรุปรายเดือนและรายปี</h2>' + periodTable(recs) +
      '<h2>รายการบันทึก (แสดง ' + Math.min(recs.length, 300) + ' รายการแรก ' + fc.length + ' ช่องแรก — ข้อมูลครบถ้วนให้ใช้ไฟล์ Excel)</h2>' +
      '<table class="table print-table"><thead><tr>' + cols.concat(fc).map(function (c) { return '<th>' + h(c.label) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      U.sortBy(recs, function (r) { return r.recorded_at; }).slice(0, 300).map(function (r) {
        return '<tr>' + cols.map(function (c) { return '<td>' + h(c.get(r)) + '</td>'; }).join('') + fc.map(function (c) { var v = c.get(r.data || {}); return '<td>' + h(typeof v === 'number' ? U.fmtNum(v, 2) : v) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table><p class="print-foot">ESRD Field Research • บันทึกเป็น PDF ได้จากหน้าต่างพิมพ์ของเบราว์เซอร์ (เลือก "บันทึกเป็น PDF")</p>';
    document.body.classList.add('printing');
    setTimeout(function () { window.print(); document.body.classList.remove('printing'); }, 150);
  }

  Views.reports = { render: render };
})();
