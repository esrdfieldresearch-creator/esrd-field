// ทดสอบ backend/Code.gs (SheetsStore_ + GASPlatform_) กับ SpreadsheetApp จำลองใน Node.js
// node tests/run-gas-sim.js
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');
const path = require('path');

// ---------------------------------------------------------------- fake Google services
function colRange(sheet, r, c, nr, nc) {
  return {
    getValues() {
      const out = [];
      for (let i = 0; i < nr; i++) {
        const row = [];
        for (let j = 0; j < nc; j++) row.push(sheet.cell(r + i, c + j).v);
        out.push(row);
      }
      return out;
    },
    setValues(vals) {
      if (vals.length !== nr || vals[0].length !== nc) throw new Error('ขนาดข้อมูลไม่ตรงกับช่วง');
      if (r + nr - 1 > sheet.maxRows) throw new Error('ช่วงเกินจำนวนแถวของชีต');
      vals.forEach((row, i) => row.forEach((v, j) => {
        const cell = sheet.cell(r + i, c + j);
        // จำลองพฤติกรรม Sheets: ถ้าไม่ได้ตั้งเป็น Plain text จะแปลงข้อความที่ดูเหมือนวันที่/ตัวเลขเอง
        if (cell.fmt !== '@' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) v = new Date(v);
        else if (cell.fmt !== '@' && typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
        cell.v = v;
      }));
      return this;
    },
    setNumberFormat(f) { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) sheet.cell(r + i, c + j).fmt = f; return this; },
    setFontWeight() { return this; },
    setBackground() { return this; },
  };
}
function makeSheet(name) {
  const cells = {};
  const sh = {
    name, maxRows: 1000, maxCols: 26,
    cell(r, c) { const k = r + ':' + c; return cells[k] || (cells[k] = { v: '', fmt: '' }); },
    getLastRow() { let m = 0; for (const k in cells) { if (cells[k].v !== '') m = Math.max(m, Number(k.split(':')[0])); } return m; },
    getLastColumn() { let m = 0; for (const k in cells) { if (cells[k].v !== '') m = Math.max(m, Number(k.split(':')[1])); } return m; },
    getMaxRows() { return sh.maxRows; },
    getMaxColumns() { return sh.maxCols; },
    insertRowsAfter(after, n) { sh.maxRows += n; },
    insertColumnsAfter(after, n) { sh.maxCols += n; },
    setFrozenRows() {},
    getRange(r, c, nr, nc) { return colRange(sh, r, c, nr || 1, nc || 1); },
    getDataRange() { return colRange(sh, 1, 1, Math.max(1, sh.getLastRow()), Math.max(1, sh.getLastColumn())); },
  };
  return sh;
}
const sheets = {};
const ss = {
  getId: () => 'ss-1',
  getSheetByName: (n) => sheets[n] || null,
  insertSheet: (n) => (sheets[n] = makeSheet(n)),
  getSheets: () => Object.values(sheets),
  deleteSheet: (s) => delete sheets[s.name],
};
const props = {};
const drive = {};
const ctx = {
  console,
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush() {}, getUi() { throw new Error('no ui'); } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; }, getProperties: () => Object.assign({}, props) }) },
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    Charset: { UTF_8: 'utf8' },
    computeHmacSha256Signature: (msg, key) => Array.from(crypto.createHmac('sha256', key).update(msg, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
    base64Decode: (b) => Buffer.from(b, 'base64'),
    base64Encode: (b) => Buffer.from(b).toString('base64'),
    newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
  },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  DriveApp: {
    createFolder: () => ({ getId: () => 'folder-1' }),
    getFolderById: () => ({ createFile: (blob) => { const id = 'f' + Object.keys(drive).length; drive[id] = blob; return { getId: () => id, setDescription() {} }; } }),
    getFileById: (id) => ({ getBlob: () => ({ getContentType: () => drive[id].mime, getBytes: () => drive[id].bytes }) }),
  },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
  Buffer,
};
vm.createContext(ctx);
const coreSrc = fs.readFileSync(path.join(__dirname, '../backend/Core.gs'), 'utf8');
const codeSrc = fs.readFileSync(path.join(__dirname, '../backend/Code.gs'), 'utf8');
vm.runInContext(coreSrc + '\n' + codeSrc + '\n;this.__exports = { setup, doPost, doGet, SheetsStore_, GASPlatform_, getCore_ };', ctx);
const G = ctx.__exports;

