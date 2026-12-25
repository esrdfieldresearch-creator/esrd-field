/* ESRD — เข้าสู่ระบบ / ออกจากระบบ / สิทธิ์ฝั่งหน้าจอ (เซิร์ฟเวอร์ตรวจสิทธิ์ซ้ำทุกครั้ง) */
var Auth = (function () {
  'use strict';
  var reauthOpen = false;
  var wrapKey = null;   // dataKey แบบ extractable (มีเฉพาะหลังพิมพ์รหัสผ่านในรอบนี้) ใช้ห่อใหม่เมื่อเปลี่ยนรหัสผ่าน

  function user() { return Local.meta && Local.meta.user; }

  function restore() {
    return Vault.loadSession().then(function (s) {
      if (!s || !s.key) return false;
      return Local.open(s.uid, s.key).then(function () { return !!Local.meta.user; }).catch(function (e) {
        console.warn('เปิด session เดิมไม่ได้', e);
        return Vault.clearSession().then(function () { return false; });
      });
    });
  }

  function login(code, password, remember) {
    code = String(code || '').trim();
    if (!code || !password) return Promise.reject(new Error('กรุณากรอกรหัสพนักงานและรหัสผ่าน'));
    if (!Sec.available()) return Promise.reject(new Error('เบราว์เซอร์นี้ไม่รองรับการเข้ารหัสข้อมูล กรุณาเปิดผ่าน https หรือใช้ Chrome/Safari รุ่นใหม่'));
    var tryOnline = API.online()
      ? API.call('auth.login', { emp_code: code, password: password }, { token: '' }).catch(function (e) { if (e.network) return null; throw e; })
      : Promise.resolve(null);
    return tryOnline.then(function (res) {
      if (res) {
        return Vault.onlineUnlock(code, password, res.user, res.device_secret).then(function (v) {
          // กรณีหายากมาก: เปิดกุญแจเดิมไม่ได้ทั้งสองทาง → ข้อมูลเก่าในเครื่องอ่านไม่ได้แล้ว ต้องล้างก่อนเริ่มใหม่
          var prep = v.lostOld ? Local.destroy(res.user.id) : Promise.resolve();
          return prep.then(function () { return Local.open(res.user.id, v.dataKey); }).then(function () {
            wrapKey = v.dataKey;
            Local.meta.token = res.token;
            Local.meta.user = res.user;
            Local.meta.deviceSecret = res.device_secret;
            Local.meta.needsReauth = false;
            return Local.saveMeta();
          }).then(function () {
            return remember !== false ? Vault.saveSession(res.user.id, code, v.dataKey) : null;
          }).then(function () { return { online: true, mustChange: res.must_change, lostOld: v.lostOld }; });
        });
      }
      return Vault.offlineUnlock(code, password).then(function (v) {
        return Local.open(v.account.uid, v.dataKey).then(function () {
          wrapKey = v.dataKey;
          if (!Local.meta.user) Local.meta.user = { id: v.account.uid, emp_code: v.account.emp_code, name: v.account.name, role: v.account.role };
          return remember !== false ? Vault.saveSession(v.account.uid, code, v.dataKey) : null;
        }).then(function () { return { online: false }; });
      });
    });
  }

  function logout(opts) {
    opts = opts || {};
    var uid = Local.uid, code = user() && user().emp_code;
    Sync.stopAuto();
    wrapKey = null;
    return Vault.clearSession().then(function () {
      if (opts.wipe && uid) return Local.destroy(uid).then(function () { return code ? Vault.removeAccount(code) : null; });
      Local.close();
    }).then(function () {
      if (window.Photos) Photos.clear();
      location.hash = '';
      App.showLogin();
    });
  }

  /** เข้าสู่ระบบซ้ำเมื่อ token หมดอายุ โดยไม่ต้องออกจากแอป (ข้อมูลในเครื่องไม่หาย) */
  function promptReauth() {
    if (reauthOpen || !user()) return;
    reauthOpen = true;
    var code = user().emp_code;
    var m = UI.modal({
      title: 'เข้าสู่ระบบอีกครั้งเพื่อซิงค์',
      body: '<p class="muted">การเข้าสู่ระบบบนเซิร์ฟเวอร์หมดอายุหรือถูกยกเลิก ข้อมูลที่บันทึกในเครื่องยังอยู่ครบ กรอกรหัสผ่านเพื่อซิงค์ต่อ</p>' +
        '<label class="field"><span>รหัสผ่านของ ' + U.h(code) + '</span><input type="password" id="reauth-pw" autocomplete="current-password"></label>',
      actions: [
        { label: 'ภายหลัง', onClick: function () { return true; } },
        { label: 'เข้าสู่ระบบ', kind: 'primary', onClick: function (close, btn) {
          var pw = document.getElementById('reauth-pw').value;
          UI.busy(btn, true);
          return API.call('auth.login', { emp_code: code, password: pw }, { token: '' }).then(function (res) {
            if (res.user.id !== Local.uid) throw new Error('บัญชีไม่ตรงกับข้อมูลในเครื่อง');
            return Vault.onlineUnlock(code, pw, res.user, res.device_secret, { noCreate: true }).then(function (v) {
              wrapKey = v.dataKey;
              Local.meta.token = res.token; Local.meta.user = res.user; Local.meta.deviceSecret = res.device_secret; Local.meta.needsReauth = false;
              return Local.saveMeta();
            }).then(function () {
              close(); UI.toast('เข้าสู่ระบบแล้ว กำลังซิงค์', 'ok');
              if (res.must_change) forceChangePassword(); else Sync.run({});
            });
          }).catch(function (e) { UI.busy(btn, false); UI.toast(e.message, 'error'); });
        } }
      ]
    });
    m.onClose = function () { reauthOpen = false; };
  }

  function changePassword(oldPw, newPw) {
    var u = user();
    return API.call('auth.changePassword', { old_password: oldPw, new_password: newPw }).then(function (r) {
      Local.meta.token = r.token; Local.meta.user = r.user; Local.meta.needsReauth = false;
      return Local.saveMeta().then(function () {
        // ห่อกุญแจข้อมูลในเครื่องด้วยรหัสผ่านใหม่ เพื่อให้ปลดล็อกแบบออฟไลน์ด้วยรหัสใหม่ได้
        var kp = wrapKey ? Promise.resolve(wrapKey) : Vault.unwrapWithPassword(u.emp_code, oldPw);
        return kp.then(function (k) {
          wrapKey = k;
          return Vault.rewrap(u.emp_code, newPw, r.user, Local.meta.deviceSecret || '', k);
        }).catch(function (e) { console.warn('ห่อกุญแจใหม่ไม่สำเร็จ จะห่อใหม่เมื่อเข้าสู่ระบบออนไลน์ครั้งถัดไป', e); });
      }).then(function () { return r; });
    });
  }

  function forceChangePassword() {
    return UI.modal({
      title: 'ตั้งรหัสผ่านใหม่',
      dismissable: false,
      body: '<p class="muted">เพื่อความปลอดภัย กรุณาตั้งรหัสผ่านหรือ PIN ใหม่ก่อนเริ่มใช้งาน (อย่างน้อย ' + ESRDCore.MIN_PASSWORD + ' ตัว แนะนำ 8 ตัวขึ้นไป)</p>' +
        '<label class="field"><span>รหัสผ่านปัจจุบัน</span><input type="password" id="cp-old" autocomplete="current-password"></label>' +
        '<label class="field"><span>รหัสผ่านใหม่</span><input type="password" id="cp-new" autocomplete="new-password"></label>' +
        '<label class="field"><span>ยืนยันรหัสผ่านใหม่</span><input type="password" id="cp-new2" autocomplete="new-password"></label>',
      actions: [
        { label: 'ออกจากระบบ', onClick: function () { logout(); return true; } },
        { label: 'บันทึกรหัสผ่าน', kind: 'primary', onClick: function (close, btn) {
          var o = document.getElementById('cp-old').value, n = document.getElementById('cp-new').value, n2 = document.getElementById('cp-new2').value;
          if (n !== n2) { UI.toast('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน', 'error'); return; }
          UI.busy(btn, true);
          return changePassword(o, n).then(function () {
            close(); UI.toast('เปลี่ยนรหัสผ่านแล้ว', 'ok'); Sync.run({ silent: true });
          }).catch(function (e) { UI.busy(btn, false); UI.toast(e.message, 'error'); });
        } }
      ]
    });
  }

  return { user: user, restore: restore, login: login, logout: logout, promptReauth: promptReauth, changePassword: changePassword, forceChangePassword: forceChangePassword };
})();

