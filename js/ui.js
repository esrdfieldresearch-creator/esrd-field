/* ESRD — ชุดเครื่องมือหน้าจอ: modal, toast, ฟอร์ม, แผนที่เลือกพิกัด, รูปภาพ, กราฟ */
var UI = (function () {
  'use strict';
  var h = U.h;
  var charts = [];
  var modalStack = [];

  function toast(msg, type) {
    var root = document.getElementById('toast-root');
    var el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = icon(type === 'ok' ? 'circle-check' : type === 'error' ? 'circle-alert' : type === 'warn' ? 'triangle-alert' : 'info', 18) + '<span>' + h(msg) + '</span>';
    root.appendChild(el);
    var ms = type === 'error' || type === 'warn' ? 6500 : 3200;
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 300); }, ms);
    el.addEventListener('click', function () { el.remove(); });
  }

  function modal(opts) {
    var root = document.getElementById('modal-root');
    var wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    var dismissable = opts.dismissable !== false;
    wrap.innerHTML = '<div class="modal modal-' + (opts.size || 'md') + '" role="dialog" aria-modal="true" aria-label="' + h(opts.title || '') + '">' +
      '<header class="modal-head"><h2>' + h(opts.title || '') + '</h2>' + (dismissable ? '<button class="icon-btn" data-close aria-label="ปิด">' + icon('x') + '</button>' : '') + '</header>' +
      '<div class="modal-body"></div>' +
      (opts.actions && opts.actions.length ? '<footer class="modal-foot"></footer>' : '') + '</div>';
    var body = wrap.querySelector('.modal-body');
    if (typeof opts.body === 'string') body.innerHTML = opts.body; else if (opts.body) body.appendChild(opts.body);
    var api = { el: wrap, body: body, onClose: null };
    function close() {
      if (!wrap.parentNode) return;
      wrap.classList.add('out');
      setTimeout(function () { wrap.remove(); }, 160);
      modalStack.splice(modalStack.indexOf(api), 1);
      document.body.classList.toggle('modal-open', modalStack.length > 0);
      if (api.onClose) api.onClose();
      if (opts.onClose) opts.onClose();
    }
    api.close = close;
    var foot = wrap.querySelector('.modal-foot');
    (opts.actions || []).forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (a.kind ? 'btn-' + a.kind : 'btn-ghost');
      b.innerHTML = (a.icon ? icon(a.icon, 18) : '') + '<span>' + h(a.label) + '</span>';
      b.addEventListener('click', function () {
        var r = a.onClick ? a.onClick(close, b) : true;
        if (r === true) close();
      });
      foot.appendChild(b);
    });
    wrap.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]') || (dismissable && e.target === wrap)) close();
    });
    root.appendChild(wrap);
    modalStack.push(api);
    document.body.classList.add('modal-open');
    setTimeout(function () {
      var f = wrap.querySelector('[autofocus], .modal-body input:not([type=hidden]):not([readonly]), .modal-body select, .modal-body textarea');
      if (f && window.matchMedia('(pointer:fine)').matches) f.focus();
    }, 50);
    if (opts.onOpen) opts.onOpen(wrap, api);
    return api;
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalStack.length) {
      var top = modalStack[modalStack.length - 1];
      if (top.el.querySelector('[data-close]')) top.close();
    }
  });

  function confirm(message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var done = false;
      modal({
        title: opts.title || 'ยืนยัน', size: 'sm',
        body: '<p>' + h(message) + '</p>' + (opts.detail ? '<p class="muted small">' + h(opts.detail) + '</p>' : ''),
        actions: [
          { label: opts.cancelLabel || 'ยกเลิก', onClick: function () { done = true; resolve(false); return true; } },
          { label: opts.okLabel || 'ยืนยัน', kind: opts.danger ? 'danger' : 'primary', onClick: function () { done = true; resolve(true); return true; } }
        ],
        onClose: function () { if (!done) resolve(false); }
      });
    });
  }

  function busy(btn, on) {
    if (!btn) return;
    btn.disabled = !!on;
    btn.classList.toggle('is-busy', !!on);
  }

  // ---------------------------------------------------------------- ฟอร์มข้อมูลทั่วไป (โครงการ แปลง ผู้ใช้)
  function fields(defs, values) {
    values = values || {};
    return '<div class="form-grid">' + defs.map(function (d) {
      var v = values[d.key];
      if (v === undefined || v === null) v = d.default !== undefined ? d.default : '';
      var id = 'f-' + d.key;
      var req = d.required ? ' required' : '';
      var lab = '<span>' + h(d.label) + (d.required ? ' <em class="req" aria-hidden="true">*</em>' : '') + '</span>';
      var input;
      if (d.type === 'select') {
        input = '<select id="' + id + '" name="' + d.key + '"' + req + '>' + (d.empty !== false ? '<option value="">— เลือก —</option>' : '') +
          d.options.map(function (o) { var ov = typeof o === 'object' ? o.value : o, ol = typeof o === 'object' ? o.label : o; return '<option value="' + h(ov) + '"' + (String(ov) === String(v) ? ' selected' : '') + '>' + h(ol) + '</option>'; }).join('') + '</select>';
      } else if (d.type === 'textarea') {
        input = '<textarea id="' + id + '" name="' + d.key + '" rows="' + (d.rows || 3) + '"' + req + '>' + h(v) + '</textarea>';
      } else if (d.type === 'checkbox') {
        return '<label class="check ' + (d.half ? 'half' : 'full') + '"><input type="checkbox" id="' + id + '" name="' + d.key + '"' + (v ? ' checked' : '') + '><span>' + h(d.label) + '</span></label>';
      } else if (d.type === 'html') {
        return '<div class="' + (d.half ? 'half' : 'full') + '">' + d.html + '</div>';
      } else {
        var t = d.type || 'text';
        input = '<input id="' + id + '" name="' + d.key + '" type="' + t + '" value="' + h(v) + '"' + req +
          (t === 'number' ? ' inputmode="decimal" step="' + (d.step || 'any') + '"' : '') + (d.min !== undefined ? ' min="' + d.min + '"' : '') +
          (d.max !== undefined ? ' max="' + d.max + '"' : '') + (d.placeholder ? ' placeholder="' + h(d.placeholder) + '"' : '') +
          (d.autocomplete ? ' autocomplete="' + d.autocomplete + '"' : '') + (d.list ? ' list="' + d.list + '"' : '') + '>';
      }
      return '<label class="field ' + (d.half ? 'half' : 'full') + '" for="' + id + '">' + lab + input + (d.hint ? '<small class="hint">' + h(d.hint) + '</small>' : '') + '</label>';
    }).join('') + '</div>';
  }

  function readFields(root, defs) {
    var out = {}, missing = [];
    defs.forEach(function (d) {
      if (d.type === 'html') return;
      var el = root.querySelector('[name="' + d.key + '"]');
      if (!el) return;
      var v;
      if (d.type === 'checkbox') v = el.checked;
      else if (d.type === 'number') v = el.value === '' ? '' : Number(el.value);
      else v = el.value.trim();
      if (d.required && (v === '' || v === null)) missing.push(d.label);
      if (d.type === 'number' && v !== '' && !isFinite(v)) missing.push(d.label + ' (ต้องเป็นตัวเลข)');
      out[d.key] = v;
    });
    if (missing.length) throw new Error('กรุณากรอก: ' + missing.join(', '));
    return out;
  }

  function empty(ic, title, text, actionHtml) {
    return '<div class="empty">' + icon(ic, 40) + '<h3>' + h(title) + '</h3>' + (text ? '<p>' + h(text) + '</p>' : '') + (actionHtml || '') + '</div>';
  }

  var STATE_LABEL = { synced: 'ซิงค์แล้ว', pending: 'รอซิงค์', conflict: 'ขัดแย้ง', error: 'ถูกปฏิเสธ' };
  function syncChip(o) {
    var st = o._dirty ? (o._state || 'pending') : 'synced';
    if (o._action === 'delete' && st === 'pending') return '<span class="chip chip-pending">' + icon('trash-2', 14) + 'รอลบ</span>';
    var ic = { synced: 'circle-check', pending: 'cloud-upload', conflict: 'git-merge', error: 'circle-alert' }[st];
    return '<span class="chip chip-' + st + '">' + icon(ic, 14) + STATE_LABEL[st] + '</span>';
  }
  function roleChip(r) { return r ? '<span class="chip chip-role chip-role-' + r + '">' + h(Perm.LABELS[r] || r) + '</span>' : ''; }

  // ---------------------------------------------------------------- เลือกพิกัดบนแผนที่
  function mapPicker(lat, lng, title) {
    return new Promise(function (resolve) {
      var chosen = lat && lng ? { lat: +lat, lng: +lng } : null, map, marker, done = false;
      var m = modal({
        title: title || 'เลือกตำแหน่งบนแผนที่', size: 'lg',
        body: '<p class="muted small">แตะบนแผนที่เพื่อวางหมุด หรือกด "ตำแหน่งของฉัน" ' + (navigator.onLine ? '' : '<strong>ขณะออฟไลน์แผนที่พื้นหลังอาจไม่แสดง แต่ยังวางหมุดได้</strong>') + '</p>' +
          '<div id="picker-map" class="picker-map"></div><p class="picker-coord" id="picker-coord">ยังไม่ได้เลือกตำแหน่ง</p>',
        actions: [
          { label: 'ตำแหน่งของฉัน', icon: 'locate-fixed', onClick: function (c, btn) {
            busy(btn, true);
            U.getPosition().then(function (p) { busy(btn, false); set(p.lat, p.lng); map.setView([p.lat, p.lng], 17); }).catch(function (e) { busy(btn, false); toast(e.message, 'error'); });
          } },
          { label: 'ยกเลิก', onClick: function () { return true; } },
          { label: 'ใช้ตำแหน่งนี้', kind: 'primary', onClick: function () { if (!chosen) { toast('กรุณาแตะเลือกตำแหน่งก่อน', 'warn'); return; } done = true; resolve(chosen); return true; } }
        ],
        onClose: function () { if (map) map.remove(); if (!done) resolve(null); }
      });
      function set(a, b) {
        chosen = { lat: U.round(a, 7), lng: U.round(b, 7) };
        if (marker) marker.setLatLng([a, b]); else marker = L.marker([a, b], { icon: pinIcon() }).addTo(map);
        document.getElementById('picker-coord').textContent = chosen.lat.toFixed(6) + ', ' + chosen.lng.toFixed(6);
      }
      setTimeout(function () {
        var cfg = window.ESRD_CONFIG || {};
        map = L.map('picker-map').setView(chosen ? [chosen.lat, chosen.lng] : (cfg.MAP_CENTER || [15, 101]), chosen ? 16 : (cfg.MAP_ZOOM || 6));
        baseLayer().addTo(map);
        if (chosen) set(chosen.lat, chosen.lng);
        map.on('click', function (e) { set(e.latlng.lat, e.latlng.lng); });
      }, 60);
    });
  }
  function baseLayer() {
    var cfg = window.ESRD_CONFIG || {};
    return L.tileLayer(cfg.TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    });
  }
  function pinIcon(color) {
    return L.divIcon({ className: 'pin', html: '<span style="--c:' + (color || '#1f4d2b') + '"></span>', iconSize: [26, 34], iconAnchor: [13, 32] });
  }

  // ---------------------------------------------------------------- กราฟ
  function chart(canvas, cfg) {
    if (!window.Chart) return null;
    Chart.defaults.font.family = "'IBM Plex Sans Thai', system-ui, sans-serif";
    Chart.defaults.color = '#4a5a4e';
    Chart.defaults.borderColor = '#e3e8e1';
    Chart.defaults.animation = false;   // ประหยัดแบตเตอรี่และลื่นบนมือถือรุ่นเล็ก
    Chart.defaults.responsive = true;
    if (!canvas || !canvas.isConnected) return null;
    var old = Chart.getChart(canvas);
    if (old) old.destroy();
    var c = new Chart(canvas, cfg);
    charts.push(c);
    return c;
  }
  function destroyCharts() { charts.forEach(function (c) { try { c.destroy(); } catch (e) {} }); charts = []; }

  function loading(text) { return '<div class="loading"><span class="spinner"></span>' + h(text || 'กำลังโหลด…') + '</div>'; }

  return { toast: toast, modal: modal, confirm: confirm, busy: busy, fields: fields, readFields: readFields, empty: empty, syncChip: syncChip,
    roleChip: roleChip, mapPicker: mapPicker, baseLayer: baseLayer, pinIcon: pinIcon, chart: chart, destroyCharts: destroyCharts, loading: loading,
    STATE_LABEL: STATE_LABEL };
})();

