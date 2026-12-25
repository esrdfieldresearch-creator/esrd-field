/* ESRD — โครงหน้าหลัก เส้นทาง (router) หน้าเข้าสู่ระบบ และการเริ่มระบบ */
var Views = window.Views || {};
var App = (function () {
  'use strict';
  var h = U.h;
  var NAV = [
    { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
    { id: 'projects', label: 'โครงการวิจัย', icon: 'folder-kanban' },
    { id: 'plots', label: 'แปลงวิจัย', icon: 'map-pin' },
    { id: 'layout', label: 'ผังแปลงทดลอง', icon: 'grid-3x3' },
    { id: 'record', label: 'บันทึกข้อมูล', icon: 'clipboard-pen' },
    { id: 'map', label: 'แผนที่ GIS', icon: 'map' },
    { id: 'history', label: 'ประวัติการบันทึก', icon: 'history' },
    { id: 'reports', label: 'รายงานและวิเคราะห์', icon: 'chart-column' },
    { id: 'forms', label: 'จัดการแบบฟอร์ม', icon: 'list-checks' },
    { id: 'users', label: 'จัดการผู้ใช้งาน', icon: 'users', admin: true },
    { id: 'settings', label: 'ตั้งค่าระบบ', icon: 'settings' }
  ];
  var current = null, currentName = '', params = {};

  // ---------------------------------------------------------------- boot
  function boot() {
    document.getElementById('btn-menu').innerHTML = icon('menu');
    registerSW();
    var p = API.isDemo ? DemoServer.init() : Promise.resolve();
    p.then(function () { return Auth.restore(); }).then(function (ok) {
      if (ok) enter(); else showLogin();
    }).catch(function (e) {
      console.error(e);
      showLogin();
      UI.toast('เริ่มระบบไม่สำเร็จ: ' + e.message, 'error');
    });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }

  function registerSW() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(nw);
        });
      });
      setInterval(function () { reg.update().catch(function () {}); }, 60 * 60000);
    }).catch(function (e) { console.warn('ลงทะเบียน Service Worker ไม่สำเร็จ', e); });
    // โหลดหน้าใหม่เฉพาะเมื่ออัปเดตเวอร์ชัน (ครั้งแรกที่ติดตั้ง Service Worker ไม่ต้องโหลดใหม่ เพื่อไม่ให้ฟอร์มที่กำลังกรอกหาย)
    var hadController = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || reloaded) return;
      if (window.Views && Views.record && Views.record.isDirty && Views.record.isDirty()) return;
      reloaded = true; location.reload();
    });
  }
  function showUpdateBanner(worker) {
    var b = document.getElementById('banner');
    b.hidden = false;
    b.className = 'banner banner-info';
    b.innerHTML = icon('refresh-cw', 18) + '<span>มีแอปเวอร์ชันใหม่</span><button class="btn btn-primary sm" id="btn-update">อัปเดตเดี๋ยวนี้</button>';
    document.getElementById('btn-update').onclick = function () { worker.postMessage({ type: 'SKIP_WAITING' }); };
  }

  // ---------------------------------------------------------------- login
  function showLogin() {
    document.getElementById('app').hidden = true;
    var el = document.getElementById('login-screen');
    el.hidden = false;
    Vault.listAccounts().catch(function () { return []; }).then(function (accs) {
      el.innerHTML =
        '<div class="login-art" aria-hidden="true"><div class="rows"></div><div class="login-art-text"><strong>ESRD Field Research</strong><span>บันทึกข้อมูลแปลงอ้อยได้แม้ไม่มีสัญญาณ แล้วซิงค์เมื่อกลับมาออนไลน์</span></div></div>' +
        '<form class="login-card" id="login-form" autocomplete="on" novalidate>' +
        '<img src="icons/favicon.svg" alt="" width="56" height="56" class="login-logo">' +
        '<h1>เข้าสู่ระบบ</h1><p class="muted">ระบบจัดการโครงการวิจัยและข้อมูลภาคสนามอ้อย</p>' +
        (accs.length ? '<div class="acc-pick">' + accs.map(function (a) { return '<button type="button" class="acc" data-code="' + h(a.emp_code) + '">' + icon('smartphone', 16) + h(a.emp_code) + ' · ' + h(a.name) + '</button>'; }).join('') + '</div>' : '') +
        '<label class="field"><span>รหัสพนักงาน</span><input name="code" id="login-code" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>' +
        '<label class="field"><span>รหัสผ่านหรือ PIN</span><input name="password" id="login-pw" type="password" autocomplete="current-password" required></label>' +
        '<label class="check"><input type="checkbox" id="login-remember" checked><span>จดจำการเข้าสู่ระบบบนเครื่องนี้</span></label>' +
        '<button class="btn btn-primary btn-block btn-lg" type="submit" id="login-btn">' + icon('lock', 18) + '<span>เข้าสู่ระบบ</span></button>' +
        '<p class="login-net" id="login-net"></p>' +
        (API.isDemo ? '<div class="demo-box"><strong>โหมดทดลองใช้ (ข้อมูลตัวอย่างสมมติ)</strong><p>รหัสผ่านทุกบัญชี: <code>' + DemoServer.DEMO_PASSWORD + '</code></p><div class="demo-accs">' +
          DemoServer.DEMO_USERS.map(function (u) { return '<button type="button" class="acc" data-code="' + u.emp_code + '" data-demo="1">' + h(u.emp_code) + ' · ' + h(Perm.LABELS[u.role]) + '</button>'; }).join('') +
          '</div><p class="small muted">ยังไม่ได้เชื่อม Google Sheets — ตั้งค่า API_URL ใน js/config.js เพื่อใช้งานจริง</p>' +
          (window.top !== window.self ? '<p class="small warn-text">กำลังแสดงในกรอบตัวอย่าง: การดาวน์โหลด Excel/CSV, พิมพ์ PDF, GPS, ติดตั้งแอป และแผนที่พื้นหลังถูกกรอบแสดงผลปิดไว้ ฟังก์ชันเหล่านี้ใช้ได้ครบเมื่อนำขึ้น GitHub Pages</p>' : '') + '</div>' : '') +
        '</form>';
      var net = document.getElementById('login-net');
      net.innerHTML = API.online() ? icon('wifi', 14) + ' ออนไลน์' : icon('wifi-off', 14) + ' ออฟไลน์ — เข้าสู่ระบบได้เฉพาะบัญชีที่เคยใช้บนเครื่องนี้';
      el.querySelectorAll('.acc').forEach(function (b) {
        b.onclick = function () {
          document.getElementById('login-code').value = b.getAttribute('data-code');
          if (b.getAttribute('data-demo')) document.getElementById('login-pw').value = DemoServer.DEMO_PASSWORD;
          document.getElementById('login-pw').focus();
        };
      });
      document.getElementById('login-form').onsubmit = function (e) {
        e.preventDefault();
        var btn = document.getElementById('login-btn');
        UI.busy(btn, true);
        Auth.login(document.getElementById('login-code').value, document.getElementById('login-pw').value, document.getElementById('login-remember').checked)
          .then(function (r) {
            UI.busy(btn, false);
            if (!r.online) UI.toast('เข้าสู่ระบบแบบออฟไลน์ ข้อมูลจะซิงค์เมื่อมีอินเทอร์เน็ต', 'warn');
            if (r.lostOld) UI.toast('ข้อมูลเก่าในเครื่องที่เปิดไม่ได้ถูกล้าง และดาวน์โหลดใหม่จากเซิร์ฟเวอร์', 'warn');
            enter(r.mustChange);
          }).catch(function (er) { UI.busy(btn, false); UI.toast(er.message, 'error'); });
      };
    });
  }

  function enter(mustChange) {
    var ls = document.getElementById('login-screen');
    ls.hidden = true;
    ls.innerHTML = '';   // ไม่ทิ้งรหัสผ่านไว้ใน DOM
    document.getElementById('app').hidden = false;
    renderNav();
    renderProjectSelect();
    renderSync();
    Sync.startAuto();
    if (!location.hash || location.hash === '#') location.hash = '#/dashboard';
    route();
    if (mustChange || (Auth.user() && Auth.user().must_change)) Auth.forceChangePassword();
    else if (API.online()) Sync.run({ silent: true });
  }

  // ---------------------------------------------------------------- chrome
  function renderNav() {
    var u = Auth.user();
    var items = NAV.filter(function (n) { return !n.admin || Perm.isAdmin(); });
    document.getElementById('nav').innerHTML = items.map(function (n) {
      return '<a href="#/' + n.id + '" data-nav="' + n.id + '">' + icon(n.icon, 20) + '<span>' + h(n.label) + '</span>' + (n.id === 'history' ? '<b class="nav-badge" id="nav-badge" hidden></b>' : '') + '</a>';
    }).join('');
    document.getElementById('side-user').innerHTML = '<div class="avatar">' + h((u.name || u.emp_code || '?').slice(0, 1)) + '</div><div class="who"><strong>' + h(u.name) + '</strong><small>' + h(u.emp_code) + ' · ' + h(Perm.LABELS[u.role] || u.role) + '</small></div>' +
      '<button class="icon-btn" id="btn-logout" aria-label="ออกจากระบบ" title="ออกจากระบบ">' + icon('log-out') + '</button>';
    document.getElementById('btn-logout').onclick = confirmLogout;
    document.getElementById('bottomnav').innerHTML =
      '<a href="#/dashboard" data-nav="dashboard">' + icon('layout-dashboard') + '<span>ภาพรวม</span></a>' +
      '<a href="#/plots" data-nav="plots">' + icon('map-pin') + '<span>แปลง</span></a>' +
      '<a href="#/record" data-nav="record" class="bn-main">' + icon('clipboard-pen', 26) + '<span>บันทึก</span></a>' +
      '<a href="#/map" data-nav="map">' + icon('map') + '<span>แผนที่</span></a>' +
      '<button type="button" id="bn-more">' + icon('menu') + '<span>เมนู</span></button>';
    document.getElementById('bn-more').onclick = openDrawer;
    document.getElementById('btn-menu').onclick = openDrawer;
    document.getElementById('scrim').onclick = closeDrawer;
    document.getElementById('nav').onclick = function (e) { if (e.target.closest('a')) closeDrawer(); };
  }
  function openDrawer() { document.body.classList.add('drawer-open'); }
  function closeDrawer() { document.body.classList.remove('drawer-open'); }

  function confirmLogout() {
    var c = Sync.counts();
    var pending = c.pending + c.conflict + c.error;
    var body = '<p>ออกจากระบบบนเครื่องนี้?</p>' +
      (pending ? '<p class="warn-text">' + icon('triangle-alert', 16) + ' มีข้อมูลที่ยังไม่ซิงค์ ' + pending + ' รายการ ข้อมูลจะยังอยู่ในเครื่องแบบเข้ารหัส และจะเปิดได้เมื่อคุณเข้าสู่ระบบอีกครั้งเท่านั้น</p>' : '<p class="muted">ข้อมูลในเครื่องจะถูกล็อกด้วยรหัสผ่านของคุณ ผู้ใช้อื่นบนเครื่องนี้เปิดดูไม่ได้</p>');
    UI.modal({
      title: 'ออกจากระบบ', size: 'sm', body: body,
      actions: [
        { label: 'ยกเลิก', onClick: function () { return true; } },
        pending && API.online() ? { label: 'ซิงค์ก่อน', icon: 'refresh-cw', onClick: function (close) { close(); Sync.run({}); } } : null,
        { label: 'ออกจากระบบ', kind: 'danger', onClick: function () { Auth.logout(); return true; } }
      ].filter(Boolean)
    });
  }

  function projects() { return U.sortBy(Local.list('project'), function (p) { return p.code; }); }
  function renderProjectSelect() {
    var sel = document.getElementById('project-select');
    var list = projects();
    var cur = Local.meta.currentProject || '';
    if (cur && !Local.get('project', cur)) cur = '';
    if (!cur && list.length === 1) cur = list[0].id;
    Local.meta.currentProject = cur;
    sel.innerHTML = '<option value="">ทุกโครงการ (' + list.length + ')</option>' + list.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === cur ? ' selected' : '') + '>' + h(p.code + ' · ' + p.name) + '</option>';
    }).join('');
    sel.onchange = function () { setProject(sel.value); };
  }
  function setProject(pid) {
    Local.meta.currentProject = pid || '';
    Local.saveMeta();
    renderProjectSelect();
    route();
  }
  function project() { var id = Local.meta.currentProject; return id ? Local.get('project', id) : null; }

  function renderSync() {
    var btn = document.getElementById('sync-btn');
    var c = Sync.counts(), online = API.online(), running = Sync.state.running;
    var n = c.pending + c.files;
    var cls = 'sync-btn ' + (running ? 'is-running' : !online ? 'is-offline' : c.conflict || c.error ? 'is-alert' : n ? 'is-pending' : 'is-ok');
    btn.className = cls;
    var label = running ? (Sync.state.progress || 'กำลังซิงค์…') : !online ? 'ออฟไลน์' : c.conflict ? 'ขัดแย้ง ' + c.conflict : c.error ? 'ผิดพลาด ' + c.error : n ? 'รอซิงค์ ' + n : 'ซิงค์แล้ว';
    btn.innerHTML = '<span class="dot"></span>' + icon(running ? 'refresh-cw' : online ? 'cloud-upload' : 'cloud-off', 18, running ? 'spin' : '') + '<span class="sync-label">' + h(label) + '</span>';
    btn.title = 'ซิงค์ล่าสุด: ' + U.fmtRel(Local.meta.lastSync) + (Local.meta.lastSyncError ? '\nข้อผิดพลาดล่าสุด: ' + Local.meta.lastSyncError : '');
    btn.onclick = function () {
      if (!API.online()) return UI.toast('ออฟไลน์อยู่ ข้อมูลถูกเก็บในเครื่องแล้ว จะซิงค์อัตโนมัติเมื่อมีอินเทอร์เน็ต', 'warn');
      Sync.run({});
    };
    var badge = document.getElementById('nav-badge');
    if (badge) { var t = c.pending + c.conflict + c.error; badge.hidden = !t; badge.textContent = t; }
    var banner = document.getElementById('banner');
    if (!banner.querySelector('#btn-update')) {
      if (Local.meta.needsReauth) {
        banner.hidden = false; banner.className = 'banner banner-warn';
        banner.innerHTML = icon('key-round', 18) + '<span>ต้องเข้าสู่ระบบอีกครั้งเพื่อซิงค์ (ข้อมูลในเครื่องยังอยู่ครบ)</span><button class="btn btn-primary sm" id="btn-reauth">เข้าสู่ระบบ</button>';
        document.getElementById('btn-reauth').onclick = Auth.promptReauth;
      } else if (API.isDemo && DemoServer.isOffline()) {
        banner.hidden = false; banner.className = 'banner banner-muted';
        banner.innerHTML = icon('wifi-off', 18) + '<span>โหมดเดโม: กำลังจำลองการออฟไลน์ (ปิดได้ที่ ตั้งค่าระบบ)</span>';
      } else banner.hidden = true;
    }
  }
  Sync.on(function () { if (Local.isOpen()) renderSync(); });
  window.addEventListener('online', function () { if (Local.isOpen()) renderSync(); });
  window.addEventListener('offline', function () { if (Local.isOpen()) renderSync(); });

  // ---------------------------------------------------------------- router
  function parseHash() {
    var hs = location.hash.replace(/^#\/?/, '');
    var parts = hs.split('?'), name = parts[0] || 'dashboard', q = {};
    (parts[1] || '').split('&').forEach(function (kv) { if (!kv) return; var p = kv.split('='); q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
    return { name: name, params: q };
  }
  function go(name, q) {
    var qs = q ? Object.keys(q).filter(function (k) { return q[k] !== undefined && q[k] !== null && q[k] !== ''; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(q[k]); }).join('&') : '';
    location.hash = '#/' + name + (qs ? '?' + qs : '');
  }
  var lastHash = '', reverting = false;
  function route() {
    if (!Local.isOpen()) return;
    if (reverting) { reverting = false; return; }
    if (current && current.isDirty && current.isDirty() && lastHash && location.hash !== lastHash) {
      var target = location.hash, leaving = current;
      reverting = true; location.hash = lastHash;
      UI.confirm('มีข้อมูลที่กรอกไว้แต่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้หรือไม่?', { okLabel: 'ออกโดยไม่บันทึก', cancelLabel: 'กลับไปกรอกต่อ', danger: true })
        .then(function (ok) { if (ok) { leaving.clearDirty(); location.hash = target; } });
      return;
    }
    if (current && current.clearDirty && location.hash !== lastHash) current.clearDirty();
    lastHash = location.hash;
    var r = parseHash();
    var view = Views[r.name];
    if (!view || (r.name === 'users' && !Perm.isAdmin())) { go('dashboard'); return; }
    if (current && current.destroy) try { current.destroy(); } catch (e) { console.error(e); }
    UI.destroyCharts();
    current = view; currentName = r.name; params = r.params;
    var nav = NAV.filter(function (n) { return n.id === r.name; })[0];
    document.getElementById('page-title').textContent = nav ? nav.label : '';
    document.title = (nav ? nav.label + ' · ' : '') + 'ESRD Field Research';
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === r.name); a.setAttribute('aria-current', a.getAttribute('data-nav') === r.name ? 'page' : 'false'); });
    var main = document.getElementById('main');
    main.scrollTop = 0; window.scrollTo(0, 0);
    main.className = 'main view-' + r.name;
    try { view.render(main, r.params); } catch (e) { console.error(e); main.innerHTML = UI.empty('circle-alert', 'แสดงหน้านี้ไม่สำเร็จ', e.message); }
    renderSync();
  }
  window.addEventListener('hashchange', route);

  /** เรียกหลังซิงค์ — แสดงผลใหม่เฉพาะหน้าที่ไม่ได้กำลังกรอกข้อมูล */
  function refresh(fromSync) {
    if (!Local.isOpen()) return;
    renderProjectSelect();
    renderNav();
    if (fromSync && current && current.keepOnSync) { if (current.onSync) current.onSync(); }
    else if (current) { var y = window.scrollY; route(); window.scrollTo(0, y); }
    renderSync();
  }

  /** ส่วนหัวหน้าที่ต้องเลือกโครงการ */
  function needProject(main, what) {
    main.innerHTML = UI.empty('folder-kanban', 'เลือกโครงการก่อน', 'หน้า' + what + 'แสดงเฉพาะข้อมูลของโครงการที่เลือก') +
      '<div class="pick-list">' + projects().map(function (p) {
        return '<button class="pick-project" data-pid="' + p.id + '"><strong>' + h(p.code) + '</strong><span>' + h(p.name) + '</span>' + UI.roleChip(Perm.role(p.id)) + '</button>';
      }).join('') + '</div>';
    main.querySelectorAll('[data-pid]').forEach(function (b) { b.onclick = function () { setProject(b.getAttribute('data-pid')); }; });
  }

  document.addEventListener('DOMContentLoaded', boot);

  return { showLogin: showLogin, enter: enter, go: go, route: route, refresh: refresh, project: project, projects: projects, setProject: setProject,
    needProject: needProject, params: function () { return params; }, current: function () { return currentName; }, renderSync: renderSync };
})();
