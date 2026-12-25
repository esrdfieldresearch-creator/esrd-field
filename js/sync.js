/**
 * ESRD — บันทึกในเครื่องก่อน (local-first) แล้วซิงค์กับเซิร์ฟเวอร์
 *
 * ทุกรายการมี UUID ที่สร้างในเครื่อง + op_id ต่อการแก้ไขแต่ละครั้ง
 *  - ส่งซ้ำด้วย op_id เดิม → เซิร์ฟเวอร์ตอบ duplicate ไม่สร้างแถวซ้ำ
 *  - ส่ง base_version (เวอร์ชันที่แก้ต่อจาก) → ถ้าเซิร์ฟเวอร์มีเวอร์ชันใหม่กว่าจากเครื่องอื่น → conflict ให้ผู้ใช้เลือก
 *  - รายการจะถูกทำเครื่องหมาย "ซิงค์แล้ว" เฉพาะเมื่อเซิร์ฟเวอร์ตอบ applied/duplicate พร้อมข้อมูลที่บันทึกจริงเท่านั้น
 *  - ซิงค์ล้มเหลว ข้อมูลในเครื่องไม่ถูกลบ
 */
var Repo = (function () {
  'use strict';
  var SERVER_FIELDS = { version: 1, created_by: 1, created_at: 1, updated_by: 1, updated_at: 1, last_op_id: 1, deleted: 1 };

  function save(type, obj) {
    var now = new Date().toISOString();
    var cur = Local.get(type, obj.id);
    var o = Object.assign({}, cur || {}, obj);
    if (!cur) {
      o.version = 0; o._base = 0; o._ops = []; o.created_at = now; o.created_by = Local.meta.user.id; o.deleted = false;
    }
    o._dirty = true;
    o._op = U.uuid();
    o._rev = ((cur && cur._rev) || 0) + 1;
    o._state = cur && cur._state === 'conflict' ? 'conflict' : 'pending';
    o._error = '';
    o._action = 'upsert';
    o._saved_at = now;
    o.updated_at = now;
    o.updated_by = Local.meta.user.id;
    return Local.put(type, o).then(function () { Sync.soon(); Sync.emit(); return o; });
  }

  function del(type, id) {
    var cur = Local.get(type, id);
    if (!cur) return Promise.resolve();
    var neverSent = !cur.version && !(cur._ops || []).length;
    if (neverSent) {
      var p = Local.remove(type, id);
      if (type === 'record') p = p.then(function () { return removeRecordFiles(id); });
      return p.then(function () { Sync.emit(); });
    }
    var o = Object.assign({}, cur, { _dirty: true, _op: U.uuid(), _rev: (cur._rev || 0) + 1, _state: 'pending', _error: '', _action: 'delete', _saved_at: new Date().toISOString() });
    return Local.put(type, o).then(function () { Sync.soon(); Sync.emit(); });
  }

  function removeRecordFiles(recordId) {
    var ids = Object.keys(Local.files).filter(function (k) { return Local.files[k].record_id === recordId; });
    return Promise.all(ids.map(Local.removeFile));
  }

  /** ข้อมูลที่ส่งให้เซิร์ฟเวอร์ (ตัดฟิลด์ภายในและฟิลด์ที่เซิร์ฟเวอร์จัดการเอง) */
  function payload(type, o) {
    var d = {};
    Object.keys(o).forEach(function (k) { if (k.charAt(0) !== '_' && !SERVER_FIELDS[k] && k !== 'records_table') d[k] = o[k]; });
    if (type === 'template') d.project_id = '';
    delete d.id;
    return d;
  }

  /** แปลงข้อมูลจากเซิร์ฟเวอร์เป็นรายการในเครื่องที่ "ซิงค์แล้ว" */
  function fromServer(item) {
    var o = Object.assign({}, item);
    o._dirty = false; o._base = item.version; o._ops = []; o._state = 'synced'; o._rev = 0; o._synced_at = new Date().toISOString();
    return o;
  }

  return { save: save, del: del, payload: payload, fromServer: fromServer, removeRecordFiles: removeRecordFiles };
})();

