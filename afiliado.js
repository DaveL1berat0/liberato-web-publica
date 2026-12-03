/* afiliado.js — Afiliados de Whop a través de la web (30-nov-2026, Dave).
   El afiliado comparte liberatocommunity.com/?a=<su usuario de Whop>. Whop atribuye la venta por el parámetro
   «?a=» del enlace de compra (docs.whop.com, affiliates). Este script:
   1) guarda el código del afiliado cuando alguien entra con ?a= (30 días, la ventana de atribución por defecto de Whop);
   2) se lo añade a cualquier enlace a whop.com en el momento del clic, para que Whop le dé la venta.
   Sin datos personales: solo el usuario público del afiliado. Si el almacenamiento falla, no rompe nada. */
(function () {
  var CLAVE = 'lbc_afiliado';
  var DIAS = 30;
  var VALIDO = /^[A-Za-z0-9_.-]{1,40}$/;

  function leer() {
    try {
      var r = JSON.parse(localStorage.getItem(CLAVE) || 'null');
      if (r && VALIDO.test(r.a) && Date.now() - r.t < DIAS * 864e5) return r.a;
    } catch (e) {}
    return null;
  }

  try {
    var a = new URLSearchParams(location.search).get('a');
    if (a && VALIDO.test(a)) localStorage.setItem(CLAVE, JSON.stringify({ a: a, t: Date.now() }));
  } catch (e) {}

  function decorar(el) {
    var cod = leer();
    if (!cod || !el || !el.href) return;
    try {
      var u = new URL(el.href);
      if (!/(^|\.)whop\.com$/.test(u.hostname) || /^\/orders/.test(u.pathname)) return;
      if (!u.searchParams.get('a')) { u.searchParams.set('a', cod); el.href = u.toString(); }
    } catch (e) {}
  }

  ['click', 'auxclick', 'contextmenu'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var el = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (el) decorar(el);
    }, true);
  });

  // Por si algún código abre Whop con window.open
  var abrir = window.open;
  window.open = function (url) {
    try {
      var cod = leer();
      if (cod && url) {
        var u = new URL(url, location.href);
        if (/(^|\.)whop\.com$/.test(u.hostname) && !/^\/orders/.test(u.pathname) && !u.searchParams.get('a')) {
          u.searchParams.set('a', cod);
          arguments[0] = u.toString();
        }
      }
    } catch (e) {}
    return abrir.apply(window, arguments);
  };
})();
