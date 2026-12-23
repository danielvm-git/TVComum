/*
 * TVComum — versão para TVs Samsung com Orsay (séries E, F e H, 2012-2014).
 * JavaScript ES5 puro. Listas de TV do iptv-org e rádios do Radio Browser, renovadas pelo próprio app.
 * Sem closed caption: o modo legendas da versão Tizen depende do hls.js, que não roda neste navegador.
 * Navegação, armazenamento e players vêm da versão Orsay do AcervoTV.
 */
(function () {
  'use strict';

  // ================================================================ configuração

  var CFG = window.TVCOMUM_CONFIG || {};
  var PONTE = String(CFG.ponte || '').replace(/\/+$/, '');
  var VERSION = 'Orsay 1.2';
  var IPTV = 'https://iptv-org.github.io/iptv/';
  var IPTV_API = 'https://iptv-org.github.io/api/';
  var RB_HOSTS = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info'];
  var TTL = 12 * 3600 * 1000;
  var TTL_LONG = 7 * 24 * 3600 * 1000;
  var COLS = 6;
  var PAD = 96;
  var H = 1080;
  var ROW_MAX = 40;

  // Com a ponte ligada, todo endereço HTTPS passa pelo computador (a TV só precisa falar HTTP).
  // endereço original de uma URL que já passa pela ponte (ou null)
  function fromPonte(u) {
    if (!PONTE || String(u).indexOf(PONTE + '/p?') !== 0) return null;
    var m = /[?&]u=([^&]*)/.exec(u);
    return m ? decodeURIComponent(m[1]) : null;
  }
  function viaPonte(u) {
    if (!PONTE || !/^https:/i.test(u) || fromPonte(u)) return u;
    return PONTE + '/p?u=' + encodeURIComponent(u);
  }

  var CATEGORIES = [
    ['news', 'Notícias'], ['sports', 'Esportes'], ['movies', 'Filmes'], ['music', 'Música'],
    ['documentary', 'Documentários'], ['kids', 'Infantil'], ['culture', 'Cultura'], ['education', 'Educação'],
    ['entertainment', 'Entretenimento'], ['series', 'Séries'], ['comedy', 'Comédia'], ['classic', 'Clássicos'],
    ['science', 'Ciência'], ['cooking', 'Culinária'], ['travel', 'Viagem'], ['animation', 'Animação'],
    ['family', 'Família'], ['lifestyle', 'Estilo de vida'], ['outdoor', 'Ar livre'], ['relax', 'Relax'],
    ['religious', 'Religião'], ['business', 'Negócios'], ['legislative', 'Legislativo'], ['weather', 'Clima'],
    ['auto', 'Automóveis'], ['public', 'Públicas'], ['general', 'Geral'], ['shop', 'Compras']
  ];
  var TV_ROWS = [
    { title: 'Em português', path: 'languages/por.m3u' },
    { title: 'Notícias', path: 'categories/news.m3u' },
    { title: 'Notícias EUA', path: 'countries/us.m3u', group: 'news' },
    { title: 'Música', path: 'categories/music.m3u' },
    { title: 'Filmes', path: 'categories/movies.m3u' },
    { title: 'Documentários', path: 'categories/documentary.m3u' },
    { title: 'Esportes', path: 'categories/sports.m3u' },
    { title: 'Infantil', path: 'categories/kids.m3u' },
    { title: 'Cultura', path: 'categories/culture.m3u' }
  ];
  var RADIO_GENRES = [
    ['mpb', 'MPB'], ['samba', 'Samba'], ['bossa nova', 'Bossa nova'], ['jazz', 'Jazz'], ['classical', 'Clássica'],
    ['rock', 'Rock'], ['news', 'Notícias'], ['talk', 'Entrevistas e debates'], ['electronic', 'Eletrônica'],
    ['blues', 'Blues'], ['reggae', 'Reggae'], ['pop', 'Pop'], ['forro', 'Forró'], ['sertanejo', 'Sertanejo'],
    ['gospel', 'Gospel'], ['lounge', 'Lounge'], ['soul', 'Soul'], ['hip hop', 'Hip hop'], ['latin', 'Latina'],
    ['world music', 'World music'], ['ambient', 'Ambient'], ['oldies', 'Antigas'], ['80s', 'Anos 80'], ['public radio', 'Rádios públicas']
  ];
  var RADIO_ROWS = ['mpb', 'samba', 'jazz', 'classical', 'news', 'rock', 'electronic'];
  var PT_COUNTRIES = { br: 'Brasil', pt: 'Portugal', us: 'Estados Unidos', gb: 'Reino Unido', es: 'Espanha', fr: 'França', de: 'Alemanha', it: 'Itália', ar: 'Argentina', mx: 'México', uy: 'Uruguai', cl: 'Chile', co: 'Colômbia', pe: 'Peru', py: 'Paraguai', bo: 'Bolívia', ve: 'Venezuela', ca: 'Canadá', jp: 'Japão', ao: 'Angola', mz: 'Moçambique', cv: 'Cabo Verde', ru: 'Rússia', cn: 'China', 'in': 'Índia', za: 'África do Sul', nl: 'Holanda', be: 'Bélgica', ch: 'Suíça', at: 'Áustria', se: 'Suécia', no: 'Noruega', dk: 'Dinamarca', fi: 'Finlândia', ie: 'Irlanda', gr: 'Grécia', tr: 'Turquia', kr: 'Coreia do Sul', au: 'Austrália', nz: 'Nova Zelândia', cu: 'Cuba', ec: 'Equador' };

  // ================================================================ samsung (Orsay)

  var widgetAPI = null, pluginAPI = null, tvKey = null;
  try { widgetAPI = new Common.API.Widget(); } catch (e) { /* fora da TV */ }
  try { pluginAPI = new Common.API.Plugin(); } catch (e) { /* fora da TV */ }
  try { tvKey = new Common.API.TVKeyValue(); } catch (e) { /* fora da TV */ }
  var ON_TV = !!tvKey;

  var K = ON_TV ? {
    LEFT: tvKey.KEY_LEFT, RIGHT: tvKey.KEY_RIGHT, UP: tvKey.KEY_UP, DOWN: tvKey.KEY_DOWN,
    ENTER: tvKey.KEY_ENTER, BACK: tvKey.KEY_RETURN, EXIT: tvKey.KEY_EXIT,
    PLAY: tvKey.KEY_PLAY, PAUSE: tvKey.KEY_PAUSE, STOP: tvKey.KEY_STOP, FF: tvKey.KEY_FF, RW: tvKey.KEY_RW,
    RED: tvKey.KEY_RED, GREEN: tvKey.KEY_GREEN, YELLOW: tvKey.KEY_YELLOW, BLUE: tvKey.KEY_BLUE,
    CHUP: tvKey.KEY_CH_UP, CHDOWN: tvKey.KEY_CH_DOWN,
    BKSP: -1, PLAYPAUSE: -1
  } : {
    // no computador: setas, Enter, Esc/Backspace = Voltar, P = play/pausa, PageUp/PageDown = CH, ` vermelho, G verde, Y amarelo
    LEFT: 37, RIGHT: 39, UP: 38, DOWN: 40, ENTER: 13, BACK: 27, EXIT: -1,
    PLAY: -1, PAUSE: -1, STOP: -1, FF: 190, RW: 188,
    RED: 192, GREEN: 71, YELLOW: 89, BLUE: 66, BKSP: 8, PLAYPAUSE: 80, CHUP: 33, CHDOWN: 34
  };

  function exitApp() {
    try { widgetAPI.sendReturnEvent(); } catch (e) { /* fora da TV */ }
  }
  function screensaver(on) {
    try { if (on) pluginAPI.setOnScreenSaver(); else pluginAPI.setOffScreenSaver(); } catch (e) { /* ok */ }
  }

  // ================================================================ utilidades (ES5)

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.appendChild(document.createTextNode(String(text)));
    return e;
  }
  function setText(e, t) { while (e.firstChild) e.removeChild(e.firstChild); e.appendChild(document.createTextNode(String(t))); }
  function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); }
  function hasClass(e, c) { return (' ' + e.className + ' ').indexOf(' ' + c + ' ') >= 0; }
  function addClass(e, c) { if (!hasClass(e, c)) e.className = e.className ? e.className + ' ' + c : c; }
  function removeClass(e, c) {
    var s = ' ' + e.className + ' ';
    while (s.indexOf(' ' + c + ' ') >= 0) s = s.replace(' ' + c + ' ', ' ');
    e.className = s.replace(/^\s+|\s+$/g, '');
  }
  function toggleClass(e, c, on) { if (on) addClass(e, c); else removeClass(e, c); }
  function closest(e, c) { while (e && e.nodeType === 1) { if (hasClass(e, c)) return e; e = e.parentNode; } return null; }
  function contains(a, b) { while (b) { if (a === b) return true; b = b.parentNode; } return false; }
  function isHidden(e) { while (e && e.nodeType === 1) { if (e.hasAttribute('hidden')) return true; e = e.parentNode; } return false; }
  function hide(e, h) { if (h) e.setAttribute('hidden', 'hidden'); else e.removeAttribute('hidden'); }
  function each(list, fn) { for (var i = 0; i < list.length; i++) fn(list[i], i); }
  function filter(list, fn) { var o = []; for (var i = 0; i < list.length; i++) if (fn(list[i], i)) o.push(list[i]); return o; }
  function findIdx(list, fn) { for (var i = 0; i < list.length; i++) if (fn(list[i], i)) return i; return -1; }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function trim(s) { return String(s).replace(/^\s+|\s+$/g, ''); }
  function now() { return new Date().getTime(); }
  function setT(e, x, y) {
    var v = (x || y) ? 'translate(' + (x || 0) + 'px,' + (y || 0) + 'px)' : '';
    e.style.webkitTransform = v;
    e.style.transform = v;
  }
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast');
    setText(t, msg);
    addClass(t, 'show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { removeClass(t, 'show'); }, 2600);
  }

  // ================================================================ rede

  var Net = { ok: 0, fail: 0, lastError: '' };
  function xhr(url, opts, cb) {
    var r = new XMLHttpRequest(), done = false;
    r.open(opts.method || 'GET', url, true);
    if (opts.mime && r.overrideMimeType) r.overrideMimeType(opts.mime);
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { r.abort(); } catch (e) { /* ok */ }
      Net.fail++; Net.lastError = 'tempo esgotado: ' + url;
      cb(new Error('timeout'));
    }, opts.timeout || 25000);
    r.onreadystatechange = function () {
      if (r.readyState !== 4 || done) return;
      done = true;
      clearTimeout(timer);
      if ((r.status >= 200 && r.status < 300) || (r.status === 0 && r.responseText)) { Net.ok++; cb(null, r); }
      else { Net.fail++; Net.lastError = 'HTTP ' + r.status + ': ' + url; cb(new Error('HTTP ' + r.status)); }
    };
    try { r.send(null); } catch (e) { done = true; clearTimeout(timer); Net.fail++; Net.lastError = String(e); cb(e); }
  }
  function getJSON(url, cb) {
    xhr(url, {}, function (err, r) {
      if (err) return cb(err);
      var j;
      try { j = JSON.parse(r.responseText); } catch (e) { return cb(e); }
      cb(null, j);
    });
  }
  // ================================================================ armazenamento e cache

  var memStore = {};
  var Store = {
    get: function (k, d) {
      var v = null;
      try { v = window.localStorage.getItem('tvcomum.' + k); } catch (e) { v = memStore[k]; }
      if (v == null) v = memStore[k];
      if (v == null) return d;
      try { return JSON.parse(v); } catch (e) { return d; }
    },
    set: function (k, v) {
      var s = JSON.stringify(v);
      memStore[k] = s;
      try { window.localStorage.setItem('tvcomum.' + k, s); }
      catch (e) { Cache.trim(); try { window.localStorage.setItem('tvcomum.' + k, s); } catch (e2) { /* fica só na memória */ } }
    }
  };
  function lsKeys() {
    var out = [];
    try { for (var i = 0; i < window.localStorage.length; i++) out.push(window.localStorage.key(i)); } catch (e) { /* ok */ }
    return out;
  }
  var Settings = {
    get: function () {
      var s = Store.get('settings', {});
      return { country: s.country || 'br', hideFailed: s.hideFailed !== false };
    },
    set: function (patch) { var s = this.get(), k; for (k in patch) if (patch.hasOwnProperty(k)) s[k] = patch[k]; Store.set('settings', s); }
  };
  var cacheMem = {};
  var Cache = {
    get: function (key, ttl) {
      var v = cacheMem[key] || Store.get('c:' + key, null);
      if (!v) return null;
      cacheMem[key] = v;
      return { data: v.data, fresh: now() - v.t < ttl };
    },
    put: function (key, data) { var v = { t: now(), data: data }; cacheMem[key] = v; Store.set('c:' + key, v); },
    clear: function () {
      var k;
      for (k in cacheMem) if (cacheMem.hasOwnProperty(k)) delete cacheMem[k];
      each(lsKeys(), function (x) { if (x && x.indexOf('tvcomum.c:') === 0) { try { window.localStorage.removeItem(x); } catch (e) { /* ok */ } } });
    },
    trim: function () {
      var keys = filter(lsKeys(), function (x) { return x && x.indexOf('tvcomum.c:') === 0; });
      var withT = [];
      each(keys, function (x) { var t = 0; try { t = JSON.parse(window.localStorage.getItem(x)).t; } catch (e) { /* ok */ } withT.push([x, t]); });
      withT.sort(function (a, b) { return a[1] - b[1]; });
      for (var i = 0; i < Math.ceil(withT.length / 2); i++) { try { window.localStorage.removeItem(withT[i][0]); } catch (e) { /* ok */ } }
    }
  };
  // devolve o cache na hora e renova em segundo plano se estiver velho
  function cached(key, ttl, loader, cb) {
    var c = Cache.get(key, ttl);
    if (c) {
      cb(null, c.data);
      if (!c.fresh) loader(function (err, d) { if (!err) Cache.put(key, d); });
      return;
    }
    loader(function (err, d) { if (err) { cb(err); return; } Cache.put(key, d); cb(null, d); });
  }

  function compact(item) { var o = {}, k; for (k in item) if (item.hasOwnProperty(k) && k.charAt(0) !== '_') o[k] = item[k]; return o; }
  var Lists = {
    favs: function (kind) { return Store.get('fav:' + kind, []); },
    isFav: function (item) { return findIdx(this.favs(item.kind), function (x) { return x.id === item.id; }) >= 0; },
    toggleFav: function (item) {
      var a = this.favs(item.kind), i = findIdx(a, function (x) { return x.id === item.id; });
      if (i >= 0) a.splice(i, 1); else a.unshift(compact(item));
      Store.set('fav:' + item.kind, a);
      return i < 0;
    },
    recents: function (kind) { return Store.get('rec:' + kind, []); },
    addRecent: function (item) {
      var a = filter(this.recents(item.kind), function (x) { return x.id !== item.id; });
      a.unshift(compact(item));
      Store.set('rec:' + item.kind, a.slice(0, 30));
    }
  };
  // Falhas por endereço: guarda as datas das últimas falhas e só conta as dos últimos 3 dias.
  var FAIL_WINDOW = 3 * 24 * 3600 * 1000;
  var Fail = {
    all: function () { return Store.get('fail2', {}); },
    recent: function (map, url) { var t0 = now(); return filter(map[url] || [], function (t) { return t0 - t < FAIL_WINDOW; }); },
    mark: function (url) { var a = this.all(); a[url] = this.recent(a, url).concat(now()).slice(-5); this.save(a); },
    ok: function (url) { var a = this.all(); if (a[url]) { delete a[url]; this.save(a); } },
    save: function (a) {
      var self = this, last = function (k) { return a[k][a[k].length - 1] || 0; };
      var keys = Object.keys(a).sort(function (x, y) { return last(y) - last(x); });
      each(keys, function (k, i) { if (i >= 600 || !self.recent(a, k).length) delete a[k]; });
      Store.set('fail2', a);
    },
    clear: function () { Store.set('fail2', {}); },
    // um item está "fora do ar" se todas as fontes falharam 2+ vezes nos últimos 3 dias
    isDead: function (item, map) {
      map = map || this.all();
      var urls = item.kind === 'tv' ? item.streams.map(function (s) { return s.url; }) : [item.url];
      if (!urls.length) return false;
      for (var i = 0; i < urls.length; i++) if (this.recent(map, urls[i]).length < 2) return false;
      return true;
    }
  };

  // Endereços da rede de casa (roteador, câmeras...) vindos das listas públicas são ignorados
  function isLocalUrl(u) {
    var m = /^(https?):\/\/(?:[^@\/?#]*@)?(\[[^\]]*\]|[^:\/?#]*)/i.exec(String(u || ''));
    if (!m) return true;
    var h = m[2].toLowerCase().replace(/\.$/, '');
    if (h.charAt(0) === '[') {
      h = h.slice(1, -1);
      return h === '::1' || h === '::' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^::ffff:/.test(h) || /^64:ff9b:/.test(h);
    }
    if (!h || h === 'localhost' || h.indexOf('.') < 0 || /\.(local|localhost|lan|home|internal|intranet|localdomain|home\.arpa)$/.test(h)) return true;
    var p = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
    if (p) {
      var a = +p[1], b = +p[2];
      return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
    }
    return /^[0-9a-fx.]+$/.test(h);   // formas numéricas estranhas (0x7f.1, 2130706433)
  }
  function safeUrl(u) { return u && !isLocalUrl(u) ? u : ''; }

  // Antes de dar um canal ou rádio como fora do ar, confere se a TV está com internet
  var onlineCache = { t: 0, ok: true };
  function checkOnline(cb) {
    if (navigator.onLine === false) { cb(false); return; }
    if (now() - onlineCache.t < 30000) { cb(onlineCache.ok); return; }
    xhr(viaPonte(IPTV_API + 'countries.json?online=' + now()), { timeout: 8000 }, function (err) {
      onlineCache = { t: now(), ok: !err };
      cb(!err);
    });
  }

  // Cada tentativa de reprodução tem seu próprio player e seus próprios avisos: um aviso que chega
  // de uma tentativa antiga (canal anterior, fonte anterior) é ignorado.
  function guardCb(cb, isCurrent) {
    var g = {};
    each(Object.keys(cb), function (k) { g[k] = function () { if (isCurrent()) return cb[k].apply(cb, arguments); return undefined; }; });
    return g;
  }
  function uniq(a) { var seen = {}; return filter(a, function (x) { if (seen[x]) return false; seen[x] = 1; return true; }); }

  function visibleItems(items) {
    if (!Settings.get().hideFailed) return items;
    var map = Fail.all();
    return filter(items, function (x) { return !Fail.isDead(x, map); });
  }

  // ================================================================ listas de TV (iptv-org) e rádios (Radio Browser)

  function norm(s) {
    s = String(s || '').toLowerCase();
    var from = 'áàâãäéèêëíìîïóòôõöúùûüçñ', to = 'aaaaaeeeeiiiiooooouuuucn', out = '';
    for (var i = 0; i < s.length; i++) { var j = from.indexOf(s.charAt(i)); out += j >= 0 ? to.charAt(j) : s.charAt(i); }
    return out;
  }
  function initials(n) {
    var w = trim(String(n || '?').replace(/[^A-Za-z0-9À-ÿ ]/g, ' ')).split(/\s+/);
    return ((w[0] || '?').charAt(0) + (w[1] ? w[1].charAt(0) : '')).toUpperCase();
  }

  function parseM3U(text) {
    var lines = text.replace(/\r/g, '').split('\n'), byKey = {}, order = [], cur = null, opts = {};
    for (var i = 0; i < lines.length; i++) {
      var line = trim(lines[i]);
      if (!line) continue;
      if (line.indexOf('#EXTINF') === 0) {
        var m = line.match(/^#EXTINF:\s*-?\d+(?:\.\d+)?((?:\s+[\w-]+="[^"]*")*)\s*,(.*)$/);
        if (!m) { cur = null; continue; }
        var attrs = {};
        m[1].replace(/([\w-]+)="([^"]*)"/g, function (all, k, v) { attrs[k] = v; return ''; });
        cur = { attrs: attrs, raw: trim(m[2]) };
        opts = {};
      } else if (line.indexOf('#EXTVLCOPT:') === 0) {
        var o = line.match(/^#EXTVLCOPT:http-(referrer|user-agent)=(.*)$/);
        if (o) opts[o[1] === 'referrer' ? 'ref' : 'ua'] = trim(o[2]);
      } else if (line.charAt(0) !== '#' && cur && isLocalUrl(line)) {
        cur = null;
      } else if (line.charAt(0) !== '#' && cur) {
        var labels = [], q = '';
        var name = cur.raw.replace(/\[([^\]]+)\]/g, function (a, l) { labels.push(trim(l)); return ''; });
        name = trim(name.replace(/\((\d{3,4}[pi])\)/i, function (a, x) { q = x; return ''; }).replace(/\s+/g, ' '));
        var id = cur.attrs['tvg-id'] || norm(name);
        var st = { url: line, q: q };
        if (opts.ua) st.ua = opts.ua;
        if (opts.ref) st.ref = opts.ref;
        var item = byKey[id];
        if (!item) {
          item = { kind: 'tv', id: id, name: name, logo: safeUrl(cur.attrs['tvg-logo']), group: cur.attrs['group-title'] || '', labels: labels, streams: [] };
          byKey[id] = item;
          order.push(id);
        }
        item.streams.push(st);
        cur = null;
      }
    }
    function qn(s) { var n = parseInt(s.q, 10) || 0; return n > 720 ? 300 : n; }   // TVs antigas: até 720p primeiro
    return order.map(function (k) {
      var c = byKey[k];
      c.streams.sort(function (a, b) { return ((a.ref || a.ua) ? 1 : 0) - ((b.ref || b.ua) ? 1 : 0) || qn(b) - qn(a); });
      return c;
    });
  }
  function byGroup(items, group) {
    return filter(items, function (x) {
      var gs = String(x.group || '').toLowerCase().split(';');
      for (var i = 0; i < gs.length; i++) if (trim(gs[i]) === group) return true;
      return false;
    });
  }
  var TV = {
    playlist: function (path, cb) {
      cached('m3u:' + path, TTL, function (done) {
        xhr(viaPonte(IPTV + path), { timeout: 45000 }, function (err, r) { if (err) done(err); else done(null, parseM3U(r.responseText)); });
      }, cb);
    },
    countries: function (cb) {
      cached('countries', TTL_LONG, function (done) {
        getJSON(viaPonte(IPTV_API + 'countries.json'), function (err, a) {
          if (err) { done(err); return; }
          var out = [];
          each(a, function (c) { if (c.code) out.push({ code: String(c.code).toLowerCase(), name: c.name }); });
          done(null, out);
        });
      }, cb);
    },
    countryName: function (code, cb) {
      if (PT_COUNTRIES[code]) { cb(PT_COUNTRIES[code]); return; }
      this.countries(function (err, list) {
        var i = err ? -1 : findIdx(list, function (x) { return x.code === code; });
        cb(i >= 0 ? list[i].name : code.toUpperCase());
      });
    }
  };
  function countryLabel(c) { return PT_COUNTRIES[c.code] || c.name; }

  var Radio = {
    hosts: RB_HOSTS.slice().sort(function () { return Math.random() - 0.5; }),
    get: function (path, cb) {
      var hosts = this.hosts, self = this, i = 0;
      function tryNext() {
        if (i >= hosts.length) { cb(new Error('Radio Browser fora do ar')); return; }
        var h = hosts[i++];
        getJSON(viaPonte('https://' + h + path), function (err, j) {
          if (err) { tryNext(); return; }
          if (i > 1) self.hosts = hosts.slice(i - 1).concat(hosts.slice(0, i - 1));
          cb(null, j);
        });
      }
      tryNext();
    },
    toItem: function (s) {
      var tags = [];
      each(String(s.tags || '').split(','), function (t) { t = trim(t); if (t && tags.length < 6) tags.push(t); });
      return {
        kind: 'radio', id: s.stationuuid, name: trim(s.name || ''), logo: safeUrl(s.favicon), url: safeUrl(s.url_resolved || s.url),
        tags: tags, cc: String(s.countrycode || '').toLowerCase(), country: s.country || '', codec: s.codec || '', bitrate: s.bitrate || 0, hls: !!s.hls
      };
    },
    search: function (params, cb, key) {
      var q = { hidebroken: 'true', order: 'clickcount', reverse: 'true', limit: '60' }, k;
      for (k in params) if (params.hasOwnProperty(k)) q[k] = params[k];
      var qs = [];
      for (k in q) if (q.hasOwnProperty(k)) qs.push(k + '=' + encodeURIComponent(q[k]));
      var self = this;
      function loader(done) {
        self.get('/json/stations/search?' + qs.join('&'), function (err, a) {
          if (err) { done(err); return; }
          var seen = {}, out = [];
          each(a, function (s) {
            var it = self.toItem(s), nk = norm(it.name);
            if (!it.url || seen[nk]) return;
            seen[nk] = 1;
            out.push(it);
          });
          done(null, out);
        });
      }
      if (key) cached('rb:' + key, TTL, loader, cb); else loader(cb);
    },
    click: function (id) { this.get('/json/url/' + encodeURIComponent(id), function () { /* só estatística */ }); },
    countries: function (cb) {
      var self = this;
      cached('rbcountries', TTL_LONG, function (done) {
        self.get('/json/countrycodes?hidebroken=true&order=stationcount&reverse=true', function (err, a) {
          if (err) { done(err); return; }
          var out = [];
          each(a, function (c) { if (c.name && c.stationcount > 0) out.push({ code: c.name.toLowerCase(), n: c.stationcount }); });
          done(null, out);
        });
      }, cb);
    }
  };

  // ================================================================ foco e navegação

  var Focus = {
    root: null,
    cur: null,
    rows: function () {
      if (!this.root) return [];
      return filter(this.root.querySelectorAll('.row'), function (r) { return !isHidden(r) && r.querySelector('.focusable'); });
    },
    items: function (row) { return filter(row.querySelectorAll('.focusable'), function (e) { return !isHidden(e); }); },
    first: function () { var r = this.rows(); return r.length ? this.items(r[0])[0] : null; },
    set: function (t) {
      if (!t) t = this.first();
      if (!t) return;
      if (this.cur && this.cur !== t) removeClass(this.cur, 'focused');
      this.cur = t;
      addClass(t, 'focused');
      var row = closest(t, 'row');
      if (row) row.setAttribute('data-idx', String(this.items(row).indexOf(t)));
      this.reveal(t);
      paintAround(row);
      if (t._onFocus) t._onFocus();
    },
    reveal: function (t) {
      var rail = closest(t, 'rail');
      if (rail && rail.getAttribute('data-fit')) {
        // fileira de filtros: só rola quando o botão sairia da área visível
        var w = rail.parentNode.clientWidth, x = +(rail.getAttribute('data-x') || 0);
        if (t.offsetLeft + t.offsetWidth - x > w) x = t.offsetLeft + t.offsetWidth - w + 40;
        if (t.offsetLeft < x) x = Math.max(0, t.offsetLeft - 40);
        rail.setAttribute('data-x', String(x));
        setT(rail, -x, 0);
      } else if (rail) {
        var pad = +(rail.getAttribute('data-pad') || 0);
        if (!pad) { pad = parseFloat(window.getComputedStyle(rail).paddingLeft) || PAD; rail.setAttribute('data-pad', String(pad)); }
        setT(rail, -Math.max(0, t.offsetLeft - pad), 0);
      }
      var row = closest(t, 'row'), sc = closest(t, 'scroller');
      if (!row || !sc) return;
      var rows = this.rows(), idx = rows.indexOf(row), cur = +(sc.getAttribute('data-y') || 0), y;
      if (idx <= 0) y = 0;
      else if (sc.getAttribute('data-mode') === 'visible') {
        var rt = row.offsetTop, rb = rt + row.offsetHeight;
        if (rb - rt > H - 120) y = rt - 60;
        else if (rb - cur > H - 40) y = rb - H + 40;
        else if (rt - cur < 40) y = rt - 40;
        else y = cur;
      } else y = row.offsetTop - +(sc.getAttribute('data-top') || 150);
      y = Math.max(0, Math.min(y, Math.max(0, sc.offsetHeight - H)));
      sc.setAttribute('data-y', String(y));
      setT(sc, 0, -y);
    },
    move: function (dir) {
      var cur = this.cur && this.root && contains(this.root, this.cur) ? this.cur : null;
      if (!cur) { this.set(null); return; }
      var row = closest(cur, 'row'), rows = this.rows(), ri = rows.indexOf(row), items, ni;
      if (dir === 'left' || dir === 'right') {
        items = this.items(row);
        ni = items.indexOf(cur) + (dir === 'right' ? 1 : -1);
        if (ni >= 0 && ni < items.length) this.set(items[ni]);
        return;
      }
      var ti = ri + (dir === 'down' ? 1 : -1);
      if (ti < 0 || ti >= rows.length) return;
      var target = rows[ti];
      items = this.items(target);
      var pick;
      if (hasClass(target, 'carousel')) pick = items[Math.min(+(target.getAttribute('data-idx') || 0), items.length - 1)];
      else {
        var cx = center(cur);
        pick = items[0];
        each(items, function (e) { if (Math.abs(center(e) - cx) < Math.abs(center(pick) - cx)) pick = e; });
      }
      this.set(pick);
    }
  };
  function center(e) { var r = e.getBoundingClientRect(); return r.left + r.width / 2; }

  // ================================================================ pilha de telas

  var App = {
    stage: null,
    stack: [],
    userActed: false,
    top: function () { return this.stack[this.stack.length - 1]; },
    push: function (s) {
      var prev = this.top();
      if (prev) {
        prev.lastFocus = Focus.cur;
        if (Focus.cur) removeClass(Focus.cur, 'focused');
        if (!s.overlay) { hide(prev.el, true); if (prev.onHide) prev.onHide(); }
      }
      this.stack.push(s);
      this.stage.appendChild(s.el);
      hide(s.el, false);
      Focus.root = s.el;
      Focus.cur = null;
      if (s.onShow) s.onShow(true);
      if (!Focus.cur) Focus.set(s.initialFocus ? s.initialFocus() : null);
    },
    pop: function () {
      if (this.stack.length <= 1) { exitApp(); return; }
      var s = this.stack.pop();
      s.destroyed = true;
      if (s.onHide) s.onHide();
      if (s.el.parentNode) s.el.parentNode.removeChild(s.el);
      var t = this.top();
      hide(t.el, false);
      Focus.root = t.el;
      Focus.cur = null;
      if (t.onShow && !s.overlay) t.onShow(false);
      var lf = t.lastFocus;
      if (lf && (!contains(t.el, lf) || isHidden(lf))) {
        var key = lf.getAttribute('data-key'), found = null;
        if (key) each(t.el.querySelectorAll('.focusable'), function (e) { if (!found && e.getAttribute('data-key') === key && !isHidden(e)) found = e; });
        lf = found;
      }
      Focus.set(lf);
    }
  };

  // ================================================================ componentes

  function icon(name) {
    var s = el('span', 'i i-' + name);
    if (name === 'cc') s.appendChild(document.createTextNode('CC'));
    if (name === 'plus') { s.className = 'i i-txt'; s.appendChild(document.createTextNode('+')); }
    if (name === 'check') { s.className = 'i i-txt'; s.appendChild(document.createTextNode('\u2713')); }
    if (name === 'back') { s.className = 'i i-txt'; s.appendChild(document.createTextNode('\u2190')); }
    return s;
  }
  function button(label, onSelect, iconName, key) {
    var b = el('div', 'btn focusable');
    if (iconName) b.appendChild(icon(iconName));
    b.appendChild(el('span', 'lbl', label));
    b._onSelect = onSelect;
    if (key) b.setAttribute('data-key', key);
    return b;
  }
  function setBtnLabel(b, t) { setText(b.querySelector('.lbl'), t); }
  // ================================================================ logotipos carregados aos poucos

  // O logotipo só é pedido quando o card fica perto do foco; se falhar, ficam as iniciais.
  function paintCard(c) {
    var u = c.getAttribute('data-img');
    if (!u) return;
    c.removeAttribute('data-img');
    var th = c.firstChild, img = document.createElement('img');
    img.onload = function () { var ini = th.querySelector('.initials'); if (ini) hide(ini, true); };
    img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
    img.src = viaPonte(u);
    th.appendChild(img);
  }
  function paintRow(row, upto) {
    var cards = row.querySelectorAll('.lcard');
    for (var i = 0; i < cards.length && i <= upto; i++) paintCard(cards[i]);
  }
  function paintAround(row) {
    if (!row || !Focus.root) return;
    var rows = Focus.rows(), ri = rows.indexOf(row);
    for (var i = Math.max(0, ri - 1); i < rows.length && i <= ri + 2; i++) paintRow(rows[i], +(rows[i].getAttribute('data-idx') || 0) + 7);
  }

  // ================================================================ cards e fileiras

  function subtitleOf(item) {
    if (item.kind === 'tv') {
      var q = item.streams && item.streams[0] && item.streams[0].q;
      var parts = filter([q, (item.labels || []).join(' · ')], function (x) { return !!x; });
      return parts.join(' · ') || filter(String(item.group || '').split(';'), function (g) { g = trim(g); return g && g !== 'Undefined'; })
        .map(function (g) { g = trim(g); return CAT_LABELS[g.toLowerCase()] || g; }).join(', ');
    }
    return filter([(item.tags || []).slice(0, 3).join(', '), item.codec && item.bitrate ? item.codec + ' ' + item.bitrate + 'k' : ''], function (x) { return !!x; }).join(' · ');
  }
  function itemCard(item, list, index, ctx, failMap) {
    var c = el('div', 'lcard focusable');
    c.setAttribute('data-key', item.kind + ':' + item.id);
    var th = el('div', 'lthumb');
    th.appendChild(el('span', 'initials', initials(item.name)));
    if (item.kind === 'tv' && item.labels && item.labels.length) th.appendChild(el('span', 'badge', item.labels[0]));
    c.appendChild(th);
    if (item.logo) c.setAttribute('data-img', item.logo);
    c.appendChild(el('div', 'ctitle', item.name));
    c.appendChild(el('div', 'csub', subtitleOf(item)));
    if (Fail.isDead(item, failMap)) addClass(c, 'dead');
    c._onSelect = function () { App.push(item.kind === 'tv' ? TvPlayer(list, index, ctx) : RadioPlayer(list, index, ctx)); };
    return c;
  }

  function Shelf(title, load, opts) {
    opts = opts || {};
    var row = el('div', 'row carousel shelf');
    var h2 = el('h2', 'shelf-title', title);
    row.appendChild(h2);
    var track = el('div', 'track'), rail = el('div', 'rail');
    track.appendChild(rail);
    row.appendChild(track);
    var gen = 0;
    function render() {
      var my = ++gen;
      clear(rail);
      setT(rail, 0, 0);
      row.removeAttribute('data-idx');
      if (!opts.instant) rail.appendChild(el('div', 'shelf-msg', 'Carregando…'));
      load(function (err, items) {
        if (my !== gen) return;
        clear(rail);
        if (err) {
          hide(row, false);
          rail.appendChild(el('div', 'shelf-msg', 'Não foi possível carregar esta fileira agora.'));
          if (opts.onLoaded) opts.onLoaded(false);
          return;
        }
        var list = opts.keepAll ? (items || []) : visibleItems(items || []), shown = list.slice(0, opts.max || ROW_MAX), failMap = Fail.all();
        each(shown, function (it, i) { rail.appendChild(itemCard(it, list, i, { title: title }, failMap)); });
        if (opts.more && list.length > shown.length) {
          var m = button('Ver todos (' + list.length + ')', opts.more, null, 'more:' + title);
          addClass(m, 'more-btn');
          rail.appendChild(m);
        }
        hide(row, !shown.length);
        paintRow(row, 6);
        if (opts.onLoaded) opts.onLoaded(true);
      });
    }
    return { el: row, render: render, setTitle: function (t) { setText(h2, t); } };
  }

  // ================================================================ tela inicial

  function HomeScreen() {
    var root = el('div', 'screen home');
    var sc = el('div', 'scroller');
    sc.setAttribute('data-top', '190');
    var header = el('div', 'row header');
    header.appendChild(el('span', 'logo', 'TVComum'));
    var tabTv = button('TV', function () { setMode('tv'); }, null, 'tab:tv');
    var tabRadio = button('Rádio', function () { setMode('radio'); }, null, 'tab:radio');
    addClass(tabTv, 'tab'); addClass(tabRadio, 'tab');
    header.appendChild(tabTv); header.appendChild(tabRadio);
    var sbox = el('div', 'searchbox focusable');
    sbox.setAttribute('data-key', 'search');
    sbox.appendChild(icon('search'));
    var sph = el('span', 'ph', '');
    sbox.appendChild(sph);
    sbox._onSelect = function () { App.push(SearchScreen(mode)); };
    header.appendChild(sbox);
    root.appendChild(header);
    root.appendChild(sc);

    var screen = { el: root };
    var mode = Store.get('mode', 'tv'), shelves = [], results = { ok: 0, fail: 0 };
    var notice = el('div', 'notice');

    function onLoaded(ok) {
      if (ok === true) results.ok++; else if (ok === false) results.fail++;
      if (results.fail >= 3 && !results.ok) {
        setText(notice, 'Não consegui baixar as listas. Confira a internet da TV. Se ela estiver funcionando, '
          + 'é provável que esta TV não aceite as conexões seguras (HTTPS) atuais: rode a ponte no computador '
          + '(python3 ponte.py) e ponha o endereço dela em TVComum/js/config.js no pendrive.');
        hide(notice, false);
      }
      if (App.userActed || App.top() !== screen) return;
      var c = null;
      each(sc.querySelectorAll('.shelf'), function (s) { if (!c && !isHidden(s)) c = s.querySelector('.lcard'); });
      if (c && Focus.cur !== c) Focus.set(c);
    }
    function setMode(m) {
      if (m === mode && shelves.length) return;
      mode = m;
      Store.set('mode', m);
      build();
      Focus.set(m === 'tv' ? tabTv : tabRadio);
    }
    function addShelf(title, load, opts) { opts = opts || {}; if (!opts.onLoaded) opts.onLoaded = onLoaded; var s = Shelf(title, load, opts); shelves.push(s); return s; }
    function build() {
      clear(sc);
      sc.setAttribute('data-y', '0');
      setT(sc, 0, 0);
      toggleClass(tabTv, 'active', mode === 'tv');
      toggleClass(tabRadio, 'active', mode === 'radio');
      setText(sph, mode === 'tv' ? 'Buscar canais de TV…' : 'Buscar rádios…');
      results = { ok: 0, fail: 0 };
      hide(notice, true);
      sc.appendChild(notice);
      var st = Settings.get(), explore = el('div', 'row explore');
      shelves = [];
      var cc = st.country;
      if (mode === 'tv') {
        explore.appendChild(button('Países', function () { App.push(CountriesScreen('tv')); }, null, 'x:countries'));
        explore.appendChild(button('Categorias', function () { App.push(CategoriesScreen()); }, null, 'x:cats'));
        explore.appendChild(button('Atualizar listas', refreshAll, null, 'x:refresh'));
        explore.appendChild(button('Ajustes', function () { App.push(SettingsScreen()); }, null, 'x:settings'));
        addShelf('Favoritos', function (cb) { cb(null, Lists.favs('tv')); }, { instant: true, keepAll: true, onLoaded: function () { onLoaded(null); } });
        addShelf('Assistidos recentemente', function (cb) { cb(null, Lists.recents('tv')); }, { instant: true, keepAll: true, onLoaded: function () { onLoaded(null); } });
        var cload = function (cb) { TV.playlist('countries/' + cc + '.m3u', cb); };
        var cs = addShelf(cc.toUpperCase(), cload, { more: function () { App.push(ListScreen('tv', PT_COUNTRIES[cc] || cc.toUpperCase(), cload)); } });
        TV.countryName(cc, function (n) { cs.setTitle(n); });
        each(TV_ROWS, function (r) {
          var load = function (cb) { TV.playlist(r.path, r.group ? function (err, items) { cb(err, items && byGroup(items, r.group)); } : cb); };
          addShelf(r.title, load, { more: function () { App.push(ListScreen('tv', r.title, load)); } });
        });
      } else {
        explore.appendChild(button('Países', function () { App.push(CountriesScreen('radio')); }, null, 'x:countries'));
        explore.appendChild(button('Gêneros', function () { App.push(GenresScreen()); }, null, 'x:genres'));
        explore.appendChild(button('Atualizar listas', refreshAll, null, 'x:refresh'));
        explore.appendChild(button('Ajustes', function () { App.push(SettingsScreen()); }, null, 'x:settings'));
        addShelf('Favoritas', function (cb) { cb(null, Lists.favs('radio')); }, { instant: true, keepAll: true, onLoaded: function () { onLoaded(null); } });
        addShelf('Ouvidas recentemente', function (cb) { cb(null, Lists.recents('radio')); }, { instant: true, keepAll: true, onLoaded: function () { onLoaded(null); } });
        var ts = addShelf('Mais ouvidas', function (cb) { Radio.search({ countrycode: cc.toUpperCase() }, cb, 'cc:' + cc); }, {
          more: function () { App.push(ListScreen('radio', 'Rádios · ' + cc.toUpperCase(), function (cb) { Radio.search({ countrycode: cc.toUpperCase(), limit: '200' }, cb, 'ccall:' + cc); })); }
        });
        TV.countryName(cc, function (n) { ts.setTitle('Mais ouvidas · ' + n); });
        addShelf('Em alta no mundo', function (cb) { Radio.search({ order: 'clicktrend', limit: '40' }, cb, 'trend'); });
        each(RADIO_ROWS, function (tag) {
          var gi = findIdx(RADIO_GENRES, function (g) { return g[0] === tag; }), label = gi >= 0 ? RADIO_GENRES[gi][1] : tag;
          addShelf(label, function (cb) { Radio.search({ tag: tag }, cb, 'tag:' + tag); }, {
            more: function () { App.push(ListScreen('radio', label, function (cb) { Radio.search({ tag: tag, limit: '200' }, cb, 'tagall:' + tag); })); }
          });
        });
      }
      sc.appendChild(explore);
      each(shelves, function (s, i) { sc.appendChild(s.el); setTimeout(function () { s.render(); }, i < 3 ? 0 : 250 * i); });
    }
    function refreshAll() {
      Cache.clear();
      toast('Baixando as listas de novo…');
      build();
      var r = null;
      each(sc.querySelectorAll('.focusable'), function (b) { if (!r && b.getAttribute('data-key') === 'x:refresh') r = b; });
      Focus.set(r);
    }
    screen.onShow = function (first) {
      if (first) build();
      else if (shelves.length >= 2) { shelves[0].render(); shelves[1].render(); }
    };
    screen.onKey = function (k) {
      if (k === K.BACK && !contains(header, Focus.cur)) {
        sc.setAttribute('data-y', '0');
        setT(sc, 0, 0);
        Focus.set(mode === 'tv' ? tabTv : tabRadio);
        return true;
      }
      return false;
    };
    screen.rebuild = function () { build(); if (App.top() === screen) Focus.set(mode === 'tv' ? tabTv : tabRadio); };
    screen.initialFocus = function () { return mode === 'tv' ? tabTv : tabRadio; };
    return screen;
  }

  // ================================================================ grade (listas completas)

  // ---- filtros combinados nas listas (ex.: Brasil + Comédia)
  var CAT_LABELS = {};
  each(CATEGORIES, function (c) { CAT_LABELS[c[0]] = c[1]; });
  var countryNames = {};
  function countryLabelFor(code) { return PT_COUNTRIES[code] || countryNames[code] || code.toUpperCase(); }
  // o país do canal vem do tvg-id do iptv-org, ex.: "TVCultura.br@SD"
  function tvCountry(item) { var m = /\.([a-z]{2})(?:@|$)/i.exec(item.id || ''); return m ? m[1].toLowerCase() : ''; }
  function facetsFor(kind) {
    if (kind === 'tv') return [
      { key: 'cat', label: 'Categoria', all: 'Todas',
        values: function (x) { return filter(String(x.group || '').toLowerCase().split(';').map(trim), function (g) { return g && g !== 'undefined'; }); },
        name: function (v) { return CAT_LABELS[v] || v.charAt(0).toUpperCase() + v.slice(1); } },
      { key: 'cc', label: 'País', all: 'Todos', values: function (x) { var c = tvCountry(x); return c ? [c] : []; }, name: countryLabelFor }
    ];
    return [
      { key: 'genre', label: 'Gênero', all: 'Todos',
        values: function (x) {
          var t = (x.tags || []).map(function (v) { return v.toLowerCase(); });
          return filter(RADIO_GENRES, function (g) { return t.indexOf(g[0]) >= 0; }).map(function (g) { return g[0]; });
        },
        name: function (v) { var i = findIdx(RADIO_GENRES, function (g) { return g[0] === v; }); return i >= 0 ? RADIO_GENRES[i][1] : v; } },
      { key: 'cc', label: 'País', all: 'Todos', values: function (x) { return x.cc ? [x.cc] : []; }, name: countryLabelFor }
    ];
  }

  function ListScreen(kind, title, load) {
    var root = el('div', 'screen list');
    var sc = el('div', 'scroller');
    sc.setAttribute('data-mode', 'visible');
    root.appendChild(sc);
    sc.appendChild(el('h1', 'list-title', title));
    var sub = el('div', 'list-sub', 'Carregando…');
    sc.appendChild(sub);
    var facetBox = el('div', 'facets');
    sc.appendChild(facetBox);
    var grid = el('div', 'grid');
    sc.appendChild(grid);
    var screen = { el: root }, facets = facetsFor(kind), sel = {};
    var base = [], all = [], shown = 0, hiddenN = 0;
    function appendMore() {
      var failMap = Fail.all(), next = all.slice(shown, shown + COLS * 6);
      each(next, function (it) {
        var row = grid.lastChild;
        if (!row || row.childNodes.length >= COLS) { row = el('div', 'row grid-row'); grid.appendChild(row); }
        var idx = shown++, c = itemCard(it, all, idx, { title: title }, failMap);
        c._onFocus = function () { if (idx >= shown - COLS * 2 && shown < all.length) appendMore(); };
        row.appendChild(c);
      });
      each(grid.querySelectorAll('.grid-row'), function (r, i) { if (i < 2) paintRow(r, COLS); });
    }
    function matches(it, skip) {
      for (var i = 0; i < facets.length; i++) {
        var f = facets[i];
        if (f.key !== skip && sel[f.key] && f.values(it).indexOf(sel[f.key]) < 0) return false;
      }
      return true;
    }
    function renderSub() {
      var n = all.length, picked = [];
      each(facets, function (f) { if (sel[f.key]) picked.push(f.name(sel[f.key])); });
      setText(sub, n + (kind === 'tv' ? (n === 1 ? ' canal' : ' canais') : (n === 1 ? ' rádio' : ' rádios'))
        + (picked.length ? ' · ' + picked.join(' + ') : '')
        + (hiddenN ? ' · ' + hiddenN + ' fora do ar escondidos (veja Ajustes)' : ''));
    }
    // uma fileira de botões por filtro; as contagens já levam em conta o outro filtro escolhido
    function renderFacets(focusKey) {
      clear(facetBox);
      each(facets, function (f) {
        var distinct = {}, nd = 0, counts = {};
        each(base, function (it) { each(f.values(it), function (v) { if (!distinct[v]) { distinct[v] = 1; nd++; } }); });
        if (nd < 2) return;
        each(base, function (it) { if (matches(it, f.key)) each(f.values(it), function (v) { counts[v] = (counts[v] || 0) + 1; }); });
        var vals = Object.keys(counts).sort(function (x, y) { return counts[y] - counts[x] || (f.name(x) < f.name(y) ? -1 : 1); });
        if (sel[f.key] && vals.indexOf(sel[f.key]) < 0) vals.unshift(sel[f.key]);
        vals = vals.slice(0, 50);
        var row = el('div', 'row carousel facet'), track = el('div', 'track'), rail = el('div', 'rail');
        row.appendChild(el('span', 'facet-label', f.label));
        var allBtn = button(f.all, function () { pick(f.key, ''); }, null, 'f:' + f.key + ':');
        if (!sel[f.key]) addClass(allBtn, 'active');
        rail.appendChild(allBtn);
        each(vals, function (v) {
          var b = button(f.name(v), function () { pick(f.key, sel[f.key] === v ? '' : v); }, null, 'f:' + f.key + ':' + v);
          b.appendChild(el('small', null, String(counts[v] || 0)));
          if (sel[f.key] === v) addClass(b, 'active');
          rail.appendChild(b);
        });
        rail.setAttribute('data-fit', '1');
        track.appendChild(rail);
        row.appendChild(track);
        facetBox.appendChild(row);
      });
      if (focusKey) each(facetBox.querySelectorAll('.focusable'), function (b) { if (b.getAttribute('data-key') === focusKey) Focus.set(b); });
    }
    function pick(key, v) {
      sel[key] = v;
      all = filter(base, function (it) { return matches(it); });
      clear(grid);
      shown = 0;
      renderSub();
      appendMore();
      renderFacets('f:' + key + ':' + v);
    }
    var pending = 2, loadErr = null, raw = [];
    function done() {
      if (--pending || screen.destroyed) return;
      if (loadErr) { setText(sub, 'Não foi possível carregar esta lista. Confira a conexão.'); return; }
      base = visibleItems(raw);
      hiddenN = raw.length - base.length;
      all = base.slice();
      renderSub();
      renderFacets();
      appendMore();
      if (App.top() === screen && (!Focus.cur || !contains(root, Focus.cur))) Focus.set(grid.querySelector('.lcard'));
    }
    load(function (err, items) { loadErr = err; raw = items || []; done(); });
    // nomes dos países para os botões de filtro
    TV.countries(function (err, list) {
      if (!err) each(list, function (c) { countryNames[c.code] = c.name; });
      done();
    });
    screen.initialFocus = function () { return grid.querySelector('.lcard'); };
    return screen;
  }

  function ChipsScreen(title, subText, chips) {
    var root = el('div', 'screen list chip-grid');
    var sc = el('div', 'scroller');
    sc.setAttribute('data-mode', 'visible');
    root.appendChild(sc);
    sc.appendChild(el('h1', 'list-title', title));
    var sub = el('div', 'list-sub', subText || '');
    sc.appendChild(sub);
    var grid = el('div', 'grid');
    sc.appendChild(grid);
    var screen = { el: root };
    function fill(list) {
      clear(grid);
      each(list, function (c) {
        var row = grid.lastChild;
        if (!row || row.childNodes.length >= COLS) { row = el('div', 'row grid-row'); grid.appendChild(row); }
        row.appendChild(button(c.label, c.go, null, 'chip:' + c.key));
      });
      if (App.top() === screen && (!Focus.cur || !contains(root, Focus.cur))) Focus.set(grid.querySelector('.btn'));
    }
    if (typeof chips === 'function') chips(function (err, list) {
      if (screen.destroyed) return;
      if (err) { setText(sub, 'Não foi possível carregar a lista.'); return; }
      fill(list);
    });
    else fill(chips);
    screen.initialFocus = function () { return grid.querySelector('.btn'); };
    return screen;
  }
  function CountriesScreen(kind) {
    var st = Settings.get();
    return ChipsScreen(kind === 'tv' ? 'TV por país' : 'Rádios por país', 'O país dos Ajustes aparece primeiro', function (cb) {
      TV.countries(function (err, countries) {
        if (err) { cb(err); return; }
        var byCode = {};
        each(countries, function (c) { byCode[c.code] = c; });
        function make(code, extra) {
          var c = byCode[code] || { code: code, name: code.toUpperCase() }, label = countryLabel(c) + (extra ? '  ' + extra : '');
          return {
            key: code, label: label,
            go: function () {
              App.push(kind === 'tv'
                ? ListScreen('tv', countryLabel(c), function (cb2) { TV.playlist('countries/' + code + '.m3u', cb2); })
                : ListScreen('radio', 'Rádios · ' + countryLabel(c), function (cb2) { Radio.search({ countrycode: code.toUpperCase(), limit: '200' }, cb2, 'ccall:' + code); }));
            }
          };
        }
        if (kind === 'tv') {
          var list = countries.map(function (c) { return make(c.code); });
          list.sort(function (a, b) { return a.key === st.country ? -1 : b.key === st.country ? 1 : (a.label < b.label ? -1 : 1); });
          cb(null, list);
        } else Radio.countries(function (e2, rc) {
          if (e2) { cb(e2); return; }
          var l2 = rc.map(function (c) { return make(c.code, '(' + c.n + ')'); });
          l2.sort(function (a, b) { return a.key === st.country ? -1 : b.key === st.country ? 1 : 0; });
          cb(null, l2);
        });
      });
    });
  }
  function CategoriesScreen() {
    return ChipsScreen('TV por categoria', 'Canais do mundo todo', CATEGORIES.map(function (c) {
      return { key: c[0], label: c[1], go: function () { App.push(ListScreen('tv', c[1], function (cb) { TV.playlist('categories/' + c[0] + '.m3u', cb); })); } };
    }));
  }
  function GenresScreen() {
    return ChipsScreen('Rádios por gênero', 'As mais ouvidas de cada gênero', RADIO_GENRES.map(function (g) {
      return { key: g[0], label: g[1], go: function () { App.push(ListScreen('radio', g[1], function (cb) { Radio.search({ tag: g[0], limit: '200' }, cb, 'tagall:' + g[0]); })); } };
    }));
  }

  // ================================================================ menu de escolha (com rolagem)

  function PickerScreen(title, options, current, onPick) {
    var root = el('div', 'screen picker');
    var panel = el('div', 'picker-panel');
    root.appendChild(panel);
    var sc = el('div', 'scroller');
    sc.setAttribute('data-mode', 'visible');
    panel.appendChild(sc);
    sc.appendChild(el('h2', 'picker-title', title));
    var opts = [];
    each(options, function (op, i) {
      var row = el('div', 'row');
      var b = button(op.label, function () { App.pop(); onPick(i); }, i === current ? 'check' : null, 'opt' + i);
      addClass(b, 'opt');
      row.appendChild(b);
      sc.appendChild(row);
      opts.push(b);
    });
    return { el: root, overlay: true, initialFocus: function () { return opts[Math.max(0, current)]; } };
  }

  // ================================================================ ajustes

  function SettingsScreen() {
    var root = el('div', 'screen settings');
    var sc = el('div', 'scroller');
    sc.setAttribute('data-mode', 'visible');
    root.appendChild(sc);
    sc.appendChild(el('h1', 'list-title', 'Ajustes'));
    var screen = { el: root }, changed = false;
    function render(focusKey) {
      each(filter(sc.childNodes, function (n) { return n.nodeType === 1 && (hasClass(n, 'row') || hasClass(n, 'settings-note')); }), function (n) { sc.removeChild(n); });
      var st = Settings.get();
      function add(label, value, fn, key) {
        var r = el('div', 'row'), b = button(label, fn, null, key);
        if (value != null) b.appendChild(el('small', null, value));
        r.appendChild(b); sc.appendChild(r);
        return b;
      }
      var bc = add('País da tela inicial', PT_COUNTRIES[st.country] || st.country.toUpperCase(), function () {
        TV.countries(function (err, list) {
          if (err) { toast('Não consegui baixar a lista de países'); return; }
          var sorted = list.slice().sort(function (a, b) { return countryLabel(a) < countryLabel(b) ? -1 : 1; });
          App.push(PickerScreen('País da tela inicial', sorted.map(function (c) { return { label: countryLabel(c) }; }),
            findIdx(sorted, function (c) { return c.code === st.country; }),
            function (i) { Settings.set({ country: sorted[i].code }); changed = true; render('country'); }));
        });
      }, 'country');
      TV.countryName(st.country, function (n) { var s = bc.querySelector('small'); if (s) setText(s, n); });
      add('Esconder canais e rádios fora do ar', st.hideFailed ? 'sim' : 'não', function () { Settings.set({ hideFailed: !st.hideFailed }); changed = true; render('hide'); }, 'hide');
      var nf = Object.keys(Fail.all()).length;
      add('Dar nova chance aos que falharam', nf + ' endereços', function () { Fail.clear(); changed = true; toast('Lista de falhas apagada'); render('fails'); }, 'fails');
      add('Baixar todas as listas de novo', null, function () { Cache.clear(); changed = true; toast('As listas serão baixadas de novo'); }, 'cache');
      sc.appendChild(el('div', 'settings-note', 'Listas de TV do iptv-org e de rádio do Radio Browser, renovadas sozinhas a cada 12 horas. '
        + 'Um canal ou rádio que falha duas vezes em três dias é escondido. '
        + (PONTE ? 'Usando a ponte em ' + PONTE + '. ' : '') + 'TVComum ' + VERSION + '.'));
      if (focusKey) each(sc.querySelectorAll('.focusable'), function (b) { if (b.getAttribute('data-key') === focusKey) Focus.set(b); });
    }
    render();
    screen.onHide = function () { if (!changed) return; var home = App.stack[0]; if (home && home.rebuild) setTimeout(function () { home.rebuild(); }, 0); };
    screen.initialFocus = function () { return sc.querySelector('.btn'); };
    return screen;
  }

  // ================================================================ busca (teclado na tela)

  var tvIndex = null;
  function loadTvIndex(cb) {
    if (tvIndex) { cb(null, tvIndex); return; }
    xhr(viaPonte(IPTV + 'index.m3u'), { timeout: 90000 }, function (err, r) {
      if (err) { cb(err); return; }
      tvIndex = parseM3U(r.responseText);
      each(tvIndex, function (x) { x._n = norm(x.name); });
      cb(null, tvIndex);
    });
  }
  function SearchScreen(kind) {
    var root = el('div', 'screen search');
    var sc = el('div', 'scroller');
    sc.setAttribute('data-mode', 'visible');
    root.appendChild(sc);
    var text = '', field = el('div', 'field');
    sc.appendChild(field);
    function showField() {
      if (text) setText(field, text + '_');
      else { clear(field); field.appendChild(el('span', 'ph', kind === 'tv' ? 'Nome do canal (ex.: cultura, dw, nhk)' : 'Nome da rádio (ex.: cbn, eldorado, fip)')); }
    }
    showField();
    var kb = el('div', 'keyboard');
    each(['abcdefghijklm', 'nopqrstuvwxyz', '1234567890çãé'], function (letters) {
      var row = el('div', 'row kb-row');
      each(letters.split(''), function (ch) {
        var k = el('div', 'key focusable', ch);
        k.setAttribute('data-key', 'k' + ch);
        k._onSelect = function () { typeChar(ch); };
        row.appendChild(k);
      });
      kb.appendChild(row);
    });
    var fn = el('div', 'row kb-row');
    function fnKey(label, cls, f, key) { var k = el('div', 'key focusable ' + cls, label); k.setAttribute('data-key', key); k._onSelect = f; fn.appendChild(k); }
    fnKey('espaço', 'wide', function () { typeChar(' '); }, 'space');
    fnKey('apagar', 'mid', function () { text = text.slice(0, -1); showField(); schedule(); }, 'bksp');
    fnKey('limpar', 'mid', function () { text = ''; showField(); schedule(); }, 'clear');
    fnKey('Buscar', 'mid go', function () { run(true); }, 'go');
    kb.appendChild(fn);
    sc.appendChild(kb);
    var status = el('div', 'search-status');
    sc.appendChild(status);
    var grid = el('div', 'grid');
    sc.appendChild(grid);
    var gen = 0, timer = null, lastQ = '', screen = { el: root };
    function typeChar(ch) { if (ch === ' ' && (!text || text.slice(-1) === ' ')) return; text += ch; showField(); schedule(); }
    function schedule() {
      clearTimeout(timer);
      if (trim(text).length < 2) { gen++; clear(grid); setText(status, ''); lastQ = ''; return; }
      timer = setTimeout(function () { run(false); }, 1100);
    }
    function show(items, q, focusFirst) {
      clear(grid);
      var list = visibleItems(items), failMap = Fail.all();
      setText(status, list.length ? list.length + ' resultados para “' + q + '”' : 'Nada encontrado para “' + q + '”.');
      each(list.slice(0, COLS * 8), function (it, i) {
        var row = grid.lastChild;
        if (!row || row.childNodes.length >= COLS) { row = el('div', 'row grid-row'); grid.appendChild(row); }
        row.appendChild(itemCard(it, list, i, { title: 'Busca: ' + q }, failMap));
      });
      each(grid.querySelectorAll('.grid-row'), function (r, i) { if (i < 2) paintRow(r, COLS); });
      if (focusFirst && list.length && App.top() === screen) Focus.set(grid.querySelector('.lcard'));
    }
    function run(focusFirst) {
      clearTimeout(timer);
      var q = trim(text);
      if (q.length < 2 || (!focusFirst && q === lastQ)) return;
      lastQ = q;
      var my = ++gen;
      setText(status, 'Buscando “' + q + '”…' + (kind === 'tv' && !tvIndex ? ' (a primeira busca baixa a lista completa de canais e pode demorar)' : ''));
      if (kind === 'tv') loadTvIndex(function (err, idx) {
        if (my !== gen || screen.destroyed) return;
        if (err) { setText(status, 'A busca falhou. Confira a conexão.'); return; }
        var words = norm(q).split(/\s+/);
        show(filter(idx, function (x) { for (var i = 0; i < words.length; i++) if (x._n.indexOf(words[i]) < 0) return false; return true; }), q, focusFirst);
      });
      else Radio.search({ name: q, limit: '100' }, function (err, res) {
        if (my !== gen || screen.destroyed) return;
        if (err) { setText(status, 'A busca falhou. Confira a conexão.'); return; }
        show(res, q, focusFirst);
      });
    }
    screen.onHide = function () { clearTimeout(timer); };
    screen.initialFocus = function () { return kb.querySelector('.key'); };
    return screen;
  }

  // ================================================================ motores de vídeo

  var Diag = { engine: '', url: '', error: '', events: [], keys: [] };
  function diagLog(m) {
    var d = new Date();
    Diag.events.push(pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + ' ' + m);
    if (Diag.events.length > 12) Diag.events.shift();
  }

  // Áreas de vídeo possíveis (a base de coordenadas muda entre modelos); o verde alterna.
  var RECTS = [[0, 0, 1280, 720], [0, 0, 960, 540], [0, 0, 1920, 1080]];
  function rectFor(engine) { var i = Store.get('rect_' + engine, engine === 'sef' ? 1 : 0); return RECTS[i] || RECTS[0]; }
  function cycleRect(engine) { var i = (Store.get('rect_' + engine, engine === 'sef' ? 1 : 0) + 1) % RECTS.length; Store.set('rect_' + engine, i); return RECTS[i]; }

  function hasAvPlay() { try { return !!(window.webapis && webapis.avplay && webapis.avplay.getAVPlay); } catch (e) { return false; } }
  function hasSef() { try { var p = document.getElementById('pluginPlayer'); return !!(p && typeof p.Play !== 'undefined'); } catch (e) { return false; } }
  function enginesAvailable() {
    var a = [];
    if (hasAvPlay()) a.push('avplay');
    if (hasSef()) a.push('sef');
    if (!a.length) a.push('html5');
    return a;
  }
  function chosenEngine() {
    var av = enginesAvailable(), pref = Store.get('engine', av[0]);
    return av.indexOf(pref) >= 0 ? pref : av[0];
  }

  var uid = 0;
  // AVPlay da Samsung, versão 2013/2014 (webapis 1.0)
  function AvPlayOrsay(container, cb) {
    var holder = el('div', 'avholder');
    holder.id = 'avplayer' + (++uid);
    container.appendChild(holder);
    var av = null, ready = false, pending = null, dur = 0, cur = 0, stamp = 0, paused = true, alive = true;
    function rectObj() { var r = rectFor('avplay'); return { left: r[0], top: r[1], width: r[2], height: r[3] }; }
    function mkRect() {
      var r = rectObj();
      try { if (webapis.avplay.SRect) return new webapis.avplay.SRect(r.left, r.top, r.width, r.height); } catch (e) { /* ok */ }
      return r;
    }
    function readDur() {
      try { var d = av.getDuration ? av.getDuration() : av.duration; if (d) dur = d / 1000; } catch (e) { /* ok */ }
    }
    webapis.avplay.getAVPlay(function (a) {
      if (!alive) return;
      av = a;
      try {
        av.init({
          containerID: holder.id,
          zIndex: 0,
          displayRect: mkRect(),
          autoRatio: true,
          bufferingCallback: {
            onbufferingstart: function () { cb.onWaiting(); },
            onbufferingprogress: function () { },
            onbufferingcomplete: function () { cb.onPlaying(); }
          },
          playCallback: {
            oncurrentplaytime: function (t) {
              var ms = t && t.millisecond != null ? t.millisecond : +t;
              cur = ms / 1000; stamp = now();
              if (!dur) readDur();
              cb.onTime();
            },
            onresolutionchanged: function () { },
            onstreamcompleted: function () { paused = true; cb.onEnded(); },
            onerror: function (e) { diagLog('avplay erro ' + (e && (e.name || e.message) || e)); cb.onError('avplay ' + (e && (e.name || e.message) || e)); }
          }
        });
        ready = true;
        diagLog('avplay pronto');
        if (pending) { var p = pending; pending = null; load(p[0], p[1]); }
      } catch (e) { diagLog('avplay init falhou ' + e); cb.onError('init ' + e); }
    }, function (e) { diagLog('getAVPlay falhou ' + e); cb.onError('getAVPlay ' + e); });

    function load(url, start) {
      if (!ready) { pending = [url, start]; cb.onWaiting(); return; }
      try { av.stop(); } catch (e) { /* ok */ }
      dur = 0; cur = start || 0; stamp = now(); paused = true;
      cb.onWaiting();
      Diag.url = url;
      try {
        av.open(url);
        av.play(function () { paused = false; stamp = now(); readDur(); cb.onPlaying(); cb.onReady(); },
          function (e) { diagLog('avplay play falhou ' + (e && e.name || e)); cb.onError('play ' + (e && e.name || e)); },
          start || 0);
      } catch (e) { diagLog('avplay open falhou ' + e); cb.onError('open ' + e); }
    }
    var api = {
      kind: 'avplay',
      load: load,
      play: function () { try { av.resume(); paused = false; stamp = now(); cb.onPlaying(); } catch (e) { /* ok */ } },
      pause: function () { try { cur = api.time(); av.pause(); paused = true; cb.onPause(); } catch (e) { /* ok */ } },
      seek: function (t) {
        var d = Math.round(t - api.time());
        try { if (d > 0) av.jumpForward(d); else if (d < 0) av.jumpBackward(-d); } catch (e) { /* ok */ }
        cur = t; stamp = now();
        cb.onWaiting();
      },
      time: function () { return paused ? cur : cur + (now() - stamp) / 1000; },
      duration: function () { if (!dur) readDur(); return dur; },
      paused: function () { return paused; },
      applyRect: function () { try { av.setDisplayRect(mkRect()); } catch (e) { /* ok */ } },
      destroy: function () {
        alive = false;
        try { av.stop(); } catch (e) { /* ok */ }
        try { if (av.destroy) av.destroy(); } catch (e) { /* ok */ }
        if (holder.parentNode) holder.parentNode.removeChild(holder);
      }
    };
    return api;
  }

  // Player antigo (plugin SAMSUNG-INFOLINK-PLAYER), presente nas TVs de 2010 a 2014
  function SefPlayer(container, cb) {
    var p = document.getElementById('pluginPlayer');
    var dur = 0, cur = 0, stamp = 0, paused = true;
    function readDur() { try { var d = p.GetDuration(); if (d > 0) dur = d / 1000; } catch (e) { /* ok */ } }
    window.TVComumSef = {
      time: function (ms) { cur = (+ms || 0) / 1000; stamp = now(); if (!dur) readDur(); if (paused) { paused = false; cb.onPlaying(); } cb.onTime(); },
      info: function () { readDur(); cb.onReady(); },
      bufStart: function () { cb.onWaiting(); },
      bufDone: function () { cb.onPlaying(); },
      ended: function () { paused = true; cb.onEnded(); },
      err: function () { diagLog('plugin: falha de conexão/arquivo'); cb.onError('plugin'); }
    };
    p.OnCurrentPlayTime = 'TVComumSef.time';
    p.OnStreamInfoReady = 'TVComumSef.info';
    p.OnBufferingStart = 'TVComumSef.bufStart';
    p.OnBufferingComplete = 'TVComumSef.bufDone';
    p.OnRenderingComplete = 'TVComumSef.ended';
    p.OnConnectionFailed = 'TVComumSef.err';
    p.OnNetworkDisconnected = 'TVComumSef.err';
    p.OnStreamNotFound = 'TVComumSef.err';
    p.OnRenderError = 'TVComumSef.err';
    // o objeto do plugin precisa ocupar a tela, senão o vídeo fica invisível
    p.style.width = (window.innerWidth || 1280) + 'px';
    p.style.height = (window.innerHeight || 720) + 'px';
    function area() { var r = rectFor('sef'); try { p.SetDisplayArea(r[0], r[1], r[2], r[3]); } catch (e) { /* ok */ } }
    var api = {
      kind: 'sef',
      load: function (url, start) {
        try { p.Stop(); } catch (e) { /* ok */ }
        dur = 0; cur = start || 0; stamp = now(); paused = true;
        Diag.url = url;
        cb.onWaiting();
        area();
        try { if (start > 0) p.ResumePlay(url, Math.floor(start)); else p.Play(url); }
        catch (e) { diagLog('plugin Play falhou ' + e); cb.onError('Play ' + e); }
      },
      play: function () { try { p.Resume(); paused = false; stamp = now(); cb.onPlaying(); } catch (e) { /* ok */ } },
      pause: function () { try { cur = api.time(); p.Pause(); paused = true; cb.onPause(); } catch (e) { /* ok */ } },
      seek: function (t) {
        var d = Math.round(t - api.time());
        try { if (d > 0) p.JumpForward(d); else if (d < 0) p.JumpBackward(-d); } catch (e) { /* ok */ }
        cur = t; stamp = now();
      },
      time: function () { return paused ? cur : cur + (now() - stamp) / 1000; },
      duration: function () { if (!dur) readDur(); return dur; },
      paused: function () { return paused; },
      applyRect: area,
      destroy: function () { try { p.Stop(); } catch (e) { /* ok */ } p.style.width = '0'; p.style.height = '0'; }
    };
    return api;
  }

  // <video> comum (para testar no computador)
  function Html5Player(container, cb) {
    var v = document.createElement('video');
    container.appendChild(v);
    var start = 0;
    v.addEventListener('loadedmetadata', function () {
      if (start > 0 && start < v.duration - 5) v.currentTime = start;
      start = 0;
      var pr = v.play();
      if (pr && pr['catch']) pr['catch'](function () { cb.onPause(); });
      cb.onReady();
    }, false);
    v.addEventListener('waiting', function () { cb.onWaiting(); }, false);
    v.addEventListener('playing', function () { cb.onPlaying(); }, false);
    v.addEventListener('timeupdate', function () { cb.onTime(); }, false);
    v.addEventListener('pause', function () { cb.onPause(); }, false);
    v.addEventListener('ended', function () { cb.onEnded(); }, false);
    v.addEventListener('error', function () { if (v.getAttribute('src')) cb.onError('video ' + (v.error ? v.error.code : '')); }, false);
    return {
      kind: 'html5',
      load: function (url, s) { start = s || 0; Diag.url = url; v.src = url; v.load(); cb.onWaiting(); },
      play: function () { var pr = v.play(); if (pr && pr['catch']) pr['catch'](function () { }); },
      pause: function () { v.pause(); },
      seek: function (t) { v.currentTime = t; },
      time: function () { return v.currentTime || 0; },
      duration: function () { return v.duration && isFinite(v.duration) ? v.duration : 0; },
      paused: function () { return v.paused; },
      applyRect: function () { },
      destroy: function () { v.pause(); v.removeAttribute('src'); try { v.load(); } catch (e) { /* ok */ } if (v.parentNode) v.parentNode.removeChild(v); }
    };
  }

  function makePlayer(engine, container, cb) {
    Diag.engine = engine;
    if (engine === 'avplay') return AvPlayOrsay(container, cb);
    if (engine === 'sef') return SefPlayer(container, cb);
    return Html5Player(container, cb);
  }

  // ================================================================ endereço do stream para cada player

  function isHls(u) { return /\.m3u8(\?|$)/i.test(u) || /\/hls\//i.test(u); }
  // Com a ponte, cabeçalhos especiais (user-agent, referer) vão como parâmetros e a ponte os aplica.
  function streamUrl(st, engine) {
    // o tipo do stream é sempre decidido pelo endereço original, e a ponte nunca é usada duas vezes
    var orig = fromPonte(st.url) || st.url, u = orig;
    if (PONTE && (/^https:/i.test(orig) || st.ua || st.ref || isHls(orig))) {
      u = PONTE + '/p?u=' + encodeURIComponent(orig) + (st.ua ? '&ua=' + encodeURIComponent(st.ua) : '') + (st.ref ? '&ref=' + encodeURIComponent(st.ref) : '');
      if (isHls(orig)) u += '&hls=1';
    }
    // os players de 2012-2014 só abrem HLS com este sufixo
    if (engine !== 'html5' && isHls(orig)) u += '|COMPONENT=HLS';
    return u;
  }
  function engineName(e) { return e === 'avplay' ? 'AVPlay' : e === 'sef' ? 'plugin antigo' : 'HTML5'; }

  // ================================================================ TV ao vivo

  function TvPlayer(list, index, ctx) {
    var root = el('div', 'screen player live');
    var surface = el('div', 'surface');
    root.appendChild(surface);
    var spinner = el('div', 'spinner');
    root.appendChild(spinner);
    var osd = el('div', 'osd');
    var info = el('div', 'live-info');
    var chNum = el('span', 'ch-num'), chName = el('span', 'osd-title'), chSub = el('span', 'osd-part');
    info.appendChild(chNum); info.appendChild(chName); info.appendChild(chSub);
    var ctl = el('div', 'row controls carousel');
    var bPrev = button('Anterior', function () { zap(-1); }, 'rew', 'prev');
    var bNext = button('Próximo', function () { zap(1); }, 'fwd', 'next');
    var bFav = button('Favoritar', function () { fav(); }, 'plus', 'fav');
    var bEng = button('Trocar player', function () { switchEngine(); }, null, 'eng');
    var bExit = button('Sair', function () { App.pop(); }, 'back', 'exit');
    each([bPrev, bNext, bFav, bEng, bExit], function (b) { ctl.appendChild(b); });
    var tips = el('div', 'osd-tips', 'CH ▲▼ ou ▲▼: troca de canal  ·  Verde (B): área do vídeo  ·  Amarelo (C): troca o player  ·  Vermelho (A): diagnóstico');
    osd.appendChild(info); osd.appendChild(ctl); osd.appendChild(tips);
    root.appendChild(osd);
    var msg = el('div', 'pmsg');
    hide(msg, true);
    root.appendChild(msg);

    var screen = { el: root }, idx = index, item = null, si = 0, engines = [], ei = 0;
    var osdTimer = null, watchdog = null, zapTimer = null, playingOk = false, media = null, attempt = 0, pendingFails = [];
    var engine = chosenEngine();

    var cb = {
      onReady: function () { },
      onWaiting: function () { if (!playingOk) hide(spinner, false); },
      onPlaying: function () {
        hide(spinner, true);
        if (playingOk) return;
        playingOk = true;
        clearTimeout(watchdog);
        Fail.ok(item.streams[si].url);
        // se esta fonte abriu, a internet funciona: as anteriores falharam de verdade
        each(uniq(pendingFails.splice(0)), function (u) { if (u !== item.streams[si].url) Fail.mark(u); });
        diagLog('tocando ' + item.name + ' (stream ' + (si + 1) + ', ' + media.kind + ')');
      },
      onTime: function () { if (!playingOk) cb.onPlaying(); },
      onPause: function () { },
      onEnded: function () { if (playingOk) { playingOk = false; tryStream(si); } },
      onError: function (e) { Diag.error = e; failStream(); }
    };

    function osdVisible() { return hasClass(root, 'osd-on'); }
    function showOsd(keepFocus) {
      addClass(root, 'osd-on');
      if (!keepFocus && (!Focus.cur || !contains(osd, Focus.cur)) && App.top() === screen) Focus.set(bNext);
      clearTimeout(osdTimer);
      osdTimer = setTimeout(hideOsd, 5000);
    }
    function hideOsd() { clearTimeout(osdTimer); if (App.top() === screen && isHidden(msg)) removeClass(root, 'osd-on'); }
    function renderInfo() {
      setText(chNum, (idx + 1) + '/' + list.length);
      setText(chName, item.name);
      setText(chSub, filter([ctx && ctx.title, subtitleOf(item)], function (x) { return !!x; }).join('  ·  '));
      setBtnLabel(bFav, Lists.isFav(item) ? 'Desfavoritar' : 'Favoritar');
      setBtnLabel(bEng, 'Player: ' + engineName(engine));
    }
    function showMsg(text, small) {
      clear(msg);
      msg.appendChild(document.createTextNode(text));
      if (small) msg.appendChild(el('small', null, small));
      hide(msg, false);
      hide(spinner, true);
      addClass(root, 'osd-on');
      clearTimeout(osdTimer);
    }
    function newMedia(e) {
      if (media) media.destroy();
      engine = e;
      var token = ++attempt;
      media = makePlayer(e, surface, guardCb(cb, function () { return token === attempt && !screen.destroyed; }));
    }
    function stopMedia() { attempt++; clearTimeout(watchdog); if (media) media.destroy(); media = null; }
    function tune(i) {
      idx = (i + list.length) % list.length;
      item = list[idx];
      hide(msg, true);
      engines = enginesAvailable();
      var pref = chosenEngine();
      engines.sort(function (a, b) { return (a === pref ? 0 : 1) - (b === pref ? 0 : 1); });
      ei = 0;
      engine = engines[0];
      pendingFails = [];
      renderInfo();
      showOsd(true);
      Lists.addRecent(item);
      tryStream(0);
    }
    function tryStream(i) {
      si = i;
      playingOk = false;
      newMedia(engines[ei] || engine);
      var st = item.streams[i], my = attempt;
      clearTimeout(watchdog);
      watchdog = setTimeout(function () { if (my === attempt && !playingOk) { diagLog('sem imagem em 20 s'); Diag.error = 'tempo esgotado'; failStream(); } }, 20000);
      hide(spinner, false);
      media.load(streamUrl(st, media.kind), 0);
    }
    function failStream() {
      if (screen.destroyed || playingOk) return;
      clearTimeout(watchdog);
      var my = attempt, st = item.streams[si];
      // sem a ponte, a TV não manda user-agent nem referer: a falha dessas fontes não conta
      if (PONTE || !(st.ua || st.ref)) pendingFails.push(st.url);
      // pausa curta: alguns players disparam vários erros seguidos para a mesma tentativa
      setTimeout(function () {
        if (my !== attempt || screen.destroyed || playingOk) return;
        if (si < item.streams.length - 1) { tryStream(si + 1); return; }
        if (ei < engines.length - 1) { ei++; diagLog('tentando com ' + engines[ei]); engine = engines[ei]; renderInfo(); tryStream(0); return; }
        stopMedia();
        showMsg('Este canal não abriu agora.', 'Pode estar fora do ar ou num formato que esta TV não lê. ▲▼ ou CH troca de canal; Voltar sai.'
          + (PONTE ? '' : ' Muitos canais só abrem com a ponte ligada (veja o LEIA-ME).'));
        // só anota a falha se a TV estiver com internet; senão o problema é a conexão, não o canal
        var urls = uniq(pendingFails.splice(0)), here = idx;
        checkOnline(function (online) {
          if (online) { each(urls, function (u) { Fail.mark(u); }); return; }
          if (!screen.destroyed && here === idx && !isHidden(msg)) showMsg('A TV parece estar sem internet.', 'Confira a conexão. Este canal não foi marcado como fora do ar.');
        });
      }, 300);
    }
    function zap(dir) {
      clearTimeout(zapTimer);
      idx = (idx + dir + list.length) % list.length;
      item = list[idx];
      renderInfo();
      showOsd(true);
      hide(msg, true);
      // para o canal atual na hora: nada que ele ainda avisar vale para o próximo
      stopMedia();
      pendingFails = [];
      hide(spinner, false);
      // espera a pessoa parar de apertar antes de abrir o stream
      zapTimer = setTimeout(function () { tune(idx); }, 600);
    }
    function fav() {
      var on = Lists.toggleFav(item);
      toast(on ? 'Nos favoritos' : 'Fora dos favoritos');
      renderInfo();
    }
    function switchEngine() {
      var av = enginesAvailable();
      if (av.length < 2) { toast('Só há um player disponível nesta TV'); return; }
      var next = av[(av.indexOf(engine) + 1) % av.length];
      Store.set('engine', next);
      toast('Player: ' + engineName(next));
      diagLog('player trocado para ' + next);
      tune(idx);
    }

    screen.onKey = function (k) {
      if (k === K.RED) return false;
      if (k === K.CHUP) { zap(1); return true; }
      if (k === K.CHDOWN) { zap(-1); return true; }
      if (k === K.GREEN) {
        var r = cycleRect(engine);
        if (media) media.applyRect();
        toast('Área do vídeo: ' + r[2] + '×' + r[3]);
        return true;
      }
      if (k === K.YELLOW) { switchEngine(); return true; }
      if (k === K.STOP) { App.pop(); return true; }
      if (!isHidden(msg)) {
        if (k === K.UP) { zap(1); return true; }
        if (k === K.DOWN) { zap(-1); return true; }
        if (k === K.BACK) { App.pop(); return true; }
        if (k === K.LEFT || k === K.RIGHT || k === K.ENTER) return false;
        return true;
      }
      if (!osdVisible()) {
        if (k === K.UP) { zap(1); return true; }
        if (k === K.DOWN) { zap(-1); return true; }
        if (k === K.BACK) { App.pop(); return true; }
        if (k === K.ENTER || k === K.LEFT || k === K.RIGHT) { showOsd(); return true; }
        return true;
      }
      if (k === K.BACK) { hideOsd(); return true; }
      showOsd(true);
      if (k === K.UP || k === K.DOWN) return true;
      return false;
    };
    screen.onShow = function () {
      addClass(document.documentElement, 'playing');
      screensaver(false);
      tune(idx);
      Focus.set(bNext);
    };
    screen.onHide = function () {
      screensaver(true);
      clearTimeout(osdTimer); clearTimeout(zapTimer);
      stopMedia();
      removeClass(document.documentElement, 'playing');
    };
    screen.initialFocus = function () { return bNext; };
    return screen;
  }

  // ================================================================ rádio

  function RadioPlayer(list, index, ctx) {
    var root = el('div', 'screen radio');
    var surface = el('div', 'surface hidden-surface');
    root.appendChild(surface);
    var box = el('div', 'radio-now');
    var logo = el('div', 'radio-logo');
    var ini = el('span', 'initials');
    logo.appendChild(ini);
    box.appendChild(logo);
    var meta = el('div', 'radio-meta');
    var rName = el('div', 'radio-name'), rSub = el('div', 'radio-sub'), rState = el('div', 'radio-state');
    meta.appendChild(rName); meta.appendChild(rSub); meta.appendChild(rState);
    box.appendChild(meta);
    root.appendChild(box);
    var ctl = el('div', 'row controls');
    var bPrev = button('Anterior', function () { tune(idx - 1); }, 'rew', 'prev');
    var bPP = button('Parar', function () { toggle(); }, 'pause', 'pp');
    var bNext = button('Próxima', function () { tune(idx + 1); }, 'fwd', 'next');
    var bFav = button('Favoritar', function () { var on = Lists.toggleFav(item); toast(on ? 'Nos favoritos' : 'Fora dos favoritos'); render(); }, 'plus', 'fav');
    var bExit = button('Sair', function () { App.pop(); }, 'back', 'exit');
    each([bPrev, bPP, bNext, bFav, bExit], function (b) { ctl.appendChild(b); });
    root.appendChild(ctl);
    root.appendChild(el('div', 'osd-tips radio-tips', 'CH ▲▼: troca de rádio  ·  Amarelo (C): troca o player  ·  Vermelho (A): diagnóstico'));

    var screen = { el: root }, idx = index, item = null, media = null, engine = null, engines = [], ei = 0;
    var stopped = false, playingOk = false, attempt = 0, watchdog = null, img = null;
    var cb = {
      onReady: function () { }, onTime: function () { if (!playingOk) cb.onPlaying(); },
      onWaiting: function () { if (!stopped && !playingOk) setText(rState, 'Conectando…'); },
      onPlaying: function () {
        if (stopped || playingOk) return;
        playingOk = true;
        clearTimeout(watchdog);
        setText(rState, 'No ar · ' + engineName(engine));
        Fail.ok(item.url);
      },
      onPause: function () { }, onEnded: function () { if (!stopped) { playingOk = false; play(); } },
      onError: function (e) { Diag.error = e; fail(); }
    };
    function render() {
      setText(rName, item.name);
      setText(rSub, filter([item.country, (item.tags || []).join(', '), item.codec && item.bitrate ? item.codec + ' ' + item.bitrate + ' kbps' : ''], function (x) { return !!x; }).join('  ·  '));
      setBtnLabel(bFav, Lists.isFav(item) ? 'Desfavoritar' : 'Favoritar');
      setBtnLabel(bPP, stopped ? 'Tocar' : 'Parar');
      bPP.firstChild.className = 'i i-' + (stopped ? 'play' : 'pause');
    }
    function setLogo() {
      setText(ini, initials(item.name));
      hide(ini, false);
      if (img && img.parentNode) img.parentNode.removeChild(img);
      img = null;
      if (!item.logo) return;
      var my = item;
      img = document.createElement('img');
      img.onload = function () { if (my === item) hide(ini, true); };
      img.onerror = function () { if (this.parentNode) this.parentNode.removeChild(this); };
      img.src = viaPonte(item.logo);
      logo.appendChild(img);
    }
    function newMedia(e) {
      if (media) media.destroy();
      engine = e;
      var token = ++attempt;
      media = makePlayer(e, surface, guardCb(cb, function () { return token === attempt && !screen.destroyed; }));
    }
    function stopMedia() { attempt++; clearTimeout(watchdog); if (media) media.destroy(); media = null; }
    function tune(i) {
      idx = (i + list.length) % list.length;
      item = list[idx];
      stopped = false;
      engines = enginesAvailable();
      var pref = chosenEngine();
      engines.sort(function (a, b) { return (a === pref ? 0 : 1) - (b === pref ? 0 : 1); });
      ei = 0;
      engine = engines[0];
      render();
      setLogo();
      Lists.addRecent(item);
      Radio.click(item.id);
      play();
    }
    function play() {
      playingOk = false;
      newMedia(engines[ei] || engine || chosenEngine());
      var my = attempt;
      setText(rState, 'Conectando…');
      clearTimeout(watchdog);
      watchdog = setTimeout(function () { if (my === attempt && !playingOk) { Diag.error = 'tempo esgotado'; fail(); } }, 20000);
      media.load(streamUrl({ url: item.url }, engine), 0);
    }
    function fail() {
      if (screen.destroyed || playingOk || stopped) return;
      clearTimeout(watchdog);
      var my = attempt;
      setTimeout(function () {
        if (my !== attempt || screen.destroyed || playingOk || stopped) return;
        if (ei < engines.length - 1) { ei++; play(); return; }
        stopMedia();
        var it = item;
        setText(rState, 'Esta rádio não abriu agora. Use Próxima ou CH para trocar.' + (PONTE ? '' : ' Rádios em HTTPS só abrem com a ponte.'));
        checkOnline(function (online) {
          if (online) { Fail.mark(it.url); return; }
          if (!screen.destroyed && it === item) setText(rState, 'A TV parece estar sem internet. Confira a conexão.');
        });
      }, 300);
    }
    function toggle() {
      if (stopped) { stopped = false; render(); play(); return; }
      stopped = true;
      stopMedia();
      setText(rState, 'Parada');
      render();
    }
    screen.onKey = function (k) {
      if (k === K.CHUP) { tune(idx + 1); return true; }
      if (k === K.CHDOWN) { tune(idx - 1); return true; }
      if (k === K.YELLOW) {
        var av = enginesAvailable();
        if (av.length < 2) { toast('Só há um player disponível nesta TV'); return true; }
        var next = av[(av.indexOf(engine) + 1) % av.length];
        Store.set('engine', next);
        toast('Player: ' + engineName(next));
        tune(idx);
        return true;
      }
      if (k === K.PLAYPAUSE || k === K.PLAY || k === K.PAUSE) { toggle(); return true; }
      if (k === K.STOP) { App.pop(); return true; }
      return false;
    };
    screen.onShow = function () { screensaver(false); tune(idx); };
    screen.onHide = function () {
      screensaver(true);
      stopMedia();
    };
    screen.initialFocus = function () { return bPP; };
    return screen;
  }

  // ================================================================ diagnóstico (vermelho)

  function toggleDiag() {
    var box = document.getElementById('diag');
    if (box) { box.parentNode.removeChild(box); return; }
    box = el('div');
    box.id = 'diag';
    var lines = [
      'TVComum ' + VERSION + ' · ' + (ON_TV ? 'TV Samsung (Orsay)' : 'fora da TV') + ' · ' + navigator.userAgent.slice(0, 90),
      'janela ' + window.innerWidth + 'x' + window.innerHeight + ' · ponte: ' + (PONTE || 'desligada'),
      'rede: ' + Net.ok + ' ok, ' + Net.fail + ' falhas' + (Net.lastError ? ' · última: ' + Net.lastError.slice(0, 140) : ''),
      'players disponíveis: ' + enginesAvailable().join(', ') + ' · em uso: ' + (Diag.engine || chosenEngine()),
      'área avplay ' + rectFor('avplay').join(',') + ' · área plugin ' + rectFor('sef').join(','),
      'último erro do vídeo: ' + (Diag.error || '—'),
      'url: ' + String(Diag.url || '—').slice(0, 160),
      'teclas: ' + Diag.keys.join(' '),
      ''
    ].concat(Diag.events);
    box.appendChild(document.createTextNode(lines.join('\n')));
    App.stage.appendChild(box);
  }

  // ================================================================ partida

  function fitStage() {
    var w = window.innerWidth || 1280, h = window.innerHeight || 720;
    App.stage.style.zoom = String(Math.min(w / 1920, h / 1080));
  }

  function onKey(e) {
    var k = e.keyCode;
    App.userActed = true;
    Diag.keys.push(k);
    if (Diag.keys.length > 10) Diag.keys.shift();
    if (k === K.EXIT) return;
    if (k === K.BACK || k === K.BKSP) {
      k = K.BACK;
      try { widgetAPI.blockNavigation(e); } catch (x) { /* fora da TV */ }
    }
    var s = App.top();
    if (!s) return;
    var handled = s.onKey ? s.onKey(k) : false;
    if (!handled) {
      if (k === K.LEFT) Focus.move('left');
      else if (k === K.RIGHT) Focus.move('right');
      else if (k === K.UP) Focus.move('up');
      else if (k === K.DOWN) Focus.move('down');
      else if (k === K.ENTER) { if (Focus.cur && Focus.cur._onSelect) Focus.cur._onSelect(); }
      else if (k === K.BACK) App.pop();
      else if (k === K.RED) toggleDiag();
      else return;
    }
    if (e.preventDefault) e.preventDefault();
  }

  function start() {
    App.stage = document.getElementById('stage');
    fitStage();
    try {
      pluginAPI.unregistKey(tvKey.KEY_VOL_UP);
      pluginAPI.unregistKey(tvKey.KEY_VOL_DOWN);
      pluginAPI.unregistKey(tvKey.KEY_MUTE);
      document.getElementById('pluginNNavi').SetBannerState(1);
    } catch (e) { /* fora da TV */ }
    try {
      pluginAPI.registKey(tvKey.KEY_RED); pluginAPI.registKey(tvKey.KEY_GREEN); pluginAPI.registKey(tvKey.KEY_YELLOW);
      pluginAPI.registKey(tvKey.KEY_CH_UP); pluginAPI.registKey(tvKey.KEY_CH_DOWN);
    } catch (e) { /* ok */ }

    var anchor = document.getElementById('anchor');
    if (ON_TV) anchor.onkeydown = onKey;
    else document.onkeydown = onKey;
    anchor.focus();
    setInterval(function () { if (document.activeElement !== anchor) { try { anchor.focus(); } catch (e) { /* ok */ } } }, 1000);

    document.onclick = function (e) {
      var f = closest(e.target, 'focusable');
      if (!f || !Focus.root || !contains(Focus.root, f)) return;
      App.userActed = true;
      Focus.set(f);
      if (f._onSelect) f._onSelect();
    };

    App.push(HomeScreen());
    try { widgetAPI.sendReadyEvent(); } catch (e) { /* fora da TV */ }
  }

  window.TVComum = { parseM3U: parseM3U, streamUrl: streamUrl, Fail: Fail, Settings: Settings, isLocalUrl: isLocalUrl, viaPonte: viaPonte };
  window.onload = start;
})();