let pass = 0, fail = 0;
function t(name, fn) { try { fn(); console.log('  ✓ ' + name); pass++; } catch (e) { console.log('  ✗ ' + name + '\n      → ' + e.message); fail++; } }
function eq(a, b, m) { if (a !== b) throw new Error((m || '') + ' ได้ ' + JSON.stringify(a) + ' ต้องการ ' + JSON.stringify(b)); }
function post(body) { return JSON.parse(G.doPost({ postData: { contents: JSON.stringify(body) } }).text); }

let adminPw;
t('setup() สร้างชีต ความลับ และผู้ดูแล', () => {
  const msg = G.setup();
  adminPw = /รหัสผ่านชั่วคราว: (\S+)/.exec(msg)[1];
  ['users', 'projects', 'members', 'plots', 'forms', 'files', 'audit'].forEach((n) => { if (!sheets[n]) throw new Error('ไม่มีชีต ' + n); });
  eq(props.TOKEN_SECRET.length, 64); eq(props.PEPPER.length, 64);
  eq(sheets.users.cell(1, 1).v, 'id');
});
t('setup() รันซ้ำได้โดยไม่สร้าง admin ซ้ำ', () => {
  G.setup();
  eq(sheets.users.getLastRow(), 2);
});
t('doGet ตอบ ping', () => { const r = JSON.parse(G.doGet({}).text); eq(r.ok, true); eq(r.data.setup, true); });
t('doPost JSON เสียได้รับข้อผิดพลาดที่อ่านได้', () => { const r = JSON.parse(G.doPost({ postData: { contents: '{bad' } }).text); eq(r.error.code, 'BAD_JSON'); });

let token;
t('login → เปลี่ยนรหัส → ได้ token ใหม่', () => {
  const l = post({ action: 'auth.login', payload: { emp_code: 'admin', password: adminPw } });
  eq(l.ok, true, JSON.stringify(l.error));
  const c = post({ action: 'auth.changePassword', token: l.data.token, payload: { old_password: adminPw, new_password: 'Admin-New-77' } });
  eq(c.ok, true); token = c.data.token;
});

