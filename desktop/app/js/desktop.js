/* TVComum desktop — overlay mínimo do teclado: tela cheia em F e F11.
   O resto do mapa de teclas (setas, Enter, Esc, P, PageUp/Down, `, G, Y, B) já vem do
   ramo "fora da TV" de app.js, copiado do Orsay sem alteração. */
(function () {
  'use strict';
  var TECLAS_CHEIA = { 70: 1, 122: 1 };   // F e F11

  function ativa() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }
  function entrar() {
    var d = document.documentElement;
    if (d.requestFullscreen) { return d.requestFullscreen(); }
    if (d.webkitRequestFullscreen) { return d.webkitRequestFullscreen(); }
    return null;
  }
  function sair() {
    if (document.exitFullscreen) { return document.exitFullscreen(); }
    if (document.webkitExitFullscreen) { return document.webkitExitFullscreen(); }
    return null;
  }
  function telaCheia() {
    try { if (ativa()) { sair(); } else { entrar(); } } catch (e) { /* sem suporte: segue o jogo */ }
  }

  document.addEventListener('keydown', function (e) {
    if (!TECLAS_CHEIA[e.keyCode]) { return; }
    if (e.preventDefault) { e.preventDefault(); }
    telaCheia();
  });

  window.TVComumDesktop = { telaCheia: telaCheia };
})();
