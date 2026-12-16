(function () {
  'use strict';
  var SS = window.SafeSource, W = window.SafeSourceData.build();
  W.points = SS.applyHealthSignal(W.points, W.children);
  var state = { view: 'overview', kits: 8, teams: 2, rain: 45, nTrain: 120, tick: 60, playing: null, bkits: 60, probe: { ph: 5.9, ec: 520, turb: 6, temp: 25 }, sel: null, imported: null };
  var $ = function (s) { return document.querySelector(s); };
  function h(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function fmt(v) { return v >= 1 ? v.toFixed(2) : v >= 0.01 ? v.toFixed(3) : v.toFixed(4); }
  function tierPill(t) { return '<span class="pill ' + (t === 'High' ? 'high' : t === 'Medium' ? 'med' : 'low') + '">' + t + '</span>'; }
  function dateStr(ms) { return new Date(ms).toISOString().slice(0, 10); }

  var VIEWS = [
    ['overview', 'Overview'], ['screen', 'Screen a reading'], ['queue', 'Sample queue'],
    ['river', 'Downstream monitor'], ['follow', 'Follow up'], ['child', 'Health'], ['learn', 'Learning'], ['warn', 'Early warning'], ['evidence', 'Evidence']
  ];

  function nav() {
    return '<nav><h1>SafeSource</h1><p>Screening to action for drinking water near mines</p>' +
      VIEWS.map(function (v) { return '<button data-v="' + v[0] + '" class="' + (state.view === v[0] ? 'on' : '') + '">' + v[1] + '</button>'; }).join('') + '</nav>';
  }
  function top(title, sub) {
    return '<div class="top"><h2>' + title + '</h2><span><span class="pill"><i class="dot"></i>Live</span> <span class="pill grey">Demonstration data, all values generated</span></span></div><p class="lead">' + sub + '</p>';
  }

  function mapSvg(points) {
    var s = '<svg class="map" viewBox="0 0 100 100" role="img" aria-label="Map of water points coloured by screening risk">';
    [[30, 30], [68, 42], [46, 78]].forEach(function (c) { s += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="22" fill="#e1ebe8"/>'; });
    points.forEach(function (p) {
      var col = p.pred.tier === 'High' ? '#b4332b' : p.pred.tier === 'Medium' ? '#b7791f' : '#2f7d4f';
      var r = 1.4 + Math.min(p.people / 1500, 1) * 1.8;
      s += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + col + '" stroke="#fff" stroke-width=".5"><title>' + h(p.id + ' ' + p.name + ', ' + p.pred.tier + ' risk') + '</title></circle>';
    });
    s += '<g font-size="3.2" fill="#4b5a5c" font-family="system-ui,Arial,sans-serif"><text x="4" y="7">Upper reach</text><text x="70" y="14">Kafue town</text><text x="4" y="97">Lower reach</text></g></svg>';
    return s;
  }


  var EVENTS = (function () {
    var ev = [], P = W.points, i;
    for (i = 0; i < P.length; i++) {
      var p = P[i];
      ev.push(['Probe reading at ' + p.id + ' ' + p.name + ': pH ' + p.probe.ph.toFixed(1) + ', conductivity ' + Math.round(p.probe.ec) + '. Screening risk ' + p.pred.tier + '.']);
      if (p.pred.tier === 'High') { ev.push(['Sample requested at ' + p.id + ' ' + p.name + '. Nearest clinic told: ' + p.clinic + '.']); }
    }
    W.children.slice(0, 8).forEach(function (c) { ev.push(['Blood lead results from ' + c.point + ': ' + c.elevated + ' of ' + c.screened + ' children at or above 5 micrograms per decilitre.']); });
    W.cases.slice(0, 8).forEach(function (c) { ev.push(['Case ' + c.id + ' at ' + c.point + ' moved to the next stage.']); });
    var seed = 7; ev.sort(function (a, b) { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 - 0.5; });
    return ev.map(function (x) { return x[0]; });
  })();
  var feedI = 6;
  function feedHtml() {
    var out = '', t0 = new Date(W.now);
    for (var k = 0; k < 6; k++) {
      var e = EVENTS[(feedI - k + EVENTS.length * 4) % EVENTS.length], tm = new Date(t0.getTime() + (feedI - k) * 90000);
      out += '<div><span>' + tm.toISOString().slice(11, 19) + '</span>' + h(e) + '</div>';
    }
    return out;
  }
  function startFeed() {
    if (state.feedTimer) { clearInterval(state.feedTimer); state.feedTimer = null; }
    if (state.view !== 'overview') { return; }
    state.feedTimer = setInterval(function () { var el = $('#feed'); if (!el) { return; } feedI++; el.innerHTML = feedHtml(); }, 2200);
  }

  function overview() {
    var P = W.points, hi = P.filter(function (p) { return p.pred.tier === 'High'; }).length, me = P.filter(function (p) { return p.pred.tier === 'Medium'; }).length;
    var people = P.filter(function (p) { return p.pred.tier !== 'Low'; }).reduce(function (a, p) { return a + p.people; }, 0);
    var cs = SS.cascadeStats(W.cases, W.now, 14);
    var d = W.districts.map(function (n) {
      var q = P.filter(function (p) { return p.district === n; });
      return '<tr><td>' + n + '</td><td>' + q.length + '</td><td>' + q.filter(function (p) { return p.pred.tier === 'High'; }).length + '</td><td>' + q.filter(function (p) { return p.pred.tier === 'Medium'; }).length + '</td></tr>';
    }).join('');
    return top('Overview', 'Cheap probe readings estimate contaminant risk at each water point. The tool then decides who is sampled next, watches rivers downstream in real time, follows each flagged point to action, screens children near flagged points, and warns after heavy rain.') +
      '<div class="grid g4"><div class="card kpi"><div class="n">' + P.length + '</div><div class="l">Water points screened</div></div>' +
      '<div class="card kpi"><div class="n">' + hi + ' / ' + me + '</div><div class="l">High / medium screening risk</div></div>' +
      '<div class="card kpi"><div class="n">' + people.toLocaleString('en-US') + '</div><div class="l">People served by points not rated low</div></div>' +
      '<div class="card kpi"><div class="n">' + pct(cs.shareActedWithin) + '</div><div class="l">Flagged cases acted on within 14 days</div></div></div>' +
      '<div class="card" style="margin-top:16px"><h3><i class="dot"></i>Live feed</h3><div class="feed" id="feed">' + feedHtml() + '</div></div>' +
      '<div class="grid g21" style="margin-top:16px"><div class="card"><h3>Water points by screening risk</h3>' + mapSvg(P) +
      '<div class="legend"><span><b style="background:#b4332b"></b>High</span><span><b style="background:#b7791f"></b>Medium</span><span><b style="background:#2f7d4f"></b>Low</span><span>Circle size shows people served</span></div></div>' +
      '<div class="card"><h3>By district</h3><table><tr><th>District</th><th>Points</th><th>High</th><th>Medium</th></tr>' + d + '</table>' +
      '<p class="note" style="margin-top:14px">Screening risk is the estimated chance that at least one of copper, lead, arsenic or nitrate exceeds its drinking water guideline value. It is a triage signal, never a laboratory result.</p></div></div>';
  }

  function metalBlock(m, r) {
    var lo = Math.log10(1e-4), hi = Math.log10(1000), span = hi - lo;
    function pos(v) { return Math.min(100, Math.max(0, (Math.log10(v) - lo) / span * 100)); }
    var a = pos(r.low), b = pos(r.high), e = pos(r.est), l = pos(r.limit);
    return '<div class="metal"><div class="hd"><span><b>' + SS.METALS[m].name + '</b> estimate ' + fmt(r.est) + ' mg/L</span><span>chance above guideline ' + pct(r.pExceed) + '</span></div>' +
      '<div class="scale"><div class="rng" style="left:' + a + '%;width:' + Math.max(1, b - a) + '%"></div><div class="est" style="left:' + e + '%"></div><div class="lim" style="left:' + l + '%"></div><div class="limt" style="left:' + l + '%">guideline ' + r.limit + '</div></div>' +
      '<div class="note" style="margin-top:4px">90% range ' + fmt(r.low) + ' to ' + fmt(r.high) + ' mg/L, log scale from 0.0001 to 1000</div></div>';
  }
  function actionText(t) {
    return t === 'High' ? 'Sample this point first. Advise the community to use another source until a laboratory result returns.' :
      t === 'Medium' ? 'Add to the next sampling round and keep monitoring after rain.' : 'No extra sampling needed now. Re-screen at the next routine visit.';
  }
  function screen() {
    var r = SS.predict(W.model, state.probe), pr = state.probe;
    function field(k, lab, min, max, step) { return '<label>' + lab + '</label><input type="number" data-k="' + k + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + pr[k] + '">'; }
    var imp = '';
    if (state.imported) {
      var im = state.imported;
      imp = '<p class="note">' + im.rows.length + ' valid rows read' + (im.errors.length ? ', ' + im.errors.length + ' rows rejected' : '') + '. Nothing leaves this device.</p>' +
        (im.errors.length ? '<ul class="note">' + im.errors.slice(0, 4).map(function (e) { return '<li>' + h(e) + '</li>'; }).join('') + '</ul>' : '') +
        '<table><tr><th>Point</th><th>pH</th><th>EC</th><th>Risk</th></tr>' + im.rows.slice(0, 6).map(function (x) { var p = SS.predict(W.model, x); return '<tr><td>' + h(x.point || 'row ' + x.line) + '</td><td>' + x.ph + '</td><td>' + x.ec + '</td><td>' + tierPill(p.tier) + ' ' + pct(p.any) + '</td></tr>'; }).join('') + '</table>';
    }
    return top('Screen a reading', 'Enter four probe readings taken at a water point. The estimate updates at once and works without a connection.') +
      '<div class="grid g2"><div class="card"><h3>Probe readings</h3>' + field('ph', 'pH', 0, 14, 0.1) + field('ec', 'Conductivity (microsiemens per cm)', 0, 20000, 10) + field('turb', 'Turbidity (NTU)', 0, 1000, 0.5) + field('temp', 'Temperature (degrees Celsius)', 0, 50, 0.5) +
      '<h3 style="margin-top:20px">Or load a file of readings</h3><input type="file" id="csv" accept=".csv,text/csv"><p class="note">Columns: point, date, pH, conductivity, turbidity, temperature.</p>' + imp + '</div>' +
      '<div class="card"><h3>Screening result ' + tierPill(r.tier) + ' <span class="note">overall chance above a guideline ' + pct(r.any) + '</span></h3>' +
      SS.METAL_KEYS.map(function (m) { return metalBlock(m, r[m]); }).join('') +
      '<p><b>Suggested action.</b> ' + actionText(r.tier) + '</p></div></div>';
  }

  function ranked() { return SS.rankPoints(W.points, W.now, { kits: state.kits, teams: state.teams, perTeamPerDay: 3 }); }
  function queue() {
    var R = ranked();
    var rows = R.ranked.slice(0, 14).map(function (p) {
      var t = p.score || 1;
      var seg = function (v, c) { return '<i style="width:' + (v / Math.max(t, 1) * 100) + '%;background:' + c + '"></i>'; };
      return '<tr><td>' + p.rank + '</td><td>' + p.id + '</td><td>' + h(p.name) + '</td><td>' + tierPill(p.pred.tier) + '</td><td>' + p.people + '</td><td>' + p.staleDays + ' d</td>' +
        '<td style="width:150px"><div class="bar">' + seg(p.parts.risk, '#b4332b') + seg(p.parts.people, '#0f6b67') + seg(p.parts.stale, '#b7791f') + seg(p.parts.access, '#6b7f9a') + '</div></td><td>' + p.score.toFixed(0) + '</td>' +
        '<td><span class="pill ' + (p.decision === 'Sample' ? '' : 'grey') + '">' + p.decision + '</span> <span class="note">' + p.reason + '</span></td></tr>';
    }).join('');
    return top('Sample queue', 'Water points are ranked by risk, people served, time since the last laboratory test and distance from a clinic. Kits and team capacity decide who is sampled this round.') +
      '<div class="card"><div class="row"><div style="width:260px"><label>Sampling kits in stock: <b id="kv">' + state.kits + '</b></label><input type="range" id="kits" min="0" max="20" value="' + state.kits + '"></div>' +
      '<div style="width:260px"><label>Sampling teams: <b id="tv">' + state.teams + '</b></label><input type="range" id="teams" min="1" max="4" value="' + state.teams + '"></div>' +
      '<div><b>' + R.sampled + '</b> of ' + R.ranked.length + ' points sampled this round, capacity ' + R.capacity + ' per day</div></div></div>' +
      '<div class="card" style="margin-top:16px"><table><tr><th>Rank</th><th>Point</th><th>Name</th><th>Risk</th><th>People</th><th>Last lab</th><th>Score parts</th><th>Score</th><th>Decision</th></tr>' + rows + '</table>' +
      '<div class="legend"><span><b style="background:#b4332b"></b>Risk</span><span><b style="background:#0f6b67"></b>People served</span><span><b style="background:#b7791f"></b>Time since last test</span><span><b style="background:#6b7f9a"></b>Distance from clinic</span></div></div>';
  }


  function river() {
    var sp = W.spill, t = state.tick, N = sp.series[0].length, hrs = sp.tickHours;
    var det = sp.series.map(function (s) { return SS.detectEvent(s.slice(0, t + 1)); });
    var d0 = det[0];
    var X0 = 56, X1 = 740, Y0 = 20, Y1 = 230, ymax = 1000;
    function px(i) { return X0 + (X1 - X0) * i / (N - 1); }
    function py(v) { return Y1 - (Y1 - Y0) * Math.min(v, ymax) / ymax; }
    var cols = ['#b4332b', '#b7791f', '#6b7f9a', '#0f6b67', '#2f7d4f'];
    var svg = '<svg viewBox="0 0 800 262" style="width:100%;height:auto" role="img" aria-label="Conductivity at five loggers along the river">';
    [0, 250, 500, 750, 1000].forEach(function (v) { svg += '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + py(v) + '" y2="' + py(v) + '" stroke="#e3e8e6"/><text x="' + (X0 - 6) + '" y="' + (py(v) + 4) + '" text-anchor="end" font-size="11" fill="#5d6e70" font-family="system-ui,Arial,sans-serif">' + v + '</text>'; });
    for (var h = 0; h <= 24; h += 4) { var xi = h / hrs; svg += '<text x="' + px(xi) + '" y="252" text-anchor="middle" font-size="11" fill="#5d6e70" font-family="system-ui,Arial,sans-serif">' + h + ' h</text>'; }
    sp.series.forEach(function (s, k) {
      var d = ''; for (var i = 0; i <= t; i++) { d += (i ? 'L' : 'M') + px(i).toFixed(1) + ' ' + py(s[i]).toFixed(1); }
      svg += '<path d="' + d + '" fill="none" stroke="' + cols[k] + '" stroke-width="2"/>';
    });
    svg += '<line x1="' + px(t) + '" x2="' + px(t) + '" y1="' + Y0 + '" y2="' + Y1 + '" stroke="#1c2b2d" stroke-dasharray="3 3"/>';
    svg += '<text x="14" y="125" font-size="11" fill="#5d6e70" transform="rotate(-90 14 125)" text-anchor="middle" font-family="system-ui,Arial,sans-serif">Conductivity</text></svg>';
    var leg = sp.stations.map(function (st, k) { return '<span><b style="background:' + cols[k] + '"></b>' + st.name + ' at ' + st.km + ' km</span>'; }).join('');
    var stRows = sp.stations.map(function (st, k) {
      return '<tr><td>' + st.name + '</td><td>' + st.km + ' km</td><td>' + (det[k] < 0 ? '<span class="pill grey">Not yet</span>' : '<span class="pill high">Detected</span>') + '</td><td>' + (det[k] < 0 ? '' : ((det[k] * hrs).toFixed(2) + ' h')) + '</td></tr>';
    }).join('');
    var since = d0 < 0 ? 0 : (t - d0) * hrs, imp = d0 < 0 ? [] : SS.downstreamImpact(W.points, 0, sp.flow, since);
    var pr = imp.slice(0, 10).map(function (x) {
      return '<tr><td>' + x.id + '</td><td>' + h2(x.name) + '</td><td>' + x.km + ' km</td><td>' + x.people + '</td><td>' + (x.hoursLeft > 0 ? x.hoursLeft.toFixed(1) + ' h' : 'Reached') + '</td><td><span class="pill ' + (x.state === 'Reached' ? 'high' : x.state === 'Imminent' ? 'med' : '') + '">' + x.state + '</span></td></tr>';
    }).join('');
    var err = SS.arrivalError(sp.stations, det, 0, sp.flow, hrs);
    var errTxt = err.length ? 'Predicted against observed arrival at ' + err.length + ' downstream loggers: largest gap ' + Math.max.apply(null, err.map(function (e) { return Math.abs(e.error); })).toFixed(1) + ' h.' : 'No downstream logger has seen the pulse yet.';
    var reach = imp.filter(function (x) { return x.state !== 'Reached'; }).reduce(function (a, x) { return a + x.people; }, 0);
    return top('Downstream monitor', 'Loggers along the river send conductivity every 15 minutes (microsiemens per cm). A sudden rise at the mine outfall starts a travel time clock for every water point downstream, so people are warned hours before the water arrives.') +
      '<div class="card"><div class="row"><button class="btn" id="play">' + (state.playing ? 'Pause' : 'Play') + '</button><div style="flex:1;min-width:260px"><label style="margin:0">Time since start: <b>' + (t * hrs).toFixed(2) + ' h</b></label><input type="range" id="tick" min="0" max="' + (N - 1) + '" value="' + t + '"></div>' +
      '<div><b>' + (d0 < 0 ? 'No event detected' : 'Release detected at ' + (d0 * hrs).toFixed(2) + ' h') + '</b></div></div>' + svg + '<div class="legend">' + leg + '</div></div>' +
      '<div class="grid g2" style="margin-top:16px"><div class="card"><h3>Loggers</h3><table><tr><th>Logger</th><th>Distance</th><th>Pulse</th><th>First seen</th></tr>' + stRows + '</table><p class="note" style="margin-top:12px">' + errTxt + ' Travel speed is set at ' + sp.flow + ' km per hour for this demonstration.</p></div>' +
      '<div class="card"><h3>Warnings for water points downstream' + (d0 >= 0 ? ', ' + reach.toLocaleString('en-US') + ' people not yet reached' : '') + '</h3>' +
      (d0 < 0 ? '<p class="note">No release detected. Move the time control past the first rise.</p>' : '<table><tr><th>Point</th><th>Name</th><th>Distance</th><th>People</th><th>Time left</th><th>State</th></tr>' + pr + '</table>') + '</div></div>';
  }
  function h2(x) { return h(x); }

  function follow() {
    var cs = SS.cascadeStats(W.cases, W.now, 14), max = cs.total || 1;
    var steps = SS.STAGES.map(function (s) {
      var n = cs.counts[s.key];
      return '<div class="step"><div class="lab">' + s.label + '</div><div class="bar"><i style="width:' + (n / max * 100) + '%;background:#0f6b67"></i></div><div class="val">' + n + '</div></div>';
    }).join('');
    var legs = cs.legs.map(function (l) { return '<tr><td>' + l.from + ' to ' + l.to + '</td><td>' + l.n + '</td><td>' + (l.medianDays == null ? 'none' : l.medianDays.toFixed(1) + ' days') + '</td></tr>'; }).join('');
    var open = cs.open.slice(0, 8).map(function (o) { return '<tr><td>' + o.id + '</td><td>' + o.point + '</td><td>' + o.stuckAfter + '</td><td>' + o.next + '</td><td>' + o.waitingDays + ' d</td><td>' + (o.breach ? '<span class="pill high">Past 14 days</span>' : '<span class="pill grey">Within target</span>') + '</td></tr>'; }).join('');
    return top('Follow up', 'Every flagged water point is tracked from screening to a laboratory result, an action and a message to the nearest clinic. The tool shows where cases stall.') +
      '<div class="grid g2"><div class="card"><h3>Cases reaching each stage, out of ' + cs.total + ' flagged</h3>' + steps + '</div>' +
      '<div class="card"><h3>Median time between stages</h3><table><tr><th>Step</th><th>Cases</th><th>Median</th></tr>' + legs + '</table>' +
      '<p class="note" style="margin-top:12px">' + cs.breaches + ' of ' + cs.total + ' cases have passed the 14 day target without an action.</p></div></div>' +
      '<div class="card" style="margin-top:16px"><h3>Longest waiting cases</h3><table><tr><th>Case</th><th>Point</th><th>Last completed</th><th>Waiting for</th><th>Waiting</th><th>Status</th></tr>' + open + '</table></div>';
  }


  function child() {
    var plan = SS.childPlan(W.points, W.children, { bloodKits: state.bkits, coverage: 0.25 }), c = SS.concordance(plan.rows);
    var steps = [
      ['Water point flagged', plan.rows.length, 'Points with medium or high risk, or a child result'],
      ['Children screened', plan.screened, 'Finger prick blood lead test'],
      ['Elevated result', plan.elevated, 'At or above ' + SS.BLL_ACTION + ' micrograms per decilitre'],
      ['Referred to clinic', plan.referred, 'Sent with a result slip'],
      ['Seen by a nurse', plan.seen, 'Review and advice given']
    ];
    var path = '<div class="path">' + steps.map(function (x, i) {
      return '<div class="pstep"><div class="pn">' + x[1] + '</div><div class="pl">' + x[0] + '</div><div class="pd">' + x[2] + '</div></div>' + (i < steps.length - 1 ? '<div class="parrow">&rsaquo;</div>' : '');
    }).join('') + '</div>';
    var lost = plan.elevated - plan.seen;
    var rows = plan.rows.slice(0, 12).map(function (r) {
      var pctEl = r.screened ? Math.round(r.elevated / r.screened * 100) + '%' : 'none yet';
      return '<tr><td>' + r.id + '</td><td>' + h(r.name) + '</td><td>' + tierPill(r.tier) + '</td><td>' + r.children + '</td><td>' + r.target + '</td><td>' + r.screened + '</td><td>' + pctEl + '</td><td><span class="pill ' + (r.status.indexOf('Refer') === 0 ? 'high' : 'grey') + '">' + r.status + '</span></td></tr>';
    }).join('');
    var eff = [['Lead', 'Lowers intelligence scores, harms learning and behaviour, causes anaemia. No blood level is known to be safe in a child.', 'Child blood test at ' + SS.BLL_ACTION + ' micrograms per decilitre or more'],
      ['Arsenic', 'Skin lesions and, after years of exposure, cancers and heart disease.', 'Skin check and a source change'],
      ['Nitrate', 'In bottle fed babies under 6 months, nitrate can stop blood carrying oxygen. Babies turn blue and can die.', 'Safe water for infant feeding and a clinic check of any blue baby'],
      ['Copper', 'Stomach pain and vomiting at high levels, liver harm in severe cases.', 'Clinic review of symptoms']].map(function (e) { return '<tr><td><b>' + e[0] + '</b></td><td>' + e[1] + '</td><td>' + e[2] + '</td></tr>'; }).join('');
    return top('Health', 'The point of screening water is to protect children. A flagged water point triggers blood lead screening of young children nearby. Children with elevated results go to the clinic, and the water source is made safe.') +
      '<div class="card"><h3>From unsafe water to a child seen by a nurse</h3>' + path +
      '<p class="note" style="margin-top:14px"><b>' + lost + '</b> of ' + plan.elevated + ' children with an elevated result have not yet been seen by a nurse. Every one of them is on the follow up list, and ' + plan.fixed + ' water points have already been made safe.</p></div>' +
      '<div class="card" style="margin-top:16px"><h3>What these contaminants do to people</h3><table><tr><th>Contaminant</th><th>Harm</th><th>What the tool prompts</th></tr>' + eff + '</table></div>' +
      '<div class="card" style="margin-top:16px"><div style="max-width:380px"><label>Blood test kits available: <b>' + state.bkits + '</b> (' + plan.kitsLeft + ' left to assign)</label><input type="range" id="bkits" min="0" max="200" step="10" value="' + state.bkits + '"></div>' +
      '<table class="nw" style="margin-top:12px"><tr><th>Point</th><th>Name</th><th>Water risk</th><th>Children under 5</th><th>Target</th><th>Screened</th><th>Elevated</th><th>Next step</th></tr>' + rows + '</table></div>' +
      '<div class="card" style="margin-top:16px"><h3>Does the water screening match the children?</h3><table><tr><th>Water screening and child result</th><th>Points</th></tr>' +
      '<tr><td>Both point to exposure</td><td>' + c.both + '</td></tr><tr><td>Water flagged, children not elevated</td><td>' + c.waterOnly + '</td></tr>' +
      '<tr><td>Children elevated, water not flagged</td><td>' + c.childOnly + '</td></tr><tr><td>Neither flagged</td><td>' + c.neither + '</td></tr></table>' +
      '<p class="note" style="margin-top:12px">Where children are elevated and water is not, look at other routes such as soil and dust. Water is one pathway, not the only one. Children under 5 are assumed to be ' + Math.round(SS.UNDER5_SHARE * 100) + '% of people served, and the target is 25% of them.</p></div>';
  }

  function learn() {
    var sizes = [20, 40, 80, 120, 160, 200, 240], curve = SS.learningCurve(W.training, sizes), n = state.nTrain;
    var model = SS.fitModel(W.training.slice(0, n)), r2 = model.metals.cu.r2;
    var X0 = 56, X1 = 500, Y0 = 16, Y1 = 190, ymax = 0.5, cols = { cu: '#b4332b', pb: '#b7791f', as: '#0f6b67' };
    function px(i) { return X0 + (X1 - X0) * i / (sizes.length - 1); }
    function py(v) { return Y1 - (Y1 - Y0) * Math.min(v, ymax) / ymax; }
    var svg = '<svg viewBox="0 0 600 230" style="width:100%;height:auto" role="img" aria-label="Held out error against number of paired samples">';
    [0, 0.1, 0.2, 0.3, 0.4, 0.5].forEach(function (v) { svg += '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + py(v) + '" y2="' + py(v) + '" stroke="#e3e8e6"/><text x="' + (X0 - 6) + '" y="' + (py(v) + 4) + '" text-anchor="end" font-size="13" fill="#5d6e70" font-family="system-ui,Arial,sans-serif">' + v.toFixed(1) + '</text>'; });
    sizes.forEach(function (sz, i) { svg += '<text x="' + px(i) + '" y="212" text-anchor="middle" font-size="13" fill="#5d6e70" font-family="system-ui,Arial,sans-serif">' + sz + '</text>'; });
    ['cu', 'pb', 'as', 'no3'].forEach(function (k) {
      var d = ''; curve.forEach(function (c, i) { d += (i ? 'L' : 'M') + px(i).toFixed(1) + ' ' + py(c[k]).toFixed(1); });
      svg += '<path d="' + d + '" fill="none" stroke="' + cols[k] + '" stroke-width="2"/>';
      var last = curve[curve.length - 1]; svg += '<text x="' + (X1 + 8) + '" y="' + (py(last[k]) + 4) + '" font-size="13" fill="' + cols[k] + '" font-family="system-ui,Arial,sans-serif">' + SS.METALS[k].name + '</text>';
    });
    svg += '</svg>';
    var act = SS.activeSample(W.points, 6).map(function (p) {
      return '<tr><td>' + p.id + '</td><td>' + h(p.name) + '</td><td>' + pct(p.pred.any) + '</td><td>' + p.people + '</td><td>' + p.learnScore.toFixed(2) + '</td></tr>';
    }).join('');
    var faults = SS.probeFaults(SS.faultModel(W.training), W.points).map(function (f) {
      return '<tr><td>' + f.id + '</td><td>' + h(f.name) + '</td><td>pH ' + f.ph.toFixed(1) + ', EC ' + Math.round(f.ec) + '</td><td>' + f.text + '</td></tr>';
    }).join('') || '<tr><td colspan="4">No faults found.</td></tr>';
    return top('Learning', 'The estimate gets better as laboratory results come back. The tool also picks which water points teach it the most, and catches probe readings that do not make sense.') +
      '<div class="grid g2"><div class="card"><h3>Error falls as paired samples are added</h3>' + svg + '<p class="note">Held-out error in log10 units. Lower is better. Each point on the curve refits the model on that many paired probe and laboratory samples.</p></div>' +
      '<div class="card"><h3>Refit the model now</h3><label>Paired samples used: <b>' + n + '</b></label><input type="range" id="ntrain" min="20" max="240" step="10" value="' + n + '">' +
      '<table style="margin-top:12px"><tr><th>Contaminant</th><th>R squared</th><th>Typical error</th></tr>' + SS.METAL_KEYS.map(function (k) { return '<tr><td>' + SS.METALS[k].name + '</td><td>' + model.metals[k].r2.toFixed(2) + '</td><td>' + (Math.pow(10, model.metals[k].sd)).toFixed(2) + ' times</td></tr>'; }).join('') + '</table>' +
      '<p class="note" style="margin-top:10px">Typical error is the usual factor by which an estimate is off. With ' + n + ' samples copper explains ' + pct(r2) + ' of the variation.</p></div></div>' +
      '<div class="grid g2" style="margin-top:16px"><div class="card"><h3>Sample these next to learn the most</h3><table><tr><th>Point</th><th>Name</th><th>Risk</th><th>People</th><th>Value</th></tr>' + act + '</table><p class="note" style="margin-top:10px">Points where the model is least sure, weighted by people served. A laboratory result here improves the estimate everywhere.</p></div>' +
      '<div class="card"><h3>Readings that need a second look</h3><table><tr><th>Point</th><th>Name</th><th>Reading</th><th>Why</th></tr>' + faults + '</table></div></div>';
  }

  function warn() {
    var items = W.points.map(function (p) { return { p: p, w: SS.warningFor(p, state.rain) }; }).filter(function (x) { return x.w.level !== 'None'; })
      .sort(function (a, b) { return (b.w.level === 'Alert') - (a.w.level === 'Alert') || b.p.pred.any - a.p.pred.any; });
    var sel = items.filter(function (x) { return x.p.id === state.sel; })[0] || items[0];
    var list = items.slice(0, 7).map(function (x) {
      return '<div class="warn ' + x.w.level.toLowerCase() + '" data-sel="' + x.p.id + '" style="cursor:pointer"><b>' + x.w.level + '</b> ' + x.p.id + ' ' + h(x.p.name) + ', ' + h(x.p.district) + '<div class="note">' + x.w.why + '</div></div>';
    }).join('') || '<p class="note">No warnings at this rainfall.</p>';
    return top('Early warning', 'Rainfall over three days raises the alert level for water points that already screen as risky. Alerts carry a short message for the nearest clinic and the community.') +
      '<div class="grid g2"><div class="card"><div style="max-width:420px"><label>Rainfall over the last 3 days: <b id="rv">' + state.rain + '</b> mm</label><input type="range" id="rain" min="0" max="80" value="' + state.rain + '"></div>' +
      '<p class="note">' + items.filter(function (x) { return x.w.level === 'Alert'; }).length + ' alerts and ' + items.filter(function (x) { return x.w.level === 'Watch'; }).length + ' watches at this rainfall.</p><div style="margin-top:12px">' + list + '</div></div>' +
      '<div class="card"><h3>Message that works on any phone</h3>' + (sel ? '<div class="sms">' + h(SS.smsText(sel.p)) + '</div><p class="note">' + SS.smsText(sel.p).length + ' of 160 characters. Sent by text message, no data connection needed.</p>' : '<p class="note">Choose a warning.</p>') + '</div></div>';
  }

  function evidence() {
    var v = SS.validate(W.training), M = W.model;
    var rows = SS.METAL_KEYS.map(function (m) {
      var x = v.metals[m];
      return '<tr><td>' + SS.METALS[m].name + '</td><td>' + M.metals[m].r2.toFixed(2) + '</td><td>' + x.rmseLog10.toFixed(2) + '</td><td>' + pct(x.sensitivity) + '</td><td>' + pct(x.specificity) + '</td><td>' + pct(x.coverage90) + '</td><td>' + x.exceedances + '</td></tr>';
    }).join('');
    return top('Evidence', 'The model card, the held-out check and the files a regulator or health officer can keep.') +
      '<div class="card"><h3>Model card</h3><p>Each contaminant is estimated from pH, conductivity, turbidity and temperature by a log-linear regression fitted to ' + W.training.length + ' paired probe and laboratory samples. The check below uses ' + v.nTrain + ' samples for fitting and ' + v.nTest + ' separate samples that were held out and never used for fitting.</p>' +
      '<table><tr><th>Contaminant</th><th>R squared</th><th>Error (log10)</th><th>Exceedances found</th><th>Safe points cleared</th><th>90% range holds</th><th>Exceedances in test</th></tr>' + rows + '</table>' +
      '<p class="note" style="margin-top:12px">Triage threshold: flag when the chance above the guideline is 20% or more. Copper exceedances are rare, so copper is the hardest case to catch. Arsenic is estimated less precisely, and its ranges are wider.</p></div>' +
      '<div class="grid g2" style="margin-top:16px"><div class="card"><h3>Limits stated plainly</h3><ul><li>The estimate screens and ranks. Only a laboratory result confirms a breach.</li><li>The model must be refitted on local paired samples before use in a real catchment.</li><li>Training data here are generated, so the figures above describe the code, not any real water.</li></ul></div>' +
      '<div class="card"><h3>Files for the record</h3><div class="row"><button class="btn" id="e1">Water point register (CSV)</button><button class="btn ghost" id="e2">Sample queue (CSV)</button><button class="btn ghost" id="e3">Follow up cases (CSV)</button></div><p class="note">Files are built on this device and downloaded. Nothing is uploaded.</p></div></div>';
  }

  function dl(name, text) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click();
  }

  function render() {
    var views = { overview: overview, screen: screen, queue: queue, river: river, follow: follow, child: child, learn: learn, warn: warn, evidence: evidence };
    $('#root').innerHTML = '<div class="app">' + nav() + '<main>' + views[state.view]() + '</main></div>';
    bind(); startFeed();
  }
  function bind() {
    document.querySelectorAll('nav button').forEach(function (b) { b.onclick = function () { state.view = b.dataset.v; render(); }; });
    document.querySelectorAll('input[data-k]').forEach(function (i) { i.oninput = function () { var v = parseFloat(i.value); if (isFinite(v)) { state.probe[i.dataset.k] = v; var pos = i.dataset.k, sv = i.selectionStart; render(); var n = document.querySelector('input[data-k="' + pos + '"]'); n.focus(); try { n.setSelectionRange(sv, sv); } catch (e) { } } }; });
    var csv = $('#csv'); if (csv) { csv.onchange = function () { var f = csv.files[0]; if (!f) { return; } var rd = new FileReader(); rd.onload = function () { state.imported = SS.parseProbeCsv(String(rd.result)); render(); }; rd.readAsText(f); }; }
    var k = $('#kits'); if (k) { k.oninput = function () { state.kits = +k.value; render(); }; }
    var tk = $('#tick'); if (tk) { tk.oninput = function () { state.tick = +tk.value; render(); }; }
    var pl = $('#play'); if (pl) { pl.onclick = function () {
      if (state.playing) { clearInterval(state.playing); state.playing = null; render(); return; }
      state.tick = 0; state.playing = setInterval(function () { if (state.tick >= W.spill.series[0].length - 1) { clearInterval(state.playing); state.playing = null; } else { state.tick++; } render(); }, 250); render(); }; }
    var nt = $('#ntrain'); if (nt) { nt.oninput = function () { state.nTrain = +nt.value; render(); }; }
    var bk = $('#bkits'); if (bk) { bk.oninput = function () { state.bkits = +bk.value; render(); }; }
    var t = $('#teams'); if (t) { t.oninput = function () { state.teams = +t.value; render(); }; }
    var r = $('#rain'); if (r) { r.oninput = function () { state.rain = +r.value; render(); }; }
    document.querySelectorAll('[data-sel]').forEach(function (e) { e.onclick = function () { state.sel = e.dataset.sel; render(); }; });
    var e1 = $('#e1'); if (e1) {
      e1.onclick = function () { dl('water point register.csv', SS.toCsv(W.points.map(function (p) { return { id: p.id, name: p.name, district: p.district, people: p.people, ph: p.probe.ph.toFixed(2), ec: Math.round(p.probe.ec), risk: pct(p.pred.any), tier: p.pred.tier }; }), ['id', 'name', 'district', 'people', 'ph', 'ec', 'risk', 'tier'])); };
      $('#e2').onclick = function () { dl('sample queue.csv', SS.toCsv(ranked().ranked.map(function (p) { return { rank: p.rank, id: p.id, name: p.name, score: p.score.toFixed(1), decision: p.decision, reason: p.reason }; }), ['rank', 'id', 'name', 'score', 'decision', 'reason'])); };
      $('#e3').onclick = function () { dl('follow up cases.csv', SS.toCsv(W.cases.map(function (c) { var o = { id: c.id, point: c.point, district: c.district }; SS.STAGES.forEach(function (s) { o[s.key] = c.t[s.key] ? dateStr(c.t[s.key]) : ''; }); return o; }), ['id', 'point', 'district'].concat(SS.STAGES.map(function (s) { return s.key; })))); };
    }
  }
  var q = location.hash.replace('#', ''); if (VIEWS.some(function (v) { return v[0] === q; })) { state.view = q; }
  render();
})();
