/* SafeSource generated demonstration data. Every value is invented by a seeded random generator.
   No real person, water point, laboratory result or participant is represented. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(require('./core.js')); }
  else { root.SafeSourceData = factory(root.SafeSource); }
})(typeof self !== 'undefined' ? self : this, function (SS) {
  'use strict';
  var DAY = SS.DAY;
  var NOW = Date.UTC(2026, 2, 16, 8, 0, 0);

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { var u = 0, v = 0; while (!u) { u = r(); } while (!v) { v = r(); } return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function pick(r, a) { return a[Math.floor(r() * a.length)]; }

  var DISTRICTS = [
    { name: 'Upper Kafue reach', cx: 30, cy: 30, clinic: ['Hill Road Clinic', 'Riverside Health Post', 'Mill Street Clinic'] },
    { name: 'Kafue town reach', cx: 68, cy: 42, clinic: ['Market Clinic', 'Station Health Post', 'Ridge Clinic'] },
    { name: 'Lower Kafue reach', cx: 46, cy: 78, clinic: ['Valley Clinic', 'Crossing Health Post', 'Old Bridge Clinic'] }
  ];
  var KINDS = ['Borehole', 'Shallow well', 'Stream access', 'Standpipe'];

  /* Latent contamination index e in [0,1]. Probe readings and laboratory values are both drawn from e. */
  function labFromLatent(e, r) {
    return {
      cu: Math.pow(10, -1.8 + 2.3 * e + 0.14 * gauss(r)),
      pb: Math.pow(10, -3.3 + 1.9 * e + 0.24 * gauss(r)),
      as: Math.pow(10, -3.2 + 1.6 * e + 0.30 * gauss(r)),
      no3: Math.pow(10, 0.7 + 1.5 * e + 0.2 * gauss(r))
    };
  }
  function probeFromLatent(e, rain, r) {
    return {
      ph: Math.max(3.8, 7.5 - 1.6 * e + 0.22 * gauss(r)),
      ec: Math.exp(Math.log(120) + 1.9 * e + 0.18 * gauss(r)),
      turb: Math.exp(1.0 + 0.9 * rain + 0.5 * gauss(r)),
      temp: 24 + 2.5 * gauss(r) * 0.5 + 1.5 * e
    };
  }

  function makeTraining(seed, n) {
    var r = rng(seed), rows = [];
    for (var i = 0; i < n; i++) {
      var e = Math.min(1, Math.max(0, 0.15 + 0.85 * Math.pow(r(), 1.3)));
      var pr = probeFromLatent(e, r(), r), lab = labFromLatent(e, r);
      rows.push({ id: 'T-' + (1000 + i), ph: pr.ph, ec: pr.ec, turb: pr.turb, temp: pr.temp, cu: lab.cu, pb: lab.pb, as: lab.as, no3: lab.no3 });
    }
    return rows;
  }

  function makePoints(seed, model, faults) {
    var r = rng(seed), points = [], n = 0;
    DISTRICTS.forEach(function (d, di) {
      var count = 12;
      for (var i = 0; i < count; i++) {
        n++;
        var x = Math.min(96, Math.max(4, d.cx + gauss(r) * 14)), y = Math.min(96, Math.max(4, d.cy + gauss(r) * 12));
        /* contamination is higher toward an invented tailings site per district */
        var tx = d.cx + (di === 1 ? 12 : -8), ty = d.cy + (di === 2 ? -10 : 8);
        var dist = Math.sqrt((x - tx) * (x - tx) + (y - ty) * (y - ty));
        var e = Math.min(1, Math.max(0.03, 0.95 - dist / 32 + 0.12 * gauss(r)));
        var rain = r() * 0.6, pr = probeFromLatent(e, rain, r);
        var lastLab = r() < 0.18 ? null : NOW - Math.floor(20 + r() * 260) * DAY;
        var p = {
          id: 'WP-' + String(n).padStart(3, '0'),
          name: pick(r, KINDS) + ' ' + String.fromCharCode(65 + i),
          district: d.name, x: x, y: y,
          people: Math.round(80 + Math.pow(r(), 1.6) * 1400),
          clinicKm: Math.round((1 + r() * 17) * 10) / 10,
          clinic: pick(r, d.clinic),
          probe: { ph: pr.ph, ec: pr.ec, turb: pr.turb, temp: pr.temp, date: NOW - Math.floor(r() * 5) * DAY },
          lastLab: lastLab, latent: e
        };
        if (faults && (n === 8 || n === 27)) { p.probe.ec = p.probe.ec * 6; p.fault = true; }
        p.pred = SS.predict(model, p.probe);
        points.push(p);
      }
    });
    return points;
  }

  function makeCases(points, seed) {
    var r = rng(seed), cases = [], flagged = points.filter(function (p) { return p.pred.any >= 0.03; });
    flagged.forEach(function (p, i) {
      var t = {}, start = NOW - Math.floor(8 + r() * 80) * DAY;
      t.flagged = start;
      var reach = r();
      var stageProb = [0.95, 0.9, 0.88, 0.8, 0.7], cur = start, k;
      var keys = ['sampled', 'received', 'resulted', 'acted', 'informed'], gaps = [3, 2, 6, 5, 2];
      for (k = 0; k < keys.length; k++) {
        if (r() > stageProb[k]) { break; }
        cur += Math.max(0.3, gaps[k] * (0.4 + r() * 1.6)) * DAY;
        if (cur > NOW) { break; }
        t[keys[k]] = cur;
      }
      cases.push({ id: 'C-' + String(i + 1).padStart(3, '0'), point: p.id, name: p.name, district: p.district, t: t });
    });
    return cases;
  }


  function makeChildResults(points, seed) {
    var r = rng(seed), out = [];
    points.forEach(function (p) {
      if (!(p.pred.any >= 0.2 || r() < 0.12)) { return; }
      if (r() < 0.25) { return; }
      var screened = Math.round(6 + r() * 24);
      /* children are also exposed through soil and dust, so some low water risk points still show elevated blood lead */
      var pe = Math.min(0.9, 0.05 + 0.7 * p.latent * p.latent + (r() < 0.1 ? 0.25 : 0));
      var el = 0; for (var i = 0; i < screened; i++) { if (r() < pe) { el++; } }
      var referred = el ? Math.round(el * (0.5 + r() * 0.5)) : 0, seen = Math.round(referred * (0.3 + r() * 0.6));
      out.push({ point: p.id, screened: screened, elevated: el, referred: referred, seen: seen, fixed: el > 0 && r() < 0.25, date: NOW - Math.floor(r() * 40) * DAY });
    });
    return out;
  }


  var STATIONS = [
    { id: 'L0', name: 'Industrial outfall', km: 0 }, { id: 'L1', name: 'Logger 1', km: 8 }, { id: 'L2', name: 'Logger 2', km: 17 },
    { id: 'L3', name: 'Logger 3', km: 28 }, { id: 'L4', name: 'Logger 4', km: 40 }
  ];
  var TICK_HOURS = 0.25, FLOW = 3; /* km per hour */

  /* Conductivity at each logger for a generated spill at the outfall. Dilution and timing come from distance. */
  function simulateSpill(seed, opts) {
    opts = opts || {};
    var r = rng(seed), start = opts.start == null ? 16 : opts.start, n = opts.ticks || 96, peak = opts.peak || 900, series = [];
    STATIONS.forEach(function (st) {
      var delay = st.km / FLOW / TICK_HOURS, amp = peak * Math.exp(-st.km / 22), width = 5 + st.km * 0.25, s = [];
      for (var t = 0; t < n; t++) {
        var x = t - start - delay, pulse = x < 0 ? 0 : amp * Math.exp(-Math.pow((x - width) / (width * 0.9), 2));
        s.push(140 + 4 * gauss(r) + pulse);
      }
      series.push(s);
    });
    return { stations: STATIONS, series: series, start: start, tickHours: TICK_HOURS, flow: FLOW };
  }

  function build(seed) {
    seed = seed || 20260316;
    var training = makeTraining(seed, 480);
    var model = SS.fitModel(training);
    var points = makePoints(seed + 7, model, true);
    var cases = makeCases(points, seed + 13);
    var children = makeChildResults(points, seed + 29);
    var rr = rng(seed + 41); points.forEach(function (p, i) { p.km = i % 5 === 0 ? null : Math.round((2 + rr() * 36) * 10) / 10; });
    var spill = simulateSpill(seed + 53);
    return { now: NOW, training: training, model: model, points: points, cases: cases, children: children, spill: spill, districts: DISTRICTS.map(function (d) { return d.name; }) };
  }

  return { build: build, makeTraining: makeTraining, rng: rng, NOW: NOW };
});
