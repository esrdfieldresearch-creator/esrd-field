/**
 * ESRD Field Research — Google Apps Script Backend
 * --------------------------------------------------------------------------
 * วิธีใช้ (รายละเอียดใน docs/DEPLOY.md):
 *   1) สร้าง Google Sheets ใหม่ → ส่วนขยาย → Apps Script
 *   2) วางไฟล์นี้เป็น Code.gs และสร้างไฟล์ Core.gs วางโค้ดจาก backend/Core.gs
 *   3) เลือกฟังก์ชัน setup แล้วกด "เรียกใช้" (Run) → อนุญาตสิทธิ์ → ดูรหัสผ่านผู้ดูแลใน "บันทึกการดำเนินการ"
 *   4) ทำให้ใช้งานได้ (Deploy) → การทำให้ใช้งานได้รายการใหม่ → เว็บแอป
 *      - ดำเนินการในฐานะ: ฉัน (Me)
 *      - ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน (Anyone)
 *   5) คัดลอก URL ที่ลงท้ายด้วย /exec ไปใส่ใน js/config.js
 *
 * ความปลอดภัย:
 *   - ความลับ (TOKEN_SECRET, PEPPER) ถูกสร้างแบบสุ่มและเก็บใน Script Properties เท่านั้น ไม่อยู่ในโค้ด
 *   - รหัสผ่านเก็บเป็น salted + peppered HMAC-SHA256 หลายรอบ
 *   - ทุกคำขอ (ยกเว้น ping/login) ต้องมี token ที่ลงลายเซ็นจากเซิร์ฟเวอร์ และตรวจสิทธิ์ที่เซิร์ฟเวอร์ทุกครั้ง
 *   - รูปภาพเก็บในโฟลเดอร์ Google Drive ส่วนตัว (ไม่แชร์สาธารณะ) อ่านผ่าน API ที่ตรวจสิทธิ์
 */

// ======================================================================= Web App entry points

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e && e.postData ? e.postData.contents : '');
  } catch (err) {
    return json_({ ok: false, error: { code: 'BAD_JSON', message: 'รูปแบบข้อมูลไม่ใช่ JSON' } });
  }
  return json_(getCore_().handle(req));
}

function doGet(e) {
  // ใช้ตรวจว่า Web App ทำงาน: เปิด URL /exec ในเบราว์เซอร์จะเห็นข้อความนี้
  return json_(getCore_().handle({ action: 'system.ping' }));
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ======================================================================= Setup & maintenance

/** รันครั้งแรกครั้งเดียว: สร้างชีต, ความลับ, โฟลเดอร์รูป และบัญชีผู้ดูแล */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss && !props.getProperty('SPREADSHEET_ID')) {
    throw new Error('กรุณาสร้างสคริปต์จากเมนู ส่วนขยาย → Apps Script ภายใน Google Sheets');
  }
  if (ss) props.setProperty('SPREADSHEET_ID', ss.getId());
  if (!props.getProperty('TOKEN_SECRET')) props.setProperty('TOKEN_SECRET', GASPlatform_.randomHex(32));
  if (!props.getProperty('PEPPER')) props.setProperty('PEPPER', GASPlatform_.randomHex(32));
  if (!props.getProperty('PHOTO_FOLDER_ID')) {
    var folder = DriveApp.createFolder('ESRD_Field_Photos (ห้ามแชร์สาธารณะ)');
    props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  }
  var core = getCore_();
  core.ensureSchema();
  var password = randomPassword_();
  var admin = core.bootstrapAdmin(password, 'admin');
  var sheet1 = getSpreadsheet_().getSheetByName('Sheet1') || getSpreadsheet_().getSheetByName('ชีต1');
  if (sheet1 && getSpreadsheet_().getSheets().length > 1 && sheet1.getLastRow() === 0) getSpreadsheet_().deleteSheet(sheet1);

  var msg;
  if (admin) {
    msg = 'ติดตั้งสำเร็จ\n\nบัญชีผู้ดูแลระบบ\nรหัสพนักงาน: admin\nรหัสผ่านชั่วคราว: ' + password +
      '\n\nจดรหัสนี้ไว้ ระบบจะบังคับให้เปลี่ยนเมื่อเข้าสู่ระบบครั้งแรก';
  } else {
    msg = 'ตรวจสอบโครงสร้างเรียบร้อย (มีผู้ดูแลระบบอยู่แล้ว ไม่ได้สร้างบัญชีใหม่)';
  }
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (err) { /* รันจากหน้าแก้ไขสคริปต์ ให้ดูที่บันทึกการดำเนินการ */ }
  return msg;
}

