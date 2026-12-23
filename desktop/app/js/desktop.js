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

  /* O app.js (cópia byte a byte do Orsay) só chama fitStage() uma vez, ao abrir. Se a janela
     muda de tamanho (troca de resolução, maximizar), o palco de 1920x1080 ficava no zoom
     antigo, pequeno no canto. Mesma conta do app.js, agora também no resize (BUG-001). */
  function ajustarPalco() {
    var palco = document.getElementById('stage');
    if (!palco) { return; }
    var w = window.innerWidth || 1280, h = window.innerHeight || 720;
    palco.style.zoom = String(Math.min(w / 1920, h / 1080));
  }
  window.addEventListener('resize', ajustarPalco);

  document.addEventListener('keydown', function (e) {
    if (!TECLAS_CHEIA[e.keyCode]) { return; }
    if (e.preventDefault) { e.preventDefault(); }
    telaCheia();
  });

  window.TVComumDesktop = { telaCheia: telaCheia, ajustarPalco: ajustarPalco };
})();
