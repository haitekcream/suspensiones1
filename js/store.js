/* Almacén IndexedDB y copia de seguridad. Los registros no se tocan al actualizar la app. */
(function (BM) {
  'use strict';
  var DB_NAME = 'bm1000', DB_VER = 1;
  var STORES = { settings: 'key', sessions: 'key', sets: 'id', tests: 'id', weights: 'id', diary: 'id' };
  var dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var rq = indexedDB.open(DB_NAME, DB_VER);
      rq.onupgradeneeded = function () {
        var db = rq.result;
        Object.keys(STORES).forEach(function (s) {
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: STORES[s] });
        });
      };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
    return dbp;
  }
  function tx(store, mode, fn) {
    return open().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(store, mode), out = fn(t.objectStore(store));
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : undefined); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }
  var db = {
    get: function (s, k) { return tx(s, 'readonly', function (o) { return o.get(k); }); },
    getAll: function (s) { return tx(s, 'readonly', function (o) { return o.getAll(); }); },
    put: function (s, v) { return tx(s, 'readwrite', function (o) { return o.put(v); }); },
    del: function (s, k) { return tx(s, 'readwrite', function (o) { return o.delete(k); }); }
  };

  function exportAll() {
    return Promise.all(Object.keys(STORES).map(function (s) { return db.getAll(s); })).then(function (arr) {
      var data = { app: 'bm1000', formato: 1, exportado: new Date().toISOString() };
      Object.keys(STORES).forEach(function (s, i) { data[s] = arr[i]; });
      return data;
    });
  }
  /* Importar = fusionar por clave (nunca borra lo que ya hay). Devuelve nº de registros. */
  function importAll(data) {
    if (!data || data.app !== 'bm1000' || data.formato !== 1) return Promise.reject(new Error('Archivo no válido'));
    var n = 0, ps = [];
    Object.keys(STORES).forEach(function (s) {
      (data[s] || []).forEach(function (v) {
        if (v && v[STORES[s]] !== undefined) { n++; ps.push(db.put(s, v)); }
      });
    });
    return Promise.all(ps).then(function () { return n; });
  }
  function csvEscape(v) {
    if (v === null || v === undefined) return '';
    v = String(v);
    return /[",;\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function setsToCsv(sets) {
    var cols = ['ts', 'week', 'day', 'blockIdx', 'unit', 'pos', 'presa', 'done', 'kgPlanned', 'kg', 'margin', 'pain', 'notes'];
    var rows = [cols.join(';')];
    sets.slice().sort(function (a, b) { return a.ts - b.ts; }).forEach(function (s) {
      rows.push(cols.map(function (c) {
        return csvEscape(c === 'ts' ? new Date(s.ts).toISOString() : s[c]);
      }).join(';'));
    });
    return '\ufeff' + rows.join('\r\n');
  }

  BM.db = db; BM.exportAll = exportAll; BM.importAll = importAll; BM.setsToCsv = setsToCsv;
})(window.BM = window.BM || {});