/** กู้คืนบัญชี admin หากลืมรหัสผ่าน: รันจากหน้าแก้ไขสคริปต์ แล้วดูรหัสใหม่ในบันทึกการดำเนินการ */
function resetAdminPassword() {
  var password = randomPassword_();
  getCore_().resetPasswordInternal('admin', password);
  var msg = 'รีเซ็ตรหัสผ่าน admin แล้ว\nรหัสผ่านชั่วคราว: ' + password;
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (err) {}
  return msg;
}

/** เมนูในหน้า Google Sheets */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('ESRD')
    .addItem('ติดตั้ง/ตรวจสอบโครงสร้าง (setup)', 'setup')
    .addItem('รีเซ็ตรหัสผ่าน admin', 'resetAdminPassword')
    .addToUi();
}

function randomPassword_() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  var hex = GASPlatform_.randomHex(24), out = '';
  for (var i = 0; i < 12; i++) out += chars.charAt(parseInt(hex.substr(i * 2, 2), 16) % chars.length);
  return out;
}

// ======================================================================= Core wiring

var CORE_ = null;
function getCore_() {
  if (!CORE_) CORE_ = ESRDCore.create(GASPlatform_, new SheetsStore_(getSpreadsheet_()));
  return CORE_;
}

function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('ยังไม่ได้รัน setup');
  return ss;
}

var GASPlatform_ = {
  now: function () { return Date.now(); },
  uuid: function () { return Utilities.getUuid(); },
  randomHex: function (nBytes) {
    var s = '';
    while (s.length < nBytes * 2) s += Utilities.getUuid().replace(/-/g, '');
    return s.slice(0, nBytes * 2);
  },
  hmacHex: function (key, msg) {
    var bytes = Utilities.computeHmacSha256Signature(String(msg), String(key), Utilities.Charset.UTF_8);
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      var b = (bytes[i] + 256) % 256;
      out += (b < 16 ? '0' : '') + b.toString(16);
    }
    return out;
  },
  secret: function (name) {
    if (!GASPlatform_._props) GASPlatform_._props = PropertiesService.getScriptProperties().getProperties();
    return GASPlatform_._props[name] || '';
  },
  withLock: function (fn) {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) {
      var e = new Error('ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่น กรุณาลองใหม่อีกครั้ง');
      e.code = 'BUSY';
      throw e;
    }
    try {
      var result = fn();
      SpreadsheetApp.flush(); // ยืนยันว่าเขียนลงชีตจริงก่อนตอบกลับ
      return result;
    } finally {
      lock.releaseLock();
    }
  },
  saveFile: function (meta, b64) {
    var folderId = PropertiesService.getScriptProperties().getProperty('PHOTO_FOLDER_ID');
    var folder = DriveApp.getFolderById(folderId);
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), meta.mime, meta.name);
    var file = folder.createFile(blob);
    file.setDescription('ESRD project ' + meta.project_id + ' file ' + meta.id);
    return file.getId();
  },
  readFile: function (driveId) {
    var blob = DriveApp.getFileById(driveId).getBlob();
    return { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
  }
};

// ======================================================================= SheetsStore

/**
 * เก็บข้อมูลในชีตแบบหัวตารางแถวที่ 1 คอลัมน์แรกเป็น id ทุกค่าบันทึกเป็นข้อความ (Plain text)
 * เพื่อไม่ให้ Google Sheets แปลงวันที่/ตัวเลขเอง
 */
function SheetsStore_(ss) {
  this.ss = ss;
  this.cache = {};   // name -> { header, rows, index }
}

SheetsStore_.prototype.sheet_ = function (name) { return this.ss.getSheetByName(name); };

