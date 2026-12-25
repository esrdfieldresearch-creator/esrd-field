/**
 * ESRD — ติดต่อ Backend
 * - โหมดจริง: POST ไปยัง Google Apps Script Web App ด้วย Content-Type: text/plain (เป็น "simple request" จึงไม่มี CORS preflight)
 *   แล้ว "อ่านผลลัพธ์จริง" ทุกครั้ง ไม่ใช้ mode:'no-cors' — ถ้าไม่ได้ JSON ที่ ok:true ถือว่าไม่สำเร็จ
 * - โหมดเดโม: ส่งให้ DemoServer ในเบราว์เซอร์ (logic เดียวกัน)
 */
var API = (function () {
  'use strict';
  var CFG = window.ESRD_CONFIG || {};
  var isDemo = !CFG.API_URL;
  var APP_VERSION = '1.0.0';

  function ApiError(code, message, network) {
    var e = new Error(message); e.code = code; e.network = !!network; return e;
  }

  function online() {
    if (isDemo) return !DemoServer.isOffline() && navigator.onLine !== false;
    return navigator.onLine !== false;
  }

  function call(action, payload, opts) {
    opts = opts || {};
    var body = { action: action, token: opts.token !== undefined ? opts.token : (Local.meta && Local.meta.token) || '', payload: payload || {},
      client: { app: APP_VERSION, device: (Local.meta && Local.meta.deviceId) || '' } };
    if (isDemo) {
      return new Promise(function (r) { setTimeout(r, 120 + Math.random() * 220); })
        .then(function () { return DemoServer.handle(body); })
        .catch(function (e) { throw ApiError('NETWORK', e.message || 'เชื่อมต่อไม่ได้', true); })
        .then(unwrap);
    }
    if (navigator.onLine === false) return Promise.reject(ApiError('NETWORK', 'ไม่มีการเชื่อมต่ออินเทอร์เน็ต', true));
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, opts.timeout || 60000);
    return fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) throw ApiError('HTTP_' + res.status, 'เซิร์ฟเวอร์ตอบกลับผิดปกติ (HTTP ' + res.status + ')', res.status >= 500);
      return res.text();
    }, function (err) {
      clearTimeout(timer);
      throw ApiError('NETWORK', err && err.name === 'AbortError' ? 'เซิร์ฟเวอร์ตอบช้าเกินกำหนด' : 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', true);
    }).then(function (text) {
      var json;
      try { json = JSON.parse(text); } catch (e) {
        throw ApiError('BAD_RESPONSE', 'เซิร์ฟเวอร์ไม่ได้ตอบเป็นข้อมูล JSON — ตรวจสอบว่า Deploy เป็น Web App ที่ "ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน" และ URL ลงท้ายด้วย /exec');
      }
      return unwrap(json);
    });
  }

  function unwrap(json) {
    if (!json || typeof json !== 'object') throw ApiError('BAD_RESPONSE', 'รูปแบบคำตอบจากเซิร์ฟเวอร์ไม่ถูกต้อง');
    if (json.ok !== true) {
      var er = json.error || {};
      throw ApiError(er.code || 'SERVER_ERROR', er.message || 'เซิร์ฟเวอร์แจ้งข้อผิดพลาด', er.code === 'BUSY');
    }
    return json.data;
  }

  function isAuthError(e) { return e && /^AUTH_/.test(e.code || ''); }

  return { call: call, online: online, isDemo: isDemo, isAuthError: isAuthError, ApiError: ApiError, VERSION: APP_VERSION };
})();
