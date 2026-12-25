/* ESRD — ฟังก์ชันดึงข้อมูลจากที่เก็บในเครื่อง (ทำงานได้แม้ออฟไลน์) */
var Views = window.Views || {};
var Data = (function () {
  'use strict';
  function scope(pid) { return pid === undefined ? (Local.meta.currentProject || '') : pid; }
  function inScope(o, pid) { pid = scope(pid); return !pid || o.project_id === pid; }

  function projects() { return Local.list('project'); }
  function plots(pid) { return U.sortBy(Local.list('plot', function (p) { return inScope(p, pid); }), function (p) { return p.code; }); }
  function forms(pid, includeInactive) {
    return U.sortBy(Local.list('form', function (f) { return inScope(f, pid) && (includeInactive || f.active !== false); }), function (f) { return f.name; });
  }
  function records(pid, pred) {
    return Local.list('record', function (r) { return inScope(r, pid) && (!pred || pred(r)); });
  }
  function form(id) { return Local.get('form', id); }
  function plot(id) { return Local.get('plot', id); }
  function project(id) { return Local.get('project', id); }
  function userName(id) {
    if (!id) return '-';
    var me = Auth.user();
    if (me && me.id === id) return me.name;
    var u = (Local.meta.users || {})[id];
    return u ? u.name : 'ผู้ใช้ ' + String(id).slice(0, 6);
  }
  function members(pid) { return (Local.meta.members || []).filter(function (m) { return m.project_id === pid; }); }

  /** สถานะการเก็บข้อมูลของแปลง: บันทึกครบทุกแบบฟอร์มที่ใช้งานในโครงการหรือไม่ */
  function coverage(p) {
    var fs = forms(p.project_id);
    var recs = records(p.project_id, function (r) { return r.plot_id === p.id; });
    var done = {};
    recs.forEach(function (r) { done[r.form_id] = true; });
    var n = fs.filter(function (f) { return done[f.id]; }).length;
    var last = recs.reduce(function (m, r) { return r.recorded_at > m ? r.recorded_at : m; }, '');
    var status = !recs.length ? 'none' : n >= fs.length && fs.length ? 'complete' : 'partial';
    return { status: status, done: n, total: fs.length, count: recs.length, last: last,
      label: status === 'none' ? 'ยังไม่สำรวจ' : status === 'complete' ? 'เก็บข้อมูลครบ' : 'กำลังเก็บ (' + n + '/' + fs.length + ' แบบฟอร์ม)' };
  }

  /** ตำแหน่งของบันทึก: พิกัดที่บันทึก → ช่อง GPS → พิกัดแปลง */
  function point(r) {
    if (r.lat !== null && r.lat !== undefined && r.lat !== '' && r.lng !== null && r.lng !== '') return { lat: +r.lat, lng: +r.lng, src: 'record' };
    var f = form(r.form_id);
    if (f) {
      var g = (f.schema.fields || []).filter(function (x) { return x.type === 'gps'; })[0];
      var v = g && r.data && r.data[g.key];
      if (v && v.lat !== null && v.lat !== undefined && v.lat !== '') return { lat: +v.lat, lng: +v.lng, src: 'gps' };
    }
    var p = plot(r.plot_id);
    if (p && p.lat !== null && p.lat !== '' && p.lat !== undefined) return { lat: +p.lat, lng: +p.lng, src: 'plot' };
    return null;
  }

  function hasCoords(p) { return p && p.lat !== null && p.lat !== '' && p.lat !== undefined && p.lng !== null && p.lng !== '' && p.lng !== undefined; }

  return { projects: projects, plots: plots, forms: forms, records: records, form: form, plot: plot, project: project, userName: userName,
    members: members, coverage: coverage, point: point, hasCoords: hasCoords, scope: scope };
})();
