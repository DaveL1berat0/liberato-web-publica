/* ═══════════════════════════════════════════════════════════════════════════
   macro_alerts.js — Avisos del calendario macro para miembros (23-dic-2026)
   · 5 min antes de cada dato de ALTO impacto de EE. UU.: aviso con la hora (ET),
     el estimado y el previo.
   · Cuando el dato se publica: aviso con el resultado frente al estimado y al previo,
     y si salió por encima, por debajo o en línea con lo esperado. Sin «alcista» ni
     «bajista»: es el dato, no una señal.
   · Fuente: /api/calendar del backend (el calendario del Day Trading). En el Day
     Trading la página le pasa cada respuesta (LBCMacroAlerts.ingest) y no pide nada
     aparte; en las demás secciones consulta cada 30 s (cada 10 s cerca de un dato).
     Sin sesión de miembro no consulta nada.
   · Cada aviso sale una sola vez por dispositivo (localStorage 'lbc_macro_alerts').
   · Siempre aparece en la página (y suena si el 🔔 de la barra está activo,
     localStorage 'lbc_sound'). Además, si el alumno pulsa «Activar avisos», sale
     como notificación del sistema (Notification API) mientras la web esté abierta.
   · Dónde (QA 23-dic): abajo, para no tapar la cabecera ni la navegación; en escritorio,
     abajo a la izquierda (arriba a la derecha van los avisos de noticias y de niveles).
     En el móvil, uno a la vista (20 s) y el resto en cola; en escritorio, hasta 3 (30 s).
     Varios datos a la misma hora (los cuatro del IPC a las 8:30) van en UN aviso.
     Si falta el estimado o el previo, «—» (Regla #1).
   · Con la web cerrada (push): siguiente paso, ver DOCS/AVISOS_MACRO_PUSH.md.
   Sin dependencias. En el navegador: window.LBCMacroAlerts. En Node (pruebas):
   require('./macro_alerts.js') devuelve la lógica pura (tests/macro_alerts.test.js).
   Inclúyelo en cada página de miembros con: <script src="macro_alerts.js" defer></script>
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root, factory) {
  var core = factory();
  if (typeof module === 'object' && module.exports) { module.exports = core; return; }
  if (root.LBCMacroAlerts) return;                       // evita doble carga
  root.LBCMacroAlerts = core.mount(root);
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var PRE_MS = 5 * 60 * 1000;      // aviso previo: 5 min antes de la hora
  var PUB_MS = 30 * 60 * 1000;     // aviso de publicación: hasta 30 min después de la hora…
  var LATE_MS = 3 * 3600 * 1000;   // …o hasta 3 h si esta página lo vio pendiente y llegó tarde

  function str(v) { return (v === null || v === undefined) ? '' : String(v).trim(); }
  function isHigh(ev) { var i = str(ev.impact).toLowerCase(); return i === 'high' || i === 'extreme'; }
  function hasActual(ev) { return str(ev.actual) !== ''; }

  // Hora del evento en ms. Preferimos 'ts' (epoch canónico que calcula el backend); si no
  // está, solo aceptamos fechas CON zona horaria: sin zona no se adivina (Regla #1).
  function epochMs(ev) {
    var ts = Number(ev && ev.ts);
    if (ts > 0) return ts < 1e12 ? ts * 1000 : ts;
    var s = str(ev && (ev.time || ev.date));
    if (!/([zZ]|[+\-]\d{2}:?\d{2})$/.test(s)) return null;
    var t = Date.parse(s.replace(' ', 'T'));
    return isNaN(t) ? null : t;
  }

  // Número de un dato económico CON su escala (FIX QA 23-dic): antes se quitaban las letras y
  // «1.2M» frente a «980K» salía «por debajo de lo esperado». K/M/B/T multiplican, «%» es la
  // unidad y «$ € £ ¥» se ignoran; admite el signo menos tipográfico y los miles con coma.
  // Si el texto no es un número limpio devuelve null: sin número claro no se compara.
  var SCALE = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  function parseNum(v) {
    var s = str(v).replace(/[\u2212\u2013\u2014]/g, '-').replace(/\s+/g, '');
    var m = s.match(/^([+\-]?)[$€£¥]?([+\-]?)(\d[\d,]*(?:\.\d+)?|\.\d+)([kmbt])?(%)?$/i);
    if (!m) return null;
    var n = parseFloat(m[3].replace(/,/g, ''));
    if (isNaN(n)) return null;
    if ((m[1] === '-') !== (m[2] === '-')) n = -n;
    var suf = (m[4] || '').toLowerCase();
    if (suf) n *= SCALE[suf];
    // u: '%' tasa, 'x' con escala, '' sin unidad · s: la letra de la escala ('k', 'm'…)
    return { v: n, u: m[5] ? '%' : (suf ? 'x' : ''), s: suf };
  }
  // Horquilla («3.50%-3.75%», tipos de la Fed): {lo, hi} o null.
  function parseRange(v) {
    var m = str(v).replace(/\s+/g, '').match(/^(\d[\d,]*(?:\.\d+)?%?)-(\d[\d,]*(?:\.\d+)?%?)$/);
    if (!m) return null;
    var lo = parseNum(m[1]), hi = parseNum(m[2]);
    return lo && hi ? { lo: lo, hi: hi } : null;
  }
  // -1, 0, 1 o null si no se pueden comparar. Escala frente a número sin unidad (980K frente a
  // «1.2») es ambiguo: no se compara. La tasa sin «%» en un lado sí (no hay escala que dudar).
  function cmp(a, f) {
    if (!a || !f) return null;
    if (a.u && f.u && a.u !== f.u) return null;
    if ((a.u === 'x') !== (f.u === 'x')) return null;
    var tol = 1e-9 * Math.max(1, Math.abs(a.v), Math.abs(f.v));
    return Math.abs(a.v - f.v) <= tol ? 0 : (a.v > f.v ? 1 : -1);
  }

  // Comparación con el estimado: por encima, por debajo o en línea. '' si no hay número claro.
  function versus(actual, forecast, lang) {
    var c;
    var ra = parseRange(actual), rf = parseRange(forecast);
    if (ra || rf) {
      if (!(ra && rf)) return '';
      var lo = cmp(ra.lo, rf.lo), hi = cmp(ra.hi, rf.hi);
      if (lo === null || hi === null || lo !== hi) return '';
      c = lo;
    } else {
      c = cmp(parseNum(actual), parseNum(forecast));
    }
    if (c === null) return '';
    var en = lang === 'en';
    if (c === 0) return en ? 'in line with expectations' : 'en línea con lo esperado';
    if (c > 0) return en ? 'above expectations' : 'por encima de lo esperado';
    return en ? 'below expectations' : 'por debajo de lo esperado';
  }

  // Diferencia dato − estimado para el calendario del Day Trading (QA 23-dic, ronda 2: allí se
  // quitaban las letras y «1.2M» frente a «980K» salía «-978.8» y «Bajista»). Va en la escala
  // MENOR de las dos (+220 «K») y con el signo de cmp(), así la página no puede contradecir al
  // aviso. {v, suf, c} o null si no se pueden comparar (las horquillas tampoco: es un tipo, no
  // una cifra que restar). El backend aplica la misma regla (_econ_surprise en main.py).
  function diff(actual, forecast) {
    var a = parseNum(actual), f = parseNum(forecast), c = cmp(a, f);
    if (c === null) return null;
    var s = (a.s && f.s) ? (SCALE[a.s] <= SCALE[f.s] ? a.s : f.s) : '';
    return { v: c === 0 ? 0 : (a.v - f.v) / (s ? SCALE[s] : 1), suf: s.toUpperCase(), c: c };
  }

  function keyOf(ev, t) { return str(ev.title || ev.name) + '|' + t; }

  // Lógica pura: qué avisos tocan ahora. fired = {clave: ms} de lo ya avisado;
  // pending = {clave: true} de los eventos que esta página vio SIN dato (si el dato llega
  // tarde, se avisa igual hasta 3 h; al abrir la página horas después no se avisa de lo viejo).
  function decide(events, nowMs, fired, pending) {
    fired = fired || {};
    var out = [];
    (events || []).forEach(function (ev) {
      if (!ev || !isHigh(ev) || ev.type === 'holiday') return;
      var t = epochMs(ev);
      if (!t) return;
      var k = keyOf(ev, t);
      if (hasActual(ev)) {
        var since = nowMs - t;
        var win = (pending && pending[k]) ? LATE_MS : PUB_MS;
        if (since >= -60000 && since <= win && !fired['pub|' + k]) {
          out.push({ kind: 'pub', key: 'pub|' + k, ev: ev, t: t });
        }
      } else {
        if (pending) pending[k] = true;
        var left = t - nowMs;
        if (left > 0 && left <= PRE_MS && !fired['pre|' + k]) {
          out.push({ kind: 'pre', key: 'pre|' + k, ev: ev, t: t });
        }
      }
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  // Cada cuánto consultar: 10 s si hay un dato de alto impacto entre −30 min y +6 min.
  function nextDelay(events, nowMs) {
    var near = (events || []).some(function (ev) {
      if (!ev || !isHigh(ev)) return false;
      var t = epochMs(ev);
      return t && (t - nowMs) <= 6 * 60000 && (nowMs - t) <= PUB_MS && !hasActual(ev);
    });
    return near ? 10000 : 30000;
  }

  function etHHMM(t) {
    try {
      return new Intl.DateTimeFormat('es-ES', { timeZone: 'America/New_York', hour: '2-digit',
        minute: '2-digit', hour12: false }).format(new Date(t)) + ' ET';
    } catch (e) { return ''; }
  }

  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  // Estimado y previo con «—» si falta uno (Regla #1: dato real o «—»; tomado de la rama
  // duplicada feat/aviso-macro-23dic). Un evento sin ninguna cifra (un discurso) no lleva nada.
  function refs(fc, pv, en) {
    if (!fc && !pv) return [];
    return [(en ? 'Forecast ' : 'Estimado ') + (fc || '—'), (en ? 'Previous ' : 'Previo ') + (pv || '—')];
  }

  // Textos del aviso. nameFn traduce el nombre del evento (p. ej. lbcEvNameEs).
  function texts(a, nowMs, nameFn, lang) {
    var ev = a.ev, en = lang === 'en';
    var name = (nameFn || function (x) { return x; })(str(ev.title || ev.name));
    var fc = str(ev.forecast), pv = str(ev.previous);
    var parts = refs(fc, pv, en);
    if (a.kind === 'pre') {
      var mins = Math.max(1, Math.round((a.t - nowMs) / 60000));
      return {
        tag: en ? 'High-impact data' : 'Dato de alto impacto',
        title: (en ? 'In ' + mins + ' min: ' : 'En ' + mins + ' min: ') + name,
        body: [etHHMM(a.t)].concat(parts).join(' · ')
      };
    }
    var vs = versus(ev.actual, fc, lang);
    if (vs) parts.push(cap(vs));
    return {
      tag: en ? 'Data released' : 'Dato publicado',
      title: name + ': ' + str(ev.actual),
      body: parts.join(' · ')
    };
  }

  // Varios datos del mismo tipo a la misma hora → UN aviso con una línea por dato (QA 23-dic:
  // a las 8:30 salen a la vez los cuatro del IPC y en el móvil solo cabe un aviso a la vista).
  function groupTexts(list, nowMs, nameFn, lang) {
    if (list.length === 1) return texts(list[0], nowMs, nameFn, lang);
    var en = lang === 'en', a0 = list[0], nf = nameFn || function (x) { return x; };
    var lines = list.map(function (a) {
      var ev = a.ev, name = nf(str(ev.title || ev.name)), fc = str(ev.forecast);
      var parts = refs(fc, str(ev.previous), en);
      if (a.kind === 'pub') {
        var vs = versus(ev.actual, fc, lang);
        if (vs) parts.push(vs);
        return name + ': ' + str(ev.actual) + (parts.length ? ' · ' + parts.join(' · ') : '');
      }
      return name + (parts.length ? ' · ' + parts.join(' · ') : '');
    });
    if (a0.kind === 'pre') {
      var mins = Math.max(1, Math.round((a0.t - nowMs) / 60000));
      return { tag: en ? 'High-impact data' : 'Datos de alto impacto',
               title: (en ? 'In ' + mins + ' min · ' : 'En ' + mins + ' min · ') + etHHMM(a0.t),
               body: lines.join('\n') };
    }
    return { tag: en ? 'Data released' : 'Datos publicados',
             title: list.length + (en ? ' releases · ' : ' datos · ') + etHHMM(a0.t),
             body: lines.join('\n') };
  }

  // Agrupa por tipo y hora, respetando el orden de llegada.
  function groupAlerts(list) {
    var out = [], idx = {};
    (list || []).forEach(function (a) {
      var k = a.kind + '|' + a.t;
      if (!(k in idx)) { idx[k] = out.length; out.push([]); }
      out[idx[k]].push(a);
    });
    return out;
  }

  // Cuántos avisos a la vista y cuánto duran, según el ancho (QA 23-dic: en 375 px dos avisos
  // tapaban la cabecera y la navegación hasta 30 s). En el móvil, uno y abajo; el resto espera.
  function layout(width) {
    var mobile = (width || 0) < 720;
    return { max: mobile ? 1 : 3, ms: mobile ? 20000 : 30000, gap: mobile ? 12 : 24 };
  }

  // ── Navegador ─────────────────────────────────────────────────────────────
  function mount(w) {
    // diff/versus/parseNum: la comparación de cifras que usa también el calendario del Day
    // Trading (una sola copia del cálculo; QA 23-dic, ronda 2).
    var api = { ingest: function () {}, enable: function () {}, decide: decide, texts: texts,
                diff: diff, versus: versus, parseNum: parseNum };
    var d = w.document;
    if (!d) return api;
    var BASE = w.LBC_BACKEND_URL || 'https://web-production-33671.up.railway.app';
    var STORE = 'lbc_macro_alerts', PREF = 'lbc_macro_notif';
    var events = [], lastIngest = 0, timer = null, wrap = null;

    function lsGet(k) { try { return w.localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { w.localStorage.setItem(k, v); } catch (e) {} }
    function lang() { return lsGet('lbc_lang') === 'en' ? 'en' : 'es'; }
    function hasSession() { return !!(lsGet('lbc_token')); }
    function nameFn(n) {
      if (lang() === 'es' && typeof w.lbcEvNameEs === 'function') {
        try { return w.lbcEvNameEs(n) || n; } catch (e) {}
      }
      return n;
    }
    function fired() {
      var m = {};
      try { m = JSON.parse(lsGet(STORE) || '{}') || {}; } catch (e) { m = {}; }
      var lim = Date.now() - 3 * 86400000, changed = false;
      Object.keys(m).forEach(function (k) { if (!(m[k] > lim)) { delete m[k]; changed = true; } });
      if (changed) lsSet(STORE, JSON.stringify(m));
      return m;
    }
    function markFired(k) { var m = fired(); m[k] = Date.now(); lsSet(STORE, JSON.stringify(m)); }

    // ── Estilos (auto-inyectados, móvil primero) ──
    var css =
      // QA 23-dic: abajo (en el móvil arriba tapaban la cabecera y la navegación) y, en
      // escritorio, abajo a la izquierda: arriba a la derecha salen los avisos de noticias y
      // de niveles gamma del Day Trading (idea de la rama duplicada feat/aviso-macro-23dic).
      '.lbc-ma-wrap{position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);z-index:2147482000;display:flex;flex-direction:column;gap:8px;pointer-events:none;}' +
      '@media (min-width:720px){.lbc-ma-wrap{left:24px;right:auto;bottom:24px;width:370px;}}' +
      '.lbc-ma{pointer-events:auto;position:relative;padding:14px 44px 14px 16px;border-radius:14px;background:linear-gradient(145deg,rgba(11,14,23,.97),rgba(8,10,18,.97));border:1px solid rgba(204,169,79,.55);box-shadow:0 14px 40px rgba(0,0,0,.55);color:#EFECE3;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;opacity:0;transform:translateY(8px);transition:opacity .3s ease,transform .3s ease;}' +
      '.lbc-ma.show{opacity:1;transform:none;}' +
      '.lbc-ma-tag{font:700 10px/1.2 "DM Mono",ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:#CCA94F;margin:0 0 6px;}' +
      '.lbc-ma-t{font-size:15px;font-weight:600;line-height:1.35;margin:0 0 4px;}' +
      '.lbc-ma-b{font-size:13px;line-height:1.45;color:rgba(239,236,227,.78);margin:0;white-space:pre-line;}' +
      '@media (max-width:719px){.lbc-ma{padding:12px 42px 12px 14px;}.lbc-ma-t{font-size:14px;}.lbc-ma-b{font-size:12.5px;}}' +
      '.lbc-ma-x{position:absolute;top:7px;right:7px;width:32px;height:32px;border:0;border-radius:8px;background:transparent;color:rgba(239,236,227,.65);font-size:19px;line-height:1;cursor:pointer;}' +
      '.lbc-ma-x:hover{background:rgba(255,255,255,.06);color:#EFECE3;}' +
      '.lbc-ma-x:focus-visible,.lbc-ma-btn:focus-visible{outline:2px solid #CCA94F;outline-offset:2px;}' +
      '.lbc-ma-btn{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:6px 12px;border-radius:999px;border:1px solid rgba(204,169,79,.45);background:rgba(204,169,79,.08);color:#CCA94F;font:600 12px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;white-space:nowrap;}' +
      '.lbc-ma-btn[data-state="on"]{background:rgba(204,169,79,.18);}' +
      '.lbc-ma-btn[data-state="denied"],.lbc-ma-btn[data-state="off"]{color:rgba(239,236,227,.6);border-color:rgba(255,255,255,.15);background:transparent;}' +
      '@media (prefers-reduced-motion:reduce){.lbc-ma{transition:none;transform:none;}}';
    function injectCss() {
      if (d.getElementById('lbc-ma-css')) return;
      var st = d.createElement('style'); st.id = 'lbc-ma-css'; st.textContent = css;
      (d.head || d.documentElement).appendChild(st);
    }

    // ── Sonido suave (respeta el 🔔 de la barra) ──
    var ac = null;
    function soundOn() { return lsGet('lbc_sound') !== 'off'; }
    function chime() {
      if (!soundOn()) return;
      try {
        if (!ac) ac = new (w.AudioContext || w.webkitAudioContext)();
        if (ac.state === 'suspended') ac.resume();
        var t0 = ac.currentTime;
        [587.33, 880].forEach(function (f, i) {          // D5 → A5, corto y discreto
          var o = ac.createOscillator(), g = ac.createGain();
          o.type = 'sine'; o.frequency.value = f;
          var s = t0 + i * 0.14;
          g.gain.setValueAtTime(0.0001, s);
          g.gain.exponentialRampToValueAtTime(0.12, s + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, s + 0.45);
          o.connect(g); g.connect(ac.destination); o.start(s); o.stop(s + 0.5);
        });
      } catch (e) {}
    }
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
      w.addEventListener(ev, function u() {
        try { if (!ac) ac = new (w.AudioContext || w.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) {}
        w.removeEventListener(ev, u);
      }, { once: true });
    });

    // ── Aviso en la página: cola con tope de avisos a la vista (layout) ──
    var queue = [], queued = {}, visible = 0;
    function placeWrap() {
      // Con el aviso de cookies abierto (consent.js, #lbc-cc, abajo), el aviso sale por encima.
      var cc = d.getElementById('lbc-cc');
      var extra = cc && cc.offsetHeight ? cc.offsetHeight + 12 : 0;
      wrap.style.bottom = 'calc(env(safe-area-inset-bottom, 0px) + ' + (layout(w.innerWidth).gap + extra) + 'px)';
    }
    function ensureWrap() {
      injectCss();
      if (!wrap || !wrap.parentNode) {
        wrap = d.createElement('div');
        wrap.className = 'lbc-ma-wrap';
        wrap.setAttribute('role', 'region');
        wrap.setAttribute('aria-label', lang() === 'en' ? 'Macro calendar alerts' : 'Avisos del calendario macro');
        (d.body || d.documentElement).appendChild(wrap);
      }
      placeWrap();
    }
    function toast(tx, kind, ms) {
      ensureWrap();
      var el = d.createElement('div');
      el.className = 'lbc-ma ' + (kind || '');
      el.setAttribute('role', 'status');
      var tag = d.createElement('p'); tag.className = 'lbc-ma-tag'; tag.textContent = tx.tag;
      var t = d.createElement('p'); t.className = 'lbc-ma-t'; t.textContent = tx.title;
      var b = d.createElement('p'); b.className = 'lbc-ma-b'; b.textContent = tx.body;
      var x = d.createElement('button'); x.type = 'button'; x.className = 'lbc-ma-x';
      x.setAttribute('aria-label', lang() === 'en' ? 'Close alert' : 'Cerrar aviso'); x.textContent = '×';
      var closed = false;
      function close() {
        if (closed) return;
        closed = true; visible--;
        el.classList.remove('show');
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); pump(); }, 350);
      }
      x.addEventListener('click', close);
      el.appendChild(x); el.appendChild(tag); el.appendChild(t); if (tx.body) el.appendChild(b);
      wrap.appendChild(el);
      visible++;
      setTimeout(function () { el.classList.add('show'); }, 30);
      setTimeout(close, ms || layout(w.innerWidth).ms);
    }
    // Saca de la cola lo que quepa a la vista. Los textos se hacen al ENSEÑAR el aviso (el
    // «En N min» no se queda viejo en la cola) y un aviso previo cuya hora ya pasó se descarta.
    function pump() {
      var L = layout(w.innerWidth);
      while (queue.length && visible < L.max) {
        var it = queue.shift();
        if (it.tx) { toast(it.tx, '', L.ms); continue; }
        var g = it.group;
        g.forEach(function (a) { delete queued[a.key]; });
        if (g[0].kind === 'pre' && g[0].t <= Date.now()) continue;
        var tx = groupTexts(g, Date.now(), nameFn, lang());
        g.forEach(function (a) { markFired(a.key); });
        toast(tx, g[0].kind, L.ms);
        chime();
        sysNotify(tx, g[0].key);
      }
    }
    function say(tx) { queue.push({ tx: tx }); pump(); }

    // ── Notificación del sistema (solo con permiso y si el alumno la activó) ──
    function notifSupported() { return typeof w.Notification === 'function'; }
    function notifState() {
      if (!notifSupported()) return 'unsupported';
      if (w.Notification.permission === 'denied') return 'denied';
      if (w.Notification.permission !== 'granted') return 'default';
      return lsGet(PREF) === 'off' ? 'off' : 'on';
    }
    function sysNotify(tx, key) {
      if (notifState() !== 'on') return;
      try {
        var n = new w.Notification(tx.title, { body: tx.body, tag: key, icon: '/apple-touch-icon.png', lang: lang() });
        n.onclick = function () { try { w.focus(); n.close(); } catch (e) {} };
      } catch (e) { /* Android/Chrome exige service worker para esto: queda el aviso en la página */ }
    }

    var pending = {};
    function check() {
      if (!events.length) return;
      var list = decide(events, Date.now(), fired(), pending)
        .filter(function (a) { return !queued[a.key]; });          // ya en la cola
      if (!list.length) return;
      groupAlerts(list).forEach(function (g) {
        g.forEach(function (a) { queued[a.key] = true; });
        queue.push({ group: g });
      });
      pump();
    }

    function ingest(data) {
      if (!data) return;
      var list = data.macro_calendar || data.events;
      if (!Array.isArray(list)) return;
      events = list;
      lastIngest = Date.now();
      check();
    }

    function schedule(ms) { if (timer) clearTimeout(timer); timer = setTimeout(poll, ms); }
    function poll() {
      if (!hasSession()) { schedule(60000); return; }               // sin sesión: nada
      if (Date.now() - lastIngest < 25000) { schedule(nextDelay(events, Date.now())); return; }
      var p;
      try { p = w.fetch(BASE + '/api/calendar', { cache: 'no-store' }); } catch (e) { schedule(60000); return; }
      p.then(function (r) { return r && r.ok ? r.json() : null; })
       .then(function (j) { if (j) ingest(j); })
       .catch(function () {})
       .then(function () {
         var ms = nextDelay(events, Date.now());
         schedule(d.hidden && ms > 10000 ? 60000 : ms);
       });
    }

    // ── Botón «Activar avisos» (solo donde la página pone [data-lbc-macro-alerts-btn]) ──
    var LBL = {
      es: { default: '🔔 Activar avisos', on: '🔔 Avisos activados', off: '🔕 Avisos pausados',
            denied: '🔕 Avisos bloqueados', unsupported: '🔔 Avisos en la página' },
      en: { default: '🔔 Turn on alerts', on: '🔔 Alerts on', off: '🔕 Alerts paused',
            denied: '🔕 Alerts blocked', unsupported: '🔔 On-page alerts' }
    };
    var TIP = {
      es: { default: 'Te avisamos 5 min antes de cada dato de alto impacto y cuando se publica.',
            on: 'Notificaciones del sistema activadas. Pulsa para pausarlas (el aviso en la página sigue).',
            off: 'Pulsa para volver a recibir notificaciones del sistema.',
            denied: 'El navegador tiene bloqueadas las notificaciones de esta web. Puedes permitirlas en los ajustes del sitio; mientras tanto, el aviso sale en la página.',
            unsupported: 'Este navegador no permite notificaciones del sistema aquí: el aviso sale en la página (con la web abierta).' },
      en: { default: 'We alert you 5 min before each high-impact release and when it comes out.',
            on: 'System notifications on. Press to pause them (on-page alerts stay).',
            off: 'Press to get system notifications again.',
            denied: 'Your browser blocks notifications from this site. You can allow them in the site settings; meanwhile, alerts show on the page.',
            unsupported: 'This browser does not allow system notifications here: alerts show on the page (while it is open).' }
    };
    function paintBtns() {
      var st = notifState(), L = lang();
      var bs = d.querySelectorAll('[data-lbc-macro-alerts-btn]');
      for (var i = 0; i < bs.length; i++) {
        var b = bs[i];
        b.hidden = false;
        b.classList.add('lbc-ma-btn');
        b.setAttribute('data-state', st);
        b.textContent = LBL[L][st];
        b.title = TIP[L][st];
        b.setAttribute('aria-label', TIP[L][st]);
        if (!b.__lbcMa) { b.__lbcMa = true; b.addEventListener('click', onBtn); }
      }
    }
    function onBtn() {
      var st = notifState(), en = lang() === 'en';
      if (st === 'default') {
        try {
          var r = w.Notification.requestPermission(function () { lsSet(PREF, 'on'); paintBtns(); });
          if (r && r.then) r.then(function (p) {
            lsSet(PREF, 'on'); paintBtns();
            if (p === 'granted') say({ tag: en ? 'Alerts' : 'Avisos',
              title: en ? 'Alerts on' : 'Avisos activados',
              body: en ? 'You will get a notification 5 min before each high-impact release and when it comes out.'
                       : 'Te llegará una notificación 5 min antes de cada dato de alto impacto y cuando se publique.' });
          });
        } catch (e) {}
        return;
      }
      if (st === 'on') { lsSet(PREF, 'off'); paintBtns(); return; }
      if (st === 'off') { lsSet(PREF, 'on'); paintBtns(); return; }
      say({ tag: en ? 'Alerts' : 'Avisos', title: LBL[lang()][st], body: TIP[lang()][st] });
    }

    api.ingest = ingest;
    api.enable = onBtn;
    api.state = notifState;
    function start() {
      injectCss();
      paintBtns();
      setInterval(check, 5000);                    // la hora avanza aunque no lleguen datos
      setTimeout(poll, 3000);                      // en el Day Trading normalmente ya hubo ingest
    }
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
    return api;
  }

  return { decide: decide, nextDelay: nextDelay, texts: texts, groupTexts: groupTexts,
           groupAlerts: groupAlerts, layout: layout, versus: versus, diff: diff,
           parseNum: parseNum, epochMs: epochMs,
           mount: mount, PRE_MS: PRE_MS, PUB_MS: PUB_MS, LATE_MS: LATE_MS };
});
