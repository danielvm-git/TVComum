/* TVComum desktop — canais em MPEG-TS cru: o <video> do WebKit não toca, o mpegts.js sim (ES5). */
(function () {
  'use strict';
  var SYNC = 0x47, PACOTE = 188;   // todo pacote TS começa com 0x47 e tem 188 bytes
  function suportado() {
    return !!(window.mpegts && window.mpegts.getFeatureList().mseLivePlayback && window.fetch && window.AbortController);
  }
  // Só o que passa pela ponte (CORS liberado) e não é um arquivo que o <video> já toca.
  function candidato(el, u) {
    var base = window.__TVCOMUM_PONTE__;
    return el.tagName === 'VIDEO' && !!base && u.indexOf(base + '/p?u=') === 0 &&
      !/\.(mp4|m4v|webm|mkv|mp3|aac)(%3F|&|$)/i.test(u) && suportado();
  }
  function anotar(nivel, evento, u, detalhe, status) {
    if (window.TVComumRegistro) { window.TVComumRegistro.anotar(nivel, evento, u, detalhe, status); }
  }
  // Lê só o começo da resposta e responde se é TS; depois cancela o pedido.
  function espiar(u, sinal) {
    return window.fetch(u, { signal: sinal }).then(function (r) {
      if (!r.ok || !r.body) { anotar('warn', 'ts_sonda_recusada', u, 'sem corpo para ler', r.status); return false; }
      var leitor = r.body.getReader(), lidos = [];
      function ler() {
        return leitor.read().then(function (p) {
          if (p.value) { Array.prototype.push.apply(lidos, p.value.subarray(0, PACOTE + 1 - lidos.length)); }
          if (lidos.length <= PACOTE && !p.done) { return ler(); }
          return lidos[0] === SYNC && lidos[PACOTE] === SYNC;
        });
      }
      return ler();
    });
  }
  function soltar(el) {
    if (el._sonda) { el._sonda.abort(); el._sonda = null; }
    var p = el._ts;
    if (p) { el._ts = null; try { p.destroy(); } catch (e) { /* ok */ } }
  }
  // Falha do mpegts.js vira o mesmo evento "error" que o app já trata (tenta a próxima fonte).
  function falhar(el, u, tipo, detalhe) {
    anotar('warn', 'erro_ts', u, tipo + ' ' + detalhe);
    soltar(el);
    el.setAttribute('src', u);
    el.dispatchEvent(new Event('error'));
  }
  function tocar(el, u) {
    var M = window.mpegts;
    var p = M.createPlayer({ type: 'mpegts', isLive: true, url: u }, { lazyLoad: false, autoCleanupSourceBuffer: true });
    p.on(M.Events.ERROR, function (tipo, detalhe) { if (el._ts === p) { falhar(el, u, tipo, detalhe); } });
    p.on(M.Events.MEDIA_INFO, function (info) { anotar('info', 'ts_midia', u, info.mimeType); });
    p.on(M.Events.LOADING_COMPLETE, function () { anotar('warn', 'ts_fim', u, 'o servidor encerrou o fluxo'); });
    p.attachMediaElement(el);
    p.load();
    anotar('info', 'ts_carregando', u);
    el._ts = p;
  }
  // Decide entre o mpegts.js e o caminho normal (nativo) sem deixar o <video> começar antes.
  function abrir(el, u, nativo) {
    var sonda = new window.AbortController();
    el.removeAttribute('src');
    el._sonda = sonda;
    function seguir(ehTs) {
      if (el._sonda !== sonda) { return; }   // o player já foi desmontado ou trocou de fonte
      sonda.abort();
      el._sonda = null;
      anotar('info', ehTs ? 'ts_detectado' : 'ts_nao_e', u);
      if (ehTs) { tocar(el, u); return; }
      el.setAttribute('src', u);
      nativo.call(el);
    }
    espiar(u, sonda.signal).then(seguir, function (e) {
      if (el._sonda === sonda) { anotar('warn', 'ts_sonda_falhou', u, String(e)); }
      seguir(false);
    });
  }
  window.TVComumTs = { candidato: candidato, abrir: abrir, soltar: soltar };
})();
