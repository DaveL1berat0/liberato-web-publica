// Liberato Community · Journal — imagen vertical 9:16 del mes para compartir.
// Todo en el navegador (canvas propio, sin servicios externos). Solo usa las operaciones que
// le pasa journal.html (las del propio usuario, ya filtradas por su cuenta/fechas).
// Regla #1: dato real o «—». Si no hay stop real no hay R; si no hay tamaño de cuenta no hay %.
(function (root) {
  'use strict';
  var MES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  var W = 1080, H = 1920;
  var GOLD = '#CCA94F', GREEN = '#2EE8A4', RED = '#EF4444';

  function p2(n) { return n < 10 ? '0' + n : String(n); }
  function money(n) {
    var a = Math.abs(Math.round(n)), s = (n >= 0 ? '+$' : '-$');
    return a >= 10000 ? s + (a / 1000).toFixed(1) + 'k' : s + a.toLocaleString('en-US');
  }
  function rTxt(r) { return (r >= 0 ? '+' : '-') + Math.abs(r).toFixed(1) + 'R'; }
  function pctTxt(p) { return (p >= 0 ? '+' : '-') + Math.abs(p).toFixed(2) + '%'; }
  // R firmado de una operación: solo con stop real (rr>0). El signo sale de los puntos.
  // El signo sale del P&L real (el mismo que usa el resto de la imagen): con realizedPnl del bróker los puntos
  // pueden tener otro signo (escalados, comisiones) y daban R al revés del dinero.
  function sR(t) {
    if (!(t && t.rr > 0)) return null;
    var sg = t.pnl > 0 ? 1 : t.pnl < 0 ? -1 : (t.points >= 0 ? 1 : -1);
    return sg * t.rr;
  }

  // mode: 'usd' | 'r' | 'pct'. Devuelve el modelo ya listo para dibujar (sin tocar el DOM).
  function buildModel(o) {
    var yr = o.year, mo = o.month, mode = o.mode || 'r', acct = +o.acctSize || 0;
    var trades = (o.trades || []).filter(function (t) {
      var d = new Date(t.date + 'T12:00:00');
      return d.getFullYear() === yr && d.getMonth() === mo;
    });
    // % necesita tamaño de cuenta real; si no, no se inventa.
    if (mode === 'pct' && !(acct > 0)) mode = 'r';
    var by = {};
    trades.forEach(function (t) { (by[t.date] = by[t.date] || []).push(t); });
    var dim = new Date(yr, mo + 1, 0).getDate();
    var fdow = new Date(yr, mo, 1).getDay(), offset = fdow === 0 ? 6 : fdow - 1;
    var maxAbs = 0, days = [], winD = 0, tradedD = 0;
    for (var d = 1; d <= dim; d++) {
      var ds = yr + '-' + p2(mo + 1) + '-' + p2(d), dt = by[ds] || [];
      var pnl = dt.reduce(function (s, t) { return s + (t.pnl || 0); }, 0);
      var rs = dt.map(sR).filter(function (x) { return x !== null; });
      // R del día solo si TODAS sus operaciones tienen R; si no, «—» (no mezclar en silencio).
      var rSum = (rs.length && rs.length === dt.length) ? rs.reduce(function (a, b) { return a + b; }, 0) : null;
      var label = '';
      if (dt.length) {
        if (mode === 'usd') label = money(pnl);
        else if (mode === 'pct') label = pctTxt(pnl / acct * 100);
        else label = rSum === null ? '—' : rTxt(rSum);
        tradedD++; if (pnl > 0) winD++;
        if (Math.abs(pnl) > maxAbs) maxAbs = Math.abs(pnl);
      }
      days.push({ d: d, n: dt.length, sign: dt.length ? (pnl > 0 ? 1 : pnl < 0 ? -1 : 0) : null, abs: Math.abs(pnl), label: label });
    }
    days.forEach(function (x) { x.inten = (x.n && maxAbs > 0) ? Math.max(0.35, x.abs / maxAbs) : 0; });
    var tot = trades.reduce(function (s, t) { return s + (t.pnl || 0); }, 0);
    var rAll = trades.map(sR).filter(function (x) { return x !== null; });
    var rTot = rAll.length ? rAll.reduce(function (a, b) { return a + b; }, 0) : null;
    // Si faltan muchas operaciones con stop (< 50 %), el R del mes no representa el mes: no se muestra.
    var rUnavailable = mode === 'r' && trades.length > 0 && (rAll.length === 0 || rAll.length / trades.length < 0.5);
    var totLabel = mode === 'usd' ? money(tot) : mode === 'pct' ? pctTxt(tot / acct * 100) : ((rTot === null || rUnavailable) ? '—' : rTxt(rTot));
    var note = (mode === 'r' && !rUnavailable && rAll.length && rAll.length < trades.length)
      ? 'R de ' + rAll.length + ' de ' + trades.length + ' operaciones (las demás sin stop real)' : '';
    var st = o.st || {};
    return {
      title: MES[mo] + ' ' + yr, mode: mode, rUnavailable: rUnavailable, rCover: rAll.length + '/' + trades.length, offset: offset, dim: dim, days: days, note: note,
      totals: {
        pnlLabel: trades.length ? totLabel : '—', pnlSign: mode === 'r' ? ((rUnavailable || rTot === null) ? 0 : (rTot > 0 ? 1 : rTot < 0 ? -1 : 0)) : (tot > 0 ? 1 : tot < 0 ? -1 : 0),
        wr: trades.length && st.wr != null ? st.wr + '%' : '—',
        winDays: tradedD ? winD + '/' + tradedD : '—',
        n: String(trades.length)
      }
    };
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function txt(ctx, s, x, y, font, color, align, ls) {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    if ('letterSpacing' in ctx) ctx.letterSpacing = ls || '0px';
    ctx.fillText(s, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  // Dibuja en un contexto 2D con coordenadas lógicas 1080×1920 (el escalado lo aplica quien llama).
  function draw(ctx, m) {
    var SERIF = "'Cormorant Garamond', Georgia, serif", MONO = "'DM Mono', ui-monospace, Menlo, monospace";
    var bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0B0E15'); bg.addColorStop(1, '#030407');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var glow = ctx.createRadialGradient(W / 2, 260, 20, W / 2, 260, 700);
    glow.addColorStop(0, 'rgba(204,169,79,0.20)'); glow.addColorStop(1, 'rgba(204,169,79,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, 1000);
    ctx.strokeStyle = 'rgba(204,169,79,0.45)'; ctx.lineWidth = 2; rr(ctx, 30, 30, W - 60, H - 60, 36); ctx.stroke();

    txt(ctx, 'LIBERATO COMMUNITY · JOURNAL', W / 2, 130, '500 30px ' + MONO, GOLD, 'center', '6px');
    ctx.fillStyle = 'rgba(204,169,79,0.5)'; ctx.fillRect(W / 2 - 60, 160, 120, 2);
    txt(ctx, m.title, W / 2, 285, 'italic 400 118px ' + SERIF, '#F2EEE3', 'center');

    var big = m.totals.pnlSign > 0 ? GREEN : m.totals.pnlSign < 0 ? RED : '#E8E4D9';
    txt(ctx, m.mode === 'usd' ? 'P&L DEL MES' : m.mode === 'pct' ? 'RESULTADO DEL MES (% DE CUENTA)' : 'RESULTADO DEL MES (R)', W / 2, 365, '500 26px ' + MONO, 'rgba(232,228,217,0.55)', 'center', '4px');
    txt(ctx, m.totals.pnlLabel, W / 2, 495, '700 128px ' + MONO, big, 'center', '-2px');
    if (m.note) txt(ctx, m.note, W / 2, 540, '400 22px ' + MONO, 'rgba(232,228,217,0.45)', 'center');

    // 3 tarjetas: win rate, días ganadores, operaciones
    var tiles = [['WIN RATE', m.totals.wr], ['DÍAS GANADORES', m.totals.winDays], ['OPERACIONES', m.totals.n]];
    var tw = 300, gap = 30, x0 = (W - (tw * 3 + gap * 2)) / 2, ty = 585;
    tiles.forEach(function (t, i) {
      var x = x0 + i * (tw + gap);
      ctx.fillStyle = 'rgba(255,255,255,0.04)'; rr(ctx, x, ty, tw, 150, 22); ctx.fill();
      ctx.strokeStyle = 'rgba(204,169,79,0.3)'; ctx.lineWidth = 1.5; rr(ctx, x, ty, tw, 150, 22); ctx.stroke();
      txt(ctx, t[0], x + tw / 2, ty + 48, '500 22px ' + MONO, 'rgba(232,228,217,0.55)', 'center', '3px');
      txt(ctx, t[1], x + tw / 2, ty + 112, '700 56px ' + MONO, '#F2EEE3', 'center');
    });

    // Calendario
    var gx = 60, gw = W - 120, cg = 10, cw = (gw - cg * 6) / 7, ch = 150, gy = 880;
    ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'].forEach(function (n, i) {
      txt(ctx, n, gx + i * (cw + cg) + cw / 2, gy - 22, '500 22px ' + MONO, 'rgba(232,228,217,0.5)', 'center', '2px');
    });
    m.days.forEach(function (dd, i) {
      var idx = m.offset + i, col = idx % 7, row = Math.floor(idx / 7);
      var x = gx + col * (cw + cg), y = gy + row * (ch + cg);
      var fill = 'rgba(255,255,255,0.03)', line = 'rgba(255,255,255,0.08)', c = 'rgba(232,228,217,0.4)';
      if (dd.sign === 1) { fill = 'rgba(46,232,164,' + (0.12 + 0.28 * dd.inten).toFixed(3) + ')'; line = 'rgba(46,232,164,0.55)'; c = GREEN; }
      else if (dd.sign === -1) { fill = 'rgba(239,68,68,' + (0.12 + 0.28 * dd.inten).toFixed(3) + ')'; line = 'rgba(239,68,68,0.55)'; c = RED; }
      else if (dd.sign === 0) { fill = 'rgba(204,169,79,0.14)'; line = 'rgba(204,169,79,0.5)'; c = GOLD; }
      ctx.fillStyle = fill; rr(ctx, x, y, cw, ch, 16); ctx.fill();
      ctx.strokeStyle = line; ctx.lineWidth = 1.5; rr(ctx, x, y, cw, ch, 16); ctx.stroke();
      txt(ctx, String(dd.d), x + 14, y + 34, '600 24px ' + MONO, dd.n ? c : 'rgba(232,228,217,0.4)', 'left');
      if (dd.n) {
        var f = dd.label.length > 7 ? 24 : dd.label.length > 5 ? 28 : 32;
        txt(ctx, dd.label, x + cw / 2, y + 98, '700 ' + f + 'px ' + MONO, c, 'center');
        txt(ctx, dd.n + (dd.n === 1 ? ' op' : ' ops'), x + cw / 2, y + 132, '400 20px ' + MONO, 'rgba(232,228,217,0.5)', 'center');
      }
    });

    // Pie de marca
    ctx.fillStyle = 'rgba(204,169,79,0.5)'; ctx.fillRect(W / 2 - 60, 1752, 120, 2);
    txt(ctx, 'Mi journal en Liberato Community', W / 2, 1815, 'italic 400 44px ' + SERIF, '#F2EEE3', 'center');
    txt(ctx, 'liberatocommunity.com', W / 2, 1865, '500 30px ' + MONO, GOLD, 'center', '2px');
  }

  // Navegador: devuelve un <canvas> 1080×1920 × scale (por defecto 2 → 2160×3840, ~8 MP; 3× superaría
  // el límite de lienzo de Safari iOS ≈ 16,7 MP con margen escaso).
  function render(m, scale) {
    scale = scale || 2;
    var c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
    var ctx = c.getContext('2d'); ctx.scale(scale, scale); draw(ctx, m);
    return c;
  }
  function loadFonts() {
    if (!(document.fonts && document.fonts.load)) return Promise.resolve();
    return Promise.all([
      document.fonts.load("italic 400 100px 'Cormorant Garamond'"),
      document.fonts.load("500 30px 'DM Mono'"), document.fonts.load("700 30px 'DM Mono'")
    ]).catch(function () {});
  }
  root.LBCShare = { buildModel: buildModel, draw: draw, render: render, loadFonts: loadFonts, W: W, H: H };
  if (typeof module !== 'undefined') module.exports = root.LBCShare;
})(typeof window !== 'undefined' ? window : globalThis);
