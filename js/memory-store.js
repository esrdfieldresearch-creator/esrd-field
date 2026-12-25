/**
 * MemoryStore — ตารางในหน่วยความจำ ใช้ interface เดียวกับ SheetsStore ของ Apps Script
 * ใช้ในโหมดเดโม (บันทึกถาวรลง IndexedDB ผ่าน onChange) และในชุดทดสอบ
 */
var MemoryStore = (function () {
  'use strict';
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function MemoryStore(initial, onChange) {
    this.tables = initial ? clone(initial) : {};
    this.onChange = onChange || null;
  }
  MemoryStore.prototype._t = function (name) {
    var t = this.tables[name];
    if (!t) throw new Error('ไม่พบตาราง ' + name);
    return t;
  };
  MemoryStore.prototype._changed = function (name) { if (this.onChange) this.onChange(name); };
  MemoryStore.prototype.ensureTable = function (name, cols) {
    if (!this.tables[name]) this.tables[name] = { cols: cols.slice(), rows: [] };
    else cols.forEach(function (c) { if (this.tables[name].cols.indexOf(c) < 0) this.tables[name].cols.push(c); }, this);
    this._changed(name);
  };
  MemoryStore.prototype.hasTable = function (name) { return !!this.tables[name]; };
  MemoryStore.prototype.all = function (name) {
    if (!this.tables[name]) return [];
    return this.tables[name].rows.map(function (r) { return Object.assign({}, r); });
  };
  MemoryStore.prototype.get = function (name, id) {
    if (!this.tables[name]) return null;
    var rows = this.tables[name].rows;
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return Object.assign({}, rows[i]);
    return null;
  };
  MemoryStore.prototype._norm = function (t, obj) {
    // เก็บทุกค่าเป็นข้อความ เหมือน Google Sheets ที่ตั้งรูปแบบเป็น Plain text
    var out = {};
    t.cols.forEach(function (c) {
      var v = obj[c];
      out[c] = v === undefined || v === null ? '' : String(v);
    });
    return out;
  };
  MemoryStore.prototype.insert = function (name, obj) {
    var t = this._t(name);
    if (obj.id && this.get(name, obj.id)) throw new Error('รหัสซ้ำในตาราง ' + name + ': ' + obj.id);
    t.rows.push(this._norm(t, obj));
    this._changed(name);
  };
  MemoryStore.prototype.update = function (name, obj) {
    var t = this._t(name);
    for (var i = 0; i < t.rows.length; i++) {
      if (t.rows[i].id === obj.id) {
        var merged = Object.assign({}, t.rows[i]);
        for (var k in obj) if (t.cols.indexOf(k) >= 0) merged[k] = obj[k] === undefined || obj[k] === null ? '' : String(obj[k]);
        t.rows[i] = merged;
        this._changed(name);
        return;
      }
    }
    throw new Error('ไม่พบแถว ' + obj.id + ' ในตาราง ' + name);
  };
  MemoryStore.prototype.dump = function () { return clone(this.tables); };
  return MemoryStore;
})();

if (typeof module !== 'undefined' && module.exports) module.exports = MemoryStore;
