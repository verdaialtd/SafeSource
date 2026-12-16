'use strict';
const test = require('node:test');
const assert = require('node:assert');
const SS = require('../src/core.js');
const D = require('../src/data.js');

const world = D.build();

test('normal CDF is correct at known points', () => {
  assert.ok(Math.abs(SS.normCdf(0) - 0.5) < 1e-6);
  assert.ok(Math.abs(SS.normCdf(1.645) - 0.95) < 1e-3);
  assert.ok(Math.abs(SS.normCdf(-1.96) - 0.025) < 1e-3);
});

test('linear solver recovers a known system', () => {
  const x = SS.solve([[2, 1], [1, 3]], [5, 10]);
  assert.ok(Math.abs(x[0] - 1) < 1e-9 && Math.abs(x[1] - 3) < 1e-9);
});

test('solver rejects a singular system', () => {
  assert.throws(() => SS.solve([[1, 2], [2, 4]], [1, 2]));
});

test('generated data are reproducible for one seed and differ across seeds', () => {
  const a = D.build(5), b = D.build(5), c = D.build(6);
  assert.strictEqual(a.points[3].people, b.points[3].people);
  assert.notStrictEqual(a.points[3].people, c.points[3].people);
});

test('surrogate model explains copper well and arsenic less well', () => {
  const m = world.model.metals;
  assert.ok(m.cu.r2 > 0.8, 'copper R2 ' + m.cu.r2);
  assert.ok(m.as.r2 < m.cu.r2, 'arsenic should be weaker than copper');
  assert.ok(m.as.sd > m.cu.sd);
  assert.ok(m.no3.r2 > 0.6);
});

test('held-out validation finds most exceedances for lead, arsenic and nitrate and reports copper honestly', () => {
  const v = SS.validate(world.training, { threshold: 0.2 });
  assert.ok(v.nTest >= 100);
  ['pb', 'as', 'no3'].forEach(k => assert.ok(v.metals[k].sensitivity >= 0.85, k + ' sensitivity ' + v.metals[k].sensitivity));
  assert.ok(v.metals.cu.sensitivity >= 0.5, 'copper sensitivity ' + v.metals.cu.sensitivity);
  SS.METAL_KEYS.forEach(k => { assert.ok(v.metals[k].coverage90 > 0.75 && v.metals[k].coverage90 < 1, k + ' coverage'); });
  assert.ok(v.metals.as.rmseLog10 > v.metals.cu.rmseLog10);
});

test('worse probe readings give higher risk', () => {
  const good = SS.predict(world.model, { ph: 7.6, ec: 130, turb: 3, temp: 24 });
  const bad = SS.predict(world.model, { ph: 5.0, ec: 900, turb: 3, temp: 25 });
  assert.ok(bad.any > good.any + 0.3);
  assert.strictEqual(bad.tier, 'High');
  assert.strictEqual(good.tier, 'Low');
});

test('prediction interval contains the point estimate', () => {
  const p = SS.predict(world.model, { ph: 6.2, ec: 400, turb: 5, temp: 24 });
  SS.METAL_KEYS.forEach(k => { assert.ok(p[k].low < p[k].est && p[k].est < p[k].high); });
});

test('ranking respects kit stock and team capacity', () => {
  const r = SS.rankPoints(world.points, world.now, { kits: 5, teams: 2, perTeamPerDay: 3 });
  assert.strictEqual(r.ranked.filter(p => p.decision === 'Sample').length, 5);
  const r2 = SS.rankPoints(world.points, world.now, { kits: 30, teams: 1, perTeamPerDay: 3 });
  assert.strictEqual(r2.ranked.filter(p => p.decision === 'Sample').length <= 3, true);
  const sampled = r.ranked.filter(p => p.decision === 'Sample').map(p => p.rank);
  assert.ok(Math.max.apply(null, sampled) <= 8, 'sampled points should come from the top of the ranking');
});

test('ranking is sorted and ranks are consecutive', () => {
  const r = SS.rankPoints(world.points, world.now, {});
  for (let i = 1; i < r.ranked.length; i++) { assert.ok(r.ranked[i - 1].score >= r.ranked[i].score); assert.strictEqual(r.ranked[i].rank, i + 1); }
});

