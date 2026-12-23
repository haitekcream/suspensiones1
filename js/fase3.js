/* Fase 3: fichas, progreso, test guiado, sugerencias de carga e historial editable. */
(function (BM) {
  'use strict';
  var S = BM._S, U = BM.u, esc = U.esc, V = BM.views, A = BM.acts, I = BM.inputs, num = BM.num;
  function render() { BM._render(); }
  function P() { return S.plan; }
  function peso() { return S.set.peso || P().peso_kg; }
  function byTs(a, b) { return a.ts - b.ts; }

  /* ---------- números de agarre y profundidades (los rellena Pablo con su tabla) ---------- */
  function hold(k) { var d = P().presas[k] || {}, u = (S.set.presas || {})[k] || {}; return { num: u.num !== undefined ? u.num : (d.num || ''), prof: u.prof !== undefined ? u.prof : (d.prof || '') }; }
  BM.holdTag = function (k) { var h = hold(k); return h.num ? ' · n.º ' + esc(h.num) : ''; };

  /* ---------- cargas según el plan ---------- */
  function ref(w) { var t = S.tests['w' + w]; return t && t.ref != null ? t.ref : null; }
  BM.loadFor = function (w, pos, presa) {
    var base = null, sem = P().semanas[w - 1];
    if (pos === 'SA' && presa === 'media4') {
      var r;
      if (w >= 5 && w <= 7) base = ref(4);
      else if (w === 8) { r = ref(4); base = r != null ? Math.round(r * 0.9) : null; }
      else if (w >= 9 && w <= 11) { r = ref(8); base = r != null ? r + 2 : null; }
      else if (w === 12) { r = ref(8); base = r != null ? Math.round((r + 2) * 0.9) : null; }
    }
    if (base == null) {
      var k = U.lastKg(pos, presa);
      if (k === '' && sem.fase === 'ADA') return P().cronometro.carga_inicial_adaptacion_kg;
      if (k !== '' && (w === 8 || w === 12) && num(k) !== null) return Math.round(num(k) * 0.9);
      return k;
    }
    return base;
  };

  /* ---------- sugerencias: subir, mantener o bajar (tú decides) ---------- */
  function target(w) {
    var m = P().fases[P().semanas[w - 1].fase].margen.match(/\d+/g).map(Number);
    return { lo: Math.min.apply(null, m), hi: Math.max.apply(null, m) };
  }
  function groups(pos, presa) {
    var g = {}, order = [];
    U.allSets().filter(function (s) { return s.pos === pos && s.presa === presa; }).sort(byTs).forEach(function (s) {
      if (!g[s.sessionKey]) { g[s.sessionKey] = []; order.push(s.sessionKey); }
      g[s.sessionKey].push(s);
    });
    return order.map(function (k) { return g[k]; });
  }
  function suggest(pos, presa, w) {
    var gs = groups(pos, presa); if (!gs.length) return null;
    var last = gs[gs.length - 1], prev = gs[gs.length - 2], tg = target(w);
    var kg = num(last[last.length - 1].kg);
    if ([last, prev].some(function (g) { return g && g.some(function (s) { return s.pain > 0; }); })) return { t: 'dolor' };
    if (kg === null) return null;
    var fails = last.filter(function (s) { return !s.done || (s.margin != null && s.margin < tg.lo); }).length;
    if (fails >= 2) return { t: 'bajar', kg: Math.max(0, kg - 5), why: 'En la última sesión fallaron ' + fails + ' series o el margen quedó por debajo de ' + tg.lo + ' s.' };
    var ok = function (g) { return g.every(function (s) { return s.done && s.margin != null && s.margin >= tg.hi + 3; }); };
    if (prev && ok(last) && ok(prev)) return { t: 'subir', kg: kg + 2, why: 'Te sobraron ≥ ' + (tg.hi + 3) + ' s (margen objetivo ' + tg.hi + ' s + 3) en las dos últimas sesiones, sin molestias.' };
    return { t: 'mantener', kg: kg, why: 'El margen está dentro de lo previsto o aún faltan 2 sesiones con datos.' };
  }
  function semaforoHtml() {
    var s = P().semaforo;
    return '<b>Ámbar:</b> ' + esc(s.ambar.accion) + '. <b>Rojo</b> (' + esc(s.rojo.nota) + '): ' + esc(s.rojo.accion) + '.';
  }
  BM.sugHtml = function (pos, presa, i, w) {
    var s = suggest(pos, presa, w); if (!s) return '';
    if (s.t === 'dolor') return '<div class="sug bad small">Registraste molestia en las últimas sesiones: <b>no se sugiere subir</b>. ' + semaforoHtml() + '</div>';
    var txt = { subir: 'Sugerencia: subir a <b>' + s.kg + ' kg</b>', bajar: 'Sugerencia: bajar a <b>' + s.kg + ' kg</b>', mantener: 'Sugerencia: mantener <b>' + s.kg + ' kg</b>' }[s.t];
    return '<div class="sug small">' + txt + '<br><span class="mut">' + esc(s.why) + '</span> <button class="b" style="min-height:38px;margin-top:4px" data-act="applysug" data-i="' + i + '" data-kg="' + s.kg + '">Usar ' + s.kg + ' kg</button></div>';
  };
  A.applysug = function (t) { S.prep.loads[t.dataset.i] = t.dataset.kg; render(); };

  /* ---------- test guiado ---------- */
  var T = null, tmr = null;
  function tSteps(first) {
    var c = P().cronometro, p = P().test, a = [];
    if (!first) a.push({ kind: 'timed', type: 'restlong', dur: p.descanso_s, title: 'Descanso' });
    a.push({ kind: 'timed', type: 'prep', dur: c.preparacion_s, title: 'Prepárate' }, { kind: 'timed', type: 'hang', dur: p.colgar_s, title: 'Colgado' }, { kind: 'manual', type: 'form', title: 'Registra el intento' });
    return a;
  }
  BM.runExtra = function (st) {
    if (st.unit !== 'test') return '';
    var w = S.run.w, r = S.tests['w' + w];
    return '<p>' + (r ? '<span class="mut small">Test ya hecho esta semana: referencia ' + (r.ref == null ? '—' : r.ref + ' kg') + '.</span><br>' : '') + '<button class="b p big" data-act="testgo">Hacer el test ahora</button></p>';
  };
  A.testgo = function () {
    var p = P().test; U.unlockAudio();
    T = { w: S.run.w, kg: P().test.tabla_pct[0].manos_kg, at: [], cur: null, done: false, steps: tSteps(true) };
    T.eng = new BM.Engine(T.steps); T.eng.enter(0, Date.now());
    S.view = 'test'; render(); if (tmr) clearInterval(tmr); tmr = setInterval(ttick, 200);
  };
  function ttick() {
    if (S.view !== 'test' || !T || T.done) return;
    var e = T.eng, b = e.i, now = Date.now(); e.tick(now);
    if (e.i !== b) { var st = e.steps[e.i]; T.lastR = null; if (st.type === 'form') T.cur = { kg: T.kg, margin: null, pain: 0 }; render(); U.beep(st.type === 'hang' ? 1100 : 600, st.type === 'hang' ? 0.5 : 0.25); }
    var st2 = e.steps[e.i]; if (st2.kind !== 'timed') return;
    var rem = e.remaining(now), c = document.querySelector('#tcnt'), br = document.querySelector('#tbar');
    if (c) c.textContent = U.fmtT(rem); if (br) br.style.width = (100 * (1 - rem / st2.dur)) + '%';
    var rc = Math.ceil(rem); if (e.paused === null && rc !== T.lastR) { T.lastR = rc; if (rc >= 1 && rc <= 3) U.beep(880, 0.15); }
  }
  V.test = function () {
    var e = T.eng, st = e.steps[e.i], p = P().test, h = '<h1>Test · semana ' + T.w + '</h1>';
    if (T.done) return h + testSummary();
    h += '<div class="card"><b>Intento ' + (T.at.length + 1) + ': ' + T.kg + ' kg en las manos</b><div class="mut small">Báscula ' + Math.round(peso() - T.kg) + ' kg · semiarqueo en la regleta media' + BM.holdTag('media4') + ' · brazos estirados</div></div>';
    if (st.kind === 'timed') {
      h += '<div class="phase t-' + st.type + '"><div class="name">' + esc(st.title) + '</div><div class="count" id="tcnt">' + U.fmtT(e.remaining(Date.now())) + '</div><div class="bar"><i id="tbar"></i></div></div>' +
        '<div class="row"><button class="b grow" data-act="tskip">Saltar</button></div>';
    } else {
      var c = T.cur, stop = c.margin != null && (c.margin <= 5 || c.pain > 0), mg = [0, 1, 2, 3, 4, 5, 6, 8, 10, 15];
      h += '<div class="card"><div class="lab">Margen: segundos que te sobraban al final</div><div class="seg">' + mg.map(function (m) { return '<button data-act="tm" data-v="' + m + '" class="' + (c.margin === m ? 'on' : '') + '">' + (m === 15 ? '15+' : m) + '</button>'; }).join('') + '</div>' +
        '<div class="lab">Molestia (0–10)</div><div class="seg">';
      for (var i = 0; i <= 10; i++) h += '<button data-act="tp" data-v="' + i + '" class="' + (c.pain === i ? 'on' + (i >= 1 ? ' no' : '') : '') + '">' + i + '</button>';
      h += '</div></div>';
      if (c.pain > 0) h += '<div class="card warn small">Hay molestia: el test se para aquí. ' + semaforoHtml() + '</div>';
      else if (stop) h += '<div class="card warn small"><b>Para aquí:</b> el margen ha bajado a 5 s o menos. Nunca al fallo.</div>';
      if (c.margin != null && !stop) h += '<div class="row"><button class="b p grow" data-act="tnext" data-d="5">Otro intento +5 kg</button>' + (c.margin >= 10 ? '<button class="b grow" data-act="tnext" data-d="10">+10 kg</button>' : '') + '</div><p class="mut small">Descanso de 3 min entre intentos.</p>';
      h += '<p><button class="b ' + (stop ? 'p ' : '') + 'big" data-act="tend"' + (c.margin == null ? ' disabled' : '') + '>Terminar test</button></p>';
    }
    return h + '<p><button class="b" style="width:100%" data-act="tcancel">Cancelar test</button></p>';
  };
  function testSummary() {
    var t = S.tests['w' + T.w], h = '<div class="card"><b>Referencia: ' + (t.ref == null ? 'sin referencia (ningún intento con margen ≥ 5 s y sin molestia)' : t.ref + ' kg en las manos') + '</b>' +
      '<div class="mut small">Mayor carga con margen ≥ 5 s y sin molestia. Báscula ' + (t.ref == null ? '—' : Math.round(peso() - t.ref)) + ' kg.</div>' +
      t.attempts.map(function (a, i) { return '<div class="blk"><div class="grow">' + (i + 1) + ' · ' + a.kg + ' kg</div><div class="mut">margen ' + a.margin + ' s · molestia ' + a.pain + '</div></div>'; }).join('') + '</div>';
    var u = P().test.uso, w = T.w;
    if (w === 4 && t.ref != null) h += '<div class="card">Semanas 5–7: <b>' + t.ref + ' kg</b> en semiarqueo (margen 5 s).</div>';
    if (w === 8 && t.ref != null) h += '<div class="card">Semanas 9–11: <b>' + (t.ref + 2) + ' kg</b> (test + 2 kg, margen 3–4 s). Semana 8: 90 % de la carga de trabajo.</div>';
    if (w === 12 && ref(1) != null && t.ref != null) h += '<div class="card">Semana 1: ' + ref(1) + ' kg → semana 12: <b>' + t.ref + ' kg</b> (' + (t.ref - ref(1) >= 0 ? '+' : '') + (t.ref - ref(1)) + ' kg).</div>';
    if (w === 1) h += '<div class="card mut small">Esta es tu línea de base para comparar en la semana 12.</div>';
    return h + '<button class="b p big" data-act="tback">Volver a la sesión</button>';
  }
  A.tskip = function () { T.eng.skip(Date.now()); var st = T.eng.steps[T.eng.i]; if (st.type === 'form') T.cur = { kg: T.kg, margin: null, pain: 0 }; render(); };
  A.tm = function (t) { T.cur.margin = +t.dataset.v; render(); };
  A.tp = function (t) { T.cur.pain = +t.dataset.v; render(); };
  A.tnext = function (t) {
    T.at.push(T.cur); T.kg += +t.dataset.d; tSteps(false).forEach(function (s) { T.eng.steps.push(s); });
    T.eng.skip(Date.now()); T.lastR = null; render();
  };
  A.tend = function () {
    if (T.cur && T.cur.margin != null) T.at.push(T.cur);
    var ok = T.at.filter(function (a) { return a.margin >= 5 && a.pain === 0; }), r = ok.length ? Math.max.apply(null, ok.map(function (a) { return a.kg; })) : null;
    var rec = { id: 'w' + T.w, week: T.w, ts: Date.now(), attempts: T.at, ref: r };
    S.tests['w' + T.w] = rec; BM.db.put('tests', rec); T.done = true; render();
  };
  A.tback = function () { T = null; S.view = 'run'; render(); };
  A.tcancel = function () { if (confirm('¿Cancelar el test? No se guarda.')) { T = null; S.view = 'run'; render(); } };

  /* ---------- historial editable ---------- */
  A.editset = function (t) { S.edit = t.dataset.id; S.editFrom = S.view; S.view = 'edit'; render(); };
  V.edit = function () {
    var s = S.sets[S.edit]; if (!s) return '<p>No encontrado.</p>';
    var mg = [0, 1, 2, 3, 4, 5, 6, 8, 10, 15], h = '<h1>Editar serie</h1><div class="card"><b>' + esc(P().posiciones[s.pos].nombre) + ' · ' + esc(P().presas[s.presa].corto) + ' · ' + s.unit + '</b>' +
      '<div class="mut small">Semana ' + s.week + ' · ' + esc(s.day) + '</div>' +
      '<div class="lab">Resultado</div><div class="seg"><button data-act="ef" data-f="done" data-v="1" class="' + (s.done ? 'on ok' : '') + '">✓ Hecha</button><button data-act="ef" data-f="done" data-v="0" class="' + (!s.done ? 'on no' : '') + '">✗ Fallada</button></div>' +
      '<div class="lab">Carga (kg)</div><input type="text" inputmode="decimal" class="kg" data-act="ekin" value="' + esc(s.kg) + '">' +
      '<div class="lab">Margen (s)</div><div class="seg">' + mg.map(function (m) { return '<button data-act="ef" data-f="margin" data-v="' + m + '" class="' + (s.margin === m ? 'on' : '') + '">' + (m === 15 ? '15+' : m) + '</button>'; }).join('') + '</div>' +
      '<div class="lab">Molestia</div><div class="seg">';
    for (var i = 0; i <= 10; i++) h += '<button data-act="ef" data-f="pain" data-v="' + i + '" class="' + (s.pain === i ? 'on' + (i >= 4 ? ' no' : '') : '') + '">' + i + '</button>';
    h += '</div><div class="lab">Notas</div><textarea rows="3" data-act="enotes">' + esc(s.notes) + '</textarea></div>' +
      '<div class="row"><button class="b p grow" data-act="edone">Listo</button><button class="b" data-act="edel">Eliminar serie</button></div>';
    return h;
  };
  A.ef = function (t) { var s = S.sets[S.edit]; s[t.dataset.f] = t.dataset.f === 'done' ? t.dataset.v === '1' : +t.dataset.v; BM.db.put('sets', s); render(); };
  I.ekin = function (t) { var s = S.sets[S.edit]; s.kg = t.value; BM.db.put('sets', s); };
  I.enotes = function (t) { var s = S.sets[S.edit]; s.notes = t.value; BM.db.put('sets', s); };
  A.edone = function () { S.view = 'hist'; render(); };
  A.edel = function () { if (confirm('¿Eliminar esta serie del registro?')) { var id = S.edit; delete S.sets[id]; BM.db.del('sets', id).then(function () { S.view = 'hist'; render(); }); } };

  /* ---------- progreso ---------- */
  function line(pts, unit) {
    if (!pts.length) return '<p class="mut small">Sin datos todavía.</p>';
    var W = 340, H = 140, l = 34, r = 10, tp = 12, b = 22, ys = pts.map(function (p) { return p.y; }), mn = Math.min.apply(null, ys), mx = Math.max.apply(null, ys);
    if (mn === mx) { mn -= 1; mx += 1; }
    var X = function (i) { return pts.length === 1 ? (l + W - r) / 2 : l + (W - l - r) * i / (pts.length - 1); }, Y = function (v) { return tp + (H - tp - b) * (1 - (v - mn) / (mx - mn)); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart"><line x1="' + l + '" y1="' + Y(mn) + '" x2="' + (W - r) + '" y2="' + Y(mn) + '" stroke="currentColor" opacity=".25"/>' +
      '<text x="2" y="' + (Y(mx) + 4) + '" font-size="11" fill="currentColor">' + mx + '</text><text x="2" y="' + (Y(mn) + 4) + '" font-size="11" fill="currentColor">' + mn + '</text>';
    if (pts.length > 1) s += '<polyline fill="none" stroke="#e76f51" stroke-width="2.5" points="' + pts.map(function (p, i) { return X(i) + ',' + Y(p.y); }).join(' ') + '"/>';
    pts.forEach(function (p, i) { s += '<circle cx="' + X(i) + '" cy="' + Y(p.y) + '" r="4" fill="#e76f51"/>'; });
    s += '<text x="' + X(0) + '" y="' + (H - 6) + '" font-size="11" fill="currentColor" text-anchor="' + (pts.length > 1 ? 'start' : 'middle') + '">' + esc(pts[0].l) + '</text>';
    if (pts.length > 1) s += '<text x="' + X(pts.length - 1) + '" y="' + (H - 6) + '" font-size="11" fill="currentColor" text-anchor="end">' + esc(pts[pts.length - 1].l) + '</text>';
    return s + '</svg>';
  }
  function bars() {
    var cnt = {}; Object.keys(S.ses).forEach(function (k) { var s = S.ses[k]; if (s.status === 'hecha') cnt[s.week] = (cnt[s.week] || 0) + 1; });
    var s = '<svg viewBox="0 0 340 110" class="chart">', tot = 0;
    for (var w = 1; w <= 12; w++) {
      var c = cnt[w] || 0; tot += c; var x = 12 + (w - 1) * 27, h = c * 34;
      s += '<rect x="' + x + '" y="' + (80 - h) + '" width="20" height="' + (h || 2) + '" rx="3" fill="' + (c ? '#1f9d55' : 'currentColor') + '" opacity="' + (c ? 1 : .2) + '"/><text x="' + (x + 10) + '" y="100" font-size="11" fill="currentColor" text-anchor="middle">' + w + '</text>';
    }
    return '<div class="mut small">' + tot + ' de 24 sesiones hechas</div>' + s + '</svg>';
  }
  V.prog = function () {
    var h = '<h1>Progreso</h1><div class="card"><b>Sesiones cumplidas por semana</b>' + bars() + '</div>';
    var tk = Object.keys(S.tests).map(function (k) { return S.tests[k]; }).filter(function (t) { return t.ref != null; }).sort(function (a, b) { return a.week - b.week; });
    h += '<div class="card"><b>Tests (semiarqueo, regleta media)</b><div class="mut small">Referencia en kg, semanas 1, 4, 8 y 12.</div>' + line(tk.map(function (t) { return { l: 's' + t.week, y: t.ref }; })) + '</div>';
    var seen = {}, any = false;
    U.allSets().forEach(function (s) { seen[s.pos + '|' + s.presa] = 1; });
    Object.keys(seen).forEach(function (k) {
      var pp = k.split('|'), pts = groups(pp[0], pp[1]).map(function (g) {
        var ks = g.filter(function (s) { return s.done && num(s.kg) !== null; }).map(function (s) { return num(s.kg); });
        return ks.length ? { l: 's' + g[0].week + (g[0].day === 'martes' ? 'M' : 'J'), y: Math.max.apply(null, ks) } : null;
      }).filter(Boolean);
      any = true;
      var sg = suggest(pp[0], pp[1], Math.min(12, Math.max(1, U.weekNow() || 1)));
      h += '<div class="card"><b>' + esc(P().posiciones[pp[0]].nombre) + ' · ' + esc(P().presas[pp[1]].corto) + '</b><div class="mut small">Carga máxima por sesión (kg en manos)</div>' + line(pts) +
        (sg ? (sg.t === 'dolor' ? '<div class="sug bad small">Molestia registrada: no se sugiere subir.<br>' + semaforoHtml() + '</div>' : '<div class="sug small">Sugerencia: <b>' + { subir: 'subir', bajar: 'bajar', mantener: 'mantener' }[sg.t] + ' a ' + sg.kg + ' kg</b><br><span class="mut">' + esc(sg.why) + '</span></div>') : '') + '</div>';
    });
    if (!any) h += '<div class="card mut">Las cargas por agarre aparecerán cuando registres series.</div>';
    var ws = Object.keys(S.weights).map(function (k) { return S.weights[k]; }).sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    h += '<div class="card"><b>Peso corporal</b>' + line(ws.map(function (w) { return { l: w.id.slice(5).split('-').reverse().join('/'), y: w.kg }; })) +
      '<div class="row" style="margin-top:8px"><input type="text" inputmode="decimal" id="wkg" class="kg" placeholder="kg" value="' + esc(peso()) + '"><button class="b p grow" data-act="wsave">Guardar hoy</button></div><p class="mut small">Actualiza también el peso que usa la app para la báscula.</p></div>';
    return h;
  };
  A.wsave = function () {
    var n = num(document.querySelector('#wkg').value); if (!n) return;
    var rec = { id: U.iso(new Date()), kg: n }; S.weights[rec.id] = rec; BM.db.put('weights', rec).then(function () { return U.setSet('peso', n); }).then(render);
  };

  /* ---------- fichas ---------- */
  var FJ = null;
  function loadFichas() { if (FJ || S.fjLoading) return; S.fjLoading = true; fetch('fichas.json').then(function (r) { return r.json(); }).then(function (j) { FJ = j; render(); }); }
  var ITEMS = [['mapa', 'Mapa de la tabla y agarres'], ['f1', '1 · Extensión'], ['f2', '2 · Semiarqueo'], ['f3', '3 · Arqueo (no se usa)'], ['f4', '4 · Tres dedos en abierto'], ['f5', '5 · Romo'], ['cal', 'Calentamiento'], ['ant', 'Antagonistas'], ['sem', 'Semáforo del dolor']];
  V.fichas = function () {
    loadFichas(); if (!FJ) return '<h1>Fichas</h1><p class="mut">Cargando…</p>';
    var k = S.fi;
    if (!k) return '<h1>Fichas</h1>' + ITEMS.map(function (i) { return '<button class="b big" style="margin:6px 0;justify-content:flex-start" data-act="fi" data-k="' + i[0] + '">' + i[1] + '</button>'; }).join('');
    var back = '<p><button class="b" data-act="fi" data-k="">‹ Fichas</button></p>';
    if (k.charAt(0) === 'f') return back + ficha(FJ.fichas[+k.slice(1) - 1]);
    if (k === 'mapa') return back + mapa();
    if (k === 'cal') return back + cal();
    if (k === 'ant') return back + ant();
    return back + sem();
  };
  A.fi = function (t) { S.fi = t.dataset.k || null; render(); };
  function ficha(f) {
    var sello = { si: 'tag g', no: 'tag', desde: 'tag m' }[f.sello] || 'tag';
    var seg = ''; for (var i = 1; i <= 5; i++) seg += '<i style="flex:1;height:10px;border-radius:5px;background:' + (i <= f.riesgo_n ? '#e76f51' : 'currentColor') + ';opacity:' + (i <= f.riesgo_n ? 1 : .15) + '"></i>';
    return '<h1>' + esc(f.titulo) + '</h1><div class="row"><span class="' + sello + '">' + esc(f.sello_txt) + '</span><span class="mut">' + esc(f.sello_sub) + '</span></div>' +
      '<div class="card"><b>' + f.tit_principal + '</b><div class="fsvg">' + f.principal + '</div></div>' +
      '<div class="card"><b>' + (f.sello === 'no' ? 'Cómo es' : 'Cómo se coloca') + '</b><ol class="pasos">' + f.pasos.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ol></div>' +
      '<div class="card"><b>Dedos que cargan</b><div class="fsvg" style="max-width:300px;margin:auto">' + f.frontal + '</div>' + (f.nota_frontal ? '<div class="mut small">' + f.nota_frontal + '</div>' : '') + '</div>' +
      '<div class="card"><b>Riesgo para las poleas: ' + esc(f.riesgo_tit) + '</b><div style="display:flex;gap:4px;margin:8px 0">' + seg + '</div><p>' + f.riesgo_p + '</p><b>' + (f.sello === 'no' ? 'Cuándo y por qué no' : 'Cuándo la usas') + '</b><ul>' + f.cuando.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul></div>' +
      f.minis.map(function (m) { return '<div class="card"><div class="fsvg" style="max-width:300px;margin:auto">' + m.svg + '</div><p>' + m.txt + '</p></div>'; }).join('') +
      '<p class="mut small">' + f.pie + '</p>';
  }
  var PRES = [['prof4', 'Regleta profunda de 4 dedos'], ['media4', 'Regleta media de 4 dedos'], ['ag3m', 'Agujero medio de 3 dedos'], ['romo20', 'Romo de 20°'], ['cazo', 'Cazo']];
  function usos(k) { var w = []; P().semanas.forEach(function (s) { ['martes', 'jueves'].forEach(function (d) { if (s[d].some(function (b) { return b.presa === k; }) && w.indexOf(s.n) < 0) w.push(s.n); }); }); return w; }
  function pk(n) { var b = P().mapa.bolsillos.filter(function (q) { return q.n === n; })[0], u = (S.set.bolsillos || {})[n] || {}; return { prof: u.prof !== undefined && u.prof !== '' ? u.prof : (b && b.prof_mm != null ? String(b.prof_mm) : '') }; }
  function nums(k) { return String(hold(k).num || '').match(/\d+/g) || []; }
  function usedBy(n) { return PRES.filter(function (p) { return nums(p[0]).indexOf(String(n)) >= 0; }).map(function (p) { return p[0]; }); }
  function pair(n) { var M = P().mapa, q = M.bolsillos.filter(function (b) { return b.n === n; })[0]; return M.bolsillos.filter(function (b) { return b.pareja === q.pareja; }); }
  A.pk = function (t) { S.pocket = +t.dataset.n === S.pocket ? null : +t.dataset.n; render(); };
  A.pdepth = function (t) { /* se guarda en input */ };
  I.pdepth = function (t) { var all = Object.assign({}, S.set.bolsillos || {}), o = Object.assign({}, all[S.pocket] || {}); o.prof = t.value.trim(); all[S.pocket] = o; U.setSet('bolsillos', all); };
  A.passign = function (t) {
    var k = t.dataset.k, ps = pair(S.pocket).map(function (b) { return String(b.n); }), cur = nums(k), on = ps.every(function (x) { return cur.indexOf(x) >= 0; });
    var nx = on ? cur.filter(function (x) { return ps.indexOf(x) < 0; }) : cur.concat(ps.filter(function (x) { return cur.indexOf(x) < 0; }));
    nx.sort(function (a, b) { return a - b; });
    var all = Object.assign({}, S.set.presas || {}), h = Object.assign({}, all[k] || {}); h.num = nx.join(' y '); all[k] = h; U.setSet('presas', all).then(render);
  };
  function mapaSvg() {
    var M = P().mapa, s = '<svg viewBox="0 0 ' + M.w + ' ' + M.h + '" class="mapa"><image href="' + M.img + '" width="' + M.w + '" height="' + M.h + '"/>';
    M.bolsillos.forEach(function (b) {
      var on = S.pocket === b.n, used = usedBy(b.n).length, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      s += '<g data-act="pk" data-n="' + b.n + '"><rect x="' + (b.x - 6) + '" y="' + (b.y - 6) + '" width="' + (b.w + 12) + '" height="' + (b.h + 12) + '" rx="14" fill="' + (on ? 'rgba(231,111,81,.35)' : 'rgba(255,255,255,.01)') + '" stroke="' + (used ? '#1f9d55' : '#e76f51') + '" stroke-width="' + (on ? 7 : 4) + '"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="26" fill="' + (used ? '#1f9d55' : '#e76f51') + '"/><text x="' + cx + '" y="' + (cy + 12) + '" font-size="34" font-weight="700" fill="#fff" text-anchor="middle">' + b.n + '</text></g>';
    });
    return s + '</svg>';
  }
  function pocketPanel() {
    var n = S.pocket; if (!n) return '<p class="mut small">Toca un hueco para ver sus datos y asignarlo a una presa del plan.</p>';
    var b = P().mapa.bolsillos.filter(function (q) { return q.n === n; })[0], ps = pair(n).map(function (q) { return q.n; }).join(' y ');
    var h = '<div class="card"><b>Hueco ' + n + '</b> <span class="mut">· pareja ' + b.pareja + ' (' + ps + ')</span><div class="mut small">≈ ' + b.largo_par_cm + ' cm de largo · ' + b.dedos + ' dedos (estimación de la foto)</div>' +
      '<div class="lab">Fondo medido (mm)</div><input type="text" inputmode="decimal" data-act="pdepth" value="' + esc(pk(n).prof || '') + '">' +
      '<div class="lab">Usar la pareja ' + b.pareja + ' como…</div><div class="seg" style="flex-direction:column">';
    PRES.forEach(function (p) { var on = usedBy(n).indexOf(p[0]) >= 0; h += '<button data-act="passign" data-k="' + p[0] + '" class="' + (on ? 'on ok' : '') + '" style="min-height:44px">' + (on ? '✓ ' : '') + p[1] + '</button>'; });
    return h + '</div></div>';
  }
  function mapa() {
    var h = '<h1>Mapa de la tabla</h1><div class="card" style="padding:6px">' + mapaSvg() + '</div>' + pocketPanel() +
      '<div class="card warn small">Fondos medidos por ti; dedos y largo son estimaciones de la foto (tabla de 58 cm). Asignadas: regleta profunda = 5 y 11, regleta media = 12 y 17 (15 mm, algo más exigente que los ≈ 20 mm previstos), agujero de 3 = 2 y 3. Faltan el cazo y el romo de 20°, que están en el canto.</div><h2 style="margin-top:14px">Presas del plan</h2>';
    PRES.forEach(function (p) {
      var k = p[0], hd = hold(k), pr = P().presas[k], open = S.holdOpen === k;
      h += '<div class="card"><div class="blk" data-act="hopen" data-k="' + k + '"><img src="img/presa_' + k + '.svg" alt=""><div class="grow"><b>' + p[1] + '</b><div class="mut small">' + (hd.num ? 'n.º ' + esc(hd.num) + ' · ' : '') + (hd.prof ? esc(String(hd.prof).replace(/\s*mm$/, '')) + ' mm' : esc(pr.prof)) + '</div></div><span class="mut">' + (open ? '▲' : '▼') + '</span></div>';
      if (open) h += '<p class="small">Se usa en las semanas: ' + usos(k).join(', ') + '.</p><div class="row"><div class="grow"><div class="lab">N.º en tu tabla</div><input type="text" data-act="hnum" data-k="' + k + '" value="' + esc(hd.num || '') + '"></div><div class="grow"><div class="lab">Profundidad (mm)</div><input type="text" inputmode="decimal" data-act="hprof" data-k="' + k + '" value="' + esc(hd.prof || '') + '"></div></div>';
      h += '</div>';
    });
    return h + '';
  }
  A.hopen = function (t) { S.holdOpen = S.holdOpen === t.dataset.k ? null : t.dataset.k; render(); };
  function hsave(t, f) { var all = Object.assign({}, S.set.presas || {}), h = Object.assign({}, all[t.dataset.k] || {}); h[f] = t.value.trim(); all[t.dataset.k] = h; U.setSet('presas', all); }
  I.hnum = function (t) { hsave(t, 'num'); }; I.hprof = function (t) { hsave(t, 'prof'); };
  function cal() {
    var c = P().calentamiento, ic = FJ.iconos;
    return '<h1>Calentamiento</h1><p class="mut">12 minutos, siempre. Sin calentamiento no hay tabla.</p>' + c.completo.map(function (w) {
      return '<div class="card"><div class="blk"><div class="ico">' + (ic[w.id] || '') + '</div><div class="grow"><b>' + esc(w.t) + '</b> <span class="mut">' + (w.min ? '· ' + w.min + ' min' : '') + '</span><div class="small">' + esc(w.txt || '') + (w.pct ? ' (' + w.pct.join(', ') + ' %)' : '') + '</div></div></div></div>';
    }).join('') + '<div class="card"><b>Versión mínima · 8 min (sesión corta)</b><div class="small">1′ de movilidad · 2 × 50 cierres · 1 serie de gomas · 3 suspensiones progresivas (70, 80 y 90 %).</div></div>' +
      '<div class="card small">Tras la tabla, ' + c.descanso_tras_tabla_antes_de_clase_min + ' min de descanso antes de la clase.</div>';
  }
  function ant() {
    var ic = FJ.iconos, ks = ['curl', 'extensores', 'flexiones', 'rotacion', 'estiramiento'];
    return '<h1>Antagonistas</h1><p class="mut">Dos veces por semana, tras la tabla o esa noche. Nunca hasta el fallo.</p>' + P().antagonistas.map(function (a, i) {
      return '<div class="card"><div class="blk"><div class="ico">' + (ic[ks[i]] || '') + '</div><div class="grow"><b>' + esc(a.t) + '</b><div>' + esc(a.dosis) + '</div></div></div></div>';
    }).join('');
  }
  function sem() {
    var s = P().semaforo;
    function c(col, t, d) { return '<div class="card" style="border:2px solid ' + col + '"><b style="color:' + col + ';font-size:20px">' + t + '</b><p><b>Qué notas:</b> ' + esc(d.nota) + '</p><p><b>Qué haces:</b> ' + esc(d.accion) + '</p></div>'; }
    return '<h1>Semáforo del dolor</h1>' + c('#2f9d5a', 'VERDE', s.verde) + c('#d49100', 'ÁMBAR', s.ambar) + c('#c0392b', 'ROJO', s.rojo) + '<p class="mut small">Umbrales orientativos del plan; no sustituyen un diagnóstico. Si dudas entre dos colores, elige el más prudente.</p>';
  }
})(window.BM = window.BM || {});