const pid = crypto.randomUUID(), fid = crypto.randomUUID(), plotId = crypto.randomUUID(), rid = crypto.randomUUID();
t('สร้างโครงการ → มีชีตบันทึกแยกของโครงการ', () => {
  const r = post({ action: 'sync.push', token, payload: { ops: [{ op_id: crypto.randomUUID(), entity: 'project', id: pid, base_version: 0, data: { code: 'SVT-69', name: 'ทดสอบพันธุ์', start_date: '2026-01-01' } }] } });
  eq(r.data.results[0].status, 'applied', JSON.stringify(r.data.results[0].error));
  const recSheet = Object.keys(sheets).find((n) => n.startsWith('R_SVT-69_'));
  if (!recSheet) throw new Error('ไม่พบชีต R_SVT-69_*');
});
t('วันที่ถูกเก็บเป็นข้อความ ไม่ถูกแปลงเป็น Date', () => {
  const row = sheets.projects.getDataRange().getValues()[1];
  const header = sheets.projects.getDataRange().getValues()[0];
  eq(typeof row[header.indexOf('start_date')], 'string');
  eq(row[header.indexOf('start_date')], '2026-01-01');
});
t('ข้อความที่ขึ้นต้นด้วย = ไม่ถูกตีความเป็นสูตร และอ่านกลับได้ตรง', () => {
  const r = post({ action: 'sync.push', token, payload: { ops: [
    { op_id: crypto.randomUUID(), entity: 'plot', id: plotId, base_version: 0, data: { project_id: pid, code: 'P1', farmer: '=HYPERLINK("x")', lat: 14.5, lng: 99.9 } },
    { op_id: crypto.randomUUID(), entity: 'form', id: fid, base_version: 0, data: { project_id: pid, name: 'F', schema: { fields: [{ key: 'h', label: 'สูง', type: 'number', required: true }] } } },
  ] } });
  eq(r.data.results[0].status, 'applied'); eq(r.data.results[1].status, 'applied');
  const raw = sheets.plots.getDataRange().getValues()[1];
  const header = sheets.plots.getDataRange().getValues()[0];
  eq(raw[header.indexOf('farmer')].charAt(0), "'", 'ต้องมี apostrophe นำหน้าในชีต');
  G.getCore_; // reload store เพื่ออ่านจากชีตจริง
  const fresh = new G.SheetsStore_(ss).get('plots', plotId);
  eq(fresh.farmer, '=HYPERLINK("x")');
});
t('บันทึกข้อมูล → อ่านกลับจากชีตใหม่ (ไม่ใช่ cache) ได้ค่าตรง', () => {
  const r = post({ action: 'sync.push', token, payload: { ops: [{ op_id: crypto.randomUUID(), entity: 'record', id: rid, base_version: 0, data: { project_id: pid, plot_id: plotId, form_id: fid, recorded_at: new Date().toISOString(), data: { h: 245.5 } } }] } });
  eq(r.data.results[0].status, 'applied', JSON.stringify(r.data.results[0].error));
  const recSheet = Object.keys(sheets).find((n) => n.startsWith('R_SVT-69_'));
  const fresh = new G.SheetsStore_(ss).get(recSheet, rid);
  eq(JSON.parse(fresh.data_json).h, 245.5);
  eq(fresh.version, '1');
});
t('แก้ไขแถวเดิม (update) ไม่เพิ่มแถวใหม่', () => {
  const recSheet = Object.keys(sheets).find((n) => n.startsWith('R_SVT-69_'));
  const before = sheets[recSheet].getLastRow();
  const r = post({ action: 'sync.push', token, payload: { ops: [{ op_id: crypto.randomUUID(), entity: 'record', id: rid, base_version: 1, data: { project_id: pid, plot_id: plotId, form_id: fid, recorded_at: new Date().toISOString(), data: { h: 250 } } }] } });
  eq(r.data.results[0].item.version, 2);
  eq(sheets[recSheet].getLastRow(), before);
});
t('ชีตขยายแถวอัตโนมัติเมื่อเกิน 1,000 แถว', () => {
  const ops = [];
  for (let i = 0; i < 50; i++) ops.push({ op_id: crypto.randomUUID(), entity: 'record', id: crypto.randomUUID(), base_version: 0, data: { project_id: pid, plot_id: plotId, form_id: fid, recorded_at: new Date().toISOString(), data: { h: i } } });
  for (let k = 0; k < 21; k++) {
    const batch = ops.map((o) => Object.assign({}, o, { op_id: crypto.randomUUID(), id: crypto.randomUUID() }));
    const r = post({ action: 'sync.push', token, payload: { ops: batch } });
    if (!r.ok || r.data.results.some((x) => x.status !== 'applied')) throw new Error('บันทึกไม่สำเร็จ');
  }
  const recSheet = Object.keys(sheets).find((n) => n.startsWith('R_SVT-69_'));
  if (sheets[recSheet].getLastRow() < 1050) throw new Error('แถวไม่ครบ');
  const pulled = post({ action: 'sync.pull', token, payload: {} });
  if (pulled.data.changes[pid].records.length < 1000) throw new Error('ดึงกลับไม่ครบ');
});
t('อัปโหลดรูปลง Drive และอ่านกลับ', () => {
  const png = Buffer.from('fake-image-bytes').toString('base64');
  const fileId = crypto.randomUUID();
  const u = post({ action: 'files.upload', token, payload: { id: fileId, project_id: pid, record_id: rid, mime: 'image/jpeg', data: png } });
  eq(u.ok, true, JSON.stringify(u.error));
  const g = post({ action: 'files.get', token, payload: { id: fileId } });
  eq(g.data.data, png);
});
t('selftest เขียนและอ่านกลับได้', () => {
  const r = post({ action: 'system.selftest', token });
  eq(r.data.read_back_ok, true);
});

console.log(`\n${pass}/${pass + fail} ผ่าน`);
process.exit(fail ? 1 : 0);