/** สิทธิ์ฝั่งหน้าจอ — ใช้ซ่อน/แสดงปุ่มเท่านั้น การอนุญาตจริงตัดสินที่เซิร์ฟเวอร์ */
var Perm = (function () {
  'use strict';
  function g() { var u = Auth.user(); return u ? u.role : null; }
  function role(pid) {
    if (g() === 'admin') return 'admin';
    return (Local.meta.roles || {})[pid] || null;
  }
  function isAdmin() { return g() === 'admin'; }
  function canCreateProject() { return g() === 'admin' || g() === 'owner'; }
  function canManage(pid) { var r = role(pid); return r === 'admin' || r === 'owner'; }
  function canRecord(pid) { var r = role(pid); return r === 'admin' || r === 'owner' || r === 'researcher'; }
  function canEditRecord(rec) {
    var r = role(rec.project_id);
    if (r === 'admin' || r === 'owner') return true;
    return r === 'researcher' && rec.created_by === Auth.user().id;
  }
  var LABELS = { admin: 'ผู้ดูแลระบบ', owner: 'เจ้าของโครงการ', researcher: 'นักวิจัย', viewer: 'ผู้ชม' };
  return { role: role, isAdmin: isAdmin, canCreateProject: canCreateProject, canManage: canManage, canRecord: canRecord, canEditRecord: canEditRecord, LABELS: LABELS, global: g };
})();
