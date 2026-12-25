/* ESRD — Dashboard สรุปข้อมูลตามโครงการ */
(function () {
  'use strict';
  var h = U.h, miniMap = null, renderSeq = 0;

  function render(main) {
    var proj = App.project();
    var pid = Data.scope();
    var projects = pid ? [proj] : Data.projects();
    var plots = Data.plots();
    var recs = Data.records();
    var cov = plots.map(function (p) { return { p: p, c: Data.coverage(p) }; });
    var complete = cov.filter(function (x) { return x.c.status === 'complete'; }).length;
    var untouched = cov.filter(function (x) { return x.c.status === 'none'; });

    // ร้อยละการระบาดเฉลี่ย / โรคแมลง
    var incid = [], findings = {}, sevPoints = [];
    recs.forEach(function (r) {
      var f = Data.form(r.form_id); if (!f) return;
      var inc = FormRender.incidenceOf(f, r.data);
      if (inc !== null) incid.push({ r: r, v: inc });
      ['pest', 'disease'].forEach(function (tag) {
        var o = FormRender.findingsOf(f, r.data, tag);
        Object.keys(o).forEach(function (k) { if (k === 'หนอนกออ้อย' && FormRender.fieldsByTag(f, 'pest').some(function (x) { return x.type === 'listcount'; })) return; findings[k] = (findings[k] || 0) + o[k]; });
      });
      var sv = FormRender.severityOf(f, r.data);
      if (sv !== null) { var pt = Data.point(r); if (pt) sevPoints.push({ r: r, sev: sv, pt: pt }); }
    });
    var incAvg = U.stats(incid.map(function (x) { return x.v; })).mean;
    var c = Sync.counts();

    main.innerHTML =
      '<div class="page-head"><div><h2>' + (proj ? h(proj.code + ' · ' + proj.name) : 'ภาพรวมทุกโครงการที่คุณมีสิทธิ์') + '</h2>' +
      '<p class="muted">อัปเดตจากข้อมูลในเครื่อง • ซิงค์ล่าสุด ' + h(U.fmtRel(Local.meta.lastSync)) + (c.pending ? ' • <span class="warn-text">รอซิงค์ ' + c.pending + ' รายการ</span>' : '') + '</p></div>' +
      (Perm.canRecord(pid) || (!pid && Data.projects().some(function (p) { return Perm.canRecord(p.id); })) ? '<a class="btn btn-primary" href="#/record">' + icon('clipboard-pen', 18) + '<span>บันทึกข้อมูล</span></a>' : '') + '</div>' +

      '<section class="stats" aria-label="สรุปตัวเลข">' +
      stat(projects.length, 'โครงการ', 'folder-kanban', '#/projects') +
      stat(plots.length, 'แปลง', 'map-pin', '#/plots') +
      stat(recs.length, 'ครั้งที่สำรวจ/บันทึก', 'clipboard-pen', '#/history') +
      stat(complete, 'แปลงเก็บข้อมูลครบ', 'circle-check', '#/plots') +
      stat(untouched.length, 'แปลงยังไม่สำรวจ', 'clock', '#/plots', untouched.length ? 'warn' : '') +
      stat(incAvg === null ? '-' : U.fmtNum(incAvg, 1) + '%', 'อัตราการระบาดเฉลี่ย', 'bug', '#/reports') +
      '</section>' +

      '<div class="grid-2">' +
      panel('โรคและแมลงที่พบมากที่สุด', 'จำนวนครั้งที่พบในการสำรวจ', '<div class="chart-box" style="height:' + Math.max(180, Math.min(10, Object.keys(findings).length) * 30 + 40) + 'px"><canvas id="ch-find"></canvas></div>', !Object.keys(findings).length && 'ยังไม่มีข้อมูลโรคและแมลง') +
      panel('แปลงที่ยังไม่ได้สำรวจ', untouched.length + ' แปลง', '<ul class="list compact">' + untouched.slice(0, 8).map(function (x) {
        return '<li><a href="#/record?plot=' + x.p.id + '"><strong>' + h(x.p.code) + '</strong><span class="muted">' + h([x.p.farmer, x.p.district, x.p.province].filter(Boolean).join(' · ')) + '</span>' + icon('chevron-right', 18) + '</a></li>';
      }).join('') + '</ul>' + (untouched.length > 8 ? '<a class="more" href="#/plots">ดูทั้งหมด ' + untouched.length + ' แปลง</a>' : ''), !untouched.length && 'ทุกแปลงมีการบันทึกข้อมูลแล้ว') +
      '</div>' +

      '<div class="grid-2">' +
      panel('อัตราการระบาดรายเดือน', 'ค่าเฉลี่ยร้อยละการระบาด (%)', '<div class="chart-box"><canvas id="ch-inc"></canvas></div>', !incid.length && 'ยังไม่มีข้อมูลร้อยละการระบาด') +
      panel('กราฟการเจริญเติบโต', 'ความสูงเฉลี่ยตามอายุอ้อย แยกพันธุ์', '<div class="chart-box"><canvas id="ch-grow"></canvas></div>', null, 'grow') +
      '</div>' +

      '<div class="grid-2">' +
      panel('แผนที่การระบาด', sevPoints.length + ' จุดสำรวจ • สีตามระดับความรุนแรง', '<div id="dash-map" class="mini-map"></div>' + sevLegend() + '<p class="small muted map-offline-note" ' + (navigator.onLine ? 'hidden' : '') + '>ออฟไลน์: แผนที่พื้นหลังอาจไม่แสดง แต่จุดสำรวจยังแสดงได้</p>', !sevPoints.length && 'ยังไม่มีจุดสำรวจที่มีระดับความรุนแรง') +
      panel('เปรียบเทียบพันธุ์ / ทรีตเมนต์', 'ผลผลิตเฉลี่ย (ตัน/ไร่) จากแบบฟอร์มที่มีช่องผลผลิต', '<div class="chart-box"><canvas id="ch-cmp"></canvas></div>', null, 'cmp') +
      '</div>' +

      panel('สรุปข้อมูลรายเดือนและรายปี', 'จำนวนบันทึกแยกตามแบบฟอร์ม', monthlyTable(recs), !recs.length && 'ยังไม่มีบันทึก');

    var myRender = ++renderSeq;
    setTimeout(function () {
      if (myRender !== renderSeq || !main.contains(document.getElementById('ch-cmp') || document.body)) return;
      if (miniMap) { miniMap.remove(); miniMap = null; }
      drawFindings(findings);
      drawIncidence(incid);
      drawGrowth(recs, main);
      drawCompare(recs, main);
      drawMap(sevPoints, plots);
    }, 0);
  }

  function stat(v, label, ic, href, tone) {
    return '<a class="stat' + (tone ? ' stat-' + tone : '') + '" href="' + href + '">' + icon(ic, 18) + '<strong>' + h(v) + '</strong><span>' + h(label) + '</span></a>';
  }
  function panel(title, sub, body, emptyMsg, id) {
    return '<section class="panel"' + (id ? ' id="panel-' + id + '"' : '') + '><header><h3>' + h(title) + '</h3>' + (sub ? '<small>' + h(sub) + '</small>' : '') + '</header>' +
      (emptyMsg ? '<p class="empty-inline">' + h(emptyMsg) + '</p>' : body) + '</section>';
  }
  function sevLegend() {
    return '<div class="legend">' + U.SEVERITY.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + s.level + ' ' + h(s.label) + '</span>'; }).join('') + '</div>';
  }

  function drawFindings(findings) {
    var el = document.getElementById('ch-find'); if (!el) return;
    var top = Object.keys(findings).map(function (k) { return [k, findings[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10);
    UI.chart(el, { type: 'bar', data: { labels: top.map(function (x) { return x[0]; }), datasets: [{ label: 'จำนวนครั้งที่พบ', data: top.map(function (x) { return x[1]; }), backgroundColor: '#2f7d46', borderRadius: 4, barThickness: 16 }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { grid: { display: false } } } } });
  }
  function drawIncidence(incid) {
    var el = document.getElementById('ch-inc'); if (!el) return;
    var g = U.groupBy(incid, function (x) { return U.monthKey(x.r.recorded_at); });
    var keys = Object.keys(g).sort();
    UI.chart(el, { type: 'line', data: { labels: keys.map(U.monthLabel), datasets: [{ label: 'ร้อยละการระบาดเฉลี่ย', data: keys.map(function (k) { return U.round(U.stats(g[k].map(function (x) { return x.v; })).mean, 1); }),
      borderColor: '#d4421f', backgroundColor: '#d4421f', borderWidth: 2, pointRadius: 4, tension: 0.25 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return c.parsed.y + '% (' + g[keys[c.dataIndex]].length + ' ครั้ง)'; } } } }, scales: { y: { beginAtZero: true, title: { display: true, text: '%' } } } } });
  }
  function drawGrowth(recs, main) {
    var el = document.getElementById('ch-grow'); if (!el) return;
    var pts = [];
    recs.forEach(function (r) {
      var f = Data.form(r.form_id), p = Data.plot(r.plot_id); if (!f || !p) return;
      var age = U.caneAge(p.plant_date, r.recorded_at); if (!age) return;
      var metric = FormRender.numericMetrics(f).filter(function (m) { return /height|สูง/.test(m.id + m.label); })[0];
      if (!metric) return;
      var v = metric.get(r.data || {}); if (v === null) return;
      var variety = (r.data && r.data.trt && r.data.trt.trt) || p.variety || 'ไม่ระบุ';
      pts.push({ variety: variety, m: age.months, v: v });
    });
    if (!pts.length) { document.getElementById('panel-grow').querySelector('.chart-box').outerHTML = '<p class="empty-inline">ยังไม่มีข้อมูลความสูง</p>'; return; }
    var byV = U.groupBy(pts, function (x) { return x.variety; });
    var vs = Object.keys(byV).sort().slice(0, 8);
    var months = []; pts.forEach(function (x) { if (months.indexOf(x.m) < 0) months.push(x.m); }); months.sort(function (a, b) { return a - b; });
    UI.chart(el, { type: 'line', data: { labels: months.map(function (m) { return m + ' ด.'; }), datasets: vs.map(function (v, i) {
      var byM = U.groupBy(byV[v], function (x) { return x.m; });
      return { label: v, data: months.map(function (m) { return byM[m] ? U.round(U.stats(byM[m].map(function (x) { return x.v; })).mean, 1) : null; }), spanGaps: true,
        borderColor: U.SERIES[i], backgroundColor: U.SERIES[i], borderWidth: 2, pointRadius: 4, tension: 0.3 };
    }) }, options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } }, scales: { y: { beginAtZero: true, title: { display: true, text: 'ซม.' } }, x: { title: { display: true, text: 'อายุอ้อย (เดือน)' } } } } });
  }
  function drawCompare(recs, main) {
    var el = document.getElementById('ch-cmp'); if (!el) return;
    var groups = {};
    recs.forEach(function (r) {
      var f = Data.form(r.form_id); if (!f) return;
      var yf = FormRender.fieldsByTag(f, 'yield')[0]; if (!yf) return;
      var v = U.num(r.data && r.data[yf.key]); if (v === null) return;
      var p = Data.plot(r.plot_id);
      var key = (r.data && r.data.trt && r.data.trt.trt) || (p && p.variety) || 'ไม่ระบุ';
      (groups[key] = groups[key] || []).push(v);
    });
    var keys = Object.keys(groups);
    if (!keys.length) { document.getElementById('panel-cmp').querySelector('.chart-box').outerHTML = '<p class="empty-inline">ยังไม่มีข้อมูลผลผลิต</p>'; return; }
    var rows = keys.map(function (k) { var s = U.stats(groups[k]); return { k: k, mean: s.mean, sd: s.sd, n: s.n }; }).sort(function (a, b) { return b.mean - a.mean; }).slice(0, 12);
    UI.chart(el, { type: 'bar', data: { labels: rows.map(function (r) { return r.k; }), datasets: [{ label: 'ผลผลิตเฉลี่ย (ตัน/ไร่)', data: rows.map(function (r) { return U.round(r.mean, 2); }), backgroundColor: '#2f7d46', borderRadius: 4, maxBarThickness: 36 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { var r = rows[c.dataIndex]; return U.fmtNum(r.mean, 2) + ' ตัน/ไร่ • SD ' + (r.sd === null ? '-' : U.fmtNum(r.sd, 2)) + ' • n=' + r.n; } } } },
        scales: { y: { beginAtZero: true, title: { display: true, text: 'ตัน/ไร่' } }, x: { grid: { display: false } } } } });
  }
  function drawMap(points, plots) {
    var el = document.getElementById('dash-map'); if (!el || !window.L) return;
    miniMap = L.map(el, { scrollWheelZoom: false, attributionControl: true });
    UI.baseLayer().addTo(miniMap);
    var bounds = [];
    plots.forEach(function (p) { if (Data.hasCoords(p)) { L.circleMarker([p.lat, p.lng], { radius: 5, color: '#1f4d2b', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(p.code).addTo(miniMap); bounds.push([p.lat, p.lng]); } });
    points.forEach(function (x) {
      var s = U.SEVERITY[x.sev];
      L.circleMarker([x.pt.lat, x.pt.lng], { radius: 7, color: '#fff', weight: 2, fillColor: s.color, fillOpacity: 0.95 })
        .bindTooltip('ระดับ ' + s.level + ' ' + s.label + ' • ' + U.fmtDate(x.r.recorded_at)).addTo(miniMap);
      bounds.push([x.pt.lat, x.pt.lng]);
    });
    if (bounds.length) miniMap.fitBounds(bounds, { padding: [20, 20], maxZoom: 13 }); else miniMap.setView(ESRD_CONFIG.MAP_CENTER, ESRD_CONFIG.MAP_ZOOM);
  }

  function monthlyTable(recs) {
    if (!recs.length) return '';
    var forms = {};
    recs.forEach(function (r) { forms[r.form_id] = true; });
    var fids = Object.keys(forms);
    var byYear = U.groupBy(recs, function (r) { var d = U.parseDate(r.recorded_at); return d ? d.getFullYear() : 0; });
    var html = '<div class="table-wrap"><table class="table"><thead><tr><th>เดือน</th>' + fids.map(function (f) { var fm = Data.form(f); return '<th class="num">' + h(fm ? fm.name : '-') + '</th>'; }).join('') + '<th class="num">รวม</th></tr></thead><tbody>';
    Object.keys(byYear).sort().reverse().forEach(function (y) {
      var yr = byYear[y];
      html += '<tr class="group"><th>ปี ' + (Number(y) + 543) + '</th>' + fids.map(function (f) { return '<td class="num"><strong>' + yr.filter(function (r) { return r.form_id === f; }).length + '</strong></td>'; }).join('') + '<td class="num"><strong>' + yr.length + '</strong></td></tr>';
      var byM = U.groupBy(yr, function (r) { return U.monthKey(r.recorded_at); });
      Object.keys(byM).sort().reverse().forEach(function (m) {
        html += '<tr><td>' + U.TH_MONTHS_FULL[+m.split('-')[1] - 1] + '</td>' + fids.map(function (f) { var n = byM[m].filter(function (r) { return r.form_id === f; }).length; return '<td class="num">' + (n || '<span class="muted">-</span>') + '</td>'; }).join('') + '<td class="num">' + byM[m].length + '</td></tr>';
      });
    });
    return html + '</tbody></table></div>';
  }

  Views.dashboard = { render: render, destroy: function () { if (miniMap) { miniMap.remove(); miniMap = null; } } };
})();