test('a point never tested ranks above an identical recently tested point', () => {
  const base = world.points[0];
  const a = Object.assign({}, base, { lastLab: null }), b = Object.assign({}, base, { lastLab: world.now - 5 * SS.DAY });
  assert.ok(SS.scorePoint(a, world.now).score > SS.scorePoint(b, world.now).score);
});

test('cascade counts never increase down the stages', () => {
  const s = SS.cascadeStats(world.cases, world.now, 14);
  const c = SS.STAGES.map(x => s.counts[x.key]);
  for (let i = 1; i < c.length; i++) { assert.ok(c[i] <= c[i - 1]); }
  assert.strictEqual(c[0], world.cases.length);
});

test('cascade flags a case stuck after sampling', () => {
  const now = world.now;
  const cases = [{ id: 'X', point: 'P', district: 'D', t: { flagged: now - 30 * SS.DAY, sampled: now - 28 * SS.DAY } }];
  const s = SS.cascadeStats(cases, now, 14);
  assert.strictEqual(s.open.length, 1);
  assert.strictEqual(s.open[0].stuckAfter, 'Sample collected');
  assert.strictEqual(s.open[0].breach, true);
  assert.strictEqual(s.breaches, 1);
});

test('warning escalates with rainfall and risk', () => {
  const hi = { pred: { any: 0.6 } }, mid = { pred: { any: 0.25 } }, lo = { pred: { any: 0.01 } };
  assert.strictEqual(SS.warningFor(hi, 0).level, 'Watch');
  assert.strictEqual(SS.warningFor(hi, 30).level, 'Alert');
  assert.strictEqual(SS.warningFor(mid, 10).level, 'None');
  assert.strictEqual(SS.warningFor(mid, 50).level, 'Alert');
  assert.strictEqual(SS.warningFor(lo, 50).level, 'None');
});

test('SMS text fits one message and carries no em dash', () => {
  world.points.forEach(p => { const t = SS.smsText(p); assert.ok(t.length <= 160); assert.ok(!/[\u2013\u2014]/.test(t)); });
});

test('CSV import accepts good rows and reports bad ones', () => {
  const ok = SS.parseProbeCsv('point,date,pH,conductivity,turbidity,temperature\nA,2026-03-01,6.8,300,4,24\nB,2026-03-02,15,300,4,24\nC,2026-03-03,7.1,abc,4,24');
  assert.strictEqual(ok.rows.length, 1);
  assert.strictEqual(ok.errors.length, 2);
  const miss = SS.parseProbeCsv('a,b\n1,2');
  assert.ok(miss.errors.length >= 4 && miss.rows.length === 0);
  assert.deepStrictEqual(SS.parseProbeCsv('').rows, []);
});

test('CSV export escapes commas and quotes', () => {
  const t = SS.toCsv([{ a: 'x,y', b: 'say "hi"' }], ['a', 'b']);
  assert.strictEqual(t.split('\n')[1], '"x,y","say ""hi"""');
});

test('child plan assigns blood test kits to the riskiest points first and never overspends', () => {
  const plan = SS.childPlan(world.points, [], { bloodKits: 40, coverage: 0.25 });
  const used = plan.rows.reduce((a, r) => a + r.kitsAssigned, 0);
  assert.ok(used <= 40);
  assert.strictEqual(plan.kitsLeft, 40 - used);
  for (let i = 1; i < plan.rows.length; i++) { assert.ok(plan.rows[i - 1].risk >= plan.rows[i].risk); }
  assert.ok(plan.rows[0].kitsAssigned > 0);
});

test('child plan reports screened and elevated totals from results', () => {
  const plan = SS.childPlan(world.points, world.children, {});
  const s = world.children.reduce((a, r) => a + r.screened, 0), e = world.children.reduce((a, r) => a + r.elevated, 0);
  assert.strictEqual(plan.screened, s);
  assert.strictEqual(plan.elevated, e);
  assert.ok(plan.share >= 0 && plan.share <= 1);
});

test('concordance groups sum to the number of points with results', () => {
  const plan = SS.childPlan(world.points, world.children, {});
  const c = SS.concordance(plan.rows);
  assert.strictEqual(c.both + c.waterOnly + c.childOnly + c.neither, plan.rows.filter(r => r.result).length);
});

