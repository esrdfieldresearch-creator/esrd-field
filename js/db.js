/**
 * ESRD — ที่เก็บข้อมูลในเครื่อง (IndexedDB) แบบเข้ารหัส AES-GCM 256 บิต
 *
 * โครงสร้างกุญแจ:
 *   dataKey (สุ่ม)  ── ใช้เข้ารหัสข้อมูลทั้งหมดของผู้ใช้ในเครื่อง
 *     ├─ ห่อด้วยกุญแจจากรหัสผ่าน (PBKDF2 150,000 รอบ) → ปลดล็อกแบบออฟไลน์ได้
 *     └─ ห่อด้วยกุญแจจาก device_secret ที่เซิร์ฟเวอร์ให้หลังล็อกอินสำเร็จ → กู้ข้อมูลได้แม้ถูกรีเซ็ตรหัสผ่าน
 *   เมื่อ "จดจำการเข้าสู่ระบบ" จะเก็บสำเนา dataKey แบบดึงออกไม่ได้ (non-extractable) ไว้ในเครื่อง
 *   เมื่อออกจากระบบ สำเนานี้ถูกลบ ข้อมูลยังอยู่แต่ถูกล็อก ต้องใช้รหัสผ่านของเจ้าของจึงเปิดได้
 */
var IDB = (function () {
  'use strict';
  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function open(name, version, upgrade) {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(name, version);
      r.onupgradeneeded = function (e) { upgrade(r.result, e.oldVersion); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error || new Error('เปิดฐานข้อมูลในเครื่องไม่ได้')); };
      r.onblocked = function () { rej(new Error('ฐานข้อมูลถูกใช้งานในแท็บอื่น กรุณาปิดแท็บอื่นของแอปนี้')); };
    });
  }
  function tx(db, stores, mode, fn) {
    return new Promise(function (res, rej) {
      var t = db.transaction(stores, mode), out;
      t.oncomplete = function () { res(out); };
      t.onerror = function () { rej(t.error); };
      t.onabort = function () { rej(t.error || new Error('การบันทึกในเครื่องถูกยกเลิก (พื้นที่เต็มหรือไม่ได้รับอนุญาต)')); };
      out = fn(t);
    });
  }
  function get(db, store, key) { return tx(db, [store], 'readonly', function (t) { return t.objectStore(store).get(key); }).then(function (r) { return r.result; }); }
  function getAll(db, store) {
    return new Promise(function (res, rej) {
      var r = db.transaction([store], 'readonly').objectStore(store).getAll();
      r.onsuccess = function () { res(r.result || []); }; r.onerror = function () { rej(r.error); };
    });
  }
  function put(db, store, val) { return tx(db, [store], 'readwrite', function (t) { t.objectStore(store).put(val); }); }
  function putMany(db, store, vals) { return tx(db, [store], 'readwrite', function (t) { var s = t.objectStore(store); vals.forEach(function (v) { s.put(v); }); }); }
  function del(db, store, key) { return tx(db, [store], 'readwrite', function (t) { t.objectStore(store).delete(key); }); }
  function delMany(db, store, keys) { return tx(db, [store], 'readwrite', function (t) { var s = t.objectStore(store); keys.forEach(function (k) { s.delete(k); }); }); }
  function drop(name) { return new Promise(function (res) { var r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = function () { res(); }; }); }
  return { req: req, open: open, tx: tx, get: get, getAll: getAll, put: put, putMany: putMany, del: del, delMany: delMany, drop: drop };
})();