var Sync = (function () {
  'use strict';
  var ORDER = ['project', 'template', 'form', 'plot', 'record'];
  var BATCH = 25;
  var S = { running: false, progress: '', listeners: [] };
  var soonTimer = null, intervalTimer = null;

  function emit() { S.listeners.forEach(function (fn) { try { fn(S); } catch (e) { console.error(e); } }); }
  function on(fn) { S.listeners.push(fn); }

  function dirtyItems(includeErrors) {
    var out = [];
    ORDER.forEach(function (t) {
      Local.all(t).forEach(function (o) {
        if (!o._dirty) return;
        if (o._state === 'conflict') return;
        if (o._state === 'error' && !includeErrors) return;
        out.push({ type: t, o: o });
      });
    });
    return out;
  }
  function counts() {
    var c = { pending: 0, conflict: 0, error: 0, files: 0 };
    ORDER.forEach(function (t) {
      Local.all(t).forEach(function (o) {
        if (!o._dirty) return;
        if (o._state === 'conflict') c.conflict++; else if (o._state === 'error') c.error++; else c.pending++;
      });
    });
    Object.keys(Local.files || {}).forEach(function (k) { if (!Local.files[k].uploaded && !Local.files[k].error) c.files++; });
    return c;
  }

  function recordReady(rec) {
    // ส่งบันทึกหลังจากอัปโหลดรูปของบันทึกนั้นครบแล้วเท่านั้น
    return !Object.keys(Local.files).some(function (k) { var f = Local.files[k]; return f.record_id === rec.id && !f.uploaded; });
  }

  function soon() {
    if (!Local.meta || !Local.meta.settings || Local.meta.settings.autoSync === false) return;
    clearTimeout(soonTimer);
    soonTimer = setTimeout(function () { if (API.online()) run({ silent: true }); }, 1500);
  }

  function startAuto() {
    stopAuto();
    var mins = (window.ESRD_CONFIG && ESRD_CONFIG.AUTO_SYNC_MINUTES) || 5;
    intervalTimer = setInterval(function () {
      if (document.visibilityState === 'visible' && API.online() && Local.isOpen() && Local.meta.settings.autoSync !== false) run({ silent: true });
    }, mins * 60000);
  }
  function stopAuto() { clearInterval(intervalTimer); clearTimeout(soonTimer); }

  function run(opts) {
    opts = opts || {};
    if (S.running) return Promise.resolve({ busy: true });
    if (!Local.isOpen()) return Promise.resolve({ closed: true });
    if (!API.online()) { emit(); return Promise.resolve({ offline: true }); }
    if (Local.meta.needsReauth) { emit(); if (!opts.silent) Auth.promptReauth(); return Promise.resolve({ needsReauth: true }); }
    S.running = true; S.progress = 'กำลังเชื่อมต่อ…'; emit();
    var summary = { uploaded: 0, pushed: 0, conflicts: 0, rejected: 0, pulled: 0 };
    return uploadFiles(summary)
      .then(function () { return pushAll(summary, opts.retryErrors); })
      .then(function () { return pullAll(summary); })
      .then(function () {
        Local.meta.lastSync = new Date().toISOString();
        Local.meta.lastSyncError = '';
        return Local.saveMeta();
      })
      .then(function () {
        if (!opts.silent) {
          var c = counts();
          var msg = 'ซิงค์สำเร็จ' + (summary.pushed ? ' ส่งขึ้น ' + summary.pushed + ' รายการ' : '') + (summary.pulled ? ' รับ ' + summary.pulled + ' รายการ' : '');
          if (summary.conflicts || c.conflict) msg += ' • มีความขัดแย้ง ' + (c.conflict || summary.conflicts) + ' รายการ ต้องตรวจสอบ';
          if (summary.rejected) msg += ' • ถูกปฏิเสธ ' + summary.rejected + ' รายการ';
          UI.toast(msg, summary.conflicts || summary.rejected ? 'warn' : 'ok');
        } else if (summary.conflicts) {
          UI.toast('พบความขัดแย้งของข้อมูล ' + summary.conflicts + ' รายการ กรุณาตรวจสอบที่หน้าประวัติการบันทึก', 'warn');
        }
        return summary;
      })
      .catch(function (e) {
        Local.meta.lastSyncError = e.message || String(e);
        if (API.isAuthError(e)) { Local.meta.needsReauth = true; if (!opts.silent) Auth.promptReauth(); }
        if (e.code === 'MUST_CHANGE_PASSWORD') Auth.forceChangePassword();
        return Local.saveMeta().then(function () {
          if (!opts.silent || !e.network) UI.toast((e.network ? 'ซิงค์ไม่สำเร็จ: ' : 'ซิงค์ไม่สำเร็จ: ') + e.message + ' (ข้อมูลยังอยู่ในเครื่องครบ)', 'error');
          summary.error = e; return summary;
        });
      })
      .then(function (r) { S.running = false; S.progress = ''; emit(); if (window.App && App.refresh) App.refresh(true); return r; });
  }

  function uploadFiles(summary) {
    var ids = Object.keys(Local.files).filter(function (k) {
      var f = Local.files[k];
      if (f.uploaded || f.error) return false;
      var rec = Local.get('record', f.record_id);
      return rec && rec._action !== 'delete';
    });
    var chain = Promise.resolve();
    ids.forEach(function (id, i) {
      chain = chain.then(function () {
        S.progress = 'อัปโหลดรูป ' + (i + 1) + '/' + ids.length; emit();
        var info = Local.files[id];
        return Local.getFile(id).then(function (f) {
          if (!f) return Local.markFile(id, { error: 'ไม่พบไฟล์ในเครื่อง' });
          return U.blobToB64(f.blob).then(function (b64) {
            return API.call('files.upload', { id: id, project_id: info.project_id, record_id: info.record_id, mime: f.blob.type || 'image/jpeg', name: info.name || (id + '.jpg'), data: b64 });
          }).then(function (r) {
            if (!r || r.id !== id) throw API.ApiError('BAD_RESPONSE', 'เซิร์ฟเวอร์ไม่ยืนยันการบันทึกรูป');
            summary.uploaded++;
            return Local.markFile(id, { uploaded: true, drive_id: r.drive_id, error: '' });
          }, function (e) {
            if (e.network || API.isAuthError(e) || e.code === 'MUST_CHANGE_PASSWORD') throw e;
            return Local.markFile(id, { error: e.message });
          });
        });
      });
    });
    return chain;
  }

  function pushAll(summary, retryErrors) {
    var items = dirtyItems(retryErrors).filter(function (x) { return x.type !== 'record' || x.o._action === 'delete' || recordReady(x.o); });
    if (!items.length) return Promise.resolve();
    var batches = [];
    for (var i = 0; i < items.length; i += BATCH) batches.push(items.slice(i, i + BATCH));
    var chain = Promise.resolve();
    batches.forEach(function (batch, bi) {
      chain = chain.then(function () {
        S.progress = 'ส่งข้อมูล ' + Math.min(items.length, (bi + 1) * BATCH) + '/' + items.length; emit();
        var sentRev = {}, byOp = {};
        var marks = {};
        var ops = batch.map(function (x) {
          var o = x.o;
          var ops = (o._ops || []).slice();
          if (ops.indexOf(o._op) < 0) ops.push(o._op);
          sentRev[x.type + ':' + o.id] = o._rev;
          byOp[o._op] = x;
          var updated = Object.assign({}, o, { _ops: ops });
          (marks[x.type] = marks[x.type] || []).push(updated);
          return { op_id: o._op, entity: x.type === 'template' ? 'form' : x.type, id: o.id, action: o._action === 'delete' ? 'delete' : 'upsert',
            base_version: o._base || 0, prior_op_ids: ops.filter(function (p) { return p !== o._op; }), data: Repo.payload(x.type, o) };
        });
        // จำ op ที่ส่งไปก่อน (เผื่อแอปถูกปิดระหว่างรอคำตอบ จะไม่นับเป็นความขัดแย้งในครั้งถัดไป)
        return Promise.all(Object.keys(marks).map(function (t) { return Local.putMany(t, marks[t]); }))
          .then(function () { return API.call('sync.push', { ops: ops }); })
          .then(function (res) {
            if (!res || !Array.isArray(res.results)) throw API.ApiError('BAD_RESPONSE', 'เซิร์ฟเวอร์ไม่ส่งผลการบันทึกกลับมา');
            var updates = {}, removals = {};
            res.results.forEach(function (r) {
              var x = byOp[r.op_id];
              if (!x) return;
              var cur = Local.get(x.type, x.o.id);
              if (!cur) return;
              var key = x.type + ':' + cur.id;
              if (r.status === 'applied' || r.status === 'duplicate') {
                summary.pushed++;
                if (!r.item || r.item.deleted) {
                  if (cur._rev === sentRev[key]) { (removals[x.type] = removals[x.type] || []).push(cur.id); return; }
                }
                if (!r.item) return;
                if (r.item.id !== cur.id) return;
                if (cur._rev === sentRev[key]) {
                  (updates[x.type] = updates[x.type] || []).push(Object.assign(Repo.fromServer(r.item), { _saved_at: cur._saved_at }));
                } else {
                  // ผู้ใช้แก้ไขเพิ่มระหว่างส่ง: ฐานใหม่คือเวอร์ชันที่เซิร์ฟเวอร์เพิ่งยืนยัน
                  (updates[x.type] = updates[x.type] || []).push(Object.assign({}, cur, { version: r.item.version, _base: r.item.version, _ops: [], last_op_id: r.item.last_op_id }));
                }
              } else if (r.status === 'conflict') {
                summary.conflicts++;
                (updates[x.type] = updates[x.type] || []).push(Object.assign({}, cur, { _state: 'conflict', _server: r.item }));
              } else {
                summary.rejected++;
                (updates[x.type] = updates[x.type] || []).push(Object.assign({}, cur, { _state: 'error', _error: (r.error && r.error.message) || 'เซิร์ฟเวอร์ปฏิเสธ' }));
              }
            });
            var ps = [];
            Object.keys(updates).forEach(function (t) { ps.push(Local.putMany(t, updates[t])); });
            Object.keys(removals).forEach(function (t) { ps.push(Local.removeMany(t, removals[t])); if (t === 'record') removals[t].forEach(function (id) { ps.push(Repo.removeRecordFiles(id)); }); });
            return Promise.all(ps);
          });
      });
    });
    return chain;
  }

  function mergeList(type, items, summary) {
    var puts = [], dels = [];
    (items || []).forEach(function (srv) {
      var loc = Local.get(type, srv.id);
      if (!loc) { if (!srv.deleted) { puts.push(Repo.fromServer(srv)); summary.pulled++; } return; }
      if (!loc._dirty) {
        if ((srv.version || 0) >= (loc.version || 0)) {
          if (srv.deleted) dels.push(srv.id); else puts.push(Object.assign(Repo.fromServer(srv), loc._saved_at && srv.version === loc.version ? { _saved_at: loc._saved_at, _synced_at: loc._synced_at } : {}));
          if ((srv.version || 0) > (loc.version || 0)) summary.pulled++;
        }
        return;
      }
      var mine = (loc._ops || []).indexOf(srv.last_op_id) >= 0 || srv.last_op_id === loc._op;
      if ((srv.version || 0) > (loc._base || 0) && !mine && loc._state !== 'conflict') {
        puts.push(Object.assign({}, loc, { _state: 'conflict', _server: srv }));
        summary.conflicts++;
      } else if (mine && (srv.version || 0) > (loc._base || 0)) {
        puts.push(Object.assign({}, loc, { _base: srv.version, version: srv.version, _ops: [] }));
      }
    });
    return Promise.all([Local.putMany(type, puts), Local.removeMany(type, dels)]);
  }

  function pullAll(summary) {
    var loops = 0;
    function once() {
      loops++;
      S.progress = 'รับข้อมูลล่าสุด…'; emit();
      return API.call('sync.pull', { cursors: Local.meta.cursors || {} }).then(function (d) {
        var accessible = {};
        d.projects.forEach(function (p) { accessible[p.id] = true; });
        var ps = [];
        // ล้างข้อมูลของโครงการที่ไม่มีสิทธิ์แล้ว (เฉพาะรายการที่ซิงค์แล้ว ข้อมูลที่ยังไม่ซิงค์จะถูกเก็บไว้และแจ้งเตือน)
        Local.all('project').forEach(function (p) {
          if (accessible[p.id] || (p._dirty && !p.version)) return;
          ['plot', 'form', 'record'].forEach(function (t) {
            var clean = [], orphan = [];
            Local.all(t).forEach(function (o) {
              if (o.project_id !== p.id) return;
              if (o._dirty) orphan.push(Object.assign({}, o, { _state: 'error', _error: 'ไม่มีสิทธิ์ในโครงการนี้แล้ว หรือโครงการถูกลบ' }));
              else clean.push(o.id);
            });
            ps.push(Local.removeMany(t, clean), Local.putMany(t, orphan));
          });
          if (!p._dirty) ps.push(Local.remove('project', p.id));
          delete (Local.meta.cursors || {})[p.id];
        });
        return Promise.all(ps).then(function () {
          return mergeList('project', d.projects, summary);
        }).then(function () {
          var roles = Object.assign({}, d.roles);
          Local.all('project').forEach(function (p) { if (p._dirty && !p.version && !roles[p.id]) roles[p.id] = 'owner'; });
          Local.meta.roles = roles;
          Local.meta.members = d.members;
          var users = Local.meta.users || {};
          d.users.forEach(function (u) { users[u.id] = u; });
          Local.meta.users = users;
          if (d.me) Local.meta.user = Object.assign({}, Local.meta.user, d.me);
          // แม่แบบ: ส่งมาครบทุกครั้ง
          var tplIds = {};
          d.templates.forEach(function (t) { tplIds[t.id] = 1; });
          var goneTpl = Local.all('template').filter(function (t) { return !tplIds[t.id] && !t._dirty; }).map(function (t) { return t.id; });
          return Promise.all([mergeList('template', d.templates, summary), Local.removeMany('template', goneTpl)]);
        }).then(function () {
          var more = false, chain = Promise.resolve();
          Object.keys(d.changes).forEach(function (pid) {
            var c = d.changes[pid];
            chain = chain.then(function () { return mergeList('plot', c.plots, summary); })
              .then(function () { return mergeList('form', c.forms, summary); })
              .then(function () { return mergeList('record', c.records, summary); })
              .then(function () { Local.meta.cursors[pid] = c.cursor; if (c.more) more = true; });
          });
          return chain.then(function () {
            Local.meta.lastPull = new Date().toISOString();
            return Local.saveMeta();
          }).then(function () { if (more && loops < 30) return once(); });
        });
      });
    }
    if (!Local.meta.cursors) Local.meta.cursors = {};
    return once();
  }

  /** แก้ความขัดแย้ง: keep = 'local' (เขียนทับด้วยข้อมูลเครื่องนี้) หรือ 'server' (ใช้ของเซิร์ฟเวอร์) */
  function resolve(type, id, keep) {
    var cur = Local.get(type, id);
    if (!cur || !cur._server) return Promise.resolve();
    var srv = cur._server;
    var p;
    if (keep === 'server') {
      p = srv.deleted ? Local.remove(type, id) : Local.put(type, Repo.fromServer(srv));
    } else {
      var o = Object.assign({}, cur, { _base: srv.version, version: srv.version, _state: 'pending', _server: null, _ops: [], _op: U.uuid(), _rev: (cur._rev || 0) + 1, _dirty: true });
      if (srv.deleted && o._action !== 'delete') o._action = 'upsert';
      p = Local.put(type, o);
    }
    return p.then(function () { emit(); soon(); });
  }

  function retry(type, id) {
    var cur = Local.get(type, id);
    if (!cur) return Promise.resolve();
    return Local.put(type, Object.assign({}, cur, { _state: 'pending', _error: '', _op: U.uuid(), _rev: (cur._rev || 0) + 1 })).then(function () { emit(); return run({}); });
  }

  /** ยกเลิกการแก้ไขที่ยังไม่ซิงค์ (คืนค่าตามเซิร์ฟเวอร์) */
  function discard(type, id) {
    var cur = Local.get(type, id);
    if (!cur) return Promise.resolve();
    var p = cur._server ? Local.put(type, Repo.fromServer(cur._server)) : (!cur.version ? Local.remove(type, id) : Local.put(type, Object.assign({}, cur, { _dirty: false, _state: 'synced', _action: 'upsert', _error: '' })));
    return p.then(function () { emit(); if (!cur._server && cur.version) { Local.meta.cursors[cur.project_id] = 0; return run({ silent: true }); } });
  }

  window.addEventListener('online', function () { emit(); soon(); });
  window.addEventListener('offline', emit);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && Local.isOpen()) soon(); });

  return { run: run, soon: soon, on: on, emit: emit, counts: counts, startAuto: startAuto, stopAuto: stopAuto, resolve: resolve, retry: retry, discard: discard, state: S };
})();
