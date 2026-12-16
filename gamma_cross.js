/* gamma_cross.js — detector de CRUCE de niveles gamma (Gamma Flip, Call Wall,
 * Put Wall, Max Pain) para las alertas de la página de day trading.
 *
 * Por qué existe (bug 16-dic): el detector anterior guardaba "de qué lado
 * estaba el precio" respecto a cada nivel y lo comparaba con el nivel NUEVO
 * cada vez que el backend recalculaba los niveles (cada pocos minutos, o al
 * pasar del wall por OI al wall por volumen, o al sustituir el nivel de la
 * caché de ayer por el de hoy). Si el nivel se movía al otro lado del precio,
 * el lado "cambiaba" sin que el precio se moviera → aviso de «Gamma Flip
 * cruzado» con el precio lejos. Además un cooldown GLOBAL de 15 min tapaba los
 * cruces reales que venían después de un aviso falso, y Max Pain no se vigilaba.
 *
 * Regla nueva:
 *  - Solo hay alerta si el PRECIO se mueve a través del nivel vigente: el precio
 *    anterior y el actual están a lados opuestos (o el actual toca el nivel
 *    dentro de `touchPts` puntos viniendo de fuera de esa banda).
 *  - Si el NIVEL cambia, se re-arma con el nivel nuevo sin avisar.
 *  - Un salto de precio mayor que `maxJumpPct` (cambio de ratio ETF→futuro,
 *    precio viejo de caché) no cuenta como cruce.
 *  - Periodo de calma por nivel (Dave, 16-dic): tras un aviso, ese nivel no
 *    vuelve a avisar durante `cooldownMs` (10 min por defecto) aunque el precio
 *    suba y baje encima; pasado ese tiempo, un cruce nuevo SÍ vuelve a avisar.
 *
 * Sin dependencias: se usa en el navegador (window.LBCGammaCross) y en Node
 * (pruebas: tests/gamma_cross.test.js).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LBCGammaCross = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULTS = {
    touchPts: 2,        // tolerancia de "toque" en puntos del índice (configurable)
    maxJumpPct: 0.01,   // >1 % entre dos ticks = discontinuidad de datos, no cruce
    levelEps: 0.01,     // diferencia mínima para considerar que el nivel cambió
    cooldownMs: 10 * 60 * 1000  // calma por nivel tras un aviso (Dave: 5-10 min)
  };

  function num(v) {
    return (typeof v === 'number' && isFinite(v) && v > 0) ? v : null;
  }

  function createDetector(opts) {
    var cfg = {};
    var k;
    for (k in DEFAULTS) cfg[k] = DEFAULTS[k];
    if (opts) for (k in opts) if (opts[k] != null) cfg[k] = opts[k];

    var armed = {};   // key -> nivel con el que se está vigilando
    var lastFired = {};   // key -> hora (ms) del último aviso de ese nivel
    var session = null;
    var lastPrice = null;

    function setSession(id) {
      if (id !== session) { session = id; lastFired = {}; }
    }

    /* levels: [{key, price, ...cualquier dato extra}]
     * price: último precio del índice (misma escala que los niveles)
     * Devuelve la lista de cruces de este tick (puede ser vacía). */
    function update(levels, price, sessionId, nowMs) {
      var now = (typeof nowMs === 'number') ? nowMs : Date.now();
      if (sessionId != null) setSession(sessionId);
      var px = num(price);
      if (px === null) return [];
      var prev = lastPrice;
      lastPrice = px;
      var jump = prev !== null && Math.abs(px - prev) > prev * cfg.maxJumpPct;
      var out = [];
      for (var i = 0; i < (levels || []).length; i++) {
        var lv = levels[i];
        var L = num(lv && lv.price);
        if (L === null) { delete armed[lv && lv.key]; continue; }
        var cur = armed[lv.key];
        armed[lv.key] = L;
        // Primer tick con este nivel o nivel recalculado → solo re-armar.
        if (cur == null || Math.abs(cur - L) > cfg.levelEps) continue;
        if (prev === null || jump) continue;
        var dPrev = prev - L, dNow = px - L;
        var crossed = (dPrev < 0 && dNow >= 0) || (dPrev > 0 && dNow <= 0);
        var touched = Math.abs(dNow) <= cfg.touchPts && Math.abs(dPrev) > cfg.touchPts;
        if (!crossed && !touched) continue;
        var last = lastFired[lv.key];
        if (last != null && now - last < cfg.cooldownMs) continue;  // periodo de calma
        lastFired[lv.key] = now;
        var hit = {};
        for (var p in lv) hit[p] = lv[p];
        hit.levelPrice = L;
        hit.crossPrice = px;
        hit.prevPrice = prev;
        hit.kind = crossed ? 'cross' : 'touch';
        hit.direction = dNow > dPrev ? 'up' : 'down';
        out.push(hit);
      }
      return out;
    }

    /* Fuera de sesión: seguir el precio sin avisar, para no soltar en la
     * apertura un cruce "acumulado". */
    function track(levels, price) {
      var px = num(price);
      if (px === null) return;
      lastPrice = px;
      for (var i = 0; i < (levels || []).length; i++) {
        var L = num(levels[i] && levels[i].price);
        if (L === null) delete armed[levels[i] && levels[i].key];
        else armed[levels[i].key] = L;
      }
    }

    return { update: update, track: track, setSession: setSession, config: cfg };
  }

  return { createDetector: createDetector, DEFAULTS: DEFAULTS };
});
