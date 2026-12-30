/* TVComum web — toque (ES5): arrastar vira setas, botão Voltar e "toque para tocar". */
(function () {
  'use strict';
  var VOLTAR = 27, CIMA = 38, BAIXO = 40, ESQUERDA = 37, DIREITA = 39;
  var PASSO_X = 280, PASSO_Y = 260;   // em pontos do palco de 1920x1080: um cartão / uma fileira
  var gesto = null;

  function tecla(k) {
    if (document.onkeydown) { document.onkeydown({ keyCode: k, preventDefault: function () {} }); }
  }
  function escala() {
    var p = document.getElementById('stage');
    return (p && parseFloat(p.style.zoom)) || 1;
  }
  function tocando() { return /(^| )playing( |$)/.test(document.documentElement.className); }
  function fileiraDe(e) {
    while (e && e !== document.body && !/(^| )row( |$)/.test(e.className)) { e = e.parentNode; }
    return e && e !== document.body ? e : null;
  }
  // as setas agem na fileira em foco: antes de arrastar de lado, leva o foco à fileira tocada
  function focarFileira(alvo) {
    var destino = fileiraDe(alvo), foco = document.querySelector('.screen:not([hidden]) .focused');
    var origem = fileiraDe(foco), todas, passos, i;
    if (!destino || !origem || destino === origem) { return; }
    todas = [].filter.call(document.querySelectorAll('.screen:not([hidden]) .row'), function (r) {
      return r.offsetParent !== null && r.querySelector('.focusable');
    });
    passos = todas.indexOf(destino) - todas.indexOf(origem);
    for (i = 0; i < Math.abs(passos); i++) { tecla(passos > 0 ? BAIXO : CIMA); }
  }

  function comecar(ev) {
    var t = ev.touches[0];
    gesto = { x: t.clientX, y: t.clientY, eixo: '', alvo: ev.target };
  }
  function arrastar(ev) {
    var t = ev.touches[0], dx, dy, passo;
    if (!gesto) { return; }
    dx = t.clientX - gesto.x; dy = t.clientY - gesto.y;
    if (ev.cancelable) { ev.preventDefault(); }
    if (!gesto.eixo) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) { return; }
      gesto.eixo = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (gesto.eixo === 'x' && !tocando()) { focarFileira(gesto.alvo); }
    }
    passo = (gesto.eixo === 'x' ? PASSO_X : PASSO_Y) * escala();
    while (gesto.eixo === 'x' && Math.abs(dx) >= passo) {
      tecla(dx < 0 ? DIREITA : ESQUERDA);
      gesto.x += dx < 0 ? -passo : passo; dx = t.clientX - gesto.x;
    }
    while (gesto.eixo === 'y' && Math.abs(dy) >= passo) {
      tecla(dy < 0 ? BAIXO : CIMA);
      gesto.y += dy < 0 ? -passo : passo; dy = t.clientY - gesto.y;
    }
  }

  function botao(id, texto, estilo) {
    var b = document.createElement('button');
    b.id = id; b.type = 'button'; b.appendChild(document.createTextNode(texto));
    b.setAttribute('style', 'position:fixed;z-index:10000;border:0;border-radius:24px;color:#f2eee6;' +
      'background:rgba(40,36,32,.85);font:600 18px sans-serif;padding:12px 20px;' + estilo);
    b.hidden = true;
    document.body.appendChild(b);
    return b;
  }
  var voltar = botao('toque-voltar', '‹ Voltar', 'left:12px;bottom:12px');
  var tocar = botao('toque-tocar', '▶ Toque para tocar', 'left:50%;top:50%;margin:-24px 0 0 -110px;width:220px');
  var parado = null;

  voltar.onclick = function (ev) {
    ev.stopPropagation();
    var antes = tocando();
    tecla(VOLTAR);
    // no player o primeiro Voltar pode só esconder os controles
    if (antes && tocando()) { tecla(VOLTAR); }
  };
  tocar.onclick = function (ev) {
    ev.stopPropagation();
    tocar.hidden = true;
    if (parado) { var p = parado.play(); if (p && p['catch']) { p['catch'](function () {}); } }
  };
  // toque no vídeo (fora de um botão) mostra os controles
  document.addEventListener('click', function (ev) {
    if (tocando() && ev.target.tagName === 'VIDEO') { tecla(ESQUERDA); }
  }, true);

  // o iPad só toca com som depois de um toque: se o play() automático for barrado, pede o toque
  function conferir(ev) {
    var v = ev.target;
    setTimeout(function () {
      if (v.parentNode && v.paused && !v._jaTocou) { parado = v; tocar.hidden = false; }
    }, 800);
  }
  document.addEventListener('loadedmetadata', conferir, true);
  document.addEventListener('playing', function (ev) { ev.target._jaTocou = true; tocar.hidden = true; }, true);
  document.addEventListener('loadstart', function (ev) { ev.target._jaTocou = false; ev.target.setAttribute('playsinline', ''); }, true);

  setInterval(function () {
    var tela = document.querySelector('.screen:not([hidden])');
    voltar.hidden = !tela || /(^| )home( |$)/.test(tela.className);
    if (!tocando()) { tocar.hidden = true; }
  }, 300);

  // o app só centraliza o palco no redimensionamento; aqui a tela 4:3 já abre centralizada
  window.addEventListener('load', function () {
    if (window.TVComumDesktop) { window.TVComumDesktop.ajustarPalco(); }
  });

  document.body.setAttribute('style', 'touch-action:none;-webkit-user-select:none;-webkit-touch-callout:none');
  document.addEventListener('touchstart', comecar, { passive: true });
  document.addEventListener('touchmove', arrastar, { passive: false });
  document.addEventListener('touchend', function () { gesto = null; }, { passive: true });
}());
