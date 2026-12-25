/* ESRD — สร้างผังแปลงทดลอง RCBD / Split Plot / CRD / ผังทั่วไป (สุ่มแบบกำหนด seed ทำซ้ำได้) */
var LayoutGen = (function () {
  'use strict';
  var DESIGNS = { rcbd: 'RCBD (สุ่มในบล็อกสมบูรณ์)', split: 'Split Plot (แปลงหลัก-แปลงย่อย)', crd: 'CRD (สุ่มสมบูรณ์)', grid: 'ผังทั่วไป (เรียงตามลำดับ)' };

  function clean(list) {
    return (Array.isArray(list) ? list : String(list || '').split(/[\n,]/)).map(function (s) { return String(s).trim(); }).filter(Boolean);
  }

  function generate(cfg) {
    var design = DESIGNS[cfg.design] ? cfg.design : 'rcbd';
    var reps = Math.max(1, Math.min(20, parseInt(cfg.reps, 10) || 1));
    var seed = parseInt(cfg.seed, 10) || Math.floor(Math.random() * 1e9);
    var rand = U.rng(seed);
    var cells = [];
    var trts = clean(cfg.treatments), mains = clean(cfg.mains), subs = clean(cfg.subs);

    if (design === 'split') {
      if (!mains.length || !subs.length) throw new Error('Split Plot ต้องมีปัจจัยหลักและปัจจัยรองอย่างน้อยอย่างละ 1 ระดับ');
      for (var r = 1; r <= reps; r++) {
        var mOrder = U.shuffle(mains, rand), c = 0;
        mOrder.forEach(function (m, mi) {
          U.shuffle(subs, rand).forEach(function (sb) {
            var no = r * 100 + c + 1;
            cells.push({ id: String(no), no: no, rep: r, trt: m + ' × ' + sb, main: m, sub: sb, mainIdx: mi, r: r - 1, c: c });
            c++;
          });
        });
      }
      trts = [];
      mains.forEach(function (m) { subs.forEach(function (sb) { trts.push(m + ' × ' + sb); }); });
    } else {
      if (!trts.length) throw new Error('กรุณาระบุทรีตเมนต์อย่างน้อย 1 รายการ');
      if (design === 'rcbd') {
        for (var rr = 1; rr <= reps; rr++) {
          U.shuffle(trts, rand).forEach(function (t, i) {
            var no = rr * 100 + i + 1;
            cells.push({ id: String(no), no: no, rep: rr, trt: t, r: rr - 1, c: i });
          });
        }
      } else {
        var all = [];
        for (var k = 1; k <= reps; k++) trts.forEach(function (t) { all.push({ trt: t, rep: k }); });
        if (design === 'crd') all = U.shuffle(all, rand);
        var cols = Math.max(1, Math.min(60, parseInt(cfg.cols, 10) || trts.length));
        all.forEach(function (a, i) {
          var no = i + 1;
          cells.push({ id: String(no), no: no, rep: a.rep, trt: a.trt, r: Math.floor(i / cols), c: i % cols });
        });
      }
    }
    if (cells.length > 600) throw new Error('ผังแปลงมีแปลงย่อยมากเกินไป (' + cells.length + ') กรุณาลดจำนวนทรีตเมนต์หรือซ้ำ');
    var rowsPerPlot = Math.max(1, Math.min(40, parseInt(cfg.rows_per_plot, 10) || 4));
    var rowLength = Math.max(1, Number(cfg.row_length) || 8);
    var rowSpacing = Math.max(0.3, Number(cfg.row_spacing) || 1.5);
    return {
      design: design, reps: reps, treatments: trts, mains: mains, subs: subs, cols: parseInt(cfg.cols, 10) || null,
      rows_per_plot: rowsPerPlot, row_length: rowLength, row_spacing: rowSpacing, seed: seed, cells: cells,
      plot_width_m: U.round(rowsPerPlot * rowSpacing, 2), plot_area_m2: U.round(rowsPerPlot * rowSpacing * rowLength, 2),
      generated_at: new Date().toISOString()
    };
  }

  function dims(layout) {
    var maxR = 0, maxC = 0;
    (layout.cells || []).forEach(function (c) { maxR = Math.max(maxR, c.r); maxC = Math.max(maxC, c.c); });
    return { rows: maxR + 1, cols: maxC + 1 };
  }

  return { generate: generate, dims: dims, DESIGNS: DESIGNS, clean: clean };
})();