/* รูปภาพ: ใช้ไฟล์ในเครื่องก่อน ถ้าไม่มีและออนไลน์จะดึงจากเซิร์ฟเวอร์ (ตรวจสิทธิ์) แล้วเก็บไว้ดูออฟไลน์ */
var Photos = (function () {
  'use strict';
  var urls = {}, pending = {};
  function url(id, ctx) {
    if (urls[id]) return Promise.resolve(urls[id]);
    if (pending[id]) return pending[id];
    pending[id] = Local.getFile(id).then(function (f) {
      if (f) return f.blob;
      if (!API.online()) return null;
      return API.call('files.get', { id: id }).then(function (r) {
        var blob = new Blob([U.b64ToBuf(r.data)], { type: r.mime || 'image/jpeg' });
        return Local.putFile(id, blob, Object.assign({ uploaded: true }, ctx || {})).then(function () { return blob; });
      }).catch(function () { return null; });
    }).then(function (blob) {
      delete pending[id];
      if (!blob) return null;
      urls[id] = URL.createObjectURL(blob);
      return urls[id];
    });
    return pending[id];
  }
  function hydrate(root) {
    (root || document).querySelectorAll('img[data-photo]:not([data-loaded])').forEach(function (img) {
      img.setAttribute('data-loaded', '1');
      url(img.getAttribute('data-photo'), { project_id: img.getAttribute('data-pid'), record_id: img.getAttribute('data-rid') }).then(function (u) {
        if (u) img.src = u;
        else { img.alt = 'รูปจะแสดงเมื่อออนไลน์'; img.classList.add('missing'); }
      });
    });
  }
  function clear() { Object.keys(urls).forEach(function (k) { URL.revokeObjectURL(urls[k]); }); urls = {}; }
  function view(id) {
    url(id).then(function (u) {
      if (!u) return UI.toast('ยังไม่มีรูปนี้ในเครื่อง ต้องออนไลน์เพื่อดาวน์โหลด', 'warn');
      UI.modal({ title: 'ภาพถ่าย', size: 'lg', body: '<img class="photo-full" src="' + u + '" alt="ภาพถ่ายจากภาคสนาม">' });
    });
  }
  return { url: url, hydrate: hydrate, clear: clear, view: view };
})();