test('elevated blood lead in children raises a point in the sampling ranking', () => {
  const target = world.points.find(p => p.pred.tier === 'Low');
  const res = [{ point: target.id, screened: 20, elevated: 10 }];
  const adj = SS.applyHealthSignal(world.points, res);
  const a = adj.find(p => p.id === target.id);
  assert.ok(a.pred.any > target.pred.any);
  const before = SS.rankPoints(world.points, world.now, {}).ranked.find(p => p.id === target.id).rank;
  const after = SS.rankPoints(adj, world.now, {}).ranked.find(p => p.id === target.id).rank;
  assert.ok(after < before);
});

test('points without child results are unchanged by the health signal', () => {
  const adj = SS.applyHealthSignal(world.points, []);
  assert.deepStrictEqual(adj.map(p => p.pred.any), world.points.map(p => p.pred.any));
});

test('event detection finds a step change and ignores steady noise', () => {
  const quiet = Array.from({ length: 60 }, (_, i) => 140 + Math.sin(i) * 3);
  assert.strictEqual(SS.detectEvent(quiet), -1);
  const spill = quiet.slice(); for (let i = 30; i < 40; i++) { spill[i] = 400; }
  assert.strictEqual(SS.detectEvent(spill), 30);
});

test('a single spike does not raise an alert', () => {
  const s = Array.from({ length: 40 }, () => 140); s[25] = 600;
  assert.strictEqual(SS.detectEvent(s), -1);
});

test('plume travel time is distance over speed and none upstream', () => {
  assert.strictEqual(SS.plumeEta(0, 30, 3), 10);
  assert.strictEqual(SS.plumeEta(10, 5, 3), null);
});

test('downstream impact lists only points below the release and counts lead time', () => {
  const pts = [{ id: 'a', km: 6, people: 100 }, { id: 'b', km: 30, people: 500 }, { id: 'c', km: null, people: 9 }];
  const out = SS.downstreamImpact(pts, 0, 3, 1);
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].state, 'Imminent');
  assert.ok(Math.abs(out[1].hoursLeft - 9) < 1e-9);
  assert.strictEqual(SS.downstreamImpact(pts, 0, 3, 11)[1].state, 'Reached');
});

test('generated spill is detected at every logger in order and travel time matches flow', () => {
  const sp = world.spill;
  const det = sp.series.map(s => SS.detectEvent(s));
  det.forEach(d => assert.ok(d >= 0));
  for (let i = 1; i < det.length; i++) { assert.ok(det[i] > det[i - 1]); }
  const errs = SS.arrivalError(sp.stations, det, 0, sp.flow, sp.tickHours);
  errs.forEach(e => assert.ok(Math.abs(e.error) < 2.5, 'error ' + e.error));
});

test('generated spill gives no false alarm before the release', () => {
  world.spill.series.forEach(s => assert.strictEqual(SS.detectEvent(s.slice(0, world.spill.start)), -1));
});

test('learning curve error falls as the model sees more paired samples', () => {
  const c = SS.learningCurve(world.training, [20, 60, 120, 240]);
  assert.ok(c.length >= 3);
  assert.ok(c[c.length - 1].cu <= c[0].cu);
});

test('active sampling returns the most uncertain points first', () => {
  const a = SS.activeSample(world.points, 6);
  assert.strictEqual(a.length, 6);
  for (let i = 1; i < a.length; i++) { assert.ok(a[i - 1].learnScore >= a[i].learnScore); }
});

test('probe fault check catches the two planted bad readings', () => {
  const fm = SS.faultModel(world.training), f = SS.probeFaults(fm, world.points);
  const planted = world.points.filter(p => p.fault).map(p => p.id);
  assert.strictEqual(planted.length, 2);
  planted.forEach(id => assert.ok(f.some(x => x.id === id), id + ' not caught'));
  assert.ok(f.length <= 4);
});

test('child referral stages never grow down the chain', () => {
  const plan = SS.childPlan(world.points, world.children, {});
  assert.ok(plan.referred <= plan.elevated && plan.seen <= plan.referred && plan.elevated <= plan.screened);
});
