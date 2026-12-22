/* Construcción de pasos de una sesión y motor del cronómetro (sin DOM, con marcas horarias reales). */
(function (BM) {
  'use strict';

  function num(x) { var n = parseFloat(String(x).replace(',', '.')); return isNaN(n) ? null : n; }

  /* Versión corta: ADA = primeros 2 bloques; resto = solo SA (o el primer bloque si no hay), con la mitad de suspensiones. */
  function shortBlocks(plan, sem, blocks) {
    var b = blocks.map(function (x, i) { return { b: x, i: i }; }).filter(function (o) { return o.b.tipo !== 'test'; });
    if (sem.fase === 'ADA') return b.slice(0, 2);
    var sa = b.filter(function (o) { return o.b.pos === 'SA'; });
    var keep = sa.length ? sa : b.slice(0, 1);
    return keep.map(function (o) {
      var c = JSON.parse(JSON.stringify(o.b));
      if (c.tipo === 'suspensiones') c.reps = Math.ceil(c.reps / 2);
      return { b: c, i: o.i };
    });
  }

  /* opts: {short:bool, loads:{blockIdx: kg}} -> {steps, units} */
  BM.buildSteps = function (plan, week, day, opts) {
    var sem = plan.semanas[week - 1], c = plan.cronometro, steps = [], units = [];
    var blocks = sem[day].map(function (b, i) { return { b: b, i: i }; });
    if (opts.short) blocks = shortBlocks(plan, sem, sem[day]);
    var hasTest = blocks.some(function (o) { return o.b.tipo === 'test'; });
    var work = blocks.filter(function (o) { return o.b.tipo !== 'test'; });
    var main = work.length ? num(opts.loads[work[0].i]) : null;

    // calentamiento
    var wu = opts.short ? plan.calentamiento.minimo : plan.calentamiento.completo;
    wu.forEach(function (w) {
      if (w.id === 'progresivas') {
        var full = plan.calentamiento.completo.filter(function (x) { return x.id === 'progresivas'; })[0].pct;
        var pct = opts.short ? full.slice(-w.series) : full;   // corta: las 3 últimas (70, 80, 90 %)
        pct.forEach(function (p, k) {
          var kg = main === null ? null : Math.round(main * p / 100);
          var lab = 'Progresiva ' + (k + 1) + '/' + pct.length + ' · ' + p + ' %' + (kg !== null ? ' · ' + kg + ' kg' : '');
          steps.push({ kind: 'timed', type: 'prep', dur: c.preparacion_s, title: 'Prepárate', sub: lab, unit: 'w' + k, warm: true });
          steps.push({ kind: 'timed', type: 'hang', dur: w.colgar_s, title: 'Colgado', sub: lab, unit: 'w' + k, warm: true });
          if (k < pct.length - 1) steps.push({ kind: 'timed', type: 'rest', dur: w.descanso_s, title: 'Descanso', sub: 'Siguiente progresiva', unit: 'w' + k, warm: true });
        });
        steps.push({ kind: 'manual', type: 'info', title: 'Calentamiento terminado', sub: 'Descansa 1–2 min y pasa al trabajo', unit: 'w-end' });
      } else {
        steps.push({ kind: 'manual', type: 'warm', title: w.t, txt: w.txt || '', min: w.min, sub: w.min ? '≈ ' + w.min + ' min' : '' });
      }
    });
    if (hasTest) steps.push({ kind: 'manual', type: 'info', title: 'Test (Fase 3)', sub: 'El test guiado llega en la Fase 3. Hoy usa la hoja de la pág. 14 del PDF y apunta los intentos en las notas.', unit: 'test' });

    // unidades de trabajo
    work.forEach(function (o, wi) {
      var b = o.b, n = b.tipo === 'series' ? b.series : b.reps;
      for (var k = 0; k < n; k++) {
        var kgp = opts.loads[o.i] === undefined || opts.loads[o.i] === '' ? null : opts.loads[o.i];
        units.push({ id: 'b' + o.i + 'u' + k, blockIdx: o.i, wi: wi, n: k, of: n, b: b, pos: b.pos, presa: b.presa, kgPlanned: kgp });
      }
    });
    units.forEach(function (u, ui) {
      var b = u.b, lab = plan.posiciones[u.pos].nombre + ' · ' + plan.presas[u.presa].corto;
      var sub = (b.tipo === 'series' ? 'Serie ' : 'Suspensión ') + (u.n + 1) + '/' + u.of + (u.kgPlanned ? ' · ' + u.kgPlanned + ' kg' : '');
      var base = { unit: u.id, uobj: u, pos: u.pos, presa: u.presa, head: lab };
      steps.push(Object.assign({ kind: 'timed', type: 'prep', dur: c.preparacion_s, title: 'Prepárate', sub: sub, first: true }, base));
      var reps = b.tipo === 'series' ? b.reps : 1;
      for (var r = 0; r < reps; r++) {
        steps.push(Object.assign({ kind: 'timed', type: 'hang', dur: b.colgar_s, title: 'Colgado', sub: sub + (reps > 1 ? ' · rep ' + (r + 1) + '/' + reps : '') }, base));
        if (r < reps - 1) steps.push(Object.assign({ kind: 'timed', type: 'rest', dur: b.descanso_rep_s, title: 'Descanso', sub: sub + ' · rep ' + (r + 2) + '/' + reps }, base));
      }
      var nx = units[ui + 1], dur, type = 'rest';
      if (!nx) { steps.push(Object.assign({ kind: 'manual', type: 'logfinal', title: 'Registra y termina', log: true }, base)); return; }
      if (nx.blockIdx === u.blockIdx) dur = b.tipo === 'series' ? b.descanso_serie_s : b.descanso_rep_s;
      else { dur = c.descanso_posicion_s; type = 'restlong'; }
      if (dur >= 90) type = 'restlong';
      steps.push(Object.assign({ kind: 'timed', type: type, dur: dur, title: 'Descanso', sub: 'Siguiente: ' + plan.posiciones[nx.pos].nombre + ' · ' + plan.presas[nx.presa].corto, log: true }, base));
    });
    steps.forEach(function (s, i) { s.idx = i; });
    return { steps: steps, units: units };
  };

  BM.Engine = function (steps) { this.steps = steps; this.i = 0; this.end = null; this.paused = null; this.done = false; };
  BM.Engine.prototype.enter = function (i, now) {
    this.i = i; this.paused = null;
    var s = this.steps[i];
    this.end = s && s.kind === 'timed' ? now + s.dur * 1000 : null;
  };
  /* Avanza los pasos temporizados cuyo tiempo ya pasó (aunque la app haya estado en segundo plano). */
  BM.Engine.prototype.tick = function (now) {
    var ev = [];
    while (!this.done && this.paused === null && this.end !== null && now >= this.end) {
      var prev = this.end, n = this.i + 1;
      if (n >= this.steps.length) { this.done = true; this.end = null; ev.push({ t: 'fin' }); break; }
      this.i = n;
      var s = this.steps[n];
      this.end = s.kind === 'timed' ? prev + s.dur * 1000 : null;
      ev.push({ t: 'enter', i: n });
    }
    return ev;
  };
  BM.Engine.prototype.remaining = function (now) {
    if (this.paused !== null) return this.paused / 1000;
    return this.end === null ? 0 : Math.max(0, (this.end - now) / 1000);
  };
  BM.Engine.prototype.pause = function (now) { if (this.end !== null && this.paused === null) this.paused = Math.max(0, this.end - now); };
  BM.Engine.prototype.resume = function (now) { if (this.paused !== null) { this.end = now + this.paused; this.paused = null; } };
  BM.Engine.prototype.skip = function (now) {
    if (this.i + 1 >= this.steps.length) { this.done = true; this.end = null; return false; }
    this.enter(this.i + 1, now); return true;
  };
  BM.Engine.prototype.repeatUnit = function (now) {
    var u = this.steps[this.i].unit, k = this.i;
    while (k > 0 && this.steps[k - 1].unit === u) k--;
    this.enter(k, now);
  };
  BM.num = num;
})(window.BM = window.BM || {});
