/* Interfaz de la app. Fase 2: Hoy, entreno guiado, cronómetro, registro, historial y copia de seguridad. */
(function (BM) {
  'use strict';
  BM.views = {}; BM.acts = {}; BM.inputs = {};
  var S = { tests: {}, weights: {}, fi: null, plan: null, set: {}, ses: {}, sets: {}, view: 'hoy', wk: null, run: null, prep: null, tmr: null };
  var $ = function (s) { return document.querySelector(s); };
  var DIAS = { martes: 'Martes', jueves: 'Jueves' }, DOW = { martes: 2, jueves: 4 };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function iso(d) { var m = d.getMonth() + 1, x = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (x < 10 ? '0' : '') + x; }
  function parseIso(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function mondayOf(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function fmtD(s) { var p = s.split('-'); return p[2] + '/' + p[1]; }
  function fmtT(sec) { sec = Math.ceil(sec); if (sec >= 60) { var m = Math.floor(sec / 60), r = sec % 60; return m + ':' + (r < 10 ? '0' : '') + r; } return String(sec); }
  function setSet(k, v) { S.set[k] = v; return BM.db.put('settings', { key: k, value: v }); }
  function allSets() { return Object.keys(S.sets).map(function (k) { return S.sets[k]; }); }

  /* ---------- sonido y pantalla encendida ---------- */
  var ctx = null, silent = null, wl = null;
  function silentWav() {
    var n = 4000, b = new Uint8Array(44 + n), dv = new DataView(b.buffer);
    function s(o, t) { for (var i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); }
    s(0, 'RIFF'); dv.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); s(36, 'data'); dv.setUint32(40, n, true);
    for (var i = 44; i < b.length; i++) b[i] = 128;
    var str = ''; for (var j = 0; j < b.length; j++) str += String.fromCharCode(b[j]);
    return 'data:audio/wav;base64,' + btoa(str);
  }
  function unlockAudio() {   // debe llamarse desde un toque del usuario
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!ctx && AC) ctx = new AC();
      if (ctx && ctx.state === 'suspended') ctx.resume();
      if (!silent) { silent = new Audio(silentWav()); silent.loop = true; }
      silent.play().catch(function () {});
    } catch (e) {}
  }
  function beep(freq, dur) {
    if (S.set.sound === false || !ctx) return;
    try {
      var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = 'sine'; o.frequency.value = freq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.05);
    } catch (e) {}
  }
  function lockWake() { try { if ('wakeLock' in navigator && S.run) navigator.wakeLock.request('screen').then(function (l) { wl = l; }).catch(function () {}); } catch (e) {} }
  function unlockWake() { try { if (wl) wl.release(); } catch (e) {} wl = null; if (silent) silent.pause(); }

  /* ---------- plan y semanas ---------- */
  function weekNow() {
    if (!S.set.start) return null;
    var days = Math.floor((mondayOf(new Date()) - mondayOf(parseIso(S.set.start))) / 864e5);
    return Math.floor(days / 7) + 1;
  }
  function dayDate(w, day) { return iso(addDays(mondayOf(parseIso(S.set.start)), (w - 1) * 7 + (DOW[day] - 1))); }
  function sesOf(w, day) { return S.ses[w + '-' + day] || { key: w + '-' + day, week: w, day: day }; }
  function blockText(b) {
    var p = S.plan, nm = p.posiciones[b.pos] ? p.posiciones[b.pos].nombre : '', pr = b.presa ? p.presas[b.presa].corto : '';
    if (b.tipo === 'test') return 'Test (guiado en Fase 3)';
    if (b.tipo === 'series') return nm + ' · ' + pr + ' · ' + b.series + (b.series > 1 ? ' series' : ' serie') + ' de ' + b.reps + '×(' + b.colgar_s + ' s / ' + b.descanso_rep_s + ' s)';
    return nm + ' · ' + pr + ' · ' + b.reps + ' × ' + b.colgar_s + ' s, ' + (b.descanso_rep_s / 60) + ' min de descanso';
  }
  function lastKg(pos, presa) {
    var best = null;
    allSets().forEach(function (s) { if (s.pos === pos && s.presa === presa && s.kg !== '' && s.kg != null && (!best || s.ts > best.ts)) best = s; });
    return best ? best.kg : '';
  }
  function defaultLoads(w, day) {
    var p = S.plan, loads = {};
    p.semanas[w - 1][day].forEach(function (b, i) {
      if (b.tipo === 'test') return;
      var k = BM.loadFor(w, b.pos, b.presa);
      loads[i] = k;
    });
    return loads;
  }

  /* ---------- vistas ---------- */
  function render() {
    document.body.classList.toggle('run', S.view === 'run');
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === (['prep', 'run', 'fin', 'test'].indexOf(S.view) >= 0 ? 'hoy' : S.view === 'edit' ? 'hist' : S.view)); });
    var v = { hoy: vHoy, prep: vPrep, run: vRun, fin: vFin, hist: vHist, mas: vMas }[S.view] || BM.views[S.view];
    $('#app').innerHTML = v();
    if (S.view === 'run') drawLog();
    window.scrollTo(0, 0);
  }

  function vHoy() {
    var p = S.plan, h = '<h1>Hoy</h1>';
    if (!S.set.start) {
      return h + '<div class="card"><b>¿Cuándo empiezas el plan?</b><p class="mut">La semana 1 será la semana de esa fecha (lunes a domingo).</p>' +
        '<input type="date" id="f-start" value="' + iso(new Date()) + '"><p><button class="b p big" data-act="saveStart">Guardar</button></p></div>';
    }
    if (S.set.run) h += '<div class="card warn"><b>Sesión sin terminar</b><p class="mut">Semana ' + S.set.run.w + ' · ' + DIAS[S.set.run.day] + '. El cronómetro se reinicia en el paso donde lo dejaste.</p>' +
      '<div class="row"><button class="b p grow" data-act="resume">Continuar</button><button class="b" data-act="discard">Descartar</button></div></div>';
    h += backupCard();
    var now = weekNow(), w = S.wk || Math.min(12, Math.max(1, now));
    if (now > 12) h += '<div class="card">Has completado las 12 semanas. Mira la última para repetirla o pasa a Historial.</div>';
    var sem = p.semanas[w - 1], f = p.fases[sem.fase];
    h += '<div class="row"><button class="b" data-act="wk" data-d="-1">‹</button><div class="grow" style="text-align:center"><b style="font-size:22px">Semana ' + w + '</b>' + (w === now ? ' <span class="tag">esta</span>' : '') +
      '<div class="mut">' + esc(f.nombre) + ' · margen ' + esc(f.margen) + '</div></div><button class="b" data-act="wk" data-d="1">›</button></div>';
    h += '<p class="mut">' + esc(sem.nota) + '</p>';
    ['martes', 'jueves'].forEach(function (day) {
      var ss = sesOf(w, day), d = ss.date || dayDate(w, day), hoy = d === iso(new Date());
      var st = ss.status ? { hecha: '<span class="tag g">hecha</span>', parcial: '<span class="tag m">parcial</span>', saltada: '<span class="tag m">saltada</span>', 'en curso': '<span class="tag m">en curso</span>' }[ss.status] || '' : '';
      h += '<div class="card"><div class="row"><b style="font-size:20px">' + DIAS[day] + ' ' + fmtD(d) + '</b>' + (hoy ? '<span class="tag">hoy</span>' : '') + st + (ss.date ? '<span class="tag m">movida</span>' : '') + '</div>';
      sem[day].forEach(function (b) { h += '<div class="mut" style="margin:4px 0">• ' + esc(blockText(b)) + '</div>'; });
      h += '<div class="row" style="margin-top:8px"><button class="b p grow" data-act="prep" data-w="' + w + '" data-day="' + day + '">' + (ss.status === 'hecha' ? 'Repetir' : 'Empezar') + '</button>' +
        '<button class="b" data-act="mover" data-w="' + w + '" data-day="' + day + '">Mover</button><button class="b" data-act="saltar" data-w="' + w + '" data-day="' + day + '">Saltar</button></div>' +
        '<div id="mv-' + w + day + '"></div></div>';
    });
    return h;
  }
  function backupCard() {
    var n = Object.keys(S.sets).length; if (!n) return '';
    var last = S.set.lastBackup ? new Date(S.set.lastBackup) : null, first = Math.min.apply(null, allSets().map(function (s) { return s.ts; }));
    var ref = last ? last.getTime() : first, days = Math.floor((Date.now() - ref) / 864e5);
    if (days < 14) return '';
    return '<div class="card warn"><b>Copia de seguridad</b><p class="mut">' + (last ? 'La última fue hace ' + days + ' días.' : 'Aún no has hecho ninguna.') + '</p><button class="b p" data-act="export">Hacer copia ahora</button></div>';
  }

  function vPrep() {
    var P = S.prep, built = BM.buildSteps(S.plan, P.w, P.day, { short: P.short, loads: P.loads }), seen = {}, h = '<h1>' + DIAS[P.day] + ' · semana ' + P.w + '</h1>';
    h += '<div class="card"><label class="row"><input type="checkbox" id="f-short" data-act="short"' + (P.short ? ' checked' : '') + ' style="width:28px;height:28px"> <b>Versión corta</b> <span class="mut">(≈ 20 min, calentamiento mínimo de 8′)</span></label></div>';
    h += '<div class="card"><b>Carga en las manos (kg)</b><p class="mut small">Peso ' + (S.set.peso || S.plan.peso_kg) + ' kg: lo que marque la báscula = peso − carga. Sin báscula, escribe el código de pies (2P, 1P, PT, 0).</p>';
    var ok = true;
    built.units.forEach(function (u) {
      if (seen[u.blockIdx]) return; seen[u.blockIdx] = 1;
      var v = P.loads[u.blockIdx], bas = BM.num(v) !== null ? ' → báscula ' + Math.round((S.set.peso || S.plan.peso_kg) - BM.num(v)) + ' kg' : '';
      if (v === '' || v == null) ok = false;
      h += '<div class="blk"><img src="img/presa_' + u.presa + '.svg" alt=""><div class="grow"><b>' + esc(S.plan.posiciones[u.pos].nombre) + '</b><div class="mut small">' + esc(S.plan.presas[u.presa].corto) + ' · ' + (u.b.tipo === 'series' ? u.of + ' serie(s)' : u.of + ' × 10 s') + esc(bas) + '</div></div>' +
        '<input type="text" inputmode="decimal" class="kg" data-act="load" data-i="' + u.blockIdx + '" value="' + esc(v) + '"></div>' + BM.sugHtml(u.pos, u.presa, u.blockIdx, P.w);
    });
    h += '</div>';
    if (built.steps.some(function (s) { return s.unit === 'test'; })) h += '<div class="card warn small">Esta sesión incluye el test. El test guiado llega en la Fase 3; hoy se anota a mano.</div>';
    h += '<div class="row"><button class="b grow" data-act="cancel">Cancelar</button><button class="b p grow" id="go" data-act="begin"' + (ok ? '' : ' disabled') + '>Empezar</button></div>';
    return h;
  }

  function vRun() {
    var r = S.run, e = r.eng, st = e.steps[e.i], nx = e.steps[e.i + 1], h = '';
    var tcls = st.kind === 'manual' ? 't-manual' : 't-' + st.type;
    h += '<div class="row small mut"><span>Paso ' + (e.i + 1) + '/' + e.steps.length + '</span><span class="grow" style="text-align:right">' + esc(st.head || (st.warm ? 'Calentamiento' : '')) + '</span></div>';
    h += '<div class="phase ' + tcls + '" id="ph"><div class="name">' + esc(st.title) + '</div>';
    if (st.kind === 'timed') h += '<div class="count" id="cnt">' + fmtT(e.remaining(Date.now())) + '</div><div class="bar"><i id="bar"></i></div>';
    else if (st.txt) h += '<div class="sub" style="margin:10px 8px">' + esc(st.txt) + '</div>';
    h += '<div class="sub">' + esc(st.sub || '') + '</div></div>';
    h += '<div class="row">';
    if (st.kind === 'timed') h += '<button class="b grow" data-act="pause" id="pz">' + (e.paused !== null ? 'Seguir' : 'Pausa') + '</button><button class="b grow" data-act="repeat">Repetir</button><button class="b grow" data-act="skip">Saltar</button>';
    else h += '<button class="b p big" data-act="' + (st.type === 'logfinal' ? 'finish' : 'skip') + '">' + (st.type === 'logfinal' ? 'Terminar sesión' : 'Hecho') + '</button>';
    h += '</div>';
    h += BM.runExtra(st);
    if (st.presa) {
      var u = st.uobj;
      h += '<div class="card"><div class="blk"><img src="img/presa_' + st.presa + '.svg" alt=""><div class="grow"><b>' + esc(S.plan.posiciones[st.pos].nombre) + '</b><div class="mut">' + esc(S.plan.presas[st.presa].corto) + BM.holdTag(st.presa) + (u.kgPlanned ? ' · <b>' + esc(u.kgPlanned) + ' kg</b>' : '') + '</div></div></div></div>';
    }
    if (st.log) h += '<div class="card" id="log"></div>';
    if (nx && st.kind === 'timed') h += '<p class="mut small">Después: ' + esc(nx.title) + (nx.sub ? ' · ' + esc(nx.sub) : '') + '</p>';
    if (st.type !== 'logfinal') h += '<p><button class="b" data-act="end" style="width:100%">Terminar aquí</button></p>';
    return h;
  }

  /* ---------- registro por serie ---------- */
  function curRec() {
    var r = S.run, st = r.eng.steps[r.eng.i]; if (!st.log) return null;
    var id = r.key + '|' + st.unit, u = st.uobj;
    if (!S.sets[id]) {
      S.sets[id] = { id: id, sessionKey: r.key, week: r.w, day: r.day, blockIdx: u.blockIdx, unit: u.n + 1, pos: u.pos, presa: u.presa, kgPlanned: u.kgPlanned, done: true, kg: u.kgPlanned == null ? '' : u.kgPlanned, margin: null, pain: 0, notes: '', ts: Date.now() };
      BM.db.put('sets', S.sets[id]);
    }
    return S.sets[id];
  }
  function drawLog() {
    var el = $('#log'); if (!el) return; var s = curRec();
    var mg = [0, 1, 2, 3, 4, 5, 6, 8, 10, 15], h = '<b>Registro de esta serie</b><div class="lab">Resultado</div><div class="seg"><button data-act="lf" data-f="done" data-v="1" class="' + (s.done ? 'on ok' : '') + '">✓ Hecha</button><button data-act="lf" data-f="done" data-v="0" class="' + (!s.done ? 'on no' : '') + '">✗ Fallada</button></div>';
    h += '<div class="lab">Carga (kg en manos)</div><div class="stp"><button data-act="kg" data-d="-1">−</button><input type="text" inputmode="decimal" class="kg" data-act="kgin" value="' + esc(s.kg) + '"><button data-act="kg" data-d="1">+</button></div>';
    h += '<div class="lab">Margen: segundos que te sobraban al final</div><div class="seg">' + mg.map(function (m) { return '<button data-act="lf" data-f="margin" data-v="' + m + '" class="' + (s.margin === m ? 'on' : '') + '">' + (m === 15 ? '15+' : m) + '</button>'; }).join('') + '</div>';
    h += '<div class="lab">Molestia (0 = ninguna, 10 = máxima)</div><div class="seg">';
    for (var i = 0; i <= 10; i++) h += '<button data-act="lf" data-f="pain" data-v="' + i + '" class="' + (s.pain === i ? 'on' + (i >= 4 ? ' no' : '') : '') + '">' + i + '</button>';
    h += '</div>';
    if (s.pain > 0) h += '<p class="small" style="color:var(--bad)"><b>Ámbar:</b> ' + esc(S.plan.semaforo.ambar.accion) + '. <b>Rojo</b> (' + esc(S.plan.semaforo.rojo.nota) + '): ' + esc(S.plan.semaforo.rojo.accion) + '.</p>';
    h += '<div class="lab">Notas</div><textarea rows="2" data-act="notes">' + esc(s.notes) + '</textarea>';
    el.innerHTML = h;
  }
  function saveRec(s) { s.ts = s.ts || Date.now(); return BM.db.put('sets', s); }

  /* ---------- cronómetro ---------- */
  function snap() { var r = S.run; return setSet('run', { w: r.w, day: r.day, short: r.short, loads: r.loads, i: r.eng.i }); }
  function startTick() { stopTick(); S.tmr = setInterval(tick, 200); }
  function stopTick() { if (S.tmr) clearInterval(S.tmr); S.tmr = null; }
  function tick() {
    var r = S.run; if (!r || S.view !== 'run') return;
    var e = r.eng, now = Date.now(), before = e.i, ev = e.tick(now);
    if (e.done) { finish(true); return; }
    if (e.i !== before) {
      var st = e.steps[e.i], quick = now - (r.lastTick || now) < 2000;
      r.lastR = null; render(); snap();
      if (quick || true) beep(st.type === 'hang' ? 1100 : 600, st.type === 'hang' ? 0.5 : 0.25);
    }
    r.lastTick = now;
    var st2 = e.steps[e.i]; if (st2.kind !== 'timed') return;
    var rem = e.remaining(now), c = $('#cnt'), b = $('#bar'); if (c) c.textContent = fmtT(rem); if (b) b.style.width = (100 * (1 - rem / st2.dur)) + '%';
    var rc = Math.ceil(rem);
    if (e.paused === null && rc !== r.lastR) { r.lastR = rc; if (rc >= 1 && rc <= 3) beep(880, 0.15); }
  }
  function begin() {
    var P = S.prep, built = BM.buildSteps(S.plan, P.w, P.day, { short: P.short, loads: P.loads }), key = P.w + '-' + P.day;
    S.run = { key: key, w: P.w, day: P.day, short: P.short, loads: P.loads, units: built.units, eng: new BM.Engine(built.steps) };
    var ss = sesOf(P.w, P.day); ss.status = 'en curso'; ss.startedAt = Date.now(); ss.short = P.short; S.ses[key] = ss; BM.db.put('sessions', ss);
    unlockAudio(); lockWake(); S.run.eng.enter(0, Date.now()); snap(); S.view = 'run'; render(); startTick();
  }
  function resume() {
    var q = S.set.run; unlockAudio();
    var built = BM.buildSteps(S.plan, q.w, q.day, { short: q.short, loads: q.loads });
    S.run = { key: q.w + '-' + q.day, w: q.w, day: q.day, short: q.short, loads: q.loads, units: built.units, eng: new BM.Engine(built.steps) };
    lockWake(); S.run.eng.enter(Math.min(q.i, built.steps.length - 1), Date.now()); S.view = 'run'; render(); startTick();
  }
  function finish(full) {
    var r = S.run; stopTick(); unlockWake();
    var ss = S.ses[r.key]; ss.status = full ? 'hecha' : 'parcial'; ss.endedAt = Date.now(); BM.db.put('sessions', ss);
    S.view = 'fin'; S.finKey = r.key; S.run = null; setSet('run', null); render();
  }
  function vFin() {
    var h = '<h1>Sesión guardada ✓</h1>', rows = allSets().filter(function (s) { return s.sessionKey === S.finKey; }).sort(function (a, b) { return a.blockIdx - b.blockIdx || a.unit - b.unit; });
    h += '<div class="card">' + (rows.length ? rows.map(setLine).join('') : '<span class="mut">No hay series registradas.</span>') + '</div>';
    return h + '<button class="b p big" data-act="home">Volver a Hoy</button>';
  }
  function setLine(s) {
    return '<div class="blk" data-act="editset" data-id="' + esc(s.id) + '"><div class="grow"><b>' + esc(S.plan.posiciones[s.pos].nombre) + '</b> · ' + esc(S.plan.presas[s.presa].corto) + ' · ' + s.unit + '<div class="mut small">' + (s.done ? '✓' : '✗') + ' · ' + esc(s.kg) + ' kg · margen ' + (s.margin == null ? '—' : s.margin) + ' · molestia ' + s.pain + (s.notes ? ' · ' + esc(s.notes) : '') + '</div></div></div>';
  }

  /* ---------- historial y ajustes ---------- */
  function vHist() {
    var h = '<h1>Historial</h1>', list = Object.keys(S.ses).map(function (k) { return S.ses[k]; }).filter(function (s) { return s.startedAt || s.status === 'saltada'; })
      .sort(function (a, b) { return (b.startedAt || 0) - (a.startedAt || 0); });
    if (!list.length) return h + '<p class="mut">Aún no hay sesiones.</p>';
    list.forEach(function (s) {
      var rows = allSets().filter(function (x) { return x.sessionKey === s.key; }).sort(function (a, b) { return a.blockIdx - b.blockIdx || a.unit - b.unit; });
      h += '<div class="card"><b>Semana ' + s.week + ' · ' + DIAS[s.day] + '</b> <span class="tag ' + (s.status === 'hecha' ? 'g' : 'm') + '">' + s.status + '</span><div class="mut small">' + (s.startedAt ? new Date(s.startedAt).toLocaleDateString('es-ES') : '') + (s.short ? ' · versión corta' : '') + '</div>' + rows.map(setLine).join('') + '</div>';
    });
    return h;
  }
  function vMas() {
    var peso = S.set.peso || S.plan.peso_kg, last = S.set.lastBackup ? new Date(S.set.lastBackup).toLocaleDateString('es-ES') : 'nunca';
    return '<h1>Más</h1><div class="card"><div class="lab">Peso corporal (kg)</div><input type="text" inputmode="decimal" class="kg" data-act="peso" value="' + esc(peso) + '">' +
      '<div class="lab">Inicio del plan (semana 1)</div><input type="date" data-act="startin" value="' + esc(S.set.start || '') + '">' +
      '<label class="row" style="margin-top:12px"><input type="checkbox" data-act="sound" ' + (S.set.sound === false ? '' : 'checked') + ' style="width:28px;height:28px"> Pitidos del cronómetro</label>' +
      '<p class="mut small">Los pitidos suenan por el altavoz; con el interruptor de silencio del iPhone puede que no se oigan. La vibración no existe en iOS.</p></div>' +
      '<div class="card"><b>Copia de seguridad</b><p class="mut small">Última: ' + last + '. Cada 2 semanas te lo recordaré. Guarda el archivo en la app Archivos o en iCloud.</p>' +
      '<div class="row"><button class="b p grow" data-act="export">Exportar JSON</button><button class="b grow" data-act="csv">Exportar CSV</button></div>' +
      '<p><label class="b" style="width:100%">Importar copia (JSON)<input type="file" accept=".json,application/json" id="imp" style="display:none"></label></p>' +
      '<p class="mut small">Importar fusiona con lo que ya hay: no borra nada.</p></div>' +
      '<div class="card"><b>Aplicación</b><p class="mut small" id="ver">Versión: ' + esc(S.ver || '…') + '</p><button class="b" data-act="upd">Buscar actualización</button></div>';
  }
  function download(name, text, type) {
    var f = new File([text], name, { type: type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).then(function () { return true; }, function () { return false; });
    var a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    return Promise.resolve(true);
  }
  function doExport(csv) {
    BM.exportAll().then(function (d) {
      var st = new Date().toISOString().slice(0, 10);
      return csv ? download('suspensiones-registro-' + st + '.csv', BM.setsToCsv(d.sets), 'text/csv') :
        download('suspensiones-copia-' + st + '.json', JSON.stringify(d), 'application/json').then(function (ok) { if (ok) return setSet('lastBackup', Date.now()); });
    }).then(function () { render(); });
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-act]'); if (!t) { var tb = ev.target.closest('#tabs button'); if (tb) { S.view = tb.dataset.tab; render(); } return; }
    var a = t.dataset.act, r = S.run, now = Date.now();
    if (BM.acts[a]) { BM.acts[a](t, ev); return; }
    if (['load', 'kgin', 'notes', 'peso', 'startin', 'short', 'sound'].indexOf(a) >= 0) return;   // se gestionan en 'input'/'change'
    if (a === 'saveStart') { var v = $('#f-start').value; if (v) setSet('start', v).then(render); }
    else if (a === 'wk') { var w = S.wk || Math.min(12, Math.max(1, weekNow())); S.wk = Math.min(12, Math.max(1, w + (+t.dataset.d))); render(); }
    else if (a === 'prep') { S.prep = { w: +t.dataset.w, day: t.dataset.day, short: false, loads: defaultLoads(+t.dataset.w, t.dataset.day) }; S.view = 'prep'; render(); }
    else if (a === 'cancel' || a === 'home') { S.view = 'hoy'; render(); }
    else if (a === 'begin') begin();
    else if (a === 'resume') resume();
    else if (a === 'discard') { setSet('run', null).then(render); }
    else if (a === 'saltar') { var k = t.dataset.w + '-' + t.dataset.day, ss = sesOf(+t.dataset.w, t.dataset.day); ss.status = 'saltada'; S.ses[k] = ss; BM.db.put('sessions', ss).then(render); }
    else if (a === 'mover') { var box = $('#mv-' + t.dataset.w + t.dataset.day); box.innerHTML = '<div class="row" style="margin-top:8px"><input type="date" class="grow" id="mvd" value="' + iso(new Date()) + '" style="width:auto"><button class="b p" data-act="mvok" data-w="' + t.dataset.w + '" data-day="' + t.dataset.day + '">Guardar</button></div>'; }
    else if (a === 'mvok') { var ss2 = sesOf(+t.dataset.w, t.dataset.day); ss2.date = $('#mvd').value; S.ses[ss2.key] = ss2; BM.db.put('sessions', ss2).then(render); }
    else if (a === 'pause') { if (r.eng.paused === null) r.eng.pause(now); else r.eng.resume(now); r.lastR = null; $('#pz').textContent = r.eng.paused !== null ? 'Seguir' : 'Pausa'; }
    else if (a === 'repeat') { r.eng.repeatUnit(now); r.lastR = null; render(); snap(); }
    else if (a === 'skip') { if (!r.eng.skip(now)) finish(true); else { r.lastR = null; render(); snap(); } }
    else if (a === 'finish') finish(true);
    else if (a === 'end') { if (confirm('¿Terminar la sesión aquí? Se guarda lo ya registrado.')) finish(false); }
    else if (a === 'lf') { var s = curRec(); s[t.dataset.f] = t.dataset.f === 'done' ? t.dataset.v === '1' : +t.dataset.v; saveRec(s); drawLog(); }
    else if (a === 'kg') { var s2 = curRec(), n = BM.num(s2.kg); n = (n === null ? 0 : n) + (+t.dataset.d); s2.kg = String(Math.max(0, n)); saveRec(s2); drawLog(); }
    else if (a === 'export') doExport(false);
    else if (a === 'csv') doExport(true);
    else if (a === 'upd') { navigator.serviceWorker && navigator.serviceWorker.getRegistration().then(function (g) { if (g) g.update(); }); t.textContent = 'Comprobando…'; setTimeout(function () { t.textContent = 'Buscar actualización'; }, 2500); }
    else if (a === 'reload') { if (S.waiting) S.waiting.postMessage('skipWaiting'); }
  });
  document.addEventListener('input', function (ev) {
    var t = ev.target, a = t.dataset && t.dataset.act;
    if (BM.inputs[a]) { BM.inputs[a](t); return; }
    if (a === 'load') { S.prep.loads[t.dataset.i] = t.value; var go = $('#go'); if (go) go.disabled = Object.keys(S.prep.loads).some(function (k) { return S.prep.loads[k] === '' || S.prep.loads[k] == null; }); }
    else if (a === 'kgin') { var s = curRec(); s.kg = t.value; saveRec(s); }
    else if (a === 'notes') { var s2 = curRec(); s2.notes = t.value; saveRec(s2); }
    else if (a === 'peso') { var n = BM.num(t.value); if (n) setSet('peso', n); }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target, a = t.dataset && t.dataset.act;
    if (a === 'short') { S.prep.short = t.checked; render(); }
    else if (a === 'sound') setSet('sound', t.checked);
    else if (a === 'startin') { if (t.value) setSet('start', t.value); }
    else if (t.id === 'imp' && t.files[0]) {
      t.files[0].text().then(function (x) { return BM.importAll(JSON.parse(x)); }).then(function (n) { return reload().then(function () { alert('Importados ' + n + ' registros.'); render(); }); })
        .catch(function (e) { alert('No se pudo importar: ' + e.message); });
    }
  });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && S.run) { lockWake(); if (ctx && ctx.state === 'suspended') ctx.resume(); tick(); } });

  /* ---------- arranque ---------- */
  function reload() {
    return Promise.all([BM.db.getAll('settings'), BM.db.getAll('sessions'), BM.db.getAll('sets'), BM.db.getAll('tests'), BM.db.getAll('weights')]).then(function (r) {
      S.set = {}; r[0].forEach(function (x) { S.set[x.key] = x.value; });
      S.ses = {}; r[1].forEach(function (x) { S.ses[x.key] = x; });
      S.sets = {}; r[2].forEach(function (x) { S.sets[x.id] = x; });
      S.tests = {}; r[3].forEach(function (x) { S.tests[x.id] = x; });
      S.weights = {}; r[4].forEach(function (x) { S.weights[x.id] = x; });
    });
  }
  function banner(msg, btn) { var b = $('#banner'); b.hidden = false; b.innerHTML = '<span>' + msg + '</span><button class="b p" data-act="reload">' + btn + '</button>'; }
  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function watch(w) { w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) { S.waiting = w; banner('Hay una versión nueva', 'Actualizar'); } }); }
      if (reg.waiting && navigator.serviceWorker.controller) { S.waiting = reg.waiting; banner('Hay una versión nueva', 'Actualizar'); }
      reg.addEventListener('updatefound', function () { watch(reg.installing); });
    });
    var reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (!reloaded && !S.run) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.version) S.ver = e.data.version; var v = $('#ver'); if (v) v.textContent = 'Versión: ' + S.ver; });
  }
  fetch('plan.json').then(function (r) { return r.json(); }).then(function (p) { S.plan = p; return reload(); }).then(function () {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    render(); initSW();
    if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(function (r) { r.active && r.active.postMessage('version'); });
  }).catch(function (e) { $('#app').innerHTML = '<div class="card warn">Error al arrancar: ' + esc(e.message) + '</div>'; });

  BM._S = S; BM._render = render;
  BM.u = { esc: esc, iso: iso, fmtT: fmtT, setSet: setSet, allSets: allSets, lastKg: lastKg, beep: beep, unlockAudio: unlockAudio, weekNow: weekNow };   // para pruebas
})(window.BM = window.BM || {});
