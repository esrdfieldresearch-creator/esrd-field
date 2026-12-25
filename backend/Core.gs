/**
 * ESRD Field Research — Core business logic (ใช้ร่วมกัน)
 * --------------------------------------------------------------------------
 * ไฟล์นี้ใช้ "เหมือนกันทุกตัวอักษร" ใน 2 ที่:
 *   1) Google Apps Script  → backend/Core.gs   (ระบบจริง)
 *   2) เบราว์เซอร์ โหมดเดโม → js/core.js        (ทดลองใช้โดยไม่ต้องมี backend)
 * ห้ามเรียก API เฉพาะแพลตฟอร์ม (SpreadsheetApp, window ฯลฯ) ในไฟล์นี้
 * ให้เรียกผ่าน platform และ store ที่ส่งเข้ามาเท่านั้น
 *
 * platform: { now(), uuid(), randomHex(n), hmacHex(key,msg), secret(name),
 *             withLock(fn), saveFile(meta,b64), readFile(driveId) }
 * store:    { ensureTable(name,cols), hasTable(name), all(name), get(name,id),
 *             insert(name,obj), update(name,obj) }
 */
var ESRDCore = (function () {
  'use strict';

  var VERSION = '1.0.0';
  var GLOBAL_ROLES = ['admin', 'owner', 'researcher', 'viewer'];
  var PROJECT_ROLES = ['owner', 'researcher', 'viewer'];
  var ROLE_RANK = { viewer: 1, researcher: 2, owner: 3, admin: 4 };
  var PROJECT_STATUS = ['วางแผน', 'ดำเนินการ', 'เสร็จสิ้น', 'ระงับ'];
  var CROP_TYPES = ['อ้อยปลูก', 'อ้อยตอ 1', 'อ้อยตอ 2', 'อ้อยตอ 3+'];
  var PLOT_STATUS = ['ใช้งาน', 'ระงับ', 'เก็บเกี่ยวแล้ว'];
  var FIELD_TYPES = ['text', 'number', 'date', 'time', 'datetime', 'select', 'multiselect', 'checkbox',
    'photo', 'gps', 'note', 'samples', 'treatment', 'calc', 'plotinfo', 'listcount', 'section'];

  var TOKEN_TTL_MS = 30 * 24 * 3600 * 1000;   // อายุ token 30 วัน
  var HASH_ITER = 400;                         // จำนวนรอบ HMAC-SHA256 ของรหัสผ่าน
  var MAX_JSON = 45000;                        // Google Sheets จำกัด 50,000 ตัวอักษรต่อเซลล์
  var MAX_TEXT = 4000;
  var MAX_FILE_BYTES = 5 * 1024 * 1024;
  var PULL_RECORD_BUDGET = 1500;
  var PULL_OVERLAP_MS = 60 * 1000;
  var MAX_OPS = 50;
  var LOCK_MAX_FAIL = 5;
  var LOCK_MINUTES = 15;
  var MIN_PASSWORD = 6;

  var TABLES = {
    users: ['id', 'emp_code', 'name', 'role', 'pw_hash', 'active', 'token_version', 'device_secret',
      'failed_count', 'locked_until', 'must_change', 'last_login', 'created_at', 'updated_at'],
    projects: ['id', 'code', 'name', 'responsible', 'objective', 'start_date', 'end_date', 'status', 'area',
      'description', 'records_table', 'created_by', 'created_at', 'updated_by', 'updated_at', 'version',
      'deleted', 'last_op_id'],
    members: ['id', 'project_id', 'user_id', 'role', 'added_by', 'added_at'],
    plots: ['id', 'project_id', 'code', 'farmer', 'province', 'district', 'subdistrict', 'lat', 'lng',
      'area_rai', 'variety', 'plant_date', 'crop_type', 'status', 'notes', 'boundary_json', 'layout_json',
      'created_by', 'created_at', 'updated_by', 'updated_at', 'version', 'deleted', 'last_op_id'],
    forms: ['id', 'project_id', 'name', 'description', 'schema_json', 'active', 'created_by', 'created_at',
      'updated_by', 'updated_at', 'version', 'deleted', 'last_op_id'],
    files: ['id', 'project_id', 'record_id', 'drive_id', 'mime', 'size', 'name', 'created_by', 'created_at'],
    audit: ['id', 'ts', 'user_id', 'action', 'entity', 'entity_id', 'project_id', 'detail']
  };
  var RECORD_COLS = ['id', 'project_id', 'plot_id', 'form_id', 'form_version', 'cell_id', 'data_json', 'lat',
    'lng', 'recorded_at', 'created_by', 'created_at', 'updated_by', 'updated_at', 'version', 'deleted',
    'last_op_id', 'device_id'];

  // ประเภทค่า: s<N>=ข้อความยาวไม่เกิน N, t=ข้อความยาว, n=ตัวเลข, d=วันที่, dt=วันเวลา ISO, b=boolean, id=UUID
  var ENT = {
    project: {
      fields: { code: 's40', name: 's200', responsible: 's200', objective: 't', start_date: 'd', end_date: 'd',
        status: 's40', area: 's500', description: 't' }, json: {}
    },
    plot: {
      fields: { code: 's60', farmer: 's200', province: 's100', district: 's100', subdistrict: 's100', lat: 'n',
        lng: 'n', area_rai: 'n', variety: 's100', plant_date: 'd', crop_type: 's40', status: 's40', notes: 't' },
      json: { boundary: 1, layout: 1 }
    },
    form: { fields: { name: 's200', description: 't', active: 'b' }, json: { schema: 1 } },
    record: {
      fields: { plot_id: 'id', form_id: 'id', form_version: 'n', cell_id: 's60', lat: 'n', lng: 'n',
        recorded_at: 'dt', device_id: 's80' }, json: { data: 1 }
    }
  };
  var NUMERIC = { version: 1, lat: 1, lng: 1, area_rai: 1, form_version: 1, token_version: 1, failed_count: 1, size: 1 };
  var BOOLS = { deleted: 1, active: 1, must_change: 1 };
  var HIDDEN = { pw_hash: 1, device_secret: 1, records_table: 1 };

  // ---------------------------------------------------------------- helpers
  function E(code, message) { var e = new Error(message); e.code = code; return e; }
  function isId(v) { return typeof v === 'string' && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(v); }
  function bool(v) { return v === true || v === 1 || v === '1' || v === 'TRUE' || v === 'true'; }
  function num0(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function numOrNull(v) { if (v === '' || v === null || v === undefined) return null; var n = Number(v); return isFinite(n) ? n : null; }
  function s(v) { return v === null || v === undefined ? '' : String(v); }
  function copy(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }
  function tsOf(iso) { var t = Date.parse(iso); return isFinite(t) ? t : 0; }
  function safeEq(a, b) {
    a = s(a); b = s(b);
    if (a.length !== b.length) return false;
    var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return r === 0;
  }
  function parseJson(v, dflt) { if (v === '' || v === null || v === undefined) return dflt; try { return JSON.parse(v); } catch (e) { return dflt; } }

  function convertValue(type, value, label) {
    if (value === null || value === undefined) value = '';
    if (type === 'n') {
      if (value === '') return '';
      var n = Number(value);
      if (!isFinite(n)) throw E('VALIDATION', label + ' ต้องเป็นตัวเลข');
      return String(n);
    }
    if (type === 'b') return bool(value) ? '1' : '';
    if (type === 'd') {
      value = s(value).slice(0, 10);
      if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw E('VALIDATION', label + ' ต้องเป็นวันที่รูปแบบ YYYY-MM-DD');
      return value;
    }
    if (type === 'dt') {
      value = s(value);
      if (value && !isFinite(Date.parse(value))) throw E('VALIDATION', label + ' ต้องเป็นวันเวลาที่ถูกต้อง');
      return value;
    }
    if (type === 'id') {
      value = s(value);
      if (value && !isId(value)) throw E('VALIDATION', label + ' ไม่ถูกต้อง');
      return value;
    }
    var max = type === 't' ? MAX_TEXT : Number(type.slice(1));
    value = s(value).replace(/^\s+|\s+$/g, '');
    if (value.length > max) throw E('VALIDATION', label + ' ยาวเกิน ' + max + ' ตัวอักษร');
    return value;
  }

  function toApi(row, tableCols) {
    if (!row) return null;
    var o = {};
    var cols = tableCols || Object.keys(row);
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i];
      if (HIDDEN[c]) continue;
      var v = row[c];
      if (/_json$/.test(c)) o[c.slice(0, -5)] = parseJson(v, null);
      else if (NUMERIC[c]) o[c] = numOrNull(v);
      else if (BOOLS[c]) o[c] = bool(v);
      else o[c] = s(v);
    }
    return o;
  }

  function validateSchema(schema) {
    if (!schema || typeof schema !== 'object' || !Array.isArray(schema.fields)) throw E('VALIDATION', 'โครงสร้างแบบฟอร์มไม่ถูกต้อง (ต้องมี fields)');
    var seen = {};
    for (var i = 0; i < schema.fields.length; i++) {
      var f = schema.fields[i] || {};
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(s(f.key))) throw E('VALIDATION', 'รหัสช่องข้อมูล "' + s(f.key) + '" ต้องเป็นอักษรอังกฤษ/ตัวเลข/ขีดล่าง');
      if (seen[f.key]) throw E('VALIDATION', 'รหัสช่องข้อมูลซ้ำ: ' + f.key);
      seen[f.key] = 1;
      if (FIELD_TYPES.indexOf(f.type) < 0) throw E('VALIDATION', 'ไม่รู้จักประเภทช่องข้อมูล: ' + s(f.type));
      if (!s(f.label)) throw E('VALIDATION', 'ช่องข้อมูล ' + f.key + ' ต้องมีชื่อ');
      if (f.type === 'samples') {
        if (!Array.isArray(f.columns) || !f.columns.length) throw E('VALIDATION', 'ตารางรายต้น "' + f.label + '" ต้องมีคอลัมน์');
        var cs = {};
        for (var j = 0; j < f.columns.length; j++) {
          var c = f.columns[j] || {};
          if (!/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(s(c.key)) || cs[c.key]) throw E('VALIDATION', 'รหัสคอลัมน์ในตาราง "' + f.label + '" ไม่ถูกต้องหรือซ้ำ');
          cs[c.key] = 1;
        }
      }
      if ((f.type === 'select' || f.type === 'multiselect' || f.type === 'listcount') && !Array.isArray(f.options)) {
        throw E('VALIDATION', 'ช่อง "' + f.label + '" ต้องมีรายการตัวเลือก');
      }
    }
  }

  function isEmptyValue(v) {
    if (v === null || v === undefined || v === '') return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === 'object') {
      if ('lat' in v || 'lng' in v) return v.lat === null || v.lat === '' || v.lat === undefined;
      if (Array.isArray(v.rows)) return v.rows.length === 0;
      return Object.keys(v).length === 0;
    }
    return false;
  }

  // ---------------------------------------------------------------- factory
  function create(platform, store) {
    var reqCache = {};

    function now() { return platform.now(); }
    function iso(ms) { return new Date(ms === undefined ? now() : ms).toISOString(); }

    function ensureSchema() {
      for (var t in TABLES) store.ensureTable(t, TABLES[t]);
    }

    function audit(user, action, entity, entityId, projectId, detail) {
      try {
        store.insert('audit', {
          id: platform.uuid(), ts: iso(), user_id: user ? user.id : '', action: action, entity: entity || '',
          entity_id: entityId || '', project_id: projectId || '', detail: detail ? JSON.stringify(detail).slice(0, 1000) : ''
        });
      } catch (e) { /* ไม่ให้ audit ล้มทำให้งานหลักล้ม */ }
    }

    // ------------------------------------------------------------ passwords
    function hashPassword(password, salt, iter) {
      var pepper = platform.secret('PEPPER') || '';
      iter = iter || HASH_ITER;
      salt = salt || platform.randomHex(16);
      var h = platform.hmacHex(pepper, salt + ':' + password);
      for (var i = 1; i < iter; i++) h = platform.hmacHex(pepper, h + ':' + salt);
      return 'v1$' + iter + '$' + salt + '$' + h;
    }
    function verifyPassword(password, stored) {
      var p = s(stored).split('$');
      if (p.length !== 4 || p[0] !== 'v1') return false;
      return safeEq(hashPassword(password, p[2], Number(p[1])), stored);
    }
    function checkPasswordPolicy(pw) {
      pw = s(pw);
      if (pw.length < MIN_PASSWORD) throw E('VALIDATION', 'รหัสผ่านหรือ PIN ต้องมีอย่างน้อย ' + MIN_PASSWORD + ' ตัวอักษร');
      if (pw.length > 128) throw E('VALIDATION', 'รหัสผ่านยาวเกินไป');
      if (/^(\d)\1+$/.test(pw) || pw === '123456' || pw === '12345678') throw E('VALIDATION', 'รหัสผ่านนี้คาดเดาง่ายเกินไป');
    }

    // ------------------------------------------------------------ tokens
    function signToken(user) {
      var exp = now() + TOKEN_TTL_MS;
      var body = user.id + '.' + num0(user.token_version) + '.' + exp;
      return body + '.' + platform.hmacHex(platform.secret('TOKEN_SECRET') || '', 'tok:' + body);
    }
    function authenticate(token) {
      var p = s(token).split('.');
      if (p.length !== 4) throw E('AUTH_REQUIRED', 'กรุณาเข้าสู่ระบบ');
      var body = p[0] + '.' + p[1] + '.' + p[2];
      var sig = platform.hmacHex(platform.secret('TOKEN_SECRET') || '', 'tok:' + body);
      if (!safeEq(sig, p[3])) throw E('AUTH_INVALID', 'การเข้าสู่ระบบไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่');
      if (Number(p[2]) < now()) throw E('AUTH_EXPIRED', 'การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่');
      var user = store.get('users', p[0]);
      if (!user || !bool(user.active)) throw E('AUTH_INVALID', 'บัญชีนี้ถูกปิดใช้งาน');
      if (num0(user.token_version) !== Number(p[1])) throw E('AUTH_REVOKED', 'การเข้าสู่ระบบถูกยกเลิก กรุณาเข้าสู่ระบบใหม่');
      return user;
    }

    function publicUser(u) {
      return { id: u.id, emp_code: s(u.emp_code), name: s(u.name), role: s(u.role), active: bool(u.active),
        must_change: bool(u.must_change), last_login: s(u.last_login), created_at: s(u.created_at),
        locked_until: s(u.locked_until) };
    }

    // ------------------------------------------------------------ roles
    function memberRow(projectId, userId) {
      var rows = store.all('members');
      for (var i = 0; i < rows.length; i++) if (rows[i].project_id === projectId && rows[i].user_id === userId) return rows[i];
      return null;
    }
    function effectiveRole(user, projectId) {
      if (!user) return null;
      if (user.role === 'admin') return 'admin';
      var m = memberRow(projectId, user.id);
      if (!m) return null;
      var cap = ROLE_RANK[user.role] || 0, r = ROLE_RANK[m.role] || 0;
      var eff = Math.min(cap, r);
      for (var k in ROLE_RANK) if (ROLE_RANK[k] === eff) return k;
      return null;
    }
    function requireRole(user, projectId, roles, msg) {
      var r = effectiveRole(user, projectId);
      if (roles.indexOf(r) < 0) throw E('FORBIDDEN', msg || 'คุณไม่มีสิทธิ์ดำเนินการนี้ในโครงการ');
      return r;
    }
    function requireAdmin(user) { if (!user || user.role !== 'admin') throw E('FORBIDDEN', 'เฉพาะผู้ดูแลระบบ (Admin)'); }
    function accessibleProjects(user) {
      var all = store.all('projects');
      var out = [];
      for (var i = 0; i < all.length; i++) {
        var p = all[i];
        if (bool(p.deleted)) continue;
        var r = effectiveRole(user, p.id);
        if (r) out.push({ project: p, role: r });
      }
      return out;
    }
    function getProject(id) { var p = store.get('projects', id); return p && !bool(p.deleted) ? p : null; }

    function makeRecordsTable(code, id) {
      var clean = s(code).replace(/[^A-Za-z0-9ก-๙_-]/g, '').slice(0, 30) || 'project';
      var name = 'R_' + clean + '_' + id.replace(/-/g, '').slice(0, 6);
      var n = 0;
      while (store.hasTable(name)) { n++; name = 'R_' + clean + '_' + id.replace(/-/g, '').slice(0, 6) + '_' + n; }
      store.ensureTable(name, RECORD_COLS);
      return name;
    }

    // ------------------------------------------------------------ users
    function createUserInternal(fields, actor) {
      var code = s(fields.emp_code).replace(/^\s+|\s+$/g, '');
      if (!/^[A-Za-z0-9._-]{2,40}$/.test(code)) throw E('VALIDATION', 'รหัสพนักงานต้องเป็นอักษรอังกฤษ/ตัวเลข 2-40 ตัว');
      if (findUserByCode(code)) throw E('VALIDATION', 'รหัสพนักงานนี้มีอยู่แล้ว');
      if (GLOBAL_ROLES.indexOf(fields.role) < 0) throw E('VALIDATION', 'สิทธิ์ผู้ใช้งานไม่ถูกต้อง');
      var name = convertValue('s200', fields.name, 'ชื่อ');
      if (!name) throw E('VALIDATION', 'กรุณาระบุชื่อ');
      if (!fields.skipPolicy) checkPasswordPolicy(fields.password);
      var u = {
        id: fields.id || platform.uuid(), emp_code: code, name: name, role: fields.role,
        pw_hash: hashPassword(s(fields.password)), active: '1', token_version: '1',
        device_secret: platform.randomHex(32), failed_count: '0', locked_until: '',
        must_change: fields.must_change === false ? '' : '1', last_login: '', created_at: iso(), updated_at: iso()
      };
      store.insert('users', u);
      audit(actor, 'user.create', 'user', u.id, '', { emp_code: code, role: u.role });
      return u;
    }
    function findUserByCode(code) {
      code = s(code).toLowerCase().replace(/^\s+|\s+$/g, '');
      var rows = store.all('users');
      for (var i = 0; i < rows.length; i++) if (s(rows[i].emp_code).toLowerCase() === code) return rows[i];
      return null;
    }
    function countActiveAdmins(exceptId) {
      var n = 0, rows = store.all('users');
      for (var i = 0; i < rows.length; i++) if (rows[i].role === 'admin' && bool(rows[i].active) && rows[i].id !== exceptId) n++;
      return n;
    }

    // ------------------------------------------------------------ handlers
    var H = {};

    H['system.ping'] = { auth: false, fn: function () {
      return { service: 'ESRD Field Research API', version: VERSION, setup: store.hasTable('users') };
    } };

    H['system.selftest'] = { write: true, fn: function (user) {
      requireAdmin(user);
      var id = platform.uuid();
      store.insert('audit', { id: id, ts: iso(), user_id: user.id, action: 'selftest', entity: '', entity_id: '', project_id: '', detail: '{"probe":"' + id + '"}' });
      var back = store.get('audit', id);
      return { write_ok: !!back, read_back_ok: !!back && back.detail.indexOf(id) >= 0, probe_id: id };
    } };

    H['auth.login'] = { auth: false, write: true, fn: function (user, p) {
      var generic = 'รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง';
      var u = findUserByCode(p.emp_code);
      if (!u) { hashPassword(s(p.password), '0000000000000000'); throw E('LOGIN_FAILED', generic); }
      if (!bool(u.active)) throw E('LOGIN_FAILED', 'บัญชีนี้ถูกปิดใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
      var lockedUntil = tsOf(u.locked_until);
      if (lockedUntil > now()) {
        throw E('LOCKED', 'บัญชีถูกล็อกชั่วคราวเนื่องจากใส่รหัสผิดหลายครั้ง ลองใหม่ใน ' + Math.ceil((lockedUntil - now()) / 60000) + ' นาที');
      }
      if (!verifyPassword(s(p.password), u.pw_hash)) {
        var fails = num0(u.failed_count) + 1;
        var upd = { id: u.id, failed_count: String(fails) };
        if (fails >= LOCK_MAX_FAIL) { upd.failed_count = '0'; upd.locked_until = iso(now() + LOCK_MINUTES * 60000); }
        store.update('users', upd);
        audit(u, 'auth.fail', 'user', u.id, '', { fails: fails });
        throw E('LOGIN_FAILED', fails >= LOCK_MAX_FAIL ? 'ใส่รหัสผิดเกินกำหนด บัญชีถูกล็อก ' + LOCK_MINUTES + ' นาที' : generic);
      }
      store.update('users', { id: u.id, failed_count: '0', locked_until: '', last_login: iso() });
      u = store.get('users', u.id);
      audit(u, 'auth.login', 'user', u.id, '', null);
      return { token: signToken(u), user: publicUser(u), device_secret: s(u.device_secret), must_change: bool(u.must_change) };
    } };

    H['auth.me'] = { fn: function (user) { return { user: publicUser(user) }; } };

    H['auth.changePassword'] = { write: true, fn: function (user, p) {
      if (!verifyPassword(s(p.old_password), user.pw_hash)) throw E('VALIDATION', 'รหัสผ่านเดิมไม่ถูกต้อง');
      checkPasswordPolicy(p.new_password);
      if (s(p.new_password) === s(p.old_password)) throw E('VALIDATION', 'รหัสผ่านใหม่ต้องไม่ซ้ำรหัสเดิม');
      store.update('users', { id: user.id, pw_hash: hashPassword(s(p.new_password)), must_change: '',
        token_version: String(num0(user.token_version) + 1), updated_at: iso() });
      var u = store.get('users', user.id);
      audit(u, 'auth.changePassword', 'user', u.id, '', null);
      return { token: signToken(u), user: publicUser(u) };
    } };

    H['users.list'] = { fn: function (user) {
      requireAdmin(user);
      return { users: store.all('users').map(publicUser) };
    } };

    H['users.directory'] = { fn: function (user) {
      if (user.role !== 'admin' && user.role !== 'owner') throw E('FORBIDDEN', 'ไม่มีสิทธิ์ดูรายชื่อผู้ใช้');
      return { users: store.all('users').filter(function (u) { return bool(u.active); }).map(function (u) {
        return { id: u.id, emp_code: s(u.emp_code), name: s(u.name), role: s(u.role) };
      }) };
    } };

    H['users.save'] = { write: true, fn: function (user, p) {
      requireAdmin(user);
      var f = p.user || {};
      if (!f.id) {
        var nu = createUserInternal({ emp_code: f.emp_code, name: f.name, role: f.role, password: p.password }, user);
        return { user: publicUser(nu) };
      }
      var u = store.get('users', s(f.id));
      if (!u) throw E('NOT_FOUND', 'ไม่พบผู้ใช้');
      var upd = { id: u.id, updated_at: iso() };
      if (f.name !== undefined) { upd.name = convertValue('s200', f.name, 'ชื่อ'); if (!upd.name) throw E('VALIDATION', 'กรุณาระบุชื่อ'); }
      if (f.role !== undefined) {
        if (GLOBAL_ROLES.indexOf(f.role) < 0) throw E('VALIDATION', 'สิทธิ์ไม่ถูกต้อง');
        if (u.role === 'admin' && f.role !== 'admin' && countActiveAdmins(u.id) === 0) throw E('VALIDATION', 'ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน');
        upd.role = f.role;
      }
      if (f.active !== undefined) {
        if (!bool(f.active) && u.role === 'admin' && countActiveAdmins(u.id) === 0) throw E('VALIDATION', 'ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน');
        upd.active = bool(f.active) ? '1' : '';
        if (!bool(f.active)) upd.token_version = String(num0(u.token_version) + 1);
      }
      if (f.unlock) { upd.failed_count = '0'; upd.locked_until = ''; }
      store.update('users', upd);
      audit(user, 'user.update', 'user', u.id, '', { role: upd.role, active: upd.active });
      return { user: publicUser(store.get('users', u.id)) };
    } };

    H['users.resetPassword'] = { write: true, fn: function (user, p) {
      requireAdmin(user);
      var u = store.get('users', s(p.user_id));
      if (!u) throw E('NOT_FOUND', 'ไม่พบผู้ใช้');
      checkPasswordPolicy(p.new_password);
      store.update('users', { id: u.id, pw_hash: hashPassword(s(p.new_password)), must_change: '1', failed_count: '0',
        locked_until: '', token_version: String(num0(u.token_version) + 1), updated_at: iso() });
      audit(user, 'user.resetPassword', 'user', u.id, '', null);
      return { user: publicUser(store.get('users', u.id)) };
    } };

    H['users.revokeSessions'] = { write: true, fn: function (user, p) {
      requireAdmin(user);
      var u = store.get('users', s(p.user_id));
      if (!u) throw E('NOT_FOUND', 'ไม่พบผู้ใช้');
      store.update('users', { id: u.id, token_version: String(num0(u.token_version) + 1), updated_at: iso() });
      audit(user, 'user.revoke', 'user', u.id, '', null);
      return { ok: true };
    } };

    H['members.set'] = { write: true, fn: function (user, p) {
      var pid = s(p.project_id);
      if (!getProject(pid)) throw E('NOT_FOUND', 'ไม่พบโครงการ');
      requireRole(user, pid, ['admin', 'owner'], 'เฉพาะเจ้าของโครงการหรือผู้ดูแลระบบที่จัดการทีมได้');
      var target = store.get('users', s(p.user_id));
      if (!target || !bool(target.active)) throw E('NOT_FOUND', 'ไม่พบผู้ใช้หรือบัญชีถูกปิด');
      if (PROJECT_ROLES.indexOf(p.role) < 0) throw E('VALIDATION', 'บทบาทในโครงการไม่ถูกต้อง');
      if (target.role !== 'admin' && ROLE_RANK[p.role] > ROLE_RANK[target.role]) {
        throw E('VALIDATION', 'ผู้ใช้นี้มีสิทธิ์ระดับระบบเป็น "' + target.role + '" จึงกำหนดบทบาท "' + p.role + '" ไม่ได้');
      }
      var m = memberRow(pid, target.id);
      if (m) store.update('members', { id: m.id, role: p.role });
      else store.insert('members', { id: platform.uuid(), project_id: pid, user_id: target.id, role: p.role, added_by: user.id, added_at: iso() });
      audit(user, 'member.set', 'member', target.id, pid, { role: p.role });
      touchProject(pid, user);
      return { members: membersOf(pid) };
    } };

    H['members.remove'] = { write: true, fn: function (user, p) {
      var pid = s(p.project_id);
      if (!getProject(pid)) throw E('NOT_FOUND', 'ไม่พบโครงการ');
      requireRole(user, pid, ['admin', 'owner'], 'เฉพาะเจ้าของโครงการหรือผู้ดูแลระบบที่จัดการทีมได้');
      var m = memberRow(pid, s(p.user_id));
      if (!m) throw E('NOT_FOUND', 'ผู้ใช้นี้ไม่ได้อยู่ในโครงการ');
      if (m.role === 'owner') {
        var owners = store.all('members').filter(function (x) { return x.project_id === pid && x.role === 'owner'; });
        if (owners.length <= 1) throw E('VALIDATION', 'โครงการต้องมีเจ้าของอย่างน้อย 1 คน');
      }
      store.update('members', { id: m.id, project_id: '', user_id: '', role: 'removed' });
      audit(user, 'member.remove', 'member', s(p.user_id), pid, null);
      touchProject(pid, user);
      return { members: membersOf(pid) };
    } };

    function touchProject(pid, user) {
      // ทำให้สมาชิกที่ดึงข้อมูลเห็นการเปลี่ยนแปลงทีม (ไม่เพิ่ม version เพื่อไม่ให้เกิด conflict ปลอม)
      store.update('projects', { id: pid, updated_at: iso() });
    }
    function membersOf(pid) {
      var users = {};
      store.all('users').forEach(function (u) { users[u.id] = u; });
      return store.all('members').filter(function (m) { return m.project_id === pid; }).map(function (m) {
        var u = users[m.user_id] || {};
        return { project_id: pid, user_id: m.user_id, role: m.role, name: s(u.name), emp_code: s(u.emp_code), global_role: s(u.role) };
      });
    }

    // ------------------------------------------------------------ sync.pull
    H['sync.pull'] = { fn: function (user, p) {
      var cursors = (p && typeof p.cursors === 'object' && p.cursors) ? p.cursors : {};
      var t0 = now();
      var acc = accessibleProjects(user);
      var projects = [], roles = {}, members = [], changes = {};
      var userIds = {};
      userIds[user.id] = 1;
      var budget = PULL_RECORD_BUDGET;
      var allPlots = store.all('plots');
      var allForms = store.all('forms');

      acc.forEach(function (a) {
        var pr = a.project, pid = pr.id;
        projects.push(toApi(pr, TABLES.projects));
        roles[pid] = a.role;
        membersOf(pid).forEach(function (m) { members.push(m); userIds[m.user_id] = 1; });
        var since = num0(cursors[pid]);
        var plots = allPlots.filter(function (x) { return x.project_id === pid && tsOf(x.updated_at) >= since; })
          .map(function (x) { return toApi(x, TABLES.plots); });
        var forms = allForms.filter(function (x) { return x.project_id === pid && tsOf(x.updated_at) >= since; })
          .map(function (x) { return toApi(x, TABLES.forms); });
        var recs = [];
        if (pr.records_table && store.hasTable(pr.records_table)) {
          recs = store.all(pr.records_table).filter(function (x) { return tsOf(x.updated_at) >= since; });
        }
        recs.sort(function (x, y) { return tsOf(x.updated_at) - tsOf(y.updated_at); });
        var more = false, cursor = t0 - PULL_OVERLAP_MS;
        if (recs.length > budget) {
          var cut = Math.max(budget, 1);
          var lastTs = tsOf(recs[cut - 1].updated_at);
          while (cut < recs.length && tsOf(recs[cut].updated_at) === lastTs) cut++;
          recs = recs.slice(0, cut);
          more = true;
          cursor = lastTs;
        }
        budget = Math.max(0, budget - recs.length);
        recs.forEach(function (r) { userIds[r.created_by] = 1; userIds[r.updated_by] = 1; });
        changes[pid] = {
          plots: plots, forms: forms, records: recs.map(function (x) { return toApi(x, RECORD_COLS); }),
          cursor: more ? cursor : Math.max(since, cursor), more: more
        };
      });

      var templates = allForms.filter(function (x) { return !x.project_id && !bool(x.deleted); })
        .map(function (x) { return toApi(x, TABLES.forms); });
      var users = store.all('users').filter(function (u) { return userIds[u.id]; })
        .map(function (u) { return { id: u.id, name: s(u.name), emp_code: s(u.emp_code) }; });

      return { projects: projects, roles: roles, members: members, users: users, templates: templates,
        changes: changes, me: publicUser(user) };
    } };

    // ------------------------------------------------------------ sync.push
    H['sync.push'] = { write: true, fn: function (user, p) {
      var ops = Array.isArray(p.ops) ? p.ops : [];
      if (ops.length > MAX_OPS) throw E('VALIDATION', 'ส่งข้อมูลได้ไม่เกิน ' + MAX_OPS + ' รายการต่อครั้ง');
      var results = [];
      for (var i = 0; i < ops.length; i++) results.push(processOp(user, ops[i] || {}));
      return { results: results };
    } };

    function resolveContext(user, entity, id, data) {
      var ctx = { entity: entity };
      if (entity === 'project') {
        ctx.table = 'projects';
        ctx.existing = store.get('projects', id);
        ctx.projectId = id;
        ctx.role = ctx.existing ? effectiveRole(user, id) : null;
        return ctx;
      }
      var table = entity === 'plot' ? 'plots' : entity === 'form' ? 'forms' : null;
      var dataPid = data.project_id === undefined ? undefined : s(data.project_id);
      if (table) {
        ctx.table = table;
        ctx.existing = store.get(table, id);
        ctx.projectId = ctx.existing ? s(ctx.existing.project_id) : s(dataPid);
      } else {
        ctx.projectId = s(dataPid);
      }
      if (ctx.existing && dataPid !== undefined && dataPid !== ctx.projectId) throw E('VALIDATION', 'ย้ายข้อมูลข้ามโครงการไม่ได้');
      if (entity === 'form' && ctx.projectId === '') { ctx.template = true; ctx.role = user.role === 'admin' ? 'admin' : null; return ctx; }
      if (!isId(ctx.projectId)) throw E('VALIDATION', 'ต้องระบุโครงการ');
      ctx.project = getProject(ctx.projectId);
      if (!ctx.project) throw E('NOT_FOUND', 'ไม่พบโครงการ หรือโครงการถูกลบแล้ว');
      if (entity === 'record') {
        ctx.table = ctx.project.records_table;
        if (!ctx.table || !store.hasTable(ctx.table)) {
          ctx.table = makeRecordsTable(ctx.project.code, ctx.project.id);
          store.update('projects', { id: ctx.project.id, records_table: ctx.table });
        }
        ctx.existing = store.get(ctx.table, id);
      }
      ctx.role = effectiveRole(user, ctx.projectId);
      return ctx;
    }

    function checkPermission(user, ctx, action) {
      var r = ctx.role, e = ctx.entity;
      if (e === 'project') {
        if (!ctx.existing) { if (user.role !== 'admin' && user.role !== 'owner') throw E('FORBIDDEN', 'สิทธิ์ของคุณสร้างโครงการไม่ได้'); return; }
        if (r !== 'admin' && r !== 'owner') throw E('FORBIDDEN', 'เฉพาะเจ้าของโครงการหรือผู้ดูแลระบบที่แก้ไขโครงการได้');
        return;
      }
      if (e === 'form' && ctx.template) { if (r !== 'admin') throw E('FORBIDDEN', 'เฉพาะผู้ดูแลระบบที่แก้ไขแบบฟอร์มแม่แบบได้'); return; }
      if (e === 'plot' || e === 'form') {
        if (r !== 'admin' && r !== 'owner') throw E('FORBIDDEN', 'เฉพาะเจ้าของโครงการหรือผู้ดูแลระบบที่จัดการ' + (e === 'plot' ? 'แปลง' : 'แบบฟอร์ม') + 'ได้');
        return;
      }
      if (e === 'record') {
        if (r === 'admin' || r === 'owner') return;
        if (r === 'researcher') {
          if (ctx.existing && ctx.existing.created_by !== user.id) throw E('FORBIDDEN', 'นักวิจัยแก้ไข/ลบได้เฉพาะข้อมูลที่ตนเองบันทึก');
          return;
        }
        throw E('FORBIDDEN', r === 'viewer' ? 'สิทธิ์ผู้ชม (Viewer) บันทึกหรือแก้ไขข้อมูลไม่ได้' : 'คุณไม่ได้อยู่ในโครงการนี้');
      }
      throw E('FORBIDDEN', 'ไม่มีสิทธิ์');
    }

    function applyFields(cfg, row, data) {
      for (var k in cfg.fields) {
        if (data[k] !== undefined) row[k] = convertValue(cfg.fields[k], data[k], k);
      }
      for (var j in cfg.json) {
        if (data[j] !== undefined) {
          var str = (data[j] === null || data[j] === '') ? '' : JSON.stringify(data[j]);
          if (str.length > MAX_JSON) throw E('VALIDATION', 'ข้อมูล ' + j + ' มีขนาดใหญ่เกินกว่าที่ Google Sheets รองรับต่อเซลล์ (' + str.length + ' ตัวอักษร) กรุณาลดจำนวนจุดของขอบเขตหรือแบ่งข้อมูล');
          row[j + '_json'] = str;
        }
      }
    }

    function validateEntity(ctx, row, user) {
      var e = ctx.entity;
      if (e === 'project') {
        if (!row.code) throw E('VALIDATION', 'กรุณาระบุรหัสโครงการ');
        if (!row.name) throw E('VALIDATION', 'กรุณาระบุชื่อโครงการ');
        if (!row.status) row.status = 'ดำเนินการ';
        if (PROJECT_STATUS.indexOf(row.status) < 0) throw E('VALIDATION', 'สถานะโครงการไม่ถูกต้อง');
        if (row.start_date && row.end_date && row.end_date < row.start_date) throw E('VALIDATION', 'วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น');
        var dup = store.all('projects').filter(function (x) { return x.id !== row.id && !bool(x.deleted) && s(x.code).toLowerCase() === row.code.toLowerCase(); });
        if (dup.length) throw E('VALIDATION', 'รหัสโครงการ "' + row.code + '" ถูกใช้แล้ว');
      } else if (e === 'plot') {
        if (!row.code) throw E('VALIDATION', 'กรุณาระบุรหัสแปลง');
        if (row.lat !== '' && (Number(row.lat) < -90 || Number(row.lat) > 90)) throw E('VALIDATION', 'ละติจูดต้องอยู่ระหว่าง -90 ถึง 90');
        if (row.lng !== '' && (Number(row.lng) < -180 || Number(row.lng) > 180)) throw E('VALIDATION', 'ลองจิจูดต้องอยู่ระหว่าง -180 ถึง 180');
        if (row.area_rai !== '' && Number(row.area_rai) < 0) throw E('VALIDATION', 'พื้นที่ต้องไม่ติดลบ');
        if (row.crop_type && CROP_TYPES.indexOf(row.crop_type) < 0) throw E('VALIDATION', 'ประเภทอ้อยไม่ถูกต้อง');
        if (!row.status) row.status = 'ใช้งาน';
        if (PLOT_STATUS.indexOf(row.status) < 0) throw E('VALIDATION', 'สถานะแปลงไม่ถูกต้อง');
        var dupP = store.all('plots').filter(function (x) { return x.id !== row.id && x.project_id === row.project_id && !bool(x.deleted) && s(x.code).toLowerCase() === row.code.toLowerCase(); });
        if (dupP.length) throw E('VALIDATION', 'รหัสแปลง "' + row.code + '" ซ้ำในโครงการนี้');
      } else if (e === 'form') {
        if (!row.name) throw E('VALIDATION', 'กรุณาระบุชื่อแบบฟอร์ม');
        validateSchema(parseJson(row.schema_json, null));
        if (row.active === undefined || row.active === null) row.active = '1';
      } else if (e === 'record') {
        if (!row.recorded_at) throw E('VALIDATION', 'ต้องระบุวันเวลาที่บันทึก');
        var form = store.get('forms', row.form_id);
        if (!form || bool(form.deleted) || form.project_id !== row.project_id) throw E('VALIDATION', 'ไม่พบแบบฟอร์มนี้ในโครงการ');
        if (row.plot_id) {
          var plot = store.get('plots', row.plot_id);
          if (!plot || plot.project_id !== row.project_id) throw E('VALIDATION', 'ไม่พบแปลงนี้ในโครงการ');
        }
        var data = parseJson(row.data_json, null);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw E('VALIDATION', 'ข้อมูลแบบฟอร์มไม่ถูกต้อง');
        var schema = parseJson(form.schema_json, { fields: [] });
        var settings = schema.settings || {};
        if (settings.plot_required !== false && !row.plot_id) throw E('VALIDATION', 'กรุณาเลือกแปลง');
        var missing = [];
        (schema.fields || []).forEach(function (f) {
          if (f.required && f.type !== 'section' && f.type !== 'calc' && f.type !== 'plotinfo' && isEmptyValue(data[f.key])) missing.push(f.label);
          if (f.type === 'number' && !isEmptyValue(data[f.key]) && !isFinite(Number(data[f.key]))) throw E('VALIDATION', '"' + f.label + '" ต้องเป็นตัวเลข');
        });
        if (missing.length) throw E('VALIDATION', 'กรอกข้อมูลไม่ครบ: ' + missing.join(', '));
      }
    }

    function processOp(user, op) {
      var res = { op_id: s(op.op_id), entity: s(op.entity), id: s(op.id) };
      try {
        if (!isId(res.op_id)) throw E('VALIDATION', 'op_id ไม่ถูกต้อง');
        var cfg = ENT[res.entity];
        if (!cfg) throw E('VALIDATION', 'ไม่รู้จักประเภทข้อมูล ' + res.entity);
        if (!isId(res.id)) throw E('VALIDATION', 'รหัสข้อมูลต้องเป็น UUID');
        var action = op.action === 'delete' ? 'delete' : 'upsert';
        var data = (op.data && typeof op.data === 'object') ? op.data : {};
        var base = num0(op.base_version);
        var prior = Array.isArray(op.prior_op_ids) ? op.prior_op_ids.map(s) : [];
        var ctx = resolveContext(user, res.entity, res.id, data);
        var cols = res.entity === 'record' ? RECORD_COLS : TABLES[ctx.table];
        var ex = ctx.existing;

        if (ex) {
          if (ex.last_op_id && ex.last_op_id === res.op_id) {
            res.status = 'duplicate'; res.item = toApi(ex, cols); return res;
          }
          var sv = num0(ex.version);
          if (sv !== base && !(ex.last_op_id && prior.indexOf(ex.last_op_id) >= 0)) {
            // ถ้าผู้ใช้ไม่มีสิทธิ์อ่าน ไม่ส่งข้อมูลกลับ
            if (!ctx.role) throw E('FORBIDDEN', 'คุณไม่มีสิทธิ์ในข้อมูลนี้');
            res.status = 'conflict'; res.item = toApi(ex, cols); return res;
          }
        } else if (action === 'delete') {
          checkPermission(user, ctx, action);
          res.status = 'applied'; res.item = null; return res;
        }

        checkPermission(user, ctx, action);
        var t = iso();
        var row = ex ? copy(ex) : { id: res.id, created_by: user.id, created_at: t, version: '0' };
        if (res.entity !== 'project') row.project_id = ctx.projectId;
        if (action === 'delete') {
          row.deleted = '1';
        } else {
          applyFields(cfg, row, data);
          row.deleted = '';
          validateEntity(ctx, row, user);
        }
        row.version = String(num0(row.version) + 1);
        row.updated_by = user.id;
        row.updated_at = t;
        row.last_op_id = res.op_id;

        if (res.entity === 'project' && !ex) {
          row.records_table = makeRecordsTable(row.code, row.id);
          store.insert('projects', row);
          store.insert('members', { id: platform.uuid(), project_id: row.id, user_id: user.id, role: 'owner', added_by: user.id, added_at: t });
        } else if (ex) {
          store.update(ctx.table, row);
        } else {
          store.insert(ctx.table, row);
        }
        audit(user, res.entity + '.' + action, res.entity, row.id, res.entity === 'project' ? row.id : ctx.projectId, { v: row.version, op: res.op_id });
        res.status = 'applied';
        res.item = toApi(store.get(ctx.table, row.id), cols);
        if (!res.item) throw E('SERVER_ERROR', 'บันทึกแล้วแต่อ่านกลับไม่พบ');
      } catch (e) {
        res.status = 'rejected';
        res.error = { code: e.code || 'SERVER_ERROR', message: e.message || String(e) };
      }
      return res;
    }

    // ------------------------------------------------------------ files
    H['files.upload'] = { write: true, fn: function (user, p) {
      var id = s(p.id);
      if (!isId(id)) throw E('VALIDATION', 'รหัสไฟล์ไม่ถูกต้อง');
      var pid = s(p.project_id);
      if (!getProject(pid)) throw E('NOT_FOUND', 'ไม่พบโครงการ');
      requireRole(user, pid, ['admin', 'owner', 'researcher'], 'ไม่มีสิทธิ์อัปโหลดรูปในโครงการนี้');
      var ex = store.get('files', id);
      if (ex) {
        if (ex.project_id !== pid) throw E('VALIDATION', 'รหัสไฟล์ซ้ำกับโครงการอื่น');
        return { id: id, drive_id: ex.drive_id, duplicate: true };
      }
      var mime = s(p.mime);
      if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw E('VALIDATION', 'รองรับเฉพาะรูป JPEG/PNG/WebP');
      var b64 = s(p.data);
      var bytes = Math.floor(b64.length * 3 / 4);
      if (!b64 || bytes > MAX_FILE_BYTES) throw E('VALIDATION', 'ไฟล์รูปต้องไม่เกิน 5 MB');
      var name = convertValue('s200', p.name || (id + '.jpg'), 'ชื่อไฟล์');
      var driveId = platform.saveFile({ id: id, mime: mime, name: name, project_id: pid }, b64);
      store.insert('files', { id: id, project_id: pid, record_id: s(p.record_id), drive_id: s(driveId), mime: mime,
        size: String(bytes), name: name, created_by: user.id, created_at: iso() });
      audit(user, 'file.upload', 'file', id, pid, { size: bytes });
      var back = store.get('files', id);
      if (!back) throw E('SERVER_ERROR', 'บันทึกไฟล์แล้วแต่อ่านกลับไม่พบ');
      return { id: id, drive_id: s(driveId), duplicate: false };
    } };

    H['files.get'] = { fn: function (user, p) {
      var f = store.get('files', s(p.id));
      if (!f) throw E('NOT_FOUND', 'ไม่พบไฟล์');
      requireRole(user, f.project_id, ['admin', 'owner', 'researcher', 'viewer'], 'ไม่มีสิทธิ์ดูไฟล์นี้');
      var out = platform.readFile(f.drive_id);
      return { id: f.id, mime: out.mime || f.mime, data: out.data };
    } };

    H['audit.list'] = { fn: function (user, p) {
      requireAdmin(user);
      var rows = store.all('audit');
      var limit = Math.min(500, num0(p.limit) || 200);
      return { items: rows.slice(Math.max(0, rows.length - limit)).reverse() };
    } };

    // ------------------------------------------------------------ dispatcher
    var NO_CHANGE_OK = { 'auth.me': 1, 'auth.changePassword': 1, 'system.ping': 1 };

    function handle(req) {
      reqCache = {};
      try {
        if (!req || typeof req !== 'object') throw E('BAD_REQUEST', 'รูปแบบคำขอไม่ถูกต้อง');
        var action = s(req.action);
        var h = H[action];
        if (!h) throw E('UNKNOWN_ACTION', 'ไม่รู้จักคำสั่ง ' + action);
        var payload = (req.payload && typeof req.payload === 'object') ? req.payload : {};
        var run = function () {
          var user = null;
          if (h.auth !== false) {
            user = authenticate(req.token);
            if (bool(user.must_change) && !NO_CHANGE_OK[action]) throw E('MUST_CHANGE_PASSWORD', 'กรุณาเปลี่ยนรหัสผ่านก่อนใช้งาน');
          }
          return h.fn(user, payload, req);
        };
        var data = h.write ? platform.withLock(run) : run();
        return { ok: true, data: data, server_time: iso() };
      } catch (e) {
        return { ok: false, error: { code: e.code || 'SERVER_ERROR', message: e.message || String(e) }, server_time: iso() };
      }
    }

    function bootstrapAdmin(password, empCode) {
      ensureSchema();
      if (store.all('users').some(function (u) { return u.role === 'admin' && bool(u.active); })) return null;
      return publicUser(createUserInternal({ emp_code: empCode || 'admin', name: 'ผู้ดูแลระบบ', role: 'admin', password: password, skipPolicy: true }, null));
    }

    function resetPasswordInternal(empCode, password) {
      var u = findUserByCode(empCode);
      if (!u) throw E('NOT_FOUND', 'ไม่พบผู้ใช้ ' + empCode);
      store.update('users', { id: u.id, pw_hash: hashPassword(password), must_change: '1', failed_count: '0', locked_until: '',
        active: '1', token_version: String(num0(u.token_version) + 1), updated_at: iso() });
      return publicUser(store.get('users', u.id));
    }

    return {
      handle: handle,
      ensureSchema: ensureSchema,
      bootstrapAdmin: bootstrapAdmin,
      resetPasswordInternal: resetPasswordInternal,
      createUserInternal: function (f) { return publicUser(createUserInternal(f, null)); },
      // ใช้สำหรับเติมข้อมูลตัวอย่างในโหมดเดโมเท่านั้น
      _processOpAs: function (userId, op) { return processOp(store.get('users', userId), op); },
      _setMember: function (pid, uid, role) { store.insert('members', { id: platform.uuid(), project_id: pid, user_id: uid, role: role, added_by: '', added_at: iso() }); }
    };
  }

  return {
    VERSION: VERSION, create: create, TABLES: TABLES, RECORD_COLS: RECORD_COLS, GLOBAL_ROLES: GLOBAL_ROLES,
    PROJECT_ROLES: PROJECT_ROLES, PROJECT_STATUS: PROJECT_STATUS, CROP_TYPES: CROP_TYPES, PLOT_STATUS: PLOT_STATUS,
    FIELD_TYPES: FIELD_TYPES, ROLE_RANK: ROLE_RANK, MIN_PASSWORD: MIN_PASSWORD, MAX_JSON: MAX_JSON, isId: isId
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ESRDCore;
