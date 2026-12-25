/* ESRD — แผนที่ GIS: ตำแหน่งแปลง ขอบเขต จุดสำรวจโรค/แมลง กรองข้อมูล นำทาง Google Maps */
(function () {
  'use strict';
  var h = U.h;
  var map = null, layers = {}, me = null, pickFor = null;
  var f = { from: '', to: '', variety: '', sev: '', plots: true, bounds: true, points: true };

  function render(main, params) {
    destroy();
    var pid = Data.scope();
    var plots = Data.plots();
    var varieties = []; plots.forEach(function (p) { if (p.variety && varieties.indexOf(p.variety) < 0) varieties.push(p.variety); }); varieties.sort();
    main.innerHTML = '<div class="map-layout"><aside class="map-filters" id="map-filters">' +
      '<h3>' + icon('filter', 18) + ' กรองข้อมูล</h3><p class="small muted">' + (pid ? h(App.project().code) : 'ทุกโครงการ') + ' • เปลี่ยนโครงการที่แถบด้านบน</p>' +
      '<label class="field"><span>ตั้งแต่วันที่</span><input type="date" id="mf-from" value="' + f.from + '"></label>' +
      '<label class="field"><span>ถึงวันที่</span><input type="date" id="mf-to" value="' + f.to + '"></label>' +
      '<label class="field"><span>พันธุ์</span><select id="mf-var"><option value="">ทุกพันธุ์</option>' + varieties.map(function (v) { return '<option' + (v === f.variety ? ' selected' : '') + '>' + h(v) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>ระดับการระบาดขั้นต่ำ</span><select id="mf-sev"><option value="">ทุกระดับ</option>' + U.SEVERITY.map(function (s) { return '<option value="' + s.level + '"' + (String(s.level) === f.sev ? ' selected' : '') + '>' + s.level + ' ' + h(s.label) + ' ขึ้นไป</option>'; }).join('') + '</select></label>' +
      '<fieldset class="layers"><legend>ชั้นข้อมูล</legend>' +
      '<label class="check"><input type="checkbox" id="ml-plots"' + (f.plots ? ' checked' : '') + '><span>ตำแหน่งแปลง</span></label>' +
      '<label class="check"><input type="checkbox" id="ml-bounds"' + (f.bounds ? ' checked' : '') + '><span>ขอบเขตแปลง (Polygon)</span></label>' +
      '<label class="check"><input type="checkbox" id="ml-points"' + (f.points ? ' checked' : '') + '><span>จุดสำรวจโรคและแมลง</span></label></fieldset>' +
      '<div class="legend vertical"><strong>ระดับความรุนแรง</strong>' + U.SEVERITY.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + s.level + ' ' + h(s.label) + '</span>'; }).join('') +
      '<span><i class="ring"></i>แปลงวิจัย</span></div><p class="small muted" id="map-count"></p></aside>' +
      '<div class="map-wrap"><div id="gis-map" class="gis-map"></div>' +
      '<div class="map-ctrls"><button class="btn btn-primary sm" id="m-locate">' + icon('locate-fixed', 16) + '<span>ตำแหน่งของฉัน</span></button>' +
      '<button class="btn btn-ghost sm only-mobile" id="m-filter">' + icon('filter', 16) + '<span>กรอง</span></button></div>' +
      '<div class="map-note" id="map-note" ' + (navigator.onLine ? 'hidden' : '') + '>' + icon('wifi-off', 16) + ' ออฟไลน์: แผนที่พื้นหลังแสดงเฉพาะส่วนที่เคยเปิดดูแล้ว ตำแหน่งแปลงและจุดสำรวจยังแสดงครบ</div>' +
      '<div class="map-note pick" id="pick-note" hidden></div></div></div>';

    map = L.map('gis-map', { zoomControl: true });
    var base = UI.baseLayer().addTo(map);
    var tileErr = 0;
    base.on('tileerror', function () { if (++tileErr > 3) document.getElementById('map-note').hidden = false; });
    map.setView(ESRD_CONFIG.MAP_CENTER, ESRD_CONFIG.MAP_ZOOM);
    layers = { plots: L.layerGroup().addTo(map), bounds: L.layerGroup().addTo(map), points: L.layerGroup().addTo(map) };

    ['mf-from', 'mf-to', 'mf-var', 'mf-sev'].forEach(function (id) { document.getElementById(id).onchange = function () { f.from = val('mf-from'); f.to = val('mf-to'); f.variety = val('mf-var'); f.sev = val('mf-sev'); draw(); }; });
    ['plots', 'bounds', 'points'].forEach(function (k) { document.getElementById('ml-' + k).onchange = function (e) { f[k] = e.target.checked; draw(); }; });
    document.getElementById('m-locate').onclick = locate;
    document.getElementById('m-filter').onclick = function () { document.getElementById('map-filters').classList.toggle('open'); };
    map.on('click', onMapClick);
    document.getElementById('gis-map').addEventListener('click', onPopupClick);
    var bounds = draw();
    var focus = params.plot && Data.plot(params.plot);
    if (focus && Data.hasCoords(focus)) {
      map.setView([focus.lat, focus.lng], 16);
      setTimeout(function () { layers.plots.eachLayer(function (l) { if (l.options.plotId === focus.id) l.openPopup(); }); }, 300);
    } else if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
    setTimeout(function () { if (map) map.invalidateSize(); }, 100);
  }
  function val(id) { return document.getElementById(id).value; }

  function draw() {
    Object.keys(layers).forEach(function (k) { layers[k].clearLayers(); });
    var bounds = [], plots = Data.plots().filter(function (p) { return !f.variety || p.variety === f.variety; });
    var pcount = 0, rcount = 0;
    plots.forEach(function (p) {
      if (f.bounds && p.boundary) {
        try {
          var g = L.geoJSON(p.boundary, { style: { color: '#1f4d2b', weight: 2, fillColor: '#2f8f4e', fillOpacity: 0.15 } });
          g.bindPopup(function () { return plotPopup(p); }); g.addTo(layers.bounds);
          var b = g.getBounds(); bounds.push(b.getSouthWest(), b.getNorthEast());
        } catch (e) { console.warn('ขอบเขตแปลงไม่ถูกต้อง', p.code); }
      }
      if (f.plots && Data.hasCoords(p)) {
        var mk = L.circleMarker([p.lat, p.lng], { radius: 8, color: '#1f4d2b', weight: 3, fillColor: '#ffffff', fillOpacity: 1, plotId: p.id });
        mk.bindPopup(function () { return plotPopup(p); }); mk.bindTooltip(p.code, { direction: 'top', offset: [0, -8] }); mk.addTo(layers.plots);
        bounds.push([p.lat, p.lng]); pcount++;
      }
    });
    if (f.points) {
      var plotOk = {}; plots.forEach(function (p) { plotOk[p.id] = true; });
      Data.records(undefined, function (r) {
        if (f.variety && !plotOk[r.plot_id]) return false;
        var d = (r.recorded_at || '').slice(0, 10);
        if (f.from && d < f.from) return false;
        if (f.to && d > f.to) return false;
        return true;
      }).forEach(function (r) {
        var fm = Data.form(r.form_id); if (!fm) return;
        var sev = FormRender.severityOf(fm, r.data);
        var hasPestData = sev !== null || FormRender.incidenceOf(fm, r.data) !== null;
        if (!hasPestData) return;
        if (f.sev !== '' && (sev === null || sev < Number(f.sev))) return;
        var pt = Data.point(r); if (!pt) return;
        var s = sev !== null ? U.SEVERITY[sev] : { color: '#6b7a70', label: 'ไม่ระบุ', level: '-' };
        L.circleMarker([pt.lat, pt.lng], { radius: 7, color: '#ffffff', weight: 2, fillColor: s.color, fillOpacity: 0.95 })
          .bindPopup(function () { return recordPopup(r, fm, s); }).addTo(layers.points);
        bounds.push([pt.lat, pt.lng]); rcount++;
      });
    }
    var cnt = document.getElementById('map-count');
    if (cnt) cnt.textContent = 'แสดง ' + pcount + ' แปลง • ' + rcount + ' จุดสำรวจ';
    return bounds;
  }

  function plotPopup(p) {
    var age = U.caneAge(p.plant_date), c = Data.coverage(p), pr = Data.project(p.project_id);
    return '<div class="pop"><strong class="pop-title">' + h(p.code) + '</strong><span class="muted">' + h(pr ? pr.code : '') + '</span>' +
      '<dl><dt>เกษตรกร</dt><dd>' + h(p.farmer || '-') + '</dd><dt>พันธุ์</dt><dd>' + h(p.variety || '-') + ' ' + h(p.crop_type || '') + '</dd><dt>อายุ</dt><dd>' + h(age ? age.text : '-') + '</dd>' +
      '<dt>พื้นที่</dt><dd>' + (p.area_rai ? U.fmtNum(p.area_rai, 2) + ' ไร่' : '-') + '</dd><dt>สถานะ</dt><dd>' + h(c.label) + '</dd></dl>' +
      '<div class="pop-actions">' + (Perm.canRecord(p.project_id) ? '<a class="btn btn-primary sm" href="#/record?plot=' + p.id + '">' + icon('clipboard-pen', 14) + 'บันทึกข้อมูล</a>' : '') +
      (p.layout ? '<a class="btn btn-ghost sm" href="#/layout?plot=' + p.id + '">' + icon('grid-3x3', 14) + 'ผังแปลง</a>' : '') +
      (Data.hasCoords(p) ? '<a class="btn btn-ghost sm" target="_blank" rel="noopener" href="' + U.gmapsNavUrl(p.lat, p.lng) + '">' + icon('navigation', 14) + 'นำทาง</a>' : '') +
      (Perm.canManage(p.project_id) ? '<button class="btn btn-ghost sm" data-setpos="' + p.id + '">' + icon('crosshair', 14) + 'กำหนดพิกัดใหม่</button>' : '') + '</div></div>';
  }
  function recordPopup(r, fm, s) {
    var p = Data.plot(r.plot_id), inc = FormRender.incidenceOf(fm, r.data);
    var found = Object.keys(Object.assign({}, FormRender.findingsOf(fm, r.data, 'disease'), FormRender.findingsOf(fm, r.data, 'pest')));
    return '<div class="pop"><strong class="pop-title"><span class="sev-badge" style="--sev:' + s.color + '">ระดับ ' + s.level + ' ' + h(s.label) + '</span></strong>' +
      '<dl><dt>แปลง</dt><dd>' + h(p ? p.code : '-') + '</dd><dt>วันที่</dt><dd>' + h(U.fmtDateTime(r.recorded_at)) + '</dd>' +
      (inc !== null ? '<dt>การระบาด</dt><dd>' + U.fmtNum(inc, 1) + '%</dd>' : '') + (found.length ? '<dt>พบ</dt><dd>' + h(found.slice(0, 5).join(', ')) + '</dd>' : '') +
      '<dt>ผู้บันทึก</dt><dd>' + h(Data.userName(r.created_by)) + '</dd></dl><div class="pop-actions"><a class="btn btn-ghost sm" href="#/history?open=' + r.id + '">ดูรายละเอียด</a></div></div>';
  }

  function onPopupClick(e) {
    var b = e.target.closest('[data-setpos]');
    if (!b) return;
    pickFor = b.getAttribute('data-setpos');
    map.closePopup();
    var note = document.getElementById('pick-note');
    note.hidden = false;
    note.innerHTML = icon('crosshair', 16) + ' แตะบนแผนที่เพื่อกำหนดพิกัดใหม่ของแปลง ' + h(Data.plot(pickFor).code) + ' <button class="btn btn-ghost sm" id="pick-cancel">ยกเลิก</button>';
    document.getElementById('pick-cancel').onclick = function (ev) { ev.stopPropagation(); pickFor = null; note.hidden = true; };
  }
  function onMapClick(e) {
    if (!pickFor) return;
    var p = Data.plot(pickFor), lat = U.round(e.latlng.lat, 7), lng = U.round(e.latlng.lng, 7);
    UI.confirm('ตั้งพิกัดแปลง ' + p.code + ' เป็น ' + lat.toFixed(6) + ', ' + lng.toFixed(6) + '?', { okLabel: 'บันทึกพิกัด' }).then(function (ok) {
      pickFor = null; document.getElementById('pick-note').hidden = true;
      if (ok) Repo.save('plot', Object.assign({}, p, { lat: lat, lng: lng })).then(function () { draw(); UI.toast('บันทึกพิกัดแล้ว', 'ok'); });
    });
  }

  function locate() {
    var b = document.getElementById('m-locate');
    UI.busy(b, true);
    U.getPosition().then(function (p) {
      UI.busy(b, false);
      if (me) me.forEach(function (l) { map.removeLayer(l); });
      me = [L.circle([p.lat, p.lng], { radius: p.accuracy, color: '#257de0', weight: 1, fillOpacity: 0.12 }).addTo(map),
        L.circleMarker([p.lat, p.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#257de0', fillOpacity: 1 }).bindPopup('ตำแหน่งของคุณ ±' + p.accuracy + ' ม.<br>' + p.lat.toFixed(6) + ', ' + p.lng.toFixed(6)).addTo(map)];
      map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15));
    }).catch(function (e) { UI.busy(b, false); UI.toast(e.message, 'error'); });
  }

  function destroy() { if (map) { map.remove(); map = null; } me = null; pickFor = null; }
  Views.map = { render: render, destroy: destroy };
})();