SheetsStore_.prototype.ensureTable = function (name, cols) {
  var sh = this.sheet_(name);
  if (!sh) sh = this.ss.insertSheet(name);
  var lastCol = sh.getLastColumn();
  var header = lastCol > 0 ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  var missing = cols.filter(function (c) { return header.indexOf(c) < 0; });
  if (missing.length) {
    sh.getRange(1, header.length + 1, 1, missing.length).setValues([missing]);
    header = header.concat(missing);
  }
  var maxCols = sh.getMaxColumns();
  if (maxCols < header.length) sh.insertColumnsAfter(maxCols, header.length - maxCols);
  sh.getRange(1, 1, sh.getMaxRows(), header.length).setNumberFormat('@');
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold').setBackground('#e7efe6');
  sh.setFrozenRows(1);
  delete this.cache[name];
};

SheetsStore_.prototype.hasTable = function (name) { return !!this.sheet_(name); };

SheetsStore_.prototype.load_ = function (name) {
  if (this.cache[name]) return this.cache[name];
  var sh = this.sheet_(name);
  if (!sh) return null;
  var values = sh.getDataRange().getValues();
  var header = (values[0] || []).map(String);
  var rows = [], index = {};
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (row[0] === '' || row[0] === null) continue;
    var obj = {};
    for (var c = 0; c < header.length; c++) obj[header[c]] = fromCell_(row[c]);
    index[obj.id] = r + 1; // หมายเลขแถวจริงในชีต
    rows.push(obj);
  }
  this.cache[name] = { sheet: sh, header: header, rows: rows, index: index };
  return this.cache[name];
};

SheetsStore_.prototype.all = function (name) {
  var t = this.load_(name);
  return t ? t.rows.map(function (r) { return shallow_(r); }) : [];
};

SheetsStore_.prototype.get = function (name, id) {
  var t = this.load_(name);
  if (!t || !(id in t.index)) return null;
  for (var i = 0; i < t.rows.length; i++) if (t.rows[i].id === id) return shallow_(t.rows[i]);
  return null;
};

SheetsStore_.prototype.insert = function (name, obj) {
  var t = this.load_(name);
  if (!t) throw new Error('ไม่พบชีต ' + name);
  if (obj.id in t.index) throw new Error('รหัสซ้ำในชีต ' + name);
  var sh = t.sheet;
  var rowNum = sh.getLastRow() + 1;
  if (rowNum > sh.getMaxRows()) {
    sh.insertRowsAfter(sh.getMaxRows(), 500);
    sh.getRange(rowNum, 1, 500, t.header.length).setNumberFormat('@');
  }
  var values = t.header.map(function (h) { return toCell_(obj[h]); });
  var range = sh.getRange(rowNum, 1, 1, t.header.length);
  range.setNumberFormat('@');
  range.setValues([values]);
  var stored = {};
  t.header.forEach(function (h) { stored[h] = obj[h] === undefined || obj[h] === null ? '' : String(obj[h]); });
  t.rows.push(stored);
  t.index[obj.id] = rowNum;
};

SheetsStore_.prototype.update = function (name, obj) {
  var t = this.load_(name);
  if (!t || !(obj.id in t.index)) throw new Error('ไม่พบแถว ' + obj.id + ' ในชีต ' + name);
  var rowNum = t.index[obj.id];
  var current = null;
  for (var i = 0; i < t.rows.length; i++) if (t.rows[i].id === obj.id) { current = t.rows[i]; break; }
  for (var k in obj) if (t.header.indexOf(k) >= 0) current[k] = obj[k] === undefined || obj[k] === null ? '' : String(obj[k]);
  var values = t.header.map(function (h) { return toCell_(current[h]); });
  t.sheet.getRange(rowNum, 1, 1, t.header.length).setValues([values]);
};

function shallow_(o) { var r = {}; for (var k in o) r[k] = o[k]; return r; }

function toCell_(v) {
  if (v === undefined || v === null) return '';
  v = String(v);
  // ป้องกันข้อความถูกตีความเป็นสูตร (formula injection)
  if (/^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function fromCell_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : v.toISOString();
  if (typeof v === 'boolean') return v ? '1' : '';
  v = String(v);
  if (/^'[=+\-@]/.test(v)) return v.slice(1);
  return v;
}
