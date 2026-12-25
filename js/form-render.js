/* ESRD — สร้างแบบฟอร์มจาก schema (JSON) โดยไม่ต้องเขียนโค้ดใหม่ + คำนวณอัตโนมัติ + แสดงผล/ส่งออก */
var FormRender = (function () {
  'use strict';
  var h = U.h;

  function leadingNumber(v) { var m = /^\s*(-?\d+(\.\d+)?)/.exec(String(v || '')); return m ? Number(m[1]) : null; }

  function plotInfo(source, plot, at) {
    if (!plot) return null;
    if (source === 'age') { var a = U.caneAge(plot.plant_date, at); return a ? a.text : null; }
    if (source === 'plant_date') return plot.plant_date ? U.fmtDate(plot.plant_date) : null;
    var v = plot[source];
    return v === undefined || v === '' ? null : v;
  }

  /** ตัวแปรสำหรับสูตรคำนวณ */
  function buildVars(schema, data, plot, at) {
    var v = {};
    var age = plot ? U.caneAge(plot.plant_date, at) : null;
    if (plot) { v['plot.area_rai'] = U.num(plot.area_rai); v['plot.age_months'] = age ? age.months : null; v['plot.age_days'] = age ? age.days : null; }
    (schema.fields || []).forEach(function (f) {
      var val = data[f.key];
      if (f.type === 'number') v[f.key] = U.num(val);
      else if (f.type === 'checkbox') v[f.key] = val ? 1 : 0;
      else if (f.type === 'select') { v[f.key] = leadingNumber(val); v[f.key + '.value'] = leadingNumber(val); }
      else if (f.type === 'multiselect') v[f.key + '.count'] = Array.isArray(val) ? val.length : 0;
      else if (f.type === 'listcount') {
        var tot = 0;
        (f.options || []).forEach(function (o, i) { var n = U.num(val && val[o]) || 0; v[f.key + '.' + (i + 1)] = n; tot += n; });
        v[f.key + '.total'] = tot; v[f.key] = tot;
      } else if (f.type === 'samples') {
        var rows = (val && val.rows) || [];
        (f.columns || []).forEach(function (c) {
          var st = U.stats(rows.map(function (r) { return r[c.key]; }));
          ['mean', 'sd', 'n', 'sum', 'min', 'max', 'se', 'cv'].forEach(function (k) { v[f.key + '.' + c.key + '.' + k] = st[k]; });
        });
      } else if (f.type === 'calc') {
        var r = U.evalFormula(f.formula, v);
        v[f.key] = r === null ? null : U.round(r, f.decimals === undefined ? 2 : f.decimals);
      }
    });
    return v;
  }

  /** เติมค่าคำนวณและข้อมูลแปลง (snapshot) ลงในข้อมูลก่อนบันทึก */
  function computeAll(schema, data, plot, at) {
    var out = Object.assign({}, data);
    var vars = buildVars(schema, out, plot, at);
    (schema.fields || []).forEach(function (f) {
      if (f.type === 'calc') out[f.key] = vars[f.key];
      if (f.type === 'plotinfo') out[f.key] = plotInfo(f.source, plot, at);
    });
    return out;
  }

  function isEmpty(v) {
    if (v === null || v === undefined || v === '') return true;
    if (Array.isArray(v)) return !v.length;
    if (typeof v === 'object') {
      if ('lat' in v) return v.lat === null || v.lat === '' || v.lat === undefined;
      if (Array.isArray(v.rows)) return !v.rows.some(function (r) { return Object.keys(r).some(function (k) { return r[k] !== '' && r[k] !== null; }); });
      return !Object.keys(v).length;
    }
    return false;
  }

  // ---------------------------------------------------------------- render
  function render(container, opts) {
    var schema = opts.form.schema || { fields: [] };
    var data = JSON.parse(JSON.stringify((opts.record && opts.record.data) || {}));
    var ctx = { plot: opts.plot || null, cell: opts.cell || null, at: opts.at || new Date().toISOString() };
    var newFiles = {}, previewUrls = [];
    var readOnly = !!opts.readOnly;

    // ค่าเริ่มต้น
    schema.fields.forEach(function (f) {
      if (data[f.key] !== undefined) return;
      if (f.type === 'samples') { var rows = []; for (var i = 0; i < (f.rows || 10); i++) rows.push({}); data[f.key] = { rows: rows }; }
      else if (f.type === 'listcount') { var o = {}; (f.options || []).forEach(function (x) { o[x] = ''; }); data[f.key] = o; }
      else if (f.type === 'multiselect' || f.type === 'photo') data[f.key] = [];
      else if (f.default !== undefined && f.default !== '') data[f.key] = f.default;
    });
    if (ctx.cell) data.__cell = ctx.cell;

    container.innerHTML = '<div class="fr">' + schema.fields.map(fieldHtml).join('') + '</div>';
    if (!schema.fields.length) container.innerHTML = UI.empty('list-checks', 'แบบฟอร์มนี้ยังไม่มีช่องข้อมูล', 'เพิ่มช่องข้อมูลได้ที่เมนู จัดการแบบฟอร์ม');
    bind();
    refresh();

    function fieldHtml(f) {
      var k = f.key, val = data[k], req = f.required ? ' <em class="req" aria-label="จำเป็น">*</em>' : '';
      var label = '<span class="fr-label">' + h(f.label) + req + (f.unit && ['number', 'calc'].indexOf(f.type) >= 0 ? ' <small>(' + h(f.unit) + ')</small>' : '') + '</span>';
      var help = f.help ? '<small class="hint">' + h(f.help) + '</small>' : '';
      var inner = '';
      var dis = readOnly ? ' disabled' : '';
      switch (f.type) {
        case 'section':
          return '<div class="fr-section"><h3>' + h(f.label) + '</h3>' + help + '</div>';
        case 'text':
          inner = '<input type="text" data-k="' + k + '" value="' + h(val || '') + '"' + dis + '>'; break;
        case 'number':
          inner = '<div class="num-wrap"><input type="number" inputmode="decimal" step="' + (f.decimals === 0 ? '1' : 'any') + '" data-k="' + k + '" value="' + h(val === undefined || val === null ? '' : val) + '"' +
            (f.min !== undefined && f.min !== '' ? ' min="' + f.min + '"' : '') + (f.max !== undefined && f.max !== '' ? ' max="' + f.max + '"' : '') + dis + '>' +
            (f.unit ? '<span class="unit">' + h(f.unit) + '</span>' : '') + '</div>'; break;
        case 'date': inner = '<input type="date" data-k="' + k + '" value="' + h(val || '') + '"' + dis + '>'; break;
        case 'time': inner = '<input type="time" data-k="' + k + '" value="' + h(val || '') + '"' + dis + '>'; break;
        case 'datetime': inner = '<input type="datetime-local" data-k="' + k + '" value="' + h(val ? U.toLocalInput(val) : '') + '"' + dis + '>'; break;
        case 'note': inner = '<textarea rows="3" data-k="' + k + '"' + dis + '>' + h(val || '') + '</textarea>'; break;
        case 'checkbox':
          inner = '<label class="switch"><input type="checkbox" data-k="' + k + '"' + (val ? ' checked' : '') + dis + '><span class="switch-ui"></span><span class="switch-text">' + (val ? 'ใช่' : 'ไม่ใช่') + '</span></label>'; break;
        case 'select':
          if ((f.options || []).length <= 6) {
            inner = '<div class="seg" role="radiogroup">' + f.options.map(function (o) {
              var lv = leadingNumber(o), sev = f.tag === 'severity' && lv !== null && U.SEVERITY[lv] ? ' style="--sev:' + U.SEVERITY[lv].color + '"' : '';
              return '<label class="seg-opt' + (f.tag === 'severity' ? ' sev' : '') + '"' + sev + '><input type="radio" name="r-' + k + '" data-k="' + k + '" value="' + h(o) + '"' + (val === o ? ' checked' : '') + dis + '><span>' + h(o) + '</span></label>';
            }).join('') + '</div>';
          } else {
            inner = '<select data-k="' + k + '"' + dis + '><option value="">— เลือก —</option>' + f.options.map(function (o) { return '<option' + (val === o ? ' selected' : '') + '>' + h(o) + '</option>'; }).join('') + '</select>';
          }
          break;
        case 'multiselect':
          inner = '<div class="chips-pick">' + (f.options || []).map(function (o) {
            return '<label class="pick"><input type="checkbox" data-k="' + k + '" value="' + h(o) + '"' + ((val || []).indexOf(o) >= 0 ? ' checked' : '') + dis + '><span>' + h(o) + '</span></label>';
          }).join('') + '</div>'; break;
        case 'listcount':
          inner = '<div class="listcount">' + (f.options || []).map(function (o) {
            var n = val && val[o] !== undefined ? val[o] : '';
            return '<div class="lc-row"><span class="lc-name">' + h(o) + '</span><div class="stepper">' +
              (readOnly ? '' : '<button type="button" class="step" data-step="-1" data-k="' + k + '" data-o="' + h(o) + '" aria-label="ลด">−</button>') +
              '<input type="number" inputmode="numeric" min="0" step="1" data-k="' + k + '" data-o="' + h(o) + '" value="' + h(n) + '" aria-label="' + h(o) + '"' + dis + '>' +
              (readOnly ? '' : '<button type="button" class="step" data-step="1" data-k="' + k + '" data-o="' + h(o) + '" aria-label="เพิ่ม">+</button>') + '</div></div>';
          }).join('') + '<div class="lc-total">รวม <strong data-total="' + k + '">0</strong> ' + h(f.unit || '') + '</div></div>'; break;
        case 'gps':
          inner = '<div class="gps" data-gps="' + k + '"><div class="gps-read" data-gps-read="' + k + '"></div>' + (readOnly ? '' :
            '<div class="btn-row"><button type="button" class="btn btn-primary" data-gps-get="' + k + '">' + icon('locate-fixed', 18) + '<span>รับพิกัดจากโทรศัพท์</span></button>' +
            '<button type="button" class="btn btn-ghost" data-gps-pick="' + k + '">' + icon('map', 18) + '<span>เลือกบนแผนที่</span></button></div>' +
            '<details class="gps-manual"><summary>กรอกพิกัดเอง</summary><div class="form-grid"><label class="field half"><span>ละติจูด</span><input type="number" inputmode="decimal" step="any" data-gps-lat="' + k + '"></label>' +
            '<label class="field half"><span>ลองจิจูด</span><input type="number" inputmode="decimal" step="any" data-gps-lng="' + k + '"></label></div></details>') + '</div>'; break;
        case 'photo':
          inner = '<div class="photos" data-photos="' + k + '"><div class="thumbs" data-thumbs="' + k + '"></div>' + (readOnly ? '' :
            '<label class="btn btn-ghost photo-add">' + icon('camera', 18) + '<span>ถ่ายรูป / เลือกรูป</span><input type="file" accept="image/*" capture="environment" multiple data-photo-input="' + k + '" hidden></label>' +
            '<small class="hint">ย่อขนาดอัตโนมัติก่อนบันทึก' + (f.max ? ' • สูงสุด ' + f.max + ' รูป' : '') + '</small>') + '</div>'; break;
        case 'samples':
          inner = samplesHtml(f, val, readOnly); break;
        case 'treatment':
          inner = '<div data-trt="' + k + '"></div>'; break;
        case 'calc':
          inner = '<div class="calc" data-calc="' + k + '"><span class="calc-v">-</span>' + (f.unit ? ' <span class="unit">' + h(f.unit) + '</span>' : '') + '<small class="calc-f">= ' + h(f.formula || '') + '</small></div>'; break;
        case 'plotinfo':
          inner = '<div class="plotinfo" data-plotinfo="' + k + '">-</div>'; break;
        default:
          inner = '<input type="text" data-k="' + k + '" value="' + h(val || '') + '"' + dis + '>';
      }
      return '<div class="fr-field fr-' + f.type + '" data-field="' + k + '">' + label + inner + help + '<div class="fr-err" data-err="' + k + '"></div></div>';
    }

    function samplesHtml(f, val, ro) {
      var rows = (val && val.rows) || [];
      var cols = f.columns || [];
      var head = '<tr><th class="sticky">ต้นที่</th>' + cols.map(function (c) { return '<th>' + h(c.label) + (c.unit ? '<small>' + h(c.unit) + '</small>' : '') + '</th>'; }).join('') + (ro ? '' : '<th></th>') + '</tr>';
      var body = rows.map(function (r, i) {
        return '<tr><th class="sticky">' + (i + 1) + '</th>' + cols.map(function (c) {
          return '<td><input type="number" inputmode="decimal" step="any" enterkeyhint="next" data-s="' + f.key + '" data-r="' + i + '" data-c="' + c.key + '" value="' + h(r[c.key] === undefined || r[c.key] === null ? '' : r[c.key]) + '"' +
            (c.min !== undefined ? ' min="' + c.min + '"' : '') + (c.max !== undefined ? ' max="' + c.max + '"' : '') + (ro ? ' disabled' : '') + ' aria-label="ต้นที่ ' + (i + 1) + ' ' + h(c.label) + '"></td>';
        }).join('') + (ro ? '' : '<td><button type="button" class="icon-btn sm" data-srow-del="' + f.key + '" data-r="' + i + '" aria-label="ลบแถว">' + icon('x', 16) + '</button></td>') + '</tr>';
      }).join('');
      var foot = ['n', 'mean', 'sd'].map(function (st) {
        var lab = { n: 'จำนวน (n)', mean: 'ค่าเฉลี่ย', sd: 'SD' }[st];
        return '<tr class="stat"><th class="sticky">' + lab + '</th>' + cols.map(function (c) { return '<td data-stat="' + f.key + '.' + c.key + '.' + st + '">-</td>'; }).join('') + (ro ? '' : '<td></td>') + '</tr>';
      }).join('');
      return '<div class="samples-wrap"><table class="samples"><thead>' + head + '</thead><tbody>' + body + '</tbody><tfoot>' + foot + '</tfoot></table></div>' +
        (ro ? '' : '<button type="button" class="btn btn-ghost sm" data-srow-add="' + f.key + '">' + icon('plus', 16) + '<span>เพิ่มต้น</span></button>');
    }

    function bind() {
      container.addEventListener('input', onInput);
      container.addEventListener('change', onInput);
      container.addEventListener('click', onClick);
    }

    function onInput(e) {
      var t = e.target;
      if (t.matches('[data-photo-input]')) return addPhotos(t);
      if (t.matches('[data-gps-lat],[data-gps-lng]')) {
        var gk = t.getAttribute('data-gps-lat') || t.getAttribute('data-gps-lng');
        var lat = container.querySelector('[data-gps-lat="' + gk + '"]').value, lng = container.querySelector('[data-gps-lng="' + gk + '"]').value;
        data[gk] = lat !== '' && lng !== '' ? { lat: Number(lat), lng: Number(lng), accuracy: null, manual: true } : null;
        return refresh();
      }
      if (t.matches('[data-s]')) {
        var sk = t.getAttribute('data-s'), r = +t.getAttribute('data-r'), c = t.getAttribute('data-c');
        data[sk].rows[r][c] = t.value === '' ? '' : Number(t.value);
        return refresh();
      }
      if (t.matches('[data-trt-select]')) {
        var tk = t.getAttribute('data-trt-select');
        var cell = ctx.plot && ctx.plot.layout && ctx.plot.layout.cells.filter(function (c) { return c.id === t.value; })[0];
        data[tk] = cell ? { cell_id: cell.id, trt: cell.trt, rep: cell.rep, main: cell.main || '', sub: cell.sub || '' } : null;
        ctx.cell = cell || null;
        if (opts.onCell) opts.onCell(ctx.cell);
        return refresh();
      }
      if (t.matches('[data-trt-manual]')) {
        var mk = t.getAttribute('data-trt-manual');
        var box = container.querySelector('[data-trt="' + mk + '"]');
        var trt = box.querySelector('[data-trt-f="trt"]').value.trim(), rep = box.querySelector('[data-trt-f="rep"]').value;
        data[mk] = trt || rep ? { cell_id: '', trt: trt, rep: rep === '' ? '' : Number(rep) } : null;
        return refresh();
      }
      var k = t.getAttribute('data-k');
      if (!k) return;
      var f = schema.fields.filter(function (x) { return x.key === k; })[0];
      if (!f) return;
      if (f.type === 'multiselect') {
        data[k] = Array.prototype.map.call(container.querySelectorAll('[data-k="' + k + '"]:checked'), function (x) { return x.value; });
      } else if (f.type === 'listcount') {
        data[k] = data[k] || {}; data[k][t.getAttribute('data-o')] = t.value === '' ? '' : Number(t.value);
      } else if (f.type === 'checkbox') {
        data[k] = t.checked; var st = t.parentNode.querySelector('.switch-text'); if (st) st.textContent = t.checked ? 'ใช่' : 'ไม่ใช่';
      } else if (f.type === 'number') {
        data[k] = t.value === '' ? '' : Number(t.value);
      } else if (f.type === 'datetime') {
        data[k] = t.value ? U.fromLocalInput(t.value) : '';
      } else {
        data[k] = t.value;
      }
      clearErr(k);
      refresh();
    }

    function onClick(e) {
      var b;
      if ((b = e.target.closest('[data-step]'))) {
        var k = b.getAttribute('data-k'), o = b.getAttribute('data-o');
        var cur = U.num(data[k][o]) || 0;
        data[k][o] = Math.max(0, cur + Number(b.getAttribute('data-step')));
        container.querySelector('input[data-k="' + k + '"][data-o="' + cssEsc(o) + '"]').value = data[k][o];
        return refresh();
      }
      if ((b = e.target.closest('[data-gps-get]'))) {
        var gk = b.getAttribute('data-gps-get');
        UI.busy(b, true);
        U.getPosition().then(function (p) { UI.busy(b, false); data[gk] = p; clearErr(gk); refresh(); UI.toast('ได้พิกัดแล้ว (ความคลาดเคลื่อน ±' + p.accuracy + ' ม.)', 'ok'); })
          .catch(function (er) { UI.busy(b, false); UI.toast(er.message, 'error'); });
        return;
      }
      if ((b = e.target.closest('[data-gps-pick]'))) {
        var pk = b.getAttribute('data-gps-pick'), cur2 = data[pk] || (ctx.plot && ctx.plot.lat ? { lat: ctx.plot.lat, lng: ctx.plot.lng } : {});
        UI.mapPicker(cur2.lat, cur2.lng, 'เลือกตำแหน่งจุดสำรวจ').then(function (p) { if (p) { data[pk] = { lat: p.lat, lng: p.lng, accuracy: null, manual: true }; clearErr(pk); refresh(); } });
        return;
      }
      if ((b = e.target.closest('[data-photo-del]'))) {
        var fk = b.getAttribute('data-photo-del'), id = b.getAttribute('data-id');
        data[fk] = (data[fk] || []).filter(function (p) { return p.id !== id; });
        delete newFiles[id];
        return refresh();
      }
      if ((b = e.target.closest('[data-photo-view]'))) {
        var vid = b.getAttribute('data-photo-view');
        if (newFiles[vid]) UI.modal({ title: 'ภาพถ่าย', size: 'lg', body: '<img class="photo-full" src="' + URL.createObjectURL(newFiles[vid]) + '" alt="">' });
        else Photos.view(vid);
        return;
      }
      if ((b = e.target.closest('[data-srow-add]'))) {
        var sk = b.getAttribute('data-srow-add'), f = field(sk);
        data[sk].rows.push({});
        rerenderSamples(f);
        return;
      }
      if ((b = e.target.closest('[data-srow-del]'))) {
        var dk = b.getAttribute('data-srow-del');
        data[dk].rows.splice(+b.getAttribute('data-r'), 1);
        rerenderSamples(field(dk));
        return;
      }
    }

    function cssEsc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'); }
    function field(k) { return schema.fields.filter(function (x) { return x.key === k; })[0]; }
    function rerenderSamples(f) {
      var el = container.querySelector('[data-field="' + f.key + '"]');
      el.outerHTML = fieldHtml(f);
      refresh();
    }

    function addPhotos(input) {
      var k = input.getAttribute('data-photo-input'), f = field(k);
      var files = Array.prototype.slice.call(input.files || []);
      input.value = '';
      var room = f.max ? f.max - (data[k] || []).length : files.length;
      if (room <= 0) return UI.toast('ครบจำนวนรูปสูงสุดแล้ว', 'warn');
      files.slice(0, room).reduce(function (p, file) {
        return p.then(function () {
          return U.compressImage(file).then(function (blob) {
            var id = U.uuid();
            newFiles[id] = blob;
            data[k] = (data[k] || []).concat([{ id: id, name: file.name, size: blob.size, at: new Date().toISOString() }]);
          });
        });
      }, Promise.resolve()).then(function () { clearErr(k); refresh(); }).catch(function (e) { UI.toast(e.message, 'error'); });
    }

    function renderThumbs(k) {
      var box = container.querySelector('[data-thumbs="' + k + '"]');
      if (!box) return;
      var pid = opts.project ? opts.project.id : '', rid = opts.record ? opts.record.id : '';
      box.innerHTML = (data[k] || []).map(function (p) {
        var src = newFiles[p.id] ? URL.createObjectURL(newFiles[p.id]) : '';
        if (src) previewUrls.push(src);
        return '<div class="thumb"><button type="button" class="thumb-img" data-photo-view="' + p.id + '" aria-label="ดูรูปขนาดใหญ่"><img ' + (src ? 'src="' + src + '"' : 'data-photo="' + p.id + '" data-pid="' + pid + '" data-rid="' + rid + '"') + ' alt="ภาพถ่าย"></button>' +
          (readOnly ? '' : '<button type="button" class="thumb-del" data-photo-del="' + k + '" data-id="' + p.id + '" aria-label="ลบรูป">' + icon('x', 14) + '</button>') + '</div>';
      }).join('') || (readOnly ? '<span class="muted small">ไม่มีรูป</span>' : '');
      Photos.hydrate(box);
    }

    function renderTreatment(f) {
      var box = container.querySelector('[data-trt="' + f.key + '"]');
      if (!box) return;
      var layout = ctx.plot && ctx.plot.layout;
      var val = data[f.key];
      if (ctx.cell && (!val || val.cell_id !== ctx.cell.id)) { val = data[f.key] = { cell_id: ctx.cell.id, trt: ctx.cell.trt, rep: ctx.cell.rep, main: ctx.cell.main || '', sub: ctx.cell.sub || '' }; }
      if (layout && layout.cells && layout.cells.length) {
        var byRep = U.groupBy(U.sortBy(layout.cells, function (c) { return c.no; }), function (c) { return c.rep; });
        box.innerHTML = '<select data-trt-select="' + f.key + '"' + (readOnly ? ' disabled' : '') + '><option value="">— เลือกแปลงย่อย —</option>' + Object.keys(byRep).map(function (r) {
          return '<optgroup label="ซ้ำที่ ' + r + '">' + byRep[r].map(function (c) {
            return '<option value="' + h(c.id) + '"' + (val && val.cell_id === c.id ? ' selected' : '') + '>แปลงย่อย ' + h(c.no) + ' — ' + h(c.trt) + '</option>';
          }).join('') + '</optgroup>';
        }).join('') + '</select>' + (val && val.trt ? '<div class="trt-pill"><strong>' + h(val.trt) + '</strong><span>ซ้ำที่ ' + h(val.rep) + '</span></div>' : '');
      } else {
        box.innerHTML = '<div class="form-grid"><label class="field half"><span>ทรีตเมนต์ / ชื่อพันธุ์</span><input type="text" data-trt-manual="' + f.key + '" data-trt-f="trt" value="' + h(val && val.trt || '') + '"' + (readOnly ? ' disabled' : '') + '></label>' +
          '<label class="field half"><span>ซ้ำที่</span><input type="number" inputmode="numeric" min="1" data-trt-manual="' + f.key + '" data-trt-f="rep" value="' + h(val && val.rep || '') + '"' + (readOnly ? ' disabled' : '') + '></label></div>' +
          '<small class="hint">แปลงนี้ยังไม่มีผังแปลงทดลอง สร้างผังได้ที่เมนู ผังแปลงทดลอง</small>';
      }
    }

    function refresh() {
      var vars = buildVars(schema, data, ctx.plot, ctx.at);
      schema.fields.forEach(function (f) {
        if (f.type === 'calc') {
          var el = container.querySelector('[data-calc="' + f.key + '"] .calc-v');
          if (el) el.textContent = vars[f.key] === null || vars[f.key] === undefined ? '-' : U.fmtNum(vars[f.key], f.decimals === undefined ? 2 : f.decimals);
        } else if (f.type === 'plotinfo') {
          var pe = container.querySelector('[data-plotinfo="' + f.key + '"]');
          if (pe) pe.textContent = plotInfo(f.source, ctx.plot, ctx.at) || (ctx.plot ? '-' : 'เลือกแปลงก่อน');
        } else if (f.type === 'samples') {
          (f.columns || []).forEach(function (c) {
            ['n', 'mean', 'sd'].forEach(function (st) {
              var td = container.querySelector('[data-stat="' + f.key + '.' + c.key + '.' + st + '"]');
              var v = vars[f.key + '.' + c.key + '.' + st];
              if (td) td.textContent = v === null || v === undefined ? '-' : st === 'n' ? v : U.fmtNum(v, (c.decimals || 1) + (st === 'sd' ? 1 : 0));
            });
          });
        } else if (f.type === 'listcount') {
          var te = container.querySelector('[data-total="' + f.key + '"]');
          if (te) te.textContent = vars[f.key + '.total'];
        } else if (f.type === 'gps') {
          var g = data[f.key], rd = container.querySelector('[data-gps-read="' + f.key + '"]');
          if (rd) rd.innerHTML = g && g.lat !== undefined && g.lat !== null ? '<strong>' + Number(g.lat).toFixed(6) + ', ' + Number(g.lng).toFixed(6) + '</strong>' +
            (g.accuracy ? ' <span class="muted">±' + g.accuracy + ' ม.</span>' : g.manual ? ' <span class="muted">(กำหนดเอง)</span>' : '') +
            ' <a href="' + U.gmapsUrl(g.lat, g.lng) + '" target="_blank" rel="noopener">' + icon('external-link', 14) + ' Google Maps</a>' : '<span class="muted">ยังไม่มีพิกัด</span>';
        } else if (f.type === 'photo') {
          renderThumbs(f.key);
        } else if (f.type === 'treatment') {
          if (!container.querySelector('[data-trt="' + f.key + '"] select:focus, [data-trt="' + f.key + '"] input:focus')) renderTreatment(f);
        }
      });
      if (opts.onChange) opts.onChange(vars);
    }

    function clearErr(k) { var e = container.querySelector('[data-err="' + k + '"]'); if (e) e.textContent = ''; var fe = container.querySelector('[data-field="' + k + '"]'); if (fe) fe.classList.remove('has-err'); }
    function setErr(k, msg) { var e = container.querySelector('[data-err="' + k + '"]'); if (e) e.textContent = msg; var fe = container.querySelector('[data-field="' + k + '"]'); if (fe) fe.classList.add('has-err'); }

    function validate() {
      var errs = [];
      schema.fields.forEach(function (f) {
        var v = data[f.key], msg = '';
        if (f.required && ['section', 'calc', 'plotinfo'].indexOf(f.type) < 0 && isEmpty(v)) msg = 'กรุณากรอก';
        if (!msg && f.type === 'number' && v !== '' && v !== undefined && v !== null) {
          if (f.min !== undefined && f.min !== '' && v < Number(f.min)) msg = 'ต้องไม่น้อยกว่า ' + f.min;
          if (f.max !== undefined && f.max !== '' && v > Number(f.max)) msg = 'ต้องไม่เกิน ' + f.max;
        }
        if (!msg && f.type === 'samples' && v && v.rows) {
          v.rows.forEach(function (r, i) {
            (f.columns || []).forEach(function (c) {
              var x = r[c.key];
              if (msg || x === '' || x === undefined || x === null) return;
              if ((c.min !== undefined && c.min !== '' && x < c.min) || (c.max !== undefined && c.max !== '' && x > c.max)) msg = 'ต้นที่ ' + (i + 1) + ' ' + c.label + ' อยู่นอกช่วง ' + (c.min || 0) + '–' + (c.max || '∞');
            });
          });
        }
        if (!msg && f.type === 'gps' && v && v.lat !== undefined && v.lat !== null && (Math.abs(v.lat) > 90 || Math.abs(v.lng) > 180)) msg = 'พิกัดไม่ถูกต้อง';
        if (msg) { setErr(f.key, msg); errs.push(f.label + ': ' + msg); }
      });
      if (errs.length) {
        var first = container.querySelector('.has-err');
        if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return errs;
    }

    function values() {
      var out = JSON.parse(JSON.stringify(data));
      delete out.__cell;
      schema.fields.forEach(function (f) {
        if (f.type === 'samples' && out[f.key]) {
          out[f.key].rows = out[f.key].rows.filter(function (r) { return Object.keys(r).some(function (k) { return r[k] !== '' && r[k] !== null && r[k] !== undefined; }); });
        }
      });
      return computeAll(schema, out, ctx.plot, ctx.at);
    }

    return {
      values: values, validate: validate, newFiles: function () { return newFiles; },
      setContext: function (c) { Object.assign(ctx, c); refresh(); },
      gps: function () { var g = schema.fields.filter(function (f) { return f.type === 'gps'; })[0]; return g ? data[g.key] : null; },
      destroy: function () { previewUrls.forEach(function (u) { URL.revokeObjectURL(u); }); }
    };
  }

  // ---------------------------------------------------------------- แสดงผล / วิเคราะห์ / ส่งออก
  function valueText(f, v) {
    if (v === null || v === undefined || v === '') return '-';
    switch (f.type) {
      case 'number': case 'calc': return U.fmtNum(v, f.decimals === undefined ? 2 : f.decimals) + (f.unit ? ' ' + f.unit : '');
      case 'checkbox': return v ? 'ใช่' : 'ไม่ใช่';
      case 'multiselect': return v.length ? v.join(', ') : '-';
      case 'date': return U.fmtDate(v);
      case 'datetime': return U.fmtDateTime(v);
      case 'gps': return v.lat !== undefined && v.lat !== null ? Number(v.lat).toFixed(6) + ', ' + Number(v.lng).toFixed(6) + (v.accuracy ? ' (±' + v.accuracy + ' ม.)' : '') : '-';
      case 'photo': return v.length + ' รูป';
      case 'listcount': var parts = Object.keys(v).filter(function (k) { return U.num(v[k]); }).map(function (k) { return k + ' ' + v[k]; }); return parts.length ? parts.join(', ') : 'ไม่พบ';
      case 'treatment': return (v.trt || '-') + (v.rep ? ' • ซ้ำที่ ' + v.rep : '') + (v.cell_id ? ' • แปลงย่อย ' + v.cell_id : '');
      case 'samples': return ((v.rows || []).length) + ' ต้น';
      default: return String(v);
    }
  }

  function display(form, rec) {
    var schema = form.schema || { fields: [] }, data = rec.data || {};
    return '<dl class="kv">' + schema.fields.map(function (f) {
      var v = data[f.key];
      if (f.type === 'section') return '<dt class="kv-section">' + h(f.label) + '</dt><dd class="kv-section"></dd>';
      if (f.type === 'photo') {
        return '<dt>' + h(f.label) + '</dt><dd><div class="thumbs">' + ((v || []).map(function (p) {
          return '<button type="button" class="thumb-img" data-photo-view="' + p.id + '"><img data-photo="' + p.id + '" data-pid="' + rec.project_id + '" data-rid="' + rec.id + '" alt="ภาพถ่าย"></button>';
        }).join('') || '<span class="muted">ไม่มีรูป</span>') + '</div></dd>';
      }
      if (f.type === 'samples') {
        var rows = (v && v.rows) || [];
        var cols = f.columns || [];
        return '<dt>' + h(f.label) + '</dt><dd><div class="samples-wrap"><table class="samples ro"><thead><tr><th>ต้นที่</th>' + cols.map(function (c) { return '<th>' + h(c.label) + (c.unit ? '<small>' + h(c.unit) + '</small>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.map(function (r, i) { return '<tr><th>' + (i + 1) + '</th>' + cols.map(function (c) { return '<td>' + h(r[c.key] === undefined || r[c.key] === '' ? '-' : r[c.key]) + '</td>'; }).join('') + '</tr>'; }).join('') +
          '</tbody><tfoot>' + ['n', 'mean', 'sd'].map(function (st) {
            return '<tr class="stat"><th>' + ({ n: 'n', mean: 'เฉลี่ย', sd: 'SD' })[st] + '</th>' + cols.map(function (c) {
              var s = U.stats(rows.map(function (r) { return r[c.key]; }));
              return '<td>' + (s[st] === null ? '-' : st === 'n' ? s.n : U.fmtNum(s[st], (c.decimals || 1) + (st === 'sd' ? 1 : 0))) + '</td>';
            }).join('') + '</tr>';
          }).join('') + '</tfoot></table></div></dd>';
      }
      var extra = f.type === 'gps' && v && v.lat ? ' <a href="' + U.gmapsUrl(v.lat, v.lng) + '" target="_blank" rel="noopener">เปิดแผนที่</a>' : '';
      if (f.type === 'select' && f.tag === 'severity') {
        var lv = leadingNumber(v);
        if (lv !== null && U.SEVERITY[lv]) return '<dt>' + h(f.label) + '</dt><dd><span class="sev-badge" style="--sev:' + U.SEVERITY[lv].color + '">' + h(v) + '</span></dd>';
      }
      return '<dt>' + h(f.label) + '</dt><dd>' + h(valueText(f, v)) + extra + '</dd>';
    }).join('') + '</dl>';
  }

  function fieldsByTag(form, tag) { return ((form && form.schema && form.schema.fields) || []).filter(function (f) { return f.tag === tag; }); }
  function severityOf(form, data) {
    var f = fieldsByTag(form, 'severity')[0];
    if (!f) return null;
    var v = leadingNumber(data && data[f.key]);
    return v === null ? null : Math.max(0, Math.min(4, v));
  }
  function incidenceOf(form, data) {
    var f = fieldsByTag(form, 'incidence')[0];
    return f ? U.num(data && data[f.key]) : null;
  }
  /** รายชื่อโรค/แมลงที่พบในบันทึก { name: count } */
  function findingsOf(form, data, tag) {
    var out = {};
    fieldsByTag(form, tag).forEach(function (f) {
      var v = data && data[f.key];
      if (f.type === 'multiselect' && Array.isArray(v)) v.forEach(function (x) { out[x] = (out[x] || 0) + 1; });
      else if (f.type === 'select' && v) out[v] = (out[v] || 0) + 1;
      else if (f.type === 'listcount' && v) Object.keys(v).forEach(function (k) { if (U.num(v[k]) > 0) out[k] = (out[k] || 0) + 1; });
      else if (f.type === 'checkbox' && v) out[f.label] = (out[f.label] || 0) + 1;
    });
    return out;
  }
  /** ค่าตัวเลขทั้งหมดในแบบฟอร์ม (รวมค่าเฉลี่ยของตารางรายต้น) สำหรับรายงาน */
  function numericMetrics(form) {
    var out = [];
    ((form && form.schema && form.schema.fields) || []).forEach(function (f) {
      if (f.type === 'number' || f.type === 'calc') out.push({ id: f.key, label: f.label, unit: f.unit || '', decimals: f.decimals, get: function (d) { return U.num(d[f.key]); } });
      if (f.type === 'samples') (f.columns || []).forEach(function (c) {
        out.push({ id: f.key + '.' + c.key, label: c.label + ' (เฉลี่ยรายต้น)', unit: c.unit || '', decimals: c.decimals, get: function (d) { return U.stats(((d[f.key] && d[f.key].rows) || []).map(function (r) { return r[c.key]; })).mean; } });
      });
      if (f.type === 'listcount') out.push({ id: f.key + '.total', label: f.label + ' (รวม)', unit: f.unit || '', decimals: 0, get: function (d) { var v = d[f.key] || {}; return Object.keys(v).reduce(function (s, k) { return s + (U.num(v[k]) || 0); }, 0); } });
    });
    return out;
  }

  /** คอลัมน์สำหรับส่งออก CSV/Excel */
  function flatColumns(form) {
    var cols = [];
    ((form.schema && form.schema.fields) || []).forEach(function (f) {
      switch (f.type) {
        case 'section': break;
        case 'gps': cols.push({ label: f.label + ' ละติจูด', get: function (d) { return d[f.key] ? d[f.key].lat : ''; } }, { label: f.label + ' ลองจิจูด', get: function (d) { return d[f.key] ? d[f.key].lng : ''; } }, { label: f.label + ' ความคลาดเคลื่อน (ม.)', get: function (d) { return d[f.key] ? d[f.key].accuracy : ''; } }); break;
        case 'samples': (f.columns || []).forEach(function (c) {
          ['n', 'mean', 'sd'].forEach(function (st) {
            cols.push({ label: c.label + (c.unit ? ' (' + c.unit + ')' : '') + ' ' + ({ n: 'n', mean: 'เฉลี่ย', sd: 'SD' })[st], get: function (d) { var s = U.stats(((d[f.key] && d[f.key].rows) || []).map(function (r) { return r[c.key]; })); return s[st] === null ? '' : st === 'n' ? s.n : U.round(s[st], 3); } });
          });
        }); break;
        case 'listcount': (f.options || []).forEach(function (o) { cols.push({ label: f.label.replace(/\s*\(.*\)$/, '') + ': ' + o, get: function (d) { return d[f.key] && d[f.key][o] !== undefined ? d[f.key][o] : ''; } }); }); break;
        case 'multiselect': cols.push({ label: f.label, get: function (d) { return (d[f.key] || []).join(', '); } }); break;
        case 'treatment': cols.push({ label: 'ทรีตเมนต์', get: function (d) { return d[f.key] ? d[f.key].trt : ''; } }, { label: 'ซ้ำที่', get: function (d) { return d[f.key] ? d[f.key].rep : ''; } },
          { label: 'ปัจจัยหลัก (Split plot)', get: function (d) { return d[f.key] ? d[f.key].main || '' : ''; } }, { label: 'ปัจจัยรอง (Split plot)', get: function (d) { return d[f.key] ? d[f.key].sub || '' : ''; } }); break;
        case 'photo': cols.push({ label: f.label + ' (จำนวนรูป)', get: function (d) { return (d[f.key] || []).length; } }); break;
        case 'checkbox': cols.push({ label: f.label, get: function (d) { return d[f.key] ? 'ใช่' : 'ไม่ใช่'; } }); break;
        default: cols.push({ label: f.label + (f.unit ? ' (' + f.unit + ')' : ''), get: function (d) { var v = d[f.key]; return v === undefined || v === null ? '' : v; } });
      }
    });
    return cols;
  }

  return { render: render, display: display, valueText: valueText, computeAll: computeAll, buildVars: buildVars, severityOf: severityOf, incidenceOf: incidenceOf,
    findingsOf: findingsOf, numericMetrics: numericMetrics, flatColumns: flatColumns, fieldsByTag: fieldsByTag, leadingNumber: leadingNumber, plotInfo: plotInfo, isEmpty: isEmpty };
})();
