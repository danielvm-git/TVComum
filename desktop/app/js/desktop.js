/* TVComum desktop — overlay mínimo: tela cheia (F/F11), resize/centro (BUG-001) e hls.js (BUG-002). */
(function () {
  'use strict';
  var TECLAS_CHEIA = { 70: 1, 122: 1 };   // F e F11
  function telaCheia() {
    // No app (Tauri) usa a janela nativa: o fullscreen do WebKit com vídeo tocando cai na tela
    // preta "Click to Exit Full Screen" e o teclado para de responder (BUG-003).
    var t = window.__TAURI_INTERNALS__;
    if (t && t.invoke) {
      t.invoke('plugin:window|is_fullscreen', { label: 'main' }).then(function (cheia) {
        t.invoke('plugin:window|set_fullscreen', { label: 'main', value: !cheia });
      })['catch'](function () {});
      return;
    }
    var d = document.documentElement, ativa = !!(document.fullscreenElement || document.webkitFullscreenElement);
    try {
      if (ativa) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
      else { (d.requestFullscreen || d.webkitRequestFullscreen).call(d); }
    } catch (e) { /* sem suporte (smoke no navegador) */ }
  }
  // Roda do mouse/trackpad rola a tela atual (o app só rolava pelo foco das setas) — BUG-004.
  function rolar(ev) {
    var tela = document.querySelector('.screen:not([hidden])'), sc = tela && tela.querySelector('.scroller');
    if (!sc) { return; }
    var z = parseFloat(document.getElementById('stage').style.zoom) || 1;
    var max = Math.max(0, sc.offsetHeight - 1080);
    var y = +(sc.getAttribute('data-y') || 0) + (ev.deltaY || 0) / z;
    y = Math.max(0, Math.min(max, Math.round(y)));
    sc.setAttribute('data-y', String(y));
    sc.style.webkitTransform = sc.style.transform = 'translate(0px,' + (-y) + 'px)';
    if (ev.preventDefault) { ev.preventDefault(); }
  }
  function ajustarPalco() {
    var p = document.getElementById('stage');
    if (!p) { return; }
    var w = window.innerWidth || 1280, h = window.innerHeight || 720, z = Math.min(w / 1920, h / 1080);
    p.style.zoom = String(z);
    p.style.left = Math.max(0, Math.round((w / z - 1920) / 2)) + 'px';
    p.style.top = Math.max(0, Math.round((h / z - 1080) / 2)) + 'px';
  }
  function ehHls(u) { return /[?&]hls=1(&|$)|\.m3u8(\?|$)/i.test(u); }
  function soltarHls(el) {
    var h = el._hls;
    if (h) { el._hls = null; try { h.destroy(); } catch (e) { /* ok */ } }
  }
  function anexarHls(el, u) {
    el.removeAttribute('src'); el.setAttribute('playsinline', '');
    var H = window.Hls, h = new H({ lowLatencyMode: false }), net = 0, med = 0;
    h.on(H.Events.MANIFEST_PARSED, function () { var pr = el.play(); if (pr && pr['catch']) { pr['catch'](function () {}); } });
    h.on(H.Events.ERROR, function (ev, d) {
      if (!d || !d.fatal) { return; }
      if (window.TVComumRegistro) { window.TVComumRegistro.hls(u, d); }
      // playlist principal recusada ou sem resposta: startLoad não a pede de novo, só atrasaria o aviso
      if (d.type === H.ErrorTypes.NETWORK_ERROR && !/^manifest/.test(d.details) && net++ < 1) { h.startLoad(); return; }
      if (d.type === H.ErrorTypes.MEDIA_ERROR && med++ < 2) {
        if (med === 2) { try { h.swapAudioCodec(); } catch (e) { /* ok */ } }
        h.recoverMediaError(); return;
      }
      soltarHls(el);
      if (!el.getAttribute('src')) { el.setAttribute('src', u); }
      el.dispatchEvent(new Event('error'));
    });
    h.loadSource(u); h.attachMedia(el); el._hls = h;
  }
  // Mídia http:// também passa pela ponte: o app só manda https, HLS e fontes com ua/referer (e02).
  function pelaPonte(u) {
    var base = window.__TVCOMUM_PONTE__;
    if (!base || !/^https?:/i.test(u) || u.indexOf(base + '/') === 0) { return u; }
    return base + '/p?u=' + encodeURIComponent(u);
  }
  if (window.HTMLMediaElement && window.HTMLMediaElement.prototype) {
    var origLoad = window.HTMLMediaElement.prototype.load;
    window.HTMLMediaElement.prototype.load = function () {
      var u = this.getAttribute('src') || '', ts = window.TVComumTs;
      if (/^blob:/.test(u)) { return origLoad.call(this); }   // chamada do próprio hls.js/mpegts.js
      soltarHls(this);
      if (ts) { ts.soltar(this); }
      if (window.TVComumRegistro) { window.TVComumRegistro.abrir(this, u); }
      if (window.Hls && window.Hls.isSupported() && ehHls(u)) { anexarHls(this, u); return; }
      var pela = pelaPonte(u);
      if (pela !== u) { this.setAttribute('src', pela); }
      if (ts && ts.candidato(this, pela)) { ts.abrir(this, pela, origLoad); return; }
      return origLoad.call(this);
    };
  }
  window.addEventListener('resize', ajustarPalco);
  window.addEventListener('wheel', rolar, { passive: false });
  document.addEventListener('keydown', function (e) {
    if (TECLAS_CHEIA[e.keyCode]) { if (e.preventDefault) { e.preventDefault(); } telaCheia(); }
  });
  window.TVComumDesktop = { telaCheia: telaCheia, ajustarPalco: ajustarPalco };
})();
