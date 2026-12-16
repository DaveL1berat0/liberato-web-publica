/* Analítica del journal (funciones puras, sin DOM): R planeado vs realizado, EV por grupo y avisos de reglas.
   Se carga en journal.html y se prueba con `node --test tests/` (vm). Regla #1: sin dato real, null → «—». */
(function (g) {
  'use strict';
  var MIN_N = 20; // por debajo de 20 operaciones un grupo es «muestra pequeña (N)»

  function num(v) { return (v === null || v === undefined || v === '') ? null : (isFinite(+v) ? +v : null); }
  function isClosed(t) { return !!t && !t.__demo && t.status !== 'open' && t.status !== 'pending' && !t.isOpen && !t.orphanClose; }
  function r2(x) { return Math.round(x * 100) / 100; }

  // Riesgo inicial en $: |entrada − stop| × multiplicador × contratos. Sin stop real → null (no hay R).
  function riskUSD(t) {
    var e = num(t.entry), s = num(t.stop), m = num(t.mult) || 1, c = num(t.contracts) || 1;
    if (e === null || s === null || s === 0) return null;
    var d = t.direction === 'short' ? (s - e) : (e - s);
    return d > 0 ? d * m * c : null;
  }
  // R realizado = P&L neto / riesgo inicial en $ (incluye comisiones y escalados).
  function realizedR(t) {
    var rk = riskUSD(t), p = num(t.pnl);
    return (rk === null || p === null || !isClosed(t)) ? null : r2(p / rk);
  }
  // R:R planeado = distancia al objetivo / distancia al stop inicial. Necesita stop Y objetivo reales.
  function plannedRR(t) {
    var e = num(t.entry), s = num(t.stop), tg = num(t.target);
    if (e === null || s === null || tg === null || s === 0) return null;
    var risk = t.direction === 'short' ? (s - e) : (e - s);
    var rew = t.direction === 'short' ? (e - tg) : (tg - e);
    return (risk > 0 && rew > 0) ? r2(rew / risk) : null;
  }
  // Comparación planeado/realizado de una operación.
  function rrCompare(t) {
    var pl = plannedRR(t), re = realizedR(t);
    return { planned: pl, realized: re, gap: (pl !== null && re !== null) ? r2(re - pl) : null,
             stopMovedAgainst: t.stopMovedAgainst === true, stopInitial: num(t.stop), stopFinal: num(t.stopFinal) };
  }

  // EV por grupo. keyFn(t) → clave (null = se omite). Solo operaciones cerradas.
  function evGroups(arr, keyFn) {
    var m = {};
    (arr || []).filter(isClosed).forEach(function (t) {
      var k = keyFn(t); if (k === null || k === undefined || k === '') return; k = String(k);
      var o = m[k] || (m[k] = { key: k, n: 0, wins: 0, losses: 0, be: 0, total: 0, gw: 0, gl: 0, rs: [] });
      var p = num(t.pnl) || 0; o.n++; o.total += p;
      if (t.result === 'win') { o.wins++; o.gw += p; } else if (t.result === 'loss') { o.losses++; o.gl += -p; } else o.be++;
      var r = realizedR(t); if (r !== null) o.rs.push(r);
    });
    return Object.keys(m).map(function (k) {
      var o = m[k];
      return { key: o.key, n: o.n, wins: o.wins, losses: o.losses, be: o.be,
        wr: Math.round(o.wins / o.n * 100), beRate: Math.round(o.be / o.n * 100),
        evUSD: Math.round(o.total / o.n),                       // P&L medio por operación
        evR: o.rs.length ? r2(o.rs.reduce(function (s, x) { return s + x; }, 0) / o.rs.length) : null,
        nR: o.rs.length,                                          // operaciones con stop real (base del EV en R)
        pf: o.gl > 0 ? r2(o.gw / o.gl) : (o.gw > 0 ? null : 0),  // null = sin pérdidas (∞)
        total: Math.round(o.total), small: o.n < MIN_N,
        note: o.n < MIN_N ? 'muestra pequeña (' + o.n + ')' : '' };
    });
  }
  var DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  var KEYS = {
    playbook: function (t) { return t.playbookId || t.setup || null; },
    hora: function (t) { var h = (typeof t.hour === 'number') ? t.hour : parseInt(t.time, 10); return isFinite(h) ? (h < 10 ? '0' : '') + h + ':00' : null; },
    dia: function (t) { var d = (typeof t.dow === 'number') ? t.dow : (t.date ? new Date(t.date + 'T12:00:00Z').getUTCDay() : null); return d === null ? null : DOW[d]; },
    simbolo: function (t) { return t.asset || null; }
  };
  function evAll(arr) {
    var out = {};
    Object.keys(KEYS).forEach(function (k) { out[k] = evGroups(arr, KEYS[k]).sort(function (a, b) { return b.total - a.total; }); });
    return out;
  }

  // ── Avisos de reglas rotas (límites POR USUARIO; vacío/0 = regla apagada) ──
  function hm(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim()); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  function normRules(r) {
    r = r || {};
    var ml = num(r.maxDailyLoss), mt = num(r.maxTrades);
    return { maxDailyLoss: (ml !== null && ml > 0) ? ml : null, maxTrades: (mt !== null && mt > 0) ? Math.floor(mt) : null,
             start: hm(r.start), end: hm(r.end), startRaw: r.start || '', endRaw: r.end || '' };
  }
  function anyRule(r) { r = normRules(r); return r.maxDailyLoss !== null || r.maxTrades !== null || r.start !== null || r.end !== null; }
  // Devuelve [{date,time,asset,rule,detail}] para las operaciones dadas (cerradas o abiertas con hora de entrada).
  function ruleBreaks(trades, rules) {
    var R = normRules(rules), out = [];
    if (!anyRule(rules)) return out;
    var byDay = {};
    (trades || []).filter(function (t) { return t && !t.__demo && !t.orphanClose && t.date && t.time; })
      .forEach(function (t) { (byDay[t.date] = byDay[t.date] || []).push(t); });
    Object.keys(byDay).sort().forEach(function (d) {
      var day = byDay[d].slice().sort(function (a, b) { return String(a.time).localeCompare(String(b.time)); });
      // pérdida diaria: acumulado por hora de SALIDA; las entradas posteriores al cruce son avisos
      var cross = null;
      if (R.maxDailyLoss !== null) {
        var cl = day.filter(function (t) { return isClosed(t) && t.exitTime; })
          .sort(function (a, b) { return String(a.exitTime).localeCompare(String(b.exitTime)); });
        var cum = 0;
        for (var i = 0; i < cl.length; i++) {
          cum += num(cl[i].pnl) || 0;
          if (cum <= -R.maxDailyLoss) { cross = String(cl[i].exitTime).slice(11, 16); break; }
        }
      }
      day.forEach(function (t, idx) {
        var base = { date: d, time: t.time, asset: t.asset || '' };
        if (R.maxTrades !== null && idx + 1 > R.maxTrades)
          out.push(Object.assign({ rule: 'max_operaciones', detail: 'operación ' + (idx + 1) + ' del día (límite ' + R.maxTrades + ')' }, base));
        var tm = hm(t.time);
        if (tm !== null && ((R.start !== null && tm < R.start) || (R.end !== null && tm > R.end)))
          out.push(Object.assign({ rule: 'horario', detail: 'entrada ' + t.time + ' ET fuera de ' + (R.startRaw || '—') + '–' + (R.endRaw || '—') }, base));
        if (cross !== null && String(t.time) > cross)
          out.push(Object.assign({ rule: 'perdida_diaria', detail: 'entrada tras superar la pérdida máxima del día (' + R.maxDailyLoss + ')' }, base));
      });
    });
    return out;
  }
  // Estado de hoy (para el aviso en pantalla): cuánto queda de cada límite.
  function todayStatus(trades, rules, today, nowHM) {
    var R = normRules(rules), day = (trades || []).filter(function (t) { return t && !t.__demo && !t.orphanClose && t.date === today; });
    var pnl = day.filter(isClosed).reduce(function (s, t) { return s + (num(t.pnl) || 0); }, 0);
    var st = { date: today, n: day.length, pnl: Math.round(pnl), active: anyRule(rules), alerts: [] };
    if (R.maxDailyLoss !== null && pnl <= -R.maxDailyLoss) st.alerts.push('Superaste la pérdida máxima diaria (' + Math.round(pnl) + ' / -' + R.maxDailyLoss + ')');
    else if (R.maxDailyLoss !== null && pnl <= -0.8 * R.maxDailyLoss) st.alerts.push('Vas al ' + Math.round(-pnl / R.maxDailyLoss * 100) + '% de tu pérdida máxima diaria');
    if (R.maxTrades !== null && day.length >= R.maxTrades) st.alerts.push(day.length > R.maxTrades ? 'Pasaste el máximo de operaciones del día (' + day.length + '/' + R.maxTrades + ')' : 'Llegaste al máximo de operaciones del día (' + day.length + '/' + R.maxTrades + ')');
    var nm = hm(nowHM);
    if (nm !== null && ((R.start !== null && nm < R.start) || (R.end !== null && nm > R.end))) st.alerts.push('Estás fuera de tu horario de trading (' + (R.startRaw || '—') + '–' + (R.endRaw || '—') + ' ET)');
    return st;
  }

  g.LBCAn = { MIN_N: MIN_N, riskUSD: riskUSD, realizedR: realizedR, plannedRR: plannedRR, rrCompare: rrCompare,
              evGroups: evGroups, evAll: evAll, KEYS: KEYS, normRules: normRules, anyRule: anyRule,
              ruleBreaks: ruleBreaks, todayStatus: todayStatus };
})(typeof window !== 'undefined' ? window : globalThis);