var Sec = (function () {
  'use strict';
  var ITER = 150000;
  var te = new TextEncoder(), td = new TextDecoder();
  function rand(n) { var b = new Uint8Array(n); crypto.getRandomValues(b); return b; }
  function available() { return !!(window.crypto && crypto.subtle); }
  function deriveKek(secret, saltB64, iter) {
    return crypto.subtle.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: U.b64ToBuf(saltB64), iterations: iter || ITER, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
    });
  }
  function newDataKey() { return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); }
  function wrap(dataKey, kek) {
    var iv = rand(12);
    return crypto.subtle.wrapKey('raw', dataKey, kek, { name: 'AES-GCM', iv: iv }).then(function (w) { return { iv: U.bufToB64(iv), w: U.bufToB64(w) }; });
  }
  function unwrap(wrapped, kek) {
    return crypto.subtle.unwrapKey('raw', U.b64ToBuf(wrapped.w), kek, { name: 'AES-GCM', iv: U.b64ToBuf(wrapped.iv) },
      { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  }
  function sessionCopy(dataKey) {
    return crypto.subtle.exportKey('raw', dataKey).then(function (raw) {
      return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    });
  }
  function encryptBuf(key, buf) {
    var iv = rand(12);
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, buf).then(function (ct) { return { iv: iv, ct: ct }; });
  }
  function decryptBuf(key, e) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: e.iv }, key, e.ct); }
  function encrypt(key, obj) { return encryptBuf(key, te.encode(JSON.stringify(obj))); }
  function decrypt(key, e) { return decryptBuf(key, e).then(function (b) { return JSON.parse(td.decode(b)); }); }
  return { ITER: ITER, rand: rand, available: available, deriveKek: deriveKek, newDataKey: newDataKey, wrap: wrap, unwrap: unwrap,
    sessionCopy: sessionCopy, encrypt: encrypt, decrypt: decrypt, encryptBuf: encryptBuf, decryptBuf: decryptBuf };
})();

/** บัญชีที่เคยเข้าสู่ระบบบนเครื่องนี้ + session ปัจจุบัน */
var Vault = (function () {
  'use strict';
  var dbp = null;
  function db() {
    if (!dbp) dbp = IDB.open('esrd-vault', 1, function (d) {
      d.createObjectStore('accounts', { keyPath: 'code' });
      d.createObjectStore('session', { keyPath: 'k' });
    });
    return dbp;
  }
  function norm(code) { return String(code || '').trim().toLowerCase(); }

  function findAccount(code) { return db().then(function (d) { return IDB.get(d, 'accounts', norm(code)); }); }
  function listAccounts() { return db().then(function (d) { return IDB.getAll(d, 'accounts'); }); }
  function saveAccount(acc) { return db().then(function (d) { return IDB.put(d, 'accounts', acc); }); }
  function removeAccount(code) { return db().then(function (d) { return IDB.del(d, 'accounts', norm(code)); }); }

  /** หลังล็อกอินออนไลน์สำเร็จ: เปิด dataKey เดิม (ถ้ามี) หรือสร้างใหม่ แล้วห่อด้วยรหัสผ่านปัจจุบัน */
  function onlineUnlock(code, password, user, deviceSecret, opts) {
    opts = opts || {};
    return findAccount(code).then(function (acc) {
      var tryOpen = Promise.resolve(null);
      if (acc && acc.uid === user.id) {
        tryOpen = Sec.deriveKek(password, acc.salt).then(function (k) { return Sec.unwrap(acc.wp, k); })
          .catch(function () {
            return Sec.deriveKek(deviceSecret, acc.ssalt, 1000).then(function (k) { return Sec.unwrap(acc.ws, k); });
          }).catch(function () { return null; });
      }
      return tryOpen.then(function (dataKey) {
        var fresh = !dataKey;
        if (fresh && opts.noCreate) throw new Error('เปิดกุญแจข้อมูลในเครื่องไม่ได้');
        var p = dataKey ? Promise.resolve(dataKey) : Sec.newDataKey();
        return p.then(function (dk) {
          return rewrap(code, password, user, deviceSecret, dk).then(function (nacc) {
            return { dataKey: dk, account: nacc, fresh: fresh, lostOld: !!acc && acc.uid === user.id && fresh };
          });
        });
      });
    });
  }

  /** ห่อ dataKey ใหม่ด้วยรหัสผ่านปัจจุบัน (ใช้หลังเปลี่ยนรหัสผ่าน) */
  function rewrap(code, password, user, deviceSecret, dk) {
    var salt = U.bufToB64(Sec.rand(16)), ssalt = U.bufToB64(Sec.rand(16));
    return Promise.all([Sec.deriveKek(password, salt), Sec.deriveKek(deviceSecret, ssalt, 1000)]).then(function (keks) {
      return Promise.all([Sec.wrap(dk, keks[0]), Sec.wrap(dk, keks[1])]);
    }).then(function (w) {
      var nacc = { code: norm(code), emp_code: user.emp_code, uid: user.id, name: user.name, role: user.role,
        salt: salt, wp: w[0], ssalt: ssalt, ws: w[1], failed: 0, locked_until: 0, last_login: Date.now() };
      return saveAccount(nacc).then(function () { return nacc; });
    });
  }

  /** ปลดล็อกแบบออฟไลน์ด้วยรหัสผ่านที่เคยใช้บนเครื่องนี้ */
  function offlineUnlock(code, password) {
    return findAccount(code).then(function (acc) {
      if (!acc) throw new Error('เครื่องนี้ยังไม่เคยเข้าสู่ระบบด้วยรหัสพนักงานนี้ ต้องเชื่อมต่ออินเทอร์เน็ตในการเข้าสู่ระบบครั้งแรก');
      if (acc.locked_until && acc.locked_until > Date.now()) {
        throw new Error('ใส่รหัสผิดหลายครั้ง กรุณารอ ' + Math.ceil((acc.locked_until - Date.now()) / 60000) + ' นาที');
      }
      return Sec.deriveKek(password, acc.salt).then(function (k) { return Sec.unwrap(acc.wp, k); }).then(function (dk) {
        acc.failed = 0; acc.locked_until = 0;
        return saveAccount(acc).then(function () { return { dataKey: dk, account: acc }; });
      }, function () {
        acc.failed = (acc.failed || 0) + 1;
        if (acc.failed >= 5) { acc.failed = 0; acc.locked_until = Date.now() + 5 * 60000; }
        return saveAccount(acc).then(function () { throw new Error('รหัสผ่านไม่ถูกต้อง (ตรวจสอบแบบออฟไลน์กับรหัสที่ใช้ล่าสุดบนเครื่องนี้)'); });
      });
    });
  }

  /** ปลดกุญแจแบบ extractable ด้วยรหัสผ่าน (ใช้ตอนเปลี่ยนรหัสผ่านเพื่อห่อใหม่) */
  function unwrapWithPassword(code, password) {
    return findAccount(code).then(function (acc) {
      if (!acc) throw new Error('ไม่พบบัญชีในเครื่อง');
      return Sec.deriveKek(password, acc.salt).then(function (k) { return Sec.unwrap(acc.wp, k); });
    });
  }

  function saveSession(uid, code, dataKey) {
    return Sec.sessionCopy(dataKey).then(function (k) {
      return db().then(function (d) { return IDB.put(d, 'session', { k: 'current', uid: uid, code: norm(code), key: k, at: Date.now() }); });
    }).catch(function (e) { console.warn('เบราว์เซอร์นี้จดจำการเข้าสู่ระบบไม่ได้', e); return false; });
  }
  function loadSession() { return db().then(function (d) { return IDB.get(d, 'session', 'current'); }).catch(function () { return null; }); }
  function clearSession() { return db().then(function (d) { return IDB.del(d, 'session', 'current'); }); }

  return { findAccount: findAccount, listAccounts: listAccounts, saveAccount: saveAccount, removeAccount: removeAccount,
    onlineUnlock: onlineUnlock, offlineUnlock: offlineUnlock, rewrap: rewrap, unwrapWithPassword: unwrapWithPassword, saveSession: saveSession, loadSession: loadSession, clearSession: clearSession };
})();

