/* SafeSource core logic. Pure functions, no browser or network dependency.
   Works in a browser (window.SafeSource) and in Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.SafeSource = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;

  /* Reference values for drinking water, mg/L (WHO guideline values). */
  var METALS = {
    cu: { name: 'Copper', limit: 2.0 },
    pb: { name: 'Lead', limit: 0.01 },
    as: { name: 'Arsenic', limit: 0.01 },
    no3: { name: 'Nitrate', limit: 50 }
  };
  var METAL_KEYS = ['cu', 'pb', 'as', 'no3'];

  /* ---------- small maths helpers ---------- */
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) { s += a[i]; } return a.length ? s / a.length : 0; }
  function median(a) {
    if (!a.length) { return null; }
    var b = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(b.length / 2);
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }
  function erf(x) {
    var s = x < 0 ? -1 : 1; x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  function normCdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }

  /* Solve A x = b by Gaussian elimination with partial pivoting. */
  function solve(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var p = c;
      for (var r = c + 1; r < n; r++) { if (Math.abs(M[r][c]) > Math.abs(M[p][c])) { p = r; } }
      if (Math.abs(M[p][c]) < 1e-12) { throw new Error('Singular system: the training data cannot support this model.'); }
      var t = M[c]; M[c] = M[p]; M[p] = t;
      for (var r2 = c + 1; r2 < n; r2++) {
        var f = M[r2][c] / M[c][c];
        for (var k = c; k <= n; k++) { M[r2][k] -= f * M[c][k]; }
      }
    }
    var x = new Array(n);
    for (var i = n - 1; i >= 0; i--) {
      var s = M[i][n];
      for (var j = i + 1; j < n; j++) { s -= M[i][j] * x[j]; }
      x[i] = s / M[i][i];
    }
    return x;
  }

  /* ---------- surrogate model ---------- */
  function features(r) {
    return [1, r.ph, Math.log10(Math.max(r.ec, 1)), Math.log10(Math.max(r.turb, 0.1)), r.temp];
  }
  var FEATURE_NAMES = ['Intercept', 'pH', 'log10 conductivity', 'log10 turbidity', 'Temperature'];

  function ols(rows, key, ridge) {
    var X = rows.map(features), y = rows.map(function (r) { return Math.log10(r[key]); });
    var p = X[0].length, XtX = [], Xty = [], i, j, k;
    for (i = 0; i < p; i++) {
      XtX.push(new Array(p).fill(0)); Xty.push(0);
      for (j = 0; j < p; j++) { for (k = 0; k < X.length; k++) { XtX[i][j] += X[k][i] * X[k][j]; } }
      for (k = 0; k < X.length; k++) { Xty[i] += X[k][i] * y[k]; }
      if (i > 0) { XtX[i][i] += ridge || 1e-6; }
    }
    var beta = solve(XtX, Xty), sse = 0, my = mean(y), sst = 0;
    for (k = 0; k < X.length; k++) {
      var pred = 0; for (j = 0; j < p; j++) { pred += beta[j] * X[k][j]; }
      sse += (y[k] - pred) * (y[k] - pred); sst += (y[k] - my) * (y[k] - my);
    }
    var sd = Math.sqrt(sse / Math.max(1, X.length - p));
    return { beta: beta, sd: sd, r2: sst ? 1 - sse / sst : 0, n: X.length };
  }

  function fitModel(rows) {
    var model = { metals: {}, n: rows.length, features: FEATURE_NAMES };
    METAL_KEYS.forEach(function (m) { model.metals[m] = ols(rows, m); });
    return model;
  }

  function predict(model, reading) {
    var f = features(reading), out = {}, anyP = 1;
    METAL_KEYS.forEach(function (m) {
      var fm = model.metals[m], mu = 0, j;
      for (j = 0; j < f.length; j++) { mu += fm.beta[j] * f[j]; }
      var lim = Math.log10(METALS[m].limit), pEx = 1 - normCdf((lim - mu) / fm.sd);
      out[m] = {
        est: Math.pow(10, mu),
        low: Math.pow(10, mu - 1.645 * fm.sd),
        high: Math.pow(10, mu + 1.645 * fm.sd),
        pExceed: pEx,
        limit: METALS[m].limit
      };
      anyP *= (1 - pEx);
    });
    out.any = 1 - anyP;
    out.tier = tierOf(out.any);
    return out;
  }

  function tierOf(p) { return p >= 0.5 ? 'High' : p >= 0.2 ? 'Medium' : 'Low'; }

  /* Held-out validation: deterministic split, triage at P(exceed) >= threshold. */
  function validate(rows, opts) {
    opts = opts || {};
    var thr = opts.threshold == null ? 0.2 : opts.threshold, frac = opts.trainFraction || 0.7;
    var cut = Math.floor(rows.length * frac), train = [], test = [];
    rows.forEach(function (r, i) { (i % 10 < frac * 10 ? train : test).push(r); });
    if (train.length < 20 || test.length < 10) { train = rows.slice(0, cut); test = rows.slice(cut); }
    var model = fitModel(train), res = { nTrain: train.length, nTest: test.length, metals: {} };
    METAL_KEYS.forEach(function (m) {
      var tp = 0, fn = 0, fp = 0, tn = 0, se = 0, cover = 0, lim = METALS[m].limit;
      test.forEach(function (r) {
        var pr = predict(model, r)[m], truth = r[m] > lim, flagged = pr.pExceed >= thr;
        if (truth && flagged) { tp++; } else if (truth) { fn++; } else if (flagged) { fp++; } else { tn++; }
        var e = Math.log10(r[m]) - Math.log10(pr.est); se += e * e;
        if (r[m] >= pr.low && r[m] <= pr.high) { cover++; }
      });
      res.metals[m] = {
        sensitivity: tp + fn ? tp / (tp + fn) : null,
        specificity: tn + fp ? tn / (tn + fp) : null,
        rmseLog10: Math.sqrt(se / test.length),
        coverage90: cover / test.length,
        truePositive: tp, falseNegative: fn, falsePositive: fp, trueNegative: tn,
        exceedances: tp + fn
      };
    });
    res.model = model;
    return res;
  }

  /* ---------- ranking and kit allocation ---------- */
  var DEFAULT_WEIGHTS = { risk: 0.45, people: 0.25, stale: 0.15, access: 0.15 };

  function scorePoint(p, nowMs, weights) {
    var w = weights || DEFAULT_WEIGHTS;
    var risk = p.pred.any;
    var people = Math.min(p.people / 1500, 1);
    var staleDays = p.lastLab == null ? 365 : Math.max(0, (nowMs - p.lastLab) / DAY);
    var stale = Math.min(staleDays / 90, 1);
    var access = Math.min(p.clinicKm / 15, 1); /* farther from a clinic means less support after a result */
    var score = 100 * (w.risk * risk + w.people * people + w.stale * stale + w.access * access);
    return {
      score: score,
      parts: { risk: 100 * w.risk * risk, people: 100 * w.people * people, stale: 100 * w.stale * stale, access: 100 * w.access * access },
      staleDays: Math.round(staleDays)
    };
  }

  function rankPoints(points, nowMs, opts) {
    opts = opts || {};
    var kits = opts.kits == null ? 8 : opts.kits, perTeam = opts.teams == null ? 2 : opts.teams, perDay = opts.perTeamPerDay || 3;
    var capacity = perTeam * perDay;
    var ranked = points.map(function (p) {
      var s = scorePoint(p, nowMs, opts.weights);
      return Object.assign({}, p, { score: s.score, parts: s.parts, staleDays: s.staleDays });
    }).sort(function (a, b) { return b.score - a.score; });
    var taken = 0, byDistrict = {};
    ranked.forEach(function (p, i) {
      p.rank = i + 1;
      if (taken >= kits && taken >= capacity) { p.decision = 'Deferred'; p.reason = 'No kits left'; }
      else if (taken >= kits) { p.decision = 'Deferred'; p.reason = 'No kits left'; }
      else if (taken >= capacity) { p.decision = 'Deferred'; p.reason = 'Team capacity reached'; }
      else if (p.pred.any < 0.05 && p.staleDays < 30) { p.decision = 'Skip'; p.reason = 'Low risk, recently tested'; }
      else { p.decision = 'Sample'; p.reason = 'Within kits and capacity'; taken++; byDistrict[p.district] = (byDistrict[p.district] || 0) + 1; }
    });
    return { ranked: ranked, sampled: taken, kits: kits, capacity: capacity, byDistrict: byDistrict };
  }

  /* ---------- result to action cascade ---------- */
  var STAGES = [
    { key: 'flagged', label: 'Flagged by screening' },
    { key: 'sampled', label: 'Sample collected' },
    { key: 'received', label: 'Laboratory received' },
    { key: 'resulted', label: 'Result returned' },
    { key: 'acted', label: 'Action taken' },
    { key: 'informed', label: 'Clinic informed' }
  ];

  function cascadeStats(cases, nowMs, targetDays) {
    var target = targetDays || 14, counts = {}, gaps = [], open = [];
    STAGES.forEach(function (s) { counts[s.key] = cases.filter(function (c) { return c.t[s.key] != null; }).length; });
    var legs = [];
    for (var i = 1; i < STAGES.length; i++) {
      var a = STAGES[i - 1].key, b = STAGES[i].key;
      var d = cases.filter(function (c) { return c.t[a] != null && c.t[b] != null; }).map(function (c) { return (c.t[b] - c.t[a]) / DAY; });
      legs.push({ from: STAGES[i - 1].label, to: STAGES[i].label, n: d.length, medianDays: median(d) });
    }
    cases.forEach(function (c) {
      var last = null;
      STAGES.forEach(function (s) { if (c.t[s.key] != null) { last = s; } });
      var done = c.t.informed != null, age = (nowMs - c.t.flagged) / DAY;
      var endDay = c.t.acted != null ? (c.t.acted - c.t.flagged) / DAY : age;
      var breach = endDay > target;
      if (!done) {
        var li = STAGES.indexOf(last), waiting = (nowMs - c.t[last.key]) / DAY;
        open.push({ id: c.id, point: c.point, district: c.district, stuckAfter: last.label, next: STAGES[li + 1].label, waitingDays: Math.round(waiting), ageDays: Math.round(age), breach: breach });
      }
      if (breach) { gaps.push(c.id); }
    });
    open.sort(function (a, b) { return b.waitingDays - a.waitingDays; });
    var actedWithin = cases.filter(function (c) { return c.t.acted != null && (c.t.acted - c.t.flagged) / DAY <= target; }).length;
    return {
      counts: counts, legs: legs, open: open, target: target, total: cases.length,
      breaches: gaps.length, actedWithinTarget: actedWithin,
      shareActedWithin: cases.length ? actedWithin / cases.length : 0
    };
  }

  /* ---------- early warning ---------- */
  function warningFor(p, rain3d, rules) {
    var r = rules || { heavy: 40, moderate: 25, watchP: 0.5, alertP: 0.2, moderateP: 0.5 };
    var pe = p.pred.any, level = 'None', why = '';
    if (rain3d >= r.heavy && pe >= r.alertP) { level = 'Alert'; why = 'Heavy rain over 3 days and screening risk of ' + Math.round(pe * 100) + '%'; }
    else if (rain3d >= r.moderate && pe >= r.moderateP) { level = 'Alert'; why = 'Moderate rain over 3 days and high screening risk of ' + Math.round(pe * 100) + '%'; }
    else if (pe >= r.watchP) { level = 'Watch'; why = 'High screening risk of ' + Math.round(pe * 100) + '% without heavy rain'; }
    else if (rain3d >= r.heavy && pe >= 0.05) { level = 'Watch'; why = 'Heavy rain over 3 days with low but present screening risk'; }
    return { level: level, why: why };
  }

  function smsText(p) {
    var t = 'SafeSource: ' + p.name + ' may be unsafe after rain. Do not drink untreated. Boiling does not remove metals. Use another source. Help: ' + p.clinic + '.';
    return t.length <= 160 ? t : t.slice(0, 157) + '...';
  }

  /* ---------- CSV import (local, validated) ---------- */
  var RANGES = { ph: [0, 14], ec: [0, 20000], turb: [0, 1000], temp: [0, 50] };
  function parseProbeCsv(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
    var errors = [], rows = [];
    if (!lines.length) { return { rows: rows, errors: ['The file is empty.'] }; }
    var delim = lines[0].indexOf(';') > -1 && lines[0].indexOf(',') < 0 ? ';' : ',';
    var head = lines[0].split(delim).map(function (h) { return h.trim().toLowerCase(); });
    var alias = { ph: 'ph', conductivity: 'ec', ec: 'ec', turbidity: 'turb', turb: 'turb', temperature: 'temp', temp: 'temp', point: 'point', site: 'point', date: 'date' };
    var idx = {};
    head.forEach(function (h, i) { var k = alias[h]; if (k && idx[k] == null) { idx[k] = i; } });
    ['ph', 'ec', 'turb', 'temp'].forEach(function (k) { if (idx[k] == null) { errors.push('Missing column: ' + k); } });
    if (errors.length) { return { rows: rows, errors: errors }; }
    for (var i = 1; i < lines.length; i++) {
      var c = lines[i].split(delim), r = { line: i + 1 }, bad = false;
      ['ph', 'ec', 'turb', 'temp'].forEach(function (k) {
        var v = parseFloat(String(c[idx[k]] || '').replace(',', '.'));
        if (!isFinite(v) || v < RANGES[k][0] || v > RANGES[k][1]) { errors.push('Line ' + (i + 1) + ': ' + k + ' is missing or outside ' + RANGES[k][0] + ' to ' + RANGES[k][1]); bad = true; }
        r[k] = v;
      });
      r.point = idx.point != null ? (c[idx.point] || '').trim() : '';
      r.date = idx.date != null ? (c[idx.date] || '').trim() : '';
      if (!bad) { rows.push(r); }
    }
    return { rows: rows, errors: errors };
  }

  function toCsv(rows, cols) {
    function esc(v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    return [cols.join(',')].concat(rows.map(function (r) { return cols.map(function (c) { return esc(r[c]); }).join(','); })).join('\n');
  }


  /* ---------- child health layer ---------- */
  var UNDER5_SHARE = 0.17; /* planning assumption, replace with local census value */
  var BLL_ACTION = 5;      /* micrograms per decilitre, reference level for action */

  function childPlan(points, results, opts) {
    opts = opts || {};
    var kits = opts.bloodKits == null ? 60 : opts.bloodKits, cover = opts.coverage || 0.25, share = opts.under5Share || UNDER5_SHARE;
    var byPoint = {};
    (results || []).forEach(function (r) { byPoint[r.point] = r; });
    var rows = points.filter(function (p) { return p.pred.tier !== 'Low' || byPoint[p.id]; }).map(function (p) {
      var kids = Math.round(p.people * share), target = Math.max(5, Math.round(kids * cover)), r = byPoint[p.id] || null;
      return { id: p.id, name: p.name, district: p.district, tier: p.pred.tier, risk: p.pred.any, children: kids, target: target,
        screened: r ? r.screened : 0, elevated: r ? r.elevated : 0, referred: r ? (r.referred || 0) : 0, seen: r ? (r.seen || 0) : 0, fixed: r ? !!r.fixed : false, result: r };
    }).sort(function (a, b) { return b.risk - a.risk; });
    var left = kits;
    rows.forEach(function (r) {
      var need = Math.max(0, r.target - r.screened), give = Math.min(need, left);
      r.kitsAssigned = give; left -= give;
      r.status = r.result ? (r.elevated > 0 ? 'Refer and investigate' : 'Screened, none elevated') : give > 0 ? 'Schedule screening' : 'Waiting for kits';
    });
    var screened = 0, elevated = 0, referred = 0, seen = 0, fixed = 0;
    rows.forEach(function (r) { screened += r.screened; elevated += r.elevated; referred += r.referred; seen += r.seen; if (r.fixed) { fixed++; } });
    return { rows: rows, kitsLeft: left, screened: screened, elevated: elevated, referred: referred, seen: seen, fixed: fixed, share: screened ? elevated / screened : null };
  }

  /* Compare what the water screening said with what children's blood showed. */
  function concordance(rows) {
    var out = { both: 0, waterOnly: 0, childOnly: 0, neither: 0 };
    rows.filter(function (r) { return r.result; }).forEach(function (r) {
      var water = r.tier !== 'Low', child = r.elevated / Math.max(1, r.screened) >= 0.1;
      if (water && child) { out.both++; } else if (water) { out.waterOnly++; } else if (child) { out.childOnly++; } else { out.neither++; }
    });
    return out;
  }

  /* Evidence of exposure in children moves a point up the sampling queue. */
  function applyHealthSignal(points, results, boost) {
    var b = boost == null ? 0.35 : boost, byPoint = {};
    (results || []).forEach(function (r) { byPoint[r.point] = r; });
    return points.map(function (p) {
      var r = byPoint[p.id];
      if (!r || !r.screened) { return p; }
      var frac = r.elevated / r.screened;
      var pred = Object.assign({}, p.pred), any = 1 - (1 - pred.any) * (1 - b * Math.min(1, frac * 2));
      pred.any = any; pred.tier = tierOf(any);
      return Object.assign({}, p, { pred: pred, childSignal: frac });
    });
  }


  /* ---------- downstream monitoring ---------- */
  /* First index where the reading stays above baseline + k standard deviations for `need` readings in a row. */
  function detectEvent(series, opts) {
    opts = opts || {};
    var base = opts.baseline || 12, k = opts.k || 4, need = opts.need || 2;
    if (series.length < base + need) { return -1; }
    var b = series.slice(0, base), m = mean(b), sd = Math.sqrt(mean(b.map(function (x) { return (x - m) * (x - m); }))) || 1, run = 0;
    var floor = Math.max(k * sd, 0.08 * m);
    for (var i = base; i < series.length; i++) {
      if (series[i] > m + floor) { run++; if (run >= need) { return i - need + 1; } } else { run = 0; }
    }
    return -1;
  }
  /* Hours until a plume released at releaseKm reaches targetKm at flow speed v (km per hour). */
  function plumeEta(releaseKm, targetKm, v) { return targetKm < releaseKm || v <= 0 ? null : (targetKm - releaseKm) / v; }

  function downstreamImpact(points, releaseKm, v, hoursSinceDetection) {
    return points.filter(function (p) { return p.km != null && p.km >= releaseKm; }).map(function (p) {
      var eta = plumeEta(releaseKm, p.km, v), left = eta - hoursSinceDetection;
      return { id: p.id, name: p.name, district: p.district, km: p.km, people: p.people, clinic: p.clinic, etaHours: eta, hoursLeft: left,
        state: left <= 0 ? 'Reached' : left <= 4 ? 'Imminent' : 'Warned' };
    }).sort(function (a, b) { return a.km - b.km; });
  }
  /* Compare predicted arrival with the first detection at each downstream logger, in hours. */
  function arrivalError(stations, detections, releaseKm, v, tickHours) {
    var out = [];
    stations.forEach(function (st, i) {
      if (st.km <= releaseKm || detections[i] < 0) { return; }
      var predicted = plumeEta(releaseKm, st.km, v), observed = (detections[i] - detections[0]) * tickHours;
      out.push({ station: st.name, km: st.km, predicted: predicted, observed: observed, error: observed - predicted });
    });
    return out;
  }


  /* ---------- learning components ---------- */
  function learningCurve(rows, sizes) {
    var test = rows.filter(function (r, i) { return i % 4 === 3; }), train = rows.filter(function (r, i) { return i % 4 !== 3; });
    return sizes.filter(function (n) { return n >= 12 && n <= train.length; }).map(function (n) {
      var m = fitModel(train.slice(0, n)), o = { n: n };
      METAL_KEYS.forEach(function (k) {
        var se = 0; test.forEach(function (r) { var e = Math.log10(r[k]) - Math.log10(predict(m, r)[k].est); se += e * e; });
        o[k] = Math.sqrt(se / test.length);
      });
      return o;
    });
  }
  /* Active learning: sample where the model is least sure whether a guideline is exceeded. */
  function activeSample(points, n) {
    return points.map(function (p) {
      var width = 0, pe = p.pred.any;
      METAL_KEYS.forEach(function (k) { width = Math.max(width, Math.log10(p.pred[k].high) - Math.log10(p.pred[k].low)); });
      return Object.assign({}, p, { uncertainty: 4 * pe * (1 - pe), width: width, learnScore: 4 * pe * (1 - pe) * (0.5 + 0.5 * Math.min(1, p.people / 1000)) });
    }).sort(function (a, b) { return b.learnScore - a.learnScore; }).slice(0, n || 6);
  }
  /* Probe fault check: conductivity should follow pH within the training scatter. */
  function faultModel(rows) {
    var X = rows.map(function (r) { return [1, r.ph]; }), y = rows.map(function (r) { return Math.log10(r.ec); });
    var XtX = [[0, 0], [0, 0]], Xty = [0, 0], i, j, k;
    for (k = 0; k < X.length; k++) { for (i = 0; i < 2; i++) { Xty[i] += X[k][i] * y[k]; for (j = 0; j < 2; j++) { XtX[i][j] += X[k][i] * X[k][j]; } } }
    var b = solve(XtX, Xty), sse = 0;
    for (k = 0; k < X.length; k++) { var e = y[k] - (b[0] + b[1] * X[k][1]); sse += e * e; }
    return { b: b, sd: Math.sqrt(sse / (X.length - 2)) };
  }
  function probeFaults(fm, points, z) {
    var lim = z || 3.5, out = [];
    points.forEach(function (p) {
      var r = p.probe, res = (Math.log10(r.ec) - (fm.b[0] + fm.b[1] * r.ph)) / fm.sd;
      if (Math.abs(res) > lim) { out.push({ id: p.id, name: p.name, z: res, ec: r.ec, ph: r.ph, text: 'Conductivity does not fit the pH reading. Clean the probe and measure again before acting.' }); }
    });
    return out.sort(function (a, b) { return Math.abs(b.z) - Math.abs(a.z); });
  }

  return {
    learningCurve: learningCurve, activeSample: activeSample, faultModel: faultModel, probeFaults: probeFaults,
    detectEvent: detectEvent, plumeEta: plumeEta, downstreamImpact: downstreamImpact, arrivalError: arrivalError,
    childPlan: childPlan, concordance: concordance, applyHealthSignal: applyHealthSignal, UNDER5_SHARE: UNDER5_SHARE, BLL_ACTION: BLL_ACTION,
    METALS: METALS, METAL_KEYS: METAL_KEYS, STAGES: STAGES, DAY: DAY, DEFAULT_WEIGHTS: DEFAULT_WEIGHTS,
    FEATURE_NAMES: FEATURE_NAMES, mean: mean, median: median, normCdf: normCdf, solve: solve,
    fitModel: fitModel, predict: predict, validate: validate, tierOf: tierOf,
    scorePoint: scorePoint, rankPoints: rankPoints, cascadeStats: cascadeStats,
    warningFor: warningFor, smsText: smsText, parseProbeCsv: parseProbeCsv, toCsv: toCsv
  };
});
