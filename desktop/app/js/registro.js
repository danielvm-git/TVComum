/* TVComum desktop — anota no log do app o que acontece com cada stream (ES5). */
(function () {
  'use strict';
  var PRAZO_SEM_IMAGEM = 19000;   // um pouco antes dos 20 s em que o app desiste
  function original(u) {
    var m = /^http:\/\/127\.0\.0\.1:\d+\/p\?u=([^&]+)/.exec(u || '');
    try { return m ? decodeURIComponent(m[1]) : u; } catch (e) { return u; }
  }
  function canal() {
    var t = document.querySelector('.player .osd-title');
    return t ? t.textContent : '';
  }
  function anotar(nivel, evento, u, detalhe, status) {
    var base = window.__TVCOMUM_PONTE__;
    if (!base) { return; }
    var nome = canal(), motivo = nome && detalhe ? nome + ' · ' + detalhe : nome || detalhe || '';
    var q = 'nivel=' + nivel + '&evento=' + evento + '&url=' + encodeURIComponent(original(u || '').slice(0, 120)) +
      '&motivo=' + encodeURIComponent(motivo.slice(0, 200)) + (status ? '&status=' + status : '');
    try { var r = new XMLHttpRequest(); r.open('GET', base + '/log?' + q, true); r.send(null); } catch (e) { /* o log nunca quebra o app */ }
  }
  // Onde o <video> parou: sem isso "nada em 19 s" não diz se faltaram dados ou se não deu play.
  function estado(el) {
    var b = el.buffered, ate = b && b.length ? b.end(b.length - 1).toFixed(1) : '0';
    return 'readyState ' + el.readyState + ', rede ' + el.networkState + ', buffer ' + ate + ' s' + (el.paused ? ', pausado' : '');
  }
  function abrir(el, u) {
    // load() sem fonte é o desmonte, ou o mpegts.js limpando o <video> ao se anexar: não troca a tentativa
    if (!u) { return; }
    var id = (el._tentativa || 0) + 1;
    el._tentativa = id; el._origem = u; el._tocou = false;
    anotar('info', 'abrindo', u);
    setTimeout(function () {
      if (el._tentativa === id && !el._tocou && document.body.contains(el)) { anotar('warn', 'sem_imagem', u, 'nada em 19 s: ' + estado(el)); }
    }, PRAZO_SEM_IMAGEM);
  }
  function hls(u, d) {
    anotar('warn', 'erro_hls', u, d.type + ' ' + d.details, d.response && d.response.code);
  }
  // eventos de mídia não sobem pela árvore: só a fase de captura enxerga todos os players
  document.addEventListener('playing', function (e) {
    var el = e.target;
    if (el && el._origem && !el._tocou) { el._tocou = true; anotar('info', 'tocando', el._origem); }
  }, true);
  document.addEventListener('error', function (e) {
    var el = e.target;
    if (!el || !el._origem) { return; }
    var erro = el.error;
    anotar('warn', 'erro_player', el._origem, erro ? 'código ' + erro.code + ' ' + (erro.message || '') : 'falha do hls.js');
  }, true);
  window.addEventListener('error', function (e) {
    if (e.message) { anotar('error', 'erro_js', '', e.message); }
  });
  window.TVComumRegistro = { anotar: anotar, abrir: abrir, hls: hls };
})();