/** ข้อมูลของผู้ใช้ที่เข้าสู่ระบบอยู่ — เก็บในหน่วยความจำ + IndexedDB (เข้ารหัส) */
var Local = (function () {
  'use strict';
  var TYPES = ['project', 'plot', 'form', 'record', 'template'];
  var L = { uid: null, key: null, db: null, mem: {}, meta: {}, files: {} };

  function emptyMem() { var m = {}; TYPES.forEach(function (t) { m[t] = {}; }); return m; }
  function defaultMeta() {
    return { cursors: {}, roles: {}, members: [], users: {}, token: '', user: null, currentProject: '', lastSync: '', lastPull: '',
      lastSyncError: '', settings: { autoSync: true }, deviceId: U.uuid(), needsReauth: false };
  }

  L.open = function (uid, key) {
    L.close();
    L.mem = emptyMem(); L.files = {};
    return IDB.open('esrd-data-' + uid, 1, function (d) {
      var s = d.createObjectStore('items', { keyPath: 'k' }); s.createIndex('t', 't');
      d.createObjectStore('files', { keyPath: 'id' });
      d.createObjectStore('meta', { keyPath: 'k' });
    }).then(function (db) {
      L.db = db; L.uid = uid; L.key = key;
      return Promise.all([IDB.getAll(db, 'items'), IDB.get(db, 'meta', 'meta'), IDB.getAll(db, 'files')]);
    }).then(function (r) {
      var items = r[0], metaRow = r[1], files = r[2];
      return Promise.all(items.map(function (it) {
        return Sec.decrypt(key, it.e).then(function (o) { if (L.mem[it.t]) L.mem[it.t][o.id] = o; });
      })).then(function () {
        return Promise.all(files.map(function (f) { return Sec.decrypt(key, f.i).then(function (info) { L.files[f.id] = info; }); }));
      }).then(function () {
        return metaRow ? Sec.decrypt(key, metaRow.e) : null;
      });
    }).then(function (meta) {
      L.meta = Object.assign(defaultMeta(), meta || {});
      if (!meta) return L.saveMeta();
    }).catch(function (e) {
      L.close();
      if (e && e.name === 'OperationError') throw new Error('ถอดรหัสข้อมูลในเครื่องไม่ได้ (กุญแจไม่ตรง)');
      throw e;
    });
  };
  L.close = function () { if (L.db) try { L.db.close(); } catch (e) {} L.db = null; L.key = null; L.uid = null; L.mem = emptyMem(); L.meta = {}; L.files = {}; };
  L.isOpen = function () { return !!L.db; };

  L.get = function (t, id) { return L.mem[t] && L.mem[t][id] || null; };
  L.all = function (t) { var o = L.mem[t] || {}; return Object.keys(o).map(function (k) { return o[k]; }); };
  L.alive = function (o) { return o && !o.deleted && o._action !== 'delete'; };
  L.list = function (t, pred) { return L.all(t).filter(function (o) { return L.alive(o) && (!pred || pred(o)); }); };

  L.put = function (t, obj) { return L.putMany(t, [obj]); };
  L.putMany = function (t, arr) {
    if (!arr.length) return Promise.resolve();
    arr.forEach(function (o) { L.mem[t][o.id] = o; });
    var key = L.key, db = L.db;
    return Promise.all(arr.map(function (o) { return Sec.encrypt(key, o).then(function (e) { return { k: t + ':' + o.id, t: t, e: e }; }); }))
      .then(function (rows) { return IDB.putMany(db, 'items', rows); });
  };
  L.remove = function (t, id) { return L.removeMany(t, [id]); };
  L.removeMany = function (t, ids) {
    if (!ids.length) return Promise.resolve();
    ids.forEach(function (id) { delete L.mem[t][id]; });
    return IDB.delMany(L.db, 'items', ids.map(function (id) { return t + ':' + id; }));
  };
  L.saveMeta = function () {
    var db = L.db;
    return Sec.encrypt(L.key, L.meta).then(function (e) { return IDB.put(db, 'meta', { k: 'meta', e: e }); });
  };

  L.putFile = function (id, blob, info) {
    var key = L.key, db = L.db;
    info = Object.assign({ id: id, mime: blob.type || 'image/jpeg', size: blob.size, uploaded: false, created: Date.now() }, info || {});
    L.files[id] = info;
    return blob.arrayBuffer().then(function (buf) {
      return Promise.all([Sec.encryptBuf(key, buf), Sec.encrypt(key, info)]);
    }).then(function (e) { return IDB.put(db, 'files', { id: id, b: e[0], i: e[1] }); });
  };
  L.getFile = function (id) {
    var key = L.key;
    return IDB.get(L.db, 'files', id).then(function (row) {
      if (!row || !row.b) return null;
      return Sec.decryptBuf(key, row.b).then(function (buf) { var info = L.files[id] || {}; return { blob: new Blob([buf], { type: info.mime || 'image/jpeg' }), info: info }; });
    });
  };
  L.markFile = function (id, patch) {
    var info = Object.assign({}, L.files[id] || { id: id }, patch);
    L.files[id] = info;
    var key = L.key, db = L.db;
    return IDB.get(db, 'files', id).then(function (row) {
      return Sec.encrypt(key, info).then(function (ie) { return IDB.put(db, 'files', { id: id, b: row ? row.b : null, i: ie }); });
    });
  };
  L.removeFile = function (id) { delete L.files[id]; return IDB.del(L.db, 'files', id); };

  L.destroy = function (uid) { var name = 'esrd-data-' + uid; if (L.uid === uid) L.close(); return IDB.drop(name); };
  L.TYPES = TYPES;
  return L;
})();
