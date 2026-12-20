/*
 * TVComum — TV ao vivo e rádios abertas para TVs Samsung (Tizen).
 * Listas de TV: iptv-org (https://github.com/iptv-org/iptv), baixadas e renovadas pelo próprio app.
 * Rádios: Radio Browser (https://www.radio-browser.info), consultado ao vivo, com cache.
 * Navegação, player e componentes vêm do AcervoTV.
 */
(function () {
  'use strict';

  // ================================================================ configuração

  const VERSION = '1.4';
  const IPTV = 'https://iptv-org.github.io/iptv/';
  const IPTV_API = 'https://iptv-org.github.io/api/';
  const RB_BOOT = 'https://all.api.radio-browser.info/json/servers';
  const RB_FALLBACK = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info'];
  const TTL = 12 * 3600 * 1000;          // listas são renovadas a cada 12 horas
  const TTL_LONG = 7 * 24 * 3600 * 1000; // lista de países
  const COLS = 6;
  const TRACK_PAD = 96;
  const ROW_MAX = 60;                    // cards por fileira na tela inicial

  const CATEGORIES = [
    ['news', 'Notícias'], ['sports', 'Esportes'], ['movies', 'Filmes'], ['music', 'Música'],
    ['documentary', 'Documentários'], ['kids', 'Infantil'], ['culture', 'Cultura'], ['education', 'Educação'],
    ['entertainment', 'Entretenimento'], ['series', 'Séries'], ['comedy', 'Comédia'], ['classic', 'Clássicos'],
    ['science', 'Ciência'], ['cooking', 'Culinária'], ['travel', 'Viagem'], ['animation', 'Animação'],
    ['family', 'Família'], ['lifestyle', 'Estilo de vida'], ['outdoor', 'Ar livre'], ['relax', 'Relax'],
    ['religious', 'Religião'], ['business', 'Negócios'], ['legislative', 'Legislativo'], ['weather', 'Clima'],
    ['auto', 'Automóveis'], ['public', 'Públicas'], ['general', 'Geral'], ['shop', 'Compras'],
  ];
  const TV_ROWS = [
    { title: 'Em português', path: 'languages/por.m3u' },
    { title: 'Notícias', path: 'categories/news.m3u' },
    { title: 'Notícias EUA', path: 'countries/us.m3u', group: 'news' },   // canais dos EUA da categoria News
    { title: 'Música', path: 'categories/music.m3u' },
    { title: 'Filmes', path: 'categories/movies.m3u' },
    { title: 'Documentários', path: 'categories/documentary.m3u' },
    { title: 'Esportes', path: 'categories/sports.m3u' },
    { title: 'Infantil', path: 'categories/kids.m3u' },
    { title: 'Cultura', path: 'categories/culture.m3u' },
  ];
  const RADIO_GENRES = [
    ['mpb', 'MPB'], ['samba', 'Samba'], ['bossa nova', 'Bossa nova'], ['jazz', 'Jazz'], ['classical', 'Clássica'],
    ['rock', 'Rock'], ['news', 'Notícias'], ['talk', 'Entrevistas e debates'], ['electronic', 'Eletrônica'],
    ['blues', 'Blues'], ['reggae', 'Reggae'], ['pop', 'Pop'], ['forro', 'Forró'], ['sertanejo', 'Sertanejo'],
    ['gospel', 'Gospel'], ['lounge', 'Lounge'], ['soul', 'Soul'], ['hip hop', 'Hip hop'], ['latin', 'Latina'],
    ['world music', 'World music'], ['ambient', 'Ambient'], ['oldies', 'Antigas'], ['80s', 'Anos 80'], ['public radio', 'Rádios públicas'],
  ];
  const RADIO_ROWS = ['mpb', 'samba', 'jazz', 'classical', 'news', 'rock', 'electronic'];

  const K = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, SPACE: 32,
    BACK: 10009, ESC: 27, BKSP: 8,
    PLAYPAUSE: 10252, PLAY: 415, PAUSE: 19, STOP: 413, FF: 417, RW: 412,
    CHUP: 427, CHDOWN: 428, PGUP: 33, PGDN: 34,
    RED: 403, GREEN: 404, YELLOW: 405, DIAG: 192,
  };

  const ICONS = {
    search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.4 15.4L21 21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.2v15.6L20 12z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="5.5" y="4" width="4.5" height="16" rx="1" fill="currentColor"/><rect x="14" y="4" width="4.5" height="16" rx="1" fill="currentColor"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M6 5v14M19 5v14L8.5 12z" fill="currentColor" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M18 5v14M5 5v14l10.5-7z" fill="currentColor" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    starfull: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.8z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M10 6l-6 6 6 6M4.5 12H20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tv: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 21h8M9 2.5l3 2.5 3-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    radio: '<svg viewBox="0 0 24 24"><rect x="2.5" y="8" width="19" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="16" cy="14" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 12h4M6 16h4M5 8l12-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    grid: '<svg viewBox="0 0 24 24"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    refresh: '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M19 3.5v4.3h-4.3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    cc: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.6 10.1a2.6 2.6 0 1 0 0 3.8M17.6 10.1a2.6 2.6 0 1 0 0 3.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  // ================================================================ utilidades

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function icon(name) { const s = el('span', 'ico'); s.innerHTML = ICONS[name] || ''; return s; }
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // primeira letra das duas primeiras palavras, pulando pontuação (sem regex \p{L}, que TVs antigas não aceitam)
  const initials = (n) => String(n || '').split(/\s+/).map((w) => w.replace(/^[\u0000-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00bf\u2000-\u206f]+/, ''))
    .filter((w) => w && !/^[\ud800-\udfff]/.test(w)).slice(0, 2).map((w) => w.charAt(0)).join('').toUpperCase() || '?';
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ================================================================ armazenamento local

  const Store = {
    get(k, d) { try { const v = localStorage.getItem('tvcomum.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) {
      try { localStorage.setItem('tvcomum.' + k, JSON.stringify(v)); return true; }
      catch (e) { Cache.trim(); try { localStorage.setItem('tvcomum.' + k, JSON.stringify(v)); return true; } catch (e2) { return false; } }
    },
    del(k) { try { localStorage.removeItem('tvcomum.' + k); } catch (e) { /* ok */ } },
  };

  const Settings = {
    get() { return Object.assign({ country: 'br', hideFailed: true }, Store.get('settings', {})); },
    set(patch) { Store.set('settings', Object.assign(this.get(), patch)); },
  };

  // Cache das listas (iptv-org e Radio Browser), com validade.
  const mem = {};
  const Cache = {
    get(key, ttl) {
      const v = mem[key] || Store.get('c:' + key, null);
      if (!v) return null;
      mem[key] = v;
      return { data: v.data, fresh: Date.now() - v.t < ttl };
    },
    put(key, data) {
      const v = { t: Date.now(), data: data };
      mem[key] = v;
      Store.set('c:' + key, v);
    },
    clear() {
      Object.keys(mem).forEach((k) => delete mem[k]);
      try {
        Object.keys(localStorage).filter((k) => k.indexOf('tvcomum.c:') === 0).forEach((k) => localStorage.removeItem(k));
      } catch (e) { /* ok */ }
    },
    trim() { // se o armazenamento encher, apaga os caches mais velhos
      try {
        const keys = Object.keys(localStorage).filter((k) => k.indexOf('tvcomum.c:') === 0)
          .map((k) => { let t = 0; try { t = JSON.parse(localStorage.getItem(k)).t; } catch (e) { /* ok */ } return [k, t]; })
          .sort((a, b) => a[1] - b[1]);
        keys.slice(0, Math.ceil(keys.length / 2)).forEach((k) => localStorage.removeItem(k[0]));
      } catch (e) { /* ok */ }
    },
  };

  // Busca com cache: devolve o que há no cache na hora e renova em segundo plano se estiver velho.
  function cached(key, ttl, loader, cb) {
    const c = Cache.get(key, ttl);
    if (c) {
      cb(null, c.data);
      if (!c.fresh) loader().then((d) => Cache.put(key, d), () => { /* fica o velho */ });
      return;
    }
    loader().then((d) => { Cache.put(key, d); cb(null, d); }, (e) => cb(e));
  }

  // Favoritos, recentes e canais que falharam
  const Lists = {
    favs(kind) { return Store.get('fav:' + kind, []); },
    isFav(item) { return this.favs(item.kind).some((x) => x.id === item.id); },
    toggleFav(item) {
      let a = this.favs(item.kind);
      const had = a.some((x) => x.id === item.id);
      a = had ? a.filter((x) => x.id !== item.id) : [compact(item)].concat(a);
      Store.set('fav:' + item.kind, a);
      return !had;
    },
    recents(kind) { return Store.get('rec:' + kind, []); },
    addRecent(item) {
      const a = [compact(item)].concat(this.recents(item.kind).filter((x) => x.id !== item.id)).slice(0, 30);
      Store.set('rec:' + item.kind, a);
    },
  };
  function compact(item) { const o = Object.assign({}, item); delete o._el; return o; }

  // Falhas por endereço: guarda as datas das últimas falhas e só conta as dos últimos 3 dias.
  const FAIL_WINDOW = 3 * 24 * 3600 * 1000;
  const Fail = {
    all() { return Store.get('fail2', {}); },
    recent(map, url) { const now = Date.now(); return (map[url] || []).filter((t) => now - t < FAIL_WINDOW); },
    mark(url) { const a = this.all(); a[url] = this.recent(a, url).concat(Date.now()).slice(-5); this.save(a); },
    ok(url) { const a = this.all(); if (a[url]) { delete a[url]; this.save(a); } },
    save(a) {
      const last = (k) => a[k][a[k].length - 1] || 0;
      const keys = Object.keys(a).sort((x, y) => last(y) - last(x));
      keys.forEach((k, i) => { if (i >= 800 || !this.recent(a, k).length) delete a[k]; });
      Store.set('fail2', a);
    },
    clear() { Store.set('fail2', {}); },
    // um item está "fora do ar" se todas as fontes falharam 2+ vezes nos últimos 3 dias
    isDead(item, map) {
      map = map || this.all();
      const urls = item.kind === 'tv' ? item.streams.map((st) => st.url) : [item.url];
      return urls.length > 0 && urls.every((u) => this.recent(map, u).length >= 2);
    },
  };

  // Endereços da rede de casa (roteador, câmeras...) vindos das listas públicas são ignorados
  function isLocalUrl(u) {
    const m = /^(https?):\/\/(?:[^@\/?#]*@)?(\[[^\]]*\]|[^:\/?#]*)/i.exec(String(u || ''));
    if (!m) return true;
    let h = m[2].toLowerCase().replace(/\.$/, '');
    if (h.charAt(0) === '[') {
      h = h.slice(1, -1);
      return h === '::1' || h === '::' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^::ffff:/.test(h) || /^64:ff9b:/.test(h);
    }
    if (!h || h === 'localhost' || h.indexOf('.') < 0 || /\.(local|localhost|lan|home|internal|intranet|localdomain|home\.arpa)$/.test(h)) return true;
    const p = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
    if (p) {
      const a = +p[1], b = +p[2];
      return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
    }
    return /^[0-9a-fx.]+$/.test(h);   // formas numéricas estranhas (0x7f.1, 2130706433)
  }
  const safeUrl = (u) => (u && !isLocalUrl(u) ? u : '');

  // Antes de dar um canal ou rádio como fora do ar, confere se a TV está com internet
  let onlineCache = { t: 0, ok: true };
  function checkOnline(cb) {
    if (navigator.onLine === false) { cb(false); return; }
    if (Date.now() - onlineCache.t < 30000) { cb(onlineCache.ok); return; }
    fetchText(IPTV_API + 'countries.json?online=' + Date.now(), 8000).then(() => true, () => false).then((ok) => {
      onlineCache = { t: Date.now(), ok: ok };
      cb(ok);
    });
  }

  // ================================================================ rede

  const Net = { ok: 0, fail: 0, last: '' };
  async function fetchText(url, timeout) {
    // AbortController só existe a partir do Chromium 66; nas TVs mais antigas o limite de tempo vem do Promise.race
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = null;
    const limit = new Promise((resolve, reject) => {
      timer = setTimeout(() => { if (ctl) ctl.abort(); reject(new Error('tempo esgotado')); }, timeout || 25000);
    });
    try {
      const r = await Promise.race([fetch(url, ctl ? { signal: ctl.signal } : {}), limit]);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const t = await Promise.race([r.text(), limit]);
      Net.ok++;
      return t;
    } catch (e) {
      Net.fail++;
      Net.last = (e.message || e) + ' · ' + url;
      throw e;
    } finally { clearTimeout(timer); }
  }
  const fetchJSON = async (url, timeout) => JSON.parse(await fetchText(url, timeout));

  // ---- listas M3U do iptv-org
  function parseM3U(text) {
    const lines = text.replace(/\r/g, '').split('\n');
    const byKey = new Map();
    let cur = null, opts = {};
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.indexOf('#EXTINF') === 0) {
        const m = line.match(/^#EXTINF:\s*-?\d+(?:\.\d+)?((?:\s+[\w-]+="[^"]*")*)\s*,(.*)$/);
        if (!m) { cur = null; continue; }
        const attrs = {};
        m[1].replace(/([\w-]+)="([^"]*)"/g, (all, k, v) => { attrs[k] = v; return ''; });
        cur = { attrs: attrs, raw: m[2].trim() };
        opts = {};
      } else if (line.indexOf('#EXTVLCOPT:') === 0) {
        const m = line.match(/^#EXTVLCOPT:http-(referrer|user-agent)=(.*)$/);
        if (m) opts[m[1] === 'referrer' ? 'ref' : 'ua'] = m[2].trim();
      } else if (line[0] !== '#' && cur && isLocalUrl(line)) {
        cur = null;
      } else if (line[0] !== '#' && cur) {
        let name = cur.raw;
        const labels = [];
        name = name.replace(/\[([^\]]+)\]/g, (a, l) => { labels.push(l.trim()); return ''; });
        let q = '';
        name = name.replace(/\((\d{3,4}[pi])\)/i, (a, x) => { q = x; return ''; }).replace(/\s+/g, ' ').trim();
        const id = cur.attrs['tvg-id'] || norm(name);
        const stream = { url: line, q: q };
        if (opts.ua) stream.ua = opts.ua;
        if (opts.ref) stream.ref = opts.ref;
        let item = byKey.get(id);
        if (!item) {
          item = { kind: 'tv', id: id, name: name, logo: safeUrl(cur.attrs['tvg-logo']), group: cur.attrs['group-title'] || '', labels: labels, streams: [] };
          byKey.set(id, item);
        }
        item.streams.push(stream);
        if (!item.logo) item.logo = safeUrl(cur.attrs['tvg-logo']);
        cur = null;
      }
    }
    // dentro de cada canal, a melhor qualidade primeiro (até 1080p) e sem restrição antes das com restrição
    const qn = (s) => { const n = parseInt(s.q, 10) || 0; return n > 1080 ? 500 : n; };
    const out = Array.from(byKey.values());
    out.forEach((c) => c.streams.sort((a, b) => ((a.ref || a.ua) ? 1 : 0) - ((b.ref || b.ua) ? 1 : 0) || qn(b) - qn(a)));
    return out;
  }
  const TV = {
    playlist(path, cb) {
      cached('m3u:' + path, TTL, () => fetchText(IPTV + path, 40000).then(parseM3U), cb);
    },
    countries(cb) {
      cached('countries', TTL_LONG, () => fetchJSON(IPTV_API + 'countries.json').then((a) =>
        a.map((c) => ({ code: String(c.code || '').toLowerCase(), name: c.name, flag: c.flag || '' }))
          .filter((c) => c.code).sort((x, y) => x.name.localeCompare(y.name))), cb);
    },
    countryName(code, cb) {
      this.countries((err, list) => {
        const c = !err && list.find((x) => x.code === code);
        cb(c ? namePt(c) : code.toUpperCase());
      });
    },
  };
  // filtra uma lista pela categoria do iptv-org (group-title, ex.: "News;General")
  const byGroup = (items, group) => items.filter((x) => String(x.group || '').toLowerCase().split(';').map((g) => g.trim()).indexOf(group) >= 0);
  const PT_COUNTRIES = { br: 'Brasil', pt: 'Portugal', us: 'Estados Unidos', gb: 'Reino Unido', es: 'Espanha', fr: 'França', de: 'Alemanha', it: 'Itália', ar: 'Argentina', mx: 'México', uy: 'Uruguai', cl: 'Chile', co: 'Colômbia', pe: 'Peru', py: 'Paraguai', bo: 'Bolívia', ve: 'Venezuela', ca: 'Canadá', jp: 'Japão', ao: 'Angola', mz: 'Moçambique', cv: 'Cabo Verde', ru: 'Rússia', cn: 'China', in: 'Índia', za: 'África do Sul', nl: 'Holanda', be: 'Bélgica', ch: 'Suíça', at: 'Áustria', se: 'Suécia', no: 'Noruega', dk: 'Dinamarca', fi: 'Finlândia', ie: 'Irlanda', gr: 'Grécia', tr: 'Turquia', kr: 'Coreia do Sul', au: 'Austrália', nz: 'Nova Zelândia', cu: 'Cuba', ec: 'Equador' };
  const namePt = (c) => (c.flag ? c.flag + ' ' : '') + (PT_COUNTRIES[c.code] || c.name);

  // ---- Radio Browser
  const Radio = {
    servers: null,
    async hosts() {
      if (this.servers) return this.servers;
      let list = [];
      try {
        const a = await fetchJSON(RB_BOOT, 8000);
        list = Array.from(new Set(a.map((s) => s.name).filter(Boolean)));
      } catch (e) { /* usa a lista fixa */ }
      if (!list.length) list = RB_FALLBACK;
      this.servers = shuffle(list);
      return this.servers;
    },
    async get(path) {
      const hosts = await this.hosts();
      let last;
      for (let i = 0; i < hosts.length; i++) {
        try {
          const r = await fetchJSON('https://' + hosts[i] + path, 15000);
          if (i) this.servers = hosts.slice(i).concat(hosts.slice(0, i)); // fica com o que respondeu
          return r;
        } catch (e) { last = e; }
      }
      throw last || new Error('Radio Browser fora do ar');
    },
    toItem(s) {
      return {
        kind: 'radio', id: s.stationuuid, name: (s.name || '').trim(), logo: safeUrl(s.favicon),
        url: safeUrl(s.url_resolved || s.url), tags: String(s.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 6),
        cc: String(s.countrycode || '').toLowerCase(), country: s.country || '', codec: s.codec || '', bitrate: s.bitrate || 0, hls: !!s.hls,
      };
    },
    search(params, cb, key) {
      const q = Object.assign({ hidebroken: 'true', order: 'clickcount', reverse: 'true', limit: '80' }, params);
      const qs = Object.keys(q).map((k) => k + '=' + encodeURIComponent(q[k])).join('&');
      const loader = () => this.get('/json/stations/search?' + qs).then((a) => {
        const seen = new Set();
        return a.map((s) => this.toItem(s)).filter((s) => {
          const k = norm(s.name);
          if (!s.url || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      });
      if (key) cached('rb:' + key, TTL, loader, cb);
      else loader().then((d) => cb(null, d), (e) => cb(e));
    },
    click(id) { this.get('/json/url/' + encodeURIComponent(id)).catch(() => { /* só estatística */ }); },
    countries(cb) {
      cached('rbcountries', TTL_LONG, () => this.get('/json/countrycodes?hidebroken=true&order=stationcount&reverse=true')
        .then((a) => a.filter((c) => c.name && c.stationcount > 0).map((c) => ({ code: c.name.toLowerCase(), n: c.stationcount }))), cb);
    },
  };

  // ================================================================ foco e navegação (do AcervoTV)

  const Focus = {
    root: null,
    cur: null,
    rows() {
      if (!this.root) return [];
      return Array.prototype.filter.call(this.root.querySelectorAll('.row'), (r) => !r.closest('[hidden]') && r.querySelector('.focusable'));
    },
    items(row) { return Array.prototype.filter.call(row.querySelectorAll('.focusable'), (e) => !e.closest('[hidden]')); },
    first() { const rows = this.rows(); return rows.length ? this.items(rows[0])[0] : null; },
    set(target) {
      if (!target) target = this.first();
      if (!target) return;
      if (this.cur && this.cur !== target) this.cur.classList.remove('focused');
      this.cur = target;
      target.classList.add('focused');
      const row = target.closest('.row');
      if (row) row.dataset.idx = String(this.items(row).indexOf(target));
      this.reveal(target);
      if (target._onFocus) target._onFocus();
    },
    reveal(target) {
      const rail = target.closest('.rail');
      if (rail && rail.dataset.fit) {
        // fileira de filtros: só rola quando o botão sairia da área visível
        const w = rail.parentNode.clientWidth, cur = +(rail.dataset.x || 0);
        let x = cur;
        if (target.offsetLeft + target.offsetWidth - x > w) x = target.offsetLeft + target.offsetWidth - w + 40;
        if (target.offsetLeft < x) x = Math.max(0, target.offsetLeft - 40);
        rail.dataset.x = String(x);
        rail.style.transform = x ? 'translate3d(' + (-x) + 'px,0,0)' : '';
      } else if (rail) {
        if (!rail.dataset.pad) rail.dataset.pad = String(parseFloat(getComputedStyle(rail).paddingLeft) || TRACK_PAD);
        const x = Math.max(0, target.offsetLeft - +rail.dataset.pad);
        rail.style.transform = x ? 'translate3d(' + (-x) + 'px,0,0)' : '';
      }
      const row = target.closest('.row'), sc = target.closest('.scroller');
      if (!row || !sc) return;
      const rows = this.rows(), idx = rows.indexOf(row), H = sc.dataset.h ? +sc.dataset.h : 1080, cur = +(sc.dataset.y || 0);
      let y;
      if (idx <= 0) y = 0;
      else if (sc.dataset.mode === 'visible') {
        const rt = row.offsetTop, rb = rt + row.offsetHeight;
        if (rb - rt > H - 120) y = rt - 60;
        else if (rb - cur > H - 40) y = rb - H + 40;
        else if (rt - cur < 40) y = rt - 40;
        else y = cur;
      } else y = row.offsetTop - (sc.dataset.top ? +sc.dataset.top : 150);
      y = Math.max(0, Math.min(y, Math.max(0, sc.offsetHeight - H)));
      sc.dataset.y = String(y);
      sc.style.transform = y ? 'translate3d(0,' + (-y) + 'px,0)' : '';
    },
    move(dir) {
      const cur = this.cur && this.root && this.root.contains(this.cur) ? this.cur : null;
      if (!cur) { this.set(null); return; }
      const row = cur.closest('.row'), rows = this.rows(), ri = rows.indexOf(row);
      if (dir === 'left' || dir === 'right') {
        const items = this.items(row), ni = items.indexOf(cur) + (dir === 'right' ? 1 : -1);
        if (ni >= 0 && ni < items.length) this.set(items[ni]);
        return;
      }
      const ti = ri + (dir === 'down' ? 1 : -1);
      if (ti < 0 || ti >= rows.length) return;
      const target = rows[ti], items = this.items(target);
      let pick;
      if (target.classList.contains('carousel')) pick = items[Math.min(+(target.dataset.idx || 0), items.length - 1)];
      else {
        const center = (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
        const cx = center(cur);
        pick = items.reduce((best, e) => (Math.abs(center(e) - cx) < Math.abs(center(best) - cx) ? e : best), items[0]);
      }
      this.set(pick);
    },
  };

  const App = {
    stage: null,
    stack: [],
    userActed: false,
    top() { return this.stack[this.stack.length - 1]; },
    push(screen) {
      const prev = this.top();
      if (prev) {
        prev.lastFocus = Focus.cur;
        if (Focus.cur) Focus.cur.classList.remove('focused');
        if (!screen.overlay) { prev.el.hidden = true; if (prev.onHide) prev.onHide(); }
      }
      this.stack.push(screen);
      this.stage.appendChild(screen.el);
      screen.el.hidden = false;
      Focus.root = screen.el;
      Focus.cur = null;
      if (screen.onShow) screen.onShow(true);
      if (!Focus.cur) Focus.set(screen.initialFocus ? screen.initialFocus() : null);
    },
    pop() {
      if (this.stack.length <= 1) { exitApp(); return; }
      const s = this.stack.pop();
      s.destroyed = true;
      if (s.onHide) s.onHide();
      s.el.remove();
      const t = this.top();
      t.el.hidden = false;
      Focus.root = t.el;
      Focus.cur = null;
      if (t.onShow && !s.overlay) t.onShow(false);
      let lf = t.lastFocus;
      if (lf && (!t.el.contains(lf) || lf.closest('[hidden]'))) {
        const key = lf.dataset.key;
        lf = key ? t.el.querySelector('.focusable[data-key="' + (window.CSS && CSS.escape ? CSS.escape(key) : key) + '"]') : null;
      }
      Focus.set(lf);
    },
    replaceTop(screen) { // troca a tela atual por outra, sem empilhar
      const s = this.stack.pop();
      s.destroyed = true;
      if (s.onHide) s.onHide();
      s.el.remove();
      this.stack.push(screen);
      this.stage.appendChild(screen.el);
      Focus.root = screen.el;
      Focus.cur = null;
      if (screen.onShow) screen.onShow(true);
      if (!Focus.cur) Focus.set(screen.initialFocus ? screen.initialFocus() : null);
    },
  };
  function exitApp() { try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* fora da TV */ } }
  function screensaver(on) {
    try {
      const S = webapis.appcommon.AppCommonScreenSaverState;
      webapis.appcommon.setScreenSaver(on ? S.SCREEN_SAVER_ON : S.SCREEN_SAVER_OFF);
    } catch (e) { /* fora da TV */ }
  }

  // ================================================================ componentes

  function button(label, onSelect, iconName, key, small) {
    const b = el('div', 'btn focusable');
    if (iconName) b.appendChild(icon(iconName));
    const l = el('span', 'lbl', label);
    b.appendChild(l);
    if (small) b.appendChild(el('small', null, small));
    b._onSelect = onSelect;
    if (key) b.dataset.key = key;
    return b;
  }

  function logoBox(cls, item) {
    const box = el('div', cls);
    const ini = el('span', 'initials', initials(item.name));
    if (item.logo) {
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => { img.remove(); box.appendChild(ini); };
      img.src = item.logo;
      box.appendChild(img);
    } else box.appendChild(ini);
    return box;
  }

  function subtitleOf(item) {
    if (item.kind === 'tv') {
      const q = item.streams && item.streams[0] && item.streams[0].q;
      return [q, item.labels && item.labels.join(' · ')].filter(Boolean).join(' · ') || String(item.group || '').split(';').map((g) => g.trim()).filter((g) => g && g !== 'Undefined').map((g) => CAT_LABELS[g.toLowerCase()] || g).join(', ');
    }
    return [item.tags && item.tags.slice(0, 3).join(', '), item.codec && item.bitrate ? item.codec + ' ' + item.bitrate + 'k' : ''].filter(Boolean).join(' · ');
  }

  // card de canal ou rádio; list é a lista inteira (para trocar de canal no player)
  function itemCard(item, list, index, ctx, failMap) {
    const c = el('div', 'lcard focusable');
    c.dataset.key = item.kind + ':' + item.id;
    const th = logoBox('lthumb', item);
    if (item.kind === 'tv' && item.labels && item.labels.length) th.appendChild(el('span', 'badge', item.labels[0]));
    c.appendChild(th);
    c.appendChild(el('div', 'ctitle', item.name));
    c.appendChild(el('div', 'csub', subtitleOf(item)));
    if (Fail.isDead(item, failMap)) c.classList.add('dead');
    c._onSelect = () => openPlayer(list, index, ctx);
    return c;
  }

  function openPlayer(list, index, ctx) {
    const item = list[index];
    App.push(item.kind === 'tv' ? TvPlayer(list, index, ctx) : RadioPlayer(list, index, ctx));
  }

  function visibleItems(items) {
    if (!Settings.get().hideFailed) return items;
    const map = Fail.all();
    return items.filter((x) => !Fail.isDead(x, map));
  }

  // Fileira horizontal. load(cb) entrega a lista de itens.
  function Shelf(title, load, opts) {
    opts = opts || {};
    const row = el('section', 'row carousel shelf');
    row.appendChild(el('h2', 'shelf-title', title));
    const track = el('div', 'track'), rail = el('div', 'rail');
    track.appendChild(rail);
    row.appendChild(track);
    let gen = 0;
    function skeleton() {
      for (let i = 0; i < 7; i++) {
        const s = el('div', 'lcard skeleton');
        s.appendChild(el('div', 'lthumb'));
        s.appendChild(el('div', 'cmeta'));
        rail.appendChild(s);
      }
    }
    function render() {
      const my = ++gen;
      rail.innerHTML = '';
      rail.style.transform = '';
      delete row.dataset.idx;
      if (!opts.instant) skeleton();
      load((err, items) => {
        if (my !== gen) return;
        rail.innerHTML = '';
        row.querySelectorAll('.shelf-msg').forEach((m) => m.remove());
        if (err) {
          row.hidden = false;
          row.appendChild(el('div', 'shelf-msg', 'Não foi possível carregar esta fileira agora.'));
          if (opts.onLoaded) opts.onLoaded(false);
          return;
        }
        const list = opts.keepAll ? (items || []) : visibleItems(items || []);
        const shown = list.slice(0, opts.max || ROW_MAX);
        const failMap = Fail.all();
        shown.forEach((it, i) => rail.appendChild(itemCard(it, list, i, { title: title }, failMap)));
        if (opts.more && list.length > shown.length) {
          const m = button('Ver todos (' + list.length + ')', () => opts.more(), 'grid', 'more:' + title);
          m.classList.add('more-btn');
          rail.appendChild(m);
        }
        row.hidden = !shown.length;
        if (opts.onLoaded) opts.onLoaded(true);
      });
    }
    return { el: row, render: render };
  }

  // ================================================================ tela inicial

  function HomeScreen() {
    const root = el('div', 'screen home');
    const sc = el('div', 'scroller');
    sc.dataset.top = '190';
    const header = el('header', 'row header');
    const brand = el('div', 'brand');
    brand.appendChild(el('span', 'logo', 'TVComum'));
    header.appendChild(brand);
    const tabs = el('div', 'tabs');
    const tabTv = button('TV', () => setMode('tv'), 'tv', 'tab:tv');
    const tabRadio = button('Rádio', () => setMode('radio'), 'radio', 'tab:radio');
    tabTv.classList.add('tab'); tabRadio.classList.add('tab');
    tabs.appendChild(tabTv); tabs.appendChild(tabRadio);
    header.appendChild(tabs);
    const sbox = el('div', 'searchbox focusable');
    sbox.dataset.key = 'search';
    sbox.appendChild(icon('search'));
    const sph = el('span', 'ph', '');
    sbox.appendChild(sph);
    sbox._onSelect = () => App.push(SearchScreen(mode));
    header.appendChild(sbox);
    root.appendChild(header);
    root.appendChild(sc);

    const screen = { el: root };
    let mode = Store.get('mode', 'tv');
    let shelves = [];

    function autoFocus() {
      if (App.userActed || App.top() !== screen) return;
      const c = sc.querySelector('.shelf:not([hidden]) .lcard.focusable');
      if (c && Focus.cur !== c) Focus.set(c);
    }

    function setMode(m) {
      if (m === mode && shelves.length) return;
      mode = m;
      Store.set('mode', m);
      build();
      Focus.set(m === 'tv' ? tabTv : tabRadio);
    }

    function build() {
      sc.innerHTML = '';
      sc.dataset.y = '0';
      sc.style.transform = '';
      tabTv.classList.toggle('active', mode === 'tv');
      tabRadio.classList.toggle('active', mode === 'radio');
      sph.textContent = mode === 'tv' ? 'Buscar canais de TV…' : 'Buscar rádios…';
      const st = Settings.get();
      const explore = el('div', 'row explore');
      shelves = [];

      if (mode === 'tv') {
        explore.appendChild(button('Países', () => App.push(CountriesScreen('tv')), 'globe', 'x:countries'));
        explore.appendChild(button('Categorias', () => App.push(CategoriesScreen()), 'grid', 'x:cats'));
        explore.appendChild(button('Atualizar listas', () => refreshAll(), 'refresh', 'x:refresh'));
        explore.appendChild(button('Ajustes', () => App.push(SettingsScreen()), 'gear', 'x:settings'));
        shelves.push(Shelf('Favoritos', (cb) => cb(null, Lists.favs('tv')), { instant: true, keepAll: true, onLoaded: autoFocus }));
        shelves.push(Shelf('Assistidos recentemente', (cb) => cb(null, Lists.recents('tv')), { instant: true, keepAll: true, onLoaded: autoFocus }));
        const countryShelf = Shelf('…', (cb) => TV.playlist('countries/' + st.country + '.m3u', cb), {
          onLoaded: autoFocus, more: () => App.push(ListScreen('tv', countryTitle, (cb) => TV.playlist('countries/' + st.country + '.m3u', cb))),
        });
        let countryTitle = st.country.toUpperCase();
        TV.countryName(st.country, (n) => { countryTitle = n; countryShelf.el.querySelector('.shelf-title').textContent = n; });
        shelves.push(countryShelf);
        TV_ROWS.forEach((r) => {
          const load = (cb) => TV.playlist(r.path, r.group ? (err, items) => cb(err, items && byGroup(items, r.group)) : cb);
          shelves.push(Shelf(r.title, load, { onLoaded: autoFocus, more: () => App.push(ListScreen('tv', r.title, load)) }));
        });
      } else {
        explore.appendChild(button('Países', () => App.push(CountriesScreen('radio')), 'globe', 'x:countries'));
        explore.appendChild(button('Gêneros', () => App.push(GenresScreen()), 'grid', 'x:genres'));
        explore.appendChild(button('Atualizar listas', () => refreshAll(), 'refresh', 'x:refresh'));
        explore.appendChild(button('Ajustes', () => App.push(SettingsScreen()), 'gear', 'x:settings'));
        shelves.push(Shelf('Favoritas', (cb) => cb(null, Lists.favs('radio')), { instant: true, keepAll: true, onLoaded: autoFocus }));
        shelves.push(Shelf('Ouvidas recentemente', (cb) => cb(null, Lists.recents('radio')), { instant: true, keepAll: true, onLoaded: autoFocus }));
        const cc = st.country;
        const topShelf = Shelf('Mais ouvidas', (cb) => Radio.search({ countrycode: cc.toUpperCase() }, cb, 'cc:' + cc), {
          onLoaded: autoFocus,
          more: () => App.push(ListScreen('radio', 'Rádios · ' + cc.toUpperCase(), (cb) => Radio.search({ countrycode: cc.toUpperCase(), limit: '300' }, cb, 'ccall:' + cc))),
        });
        TV.countryName(cc, (n) => { topShelf.el.querySelector('.shelf-title').textContent = 'Mais ouvidas · ' + n; });
        shelves.push(topShelf);
        shelves.push(Shelf('Em alta no mundo', (cb) => Radio.search({ order: 'clicktrend', limit: '60' }, cb, 'trend'), { onLoaded: autoFocus }));
        RADIO_ROWS.forEach((tag) => {
          const label = (RADIO_GENRES.find((g) => g[0] === tag) || [tag, tag])[1];
          shelves.push(Shelf(label, (cb) => Radio.search({ tag: tag }, cb, 'tag:' + tag), {
            onLoaded: autoFocus, more: () => App.push(ListScreen('radio', label, (cb) => Radio.search({ tag: tag, limit: '300' }, cb, 'tagall:' + tag))),
          }));
        });
      }
      sc.appendChild(explore);
      shelves.forEach((s, i) => { sc.appendChild(s.el); setTimeout(() => s.render(), i < 3 ? 0 : 120 * i); });
    }

    function refreshAll() {
      Cache.clear();
      Radio.servers = null;
      toast('Baixando as listas de novo…');
      build();
      Focus.set(sc.querySelector('[data-key="x:refresh"]'));
    }

    screen.onShow = (first) => {
      if (first) build();
      else if (shelves.length >= 2) { shelves[0].render(); shelves[1].render(); }
    };
    screen.onKey = (e) => {
      const k = e.keyCode;
      if ((k === K.BACK || k === K.ESC || k === K.BKSP) && !header.contains(Focus.cur)) {
        sc.dataset.y = '0';
        sc.style.transform = '';
        Focus.set(mode === 'tv' ? tabTv : tabRadio);
        return true;
      }
      return false;
    };
    screen.rebuild = () => { build(); if (App.top() === screen) Focus.set(mode === 'tv' ? tabTv : tabRadio); };
    screen.initialFocus = () => (mode === 'tv' ? tabTv : tabRadio);
    return screen;
  }

  // ================================================================ lista em grade (país, categoria, gênero, "ver todos")

  // ---- filtros combinados nas listas (ex.: Brasil + Comédia)
  const CAT_LABELS = {};
  CATEGORIES.forEach((c) => { CAT_LABELS[c[0]] = c[1]; });
  const countryNames = {};
  const countryLabelFor = (code) => PT_COUNTRIES[code] || countryNames[code] || code.toUpperCase();
  // o país do canal vem do tvg-id do iptv-org, ex.: "TVCultura.br@SD"
  function tvCountry(item) { const m = /\.([a-z]{2})(?:@|$)/i.exec(item.id || ''); return m ? m[1].toLowerCase() : ''; }
  function facetsFor(kind) {
    if (kind === 'tv') return [
      { key: 'cat', label: 'Categoria', all: 'Todas',
        values: (x) => String(x.group || '').toLowerCase().split(';').map((g) => g.trim()).filter((g) => g && g !== 'undefined'),
        name: (v) => CAT_LABELS[v] || v.charAt(0).toUpperCase() + v.slice(1) },
      { key: 'cc', label: 'País', all: 'Todos', values: (x) => { const c = tvCountry(x); return c ? [c] : []; }, name: countryLabelFor },
    ];
    return [
      { key: 'genre', label: 'Gênero', all: 'Todos',
        values: (x) => { const t = (x.tags || []).map((v) => v.toLowerCase()); return RADIO_GENRES.filter((g) => t.indexOf(g[0]) >= 0).map((g) => g[0]); },
        name: (v) => (RADIO_GENRES.find((g) => g[0] === v) || [v, v])[1] },
      { key: 'cc', label: 'País', all: 'Todos', values: (x) => (x.cc ? [x.cc] : []), name: countryLabelFor },
    ];
  }

  function ListScreen(kind, title, load) {
    const root = el('div', 'screen list');
    const sc = el('div', 'scroller');
    sc.dataset.mode = 'visible';
    root.appendChild(sc);
    sc.appendChild(el('h1', 'list-title', title));
    const sub = el('div', 'list-sub', 'Carregando…');
    sc.appendChild(sub);
    const facetBox = el('div', 'facets');
    sc.appendChild(facetBox);
    const grid = el('div', 'grid');
    sc.appendChild(grid);
    const screen = { el: root };
    const facets = facetsFor(kind), sel = {};
    let base = [], all = [], shown = 0, hiddenN = 0;

    function appendMore() {
      const failMap = Fail.all();
      const next = all.slice(shown, shown + COLS * 8);
      next.forEach((it) => {
        let row = grid.lastElementChild;
        if (!row || row.children.length >= COLS) { row = el('div', 'row grid-row'); grid.appendChild(row); }
        const idx = shown++;
        const c = itemCard(it, all, idx, { title: title }, failMap);
        c._onFocus = () => { if (idx >= shown - COLS * 2 && shown < all.length) appendMore(); };
        row.appendChild(c);
      });
    }
    const matches = (it, skip) => facets.every((f) => f.key === skip || !sel[f.key] || f.values(it).indexOf(sel[f.key]) >= 0);
    function renderSub() {
      const n = all.length, picked = facets.filter((f) => sel[f.key]).map((f) => f.name(sel[f.key]));
      sub.textContent = n + (kind === 'tv' ? (n === 1 ? ' canal' : ' canais') : (n === 1 ? ' rádio' : ' rádios'))
        + (picked.length ? ' · ' + picked.join(' + ') : '')
        + (hiddenN ? ' · ' + hiddenN + ' fora do ar escondidos (veja Ajustes)' : '');
    }
    // uma fileira de botões por filtro; as contagens já levam em conta o outro filtro escolhido
    function renderFacets(focusKey) {
      facetBox.innerHTML = '';
      facets.forEach((f) => {
        const distinct = new Set();
        base.forEach((it) => f.values(it).forEach((v) => distinct.add(v)));
        if (distinct.size < 2) return;
        const counts = {};
        base.forEach((it) => { if (matches(it, f.key)) f.values(it).forEach((v) => { counts[v] = (counts[v] || 0) + 1; }); });
        let vals = Object.keys(counts).sort((x, y) => counts[y] - counts[x] || f.name(x).localeCompare(f.name(y)));
        if (sel[f.key] && vals.indexOf(sel[f.key]) < 0) vals.unshift(sel[f.key]);
        vals = vals.slice(0, 50);
        const row = el('div', 'row carousel facet'), track = el('div', 'track'), rail = el('div', 'rail');
        row.appendChild(el('span', 'facet-label', f.label));
        const allBtn = button(f.all, () => pick(f.key, ''), null, 'f:' + f.key + ':');
        if (!sel[f.key]) allBtn.classList.add('active');
        rail.appendChild(allBtn);
        vals.forEach((v) => {
          const b = button(f.name(v), () => pick(f.key, sel[f.key] === v ? '' : v), null, 'f:' + f.key + ':' + v, String(counts[v] || 0));
          if (sel[f.key] === v) b.classList.add('active');
          rail.appendChild(b);
        });
        rail.dataset.fit = '1';
        track.appendChild(rail);
        row.appendChild(track);
        facetBox.appendChild(row);
      });
      if (focusKey) {
        const t = facetBox.querySelector('[data-key="' + focusKey.replace(/"/g, '\\"') + '"]');
        if (t) Focus.set(t);
      }
    }
    function pick(key, v) {
      sel[key] = v;
      all = base.filter((it) => matches(it));
      grid.innerHTML = '';
      shown = 0;
      renderSub();
      appendMore();
      renderFacets('f:' + key + ':' + v);
    }
    let pending = 2, loadErr = null, raw = [];
    function done() {
      if (--pending || screen.destroyed) return;
      if (loadErr) { sub.textContent = 'Não foi possível carregar esta lista. Confira a conexão e tente de novo.'; return; }
      base = visibleItems(raw);
      hiddenN = raw.length - base.length;
      all = base.slice();
      renderSub();
      renderFacets();
      appendMore();
      if (App.top() === screen && (!Focus.cur || !root.contains(Focus.cur))) Focus.set(grid.querySelector('.lcard'));
    }
    load((err, items) => { loadErr = err; raw = items || []; done(); });
    // nomes dos países em português para os botões de filtro
    TV.countries((err, list) => {
      if (!err) list.forEach((c) => { countryNames[c.code] = c.name; });
      done();
    });
    screen.initialFocus = () => grid.querySelector('.lcard');
    return screen;
  }

  // grade de botões (países, categorias, gêneros)
  function ChipsScreen(title, subText, chips) {
    const root = el('div', 'screen list chip-grid');
    const sc = el('div', 'scroller');
    sc.dataset.mode = 'visible';
    root.appendChild(sc);
    sc.appendChild(el('h1', 'list-title', title));
    const sub = el('div', 'list-sub', subText || '');
    sc.appendChild(sub);
    const grid = el('div', 'grid');
    sc.appendChild(grid);
    const screen = { el: root };
    function fill(list) {
      grid.innerHTML = '';
      list.forEach((c, i) => {
        let row = grid.lastElementChild;
        if (!row || row.children.length >= COLS) { row = el('div', 'row grid-row'); grid.appendChild(row); }
        row.appendChild(button(c.label, c.go, null, 'chip:' + c.key, c.small));
      });
      if (App.top() === screen && (!Focus.cur || !root.contains(Focus.cur))) Focus.set(grid.querySelector('.btn'));
    }
    if (typeof chips === 'function') chips((err, list) => {
      if (screen.destroyed) return;
      if (err) { sub.textContent = 'Não foi possível carregar a lista.'; return; }
      fill(list);
    });
    else fill(chips);
    screen.initialFocus = () => grid.querySelector('.btn');
    return screen;
  }

  function CountriesScreen(kind) {
    const st = Settings.get();
    return ChipsScreen(kind === 'tv' ? 'TV por país' : 'Rádios por país',
      'O país dos Ajustes (' + st.country.toUpperCase() + ') aparece primeiro', (cb) => {
        TV.countries((err, countries) => {
          if (err) { cb(err); return; }
          const byCode = {};
          countries.forEach((c) => { byCode[c.code] = c; });
          const make = (code, small) => {
            const c = byCode[code] || { code: code, name: code.toUpperCase(), flag: '' };
            const label = namePt(c);
            return {
              key: code, label: label, small: small,
              go: () => App.push(kind === 'tv'
                ? ListScreen('tv', label, (cb2) => TV.playlist('countries/' + code + '.m3u', cb2))
                : ListScreen('radio', 'Rádios · ' + label, (cb2) => Radio.search({ countrycode: code.toUpperCase(), limit: '300' }, cb2, 'ccall:' + code))),
            };
          };
          if (kind === 'tv') {
            const list = countries.map((c) => make(c.code));
            list.sort((a, b) => (a.key === st.country ? -1 : b.key === st.country ? 1 : a.label.replace(/^\S+\s/, '').localeCompare(b.label.replace(/^\S+\s/, ''))));
            cb(null, list);
          } else {
            Radio.countries((e2, rc) => {
              if (e2) { cb(e2); return; }
              const list = rc.map((c) => make(c.code, String(c.n)));
              list.sort((a, b) => (a.key === st.country ? -1 : b.key === st.country ? 1 : 0));
              cb(null, list);
            });
          }
        });
      });
  }
  function CategoriesScreen() {
    return ChipsScreen('TV por categoria', 'Canais do mundo todo, de todas as línguas',
      CATEGORIES.map((c) => ({ key: c[0], label: c[1], go: () => App.push(ListScreen('tv', c[1], (cb) => TV.playlist('categories/' + c[0] + '.m3u', cb))) })));
  }
  function GenresScreen() {
    return ChipsScreen('Rádios por gênero', 'As mais ouvidas de cada gênero, do mundo todo',
      RADIO_GENRES.map((g) => ({ key: g[0], label: g[1], go: () => App.push(ListScreen('radio', g[1], (cb) => Radio.search({ tag: g[0], limit: '300' }, cb, 'tagall:' + g[0]))) })));
  }

  // ================================================================ menu de escolha (com rolagem)

  function PickerScreen(title, options, current, onPick) {
    const root = el('div', 'screen picker');
    const panel = el('div', 'picker-panel');
    root.appendChild(panel);
    const sc = el('div', 'scroller');
    sc.dataset.mode = 'visible';
    panel.appendChild(sc);
    sc.appendChild(el('h2', 'picker-title', title));
    const opts = [];
    options.forEach((op, i) => {
      const row = el('div', 'row');
      const b = button(op.label, () => { App.pop(); onPick(i); }, i === current ? 'check' : 'none', 'opt' + i);
      b.classList.add('opt');
      row.appendChild(b);
      sc.appendChild(row);
      opts.push(b);
    });
    return { el: root, overlay: true, initialFocus: () => opts[Math.max(0, current)] };
  }

  // ================================================================ ajustes

  function SettingsScreen() {
    const root = el('div', 'screen settings');
    const sc = el('div', 'scroller');
    sc.dataset.mode = 'visible';
    root.appendChild(sc);
    sc.appendChild(el('h1', 'list-title', 'Ajustes'));
    const screen = { el: root };
    let changed = false;

    function render(focusKey) {
      sc.querySelectorAll('.row, .settings-note').forEach((r) => r.remove());
      const st = Settings.get();
      const add = (b) => { const r = el('div', 'row'); r.appendChild(b); sc.appendChild(r); return b; };
      const bCountry = add(button('País da tela inicial', () => {
        TV.countries((err, list) => {
          if (err) { toast('Não consegui baixar a lista de países'); return; }
          const sorted = list.slice().sort((a, b) => namePt(a).replace(/^\S+\s/, '').localeCompare(namePt(b).replace(/^\S+\s/, '')));
          App.push(PickerScreen('País da tela inicial', sorted.map((c) => ({ label: namePt(c) })),
            sorted.findIndex((c) => c.code === st.country), (i) => { Settings.set({ country: sorted[i].code }); changed = true; render('country'); }));
        });
      }, 'globe', 'country', st.country.toUpperCase()));
      TV.countryName(st.country, (n) => { const s = bCountry.querySelector('small'); if (s) s.textContent = n; });
      add(button('Esconder canais e rádios fora do ar', () => {
        Settings.set({ hideFailed: !st.hideFailed }); changed = true; render('hide');
      }, null, 'hide', st.hideFailed ? 'sim' : 'não'));
      const nFail = Object.keys(Fail.all()).length;
      add(button('Dar nova chance aos que falharam', () => {
        Fail.clear(); changed = true; toast('Lista de falhas apagada'); render('fails');
      }, null, 'fails', nFail + (nFail === 1 ? ' endereço' : ' endereços')));
      add(button('Baixar todas as listas de novo', () => {
        Cache.clear(); Radio.servers = null; changed = true; toast('As listas serão baixadas de novo');
      }, 'refresh', 'cache'));
      const note = el('div', 'settings-note',
        'As listas de TV vêm do projeto iptv-org e as de rádio do Radio Browser, ambos mantidos por voluntários. '
        + 'O TVComum guarda uma cópia e a renova sozinho a cada 12 horas; não é preciso atualizar o app. '
        + 'Um canal ou rádio que falha duas vezes em três dias é marcado como fora do ar. TVComum ' + VERSION + '.');
      sc.appendChild(note);
      const t = focusKey && sc.querySelector('[data-key="' + focusKey + '"]');
      if (t) Focus.set(t);
    }
    render();
    screen.onHide = () => {
      if (!changed) return;
      const home = App.stack[0];
      if (home && home.rebuild) setTimeout(() => home.rebuild(), 0);
    };
    screen.initialFocus = () => sc.querySelector('.btn');
    return screen;
  }

  // ================================================================ busca (teclado na tela)

  let tvIndex = null;
  function loadTvIndex(cb) {
    if (tvIndex) { cb(null, tvIndex); return; }
    // o índice completo é grande; fica só na memória (e é baixado só ao buscar)
    fetchText(IPTV + 'index.m3u', 60000).then(parseM3U).then((l) => { tvIndex = l; l.forEach((x) => { x._n = norm(x.name); }); cb(null, l); }, cb);
  }

  function SearchScreen(kind) {
    const root = el('div', 'screen search');
    const sc = el('div', 'scroller');
    sc.dataset.mode = 'visible';
    root.appendChild(sc);
    const bar = el('div', 'row search-bar');
    const field = el('div', 'field');
    field.appendChild(icon('search'));
    const shown = el('span', 'ftext');
    field.appendChild(shown);
    bar.appendChild(field);
    sc.appendChild(bar);
    let text = '';
    const placeholder = kind === 'tv' ? 'Nome do canal (ex.: cultura, deutsche welle, nhk)' : 'Nome da rádio (ex.: cbn, eldorado, fip)';
    function showText() { shown.textContent = text ? text + '_' : placeholder; shown.style.color = text ? '' : 'var(--dim)'; }
    showText();

    const kb = el('div', 'keyboard');
    ['abcdefghijklm', 'nopqrstuvwxyz', '1234567890çãé'].forEach((letters) => {
      const row = el('div', 'row kb-row');
      letters.split('').forEach((ch) => {
        const k = el('div', 'key focusable', ch);
        k.dataset.key = 'k' + ch;
        k._onSelect = () => typeChar(ch);
        row.appendChild(k);
      });
      kb.appendChild(row);
    });
    const fnRow = el('div', 'row kb-row');
    const fnKey = (label, cls, fn, key) => { const k = el('div', 'key focusable ' + cls, label); k.dataset.key = key; k._onSelect = fn; fnRow.appendChild(k); };
    fnKey('espaço', 'wide', () => typeChar(' '), 'space');
    fnKey('apagar', 'mid', () => { text = text.slice(0, -1); showText(); schedule(); }, 'bksp');
    fnKey('limpar', 'mid', () => { text = ''; showText(); schedule(); }, 'clear');
    fnKey('Buscar', 'mid go', () => run(true), 'go');
    kb.appendChild(fnRow);
    sc.appendChild(kb);
    const status = el('div', 'search-status');
    sc.appendChild(status);
    const grid = el('div', 'grid');
    sc.appendChild(grid);

    let gen = 0, timer = null, lastQ = '';
    const screen = { el: root };
    function typeChar(ch) {
      if (ch === ' ' && (!text || text.slice(-1) === ' ')) return;
      text += ch;
      showText();
      schedule();
    }
    function schedule() {
      clearTimeout(timer);
      if (text.trim().length < 2) { gen++; grid.innerHTML = ''; status.textContent = ''; lastQ = ''; return; }
      timer = setTimeout(() => run(false), 800);
    }
    function show(items, q, focusFirst) {
      grid.innerHTML = '';
      const list = visibleItems(items);
      status.textContent = list.length ? list.length + (list.length === 1 ? ' resultado' : ' resultados') + ' para “' + q + '”' : 'Nada encontrado para “' + q + '”.';
      const failMap = Fail.all();
      list.slice(0, COLS * 10).forEach((it, i) => {
        let row = grid.lastElementChild;
        if (!row || row.children.length >= COLS) { row = el('div', 'row grid-row'); grid.appendChild(row); }
        row.appendChild(itemCard(it, list, i, { title: 'Busca: ' + q }, failMap));
      });
      if (focusFirst && list.length && App.top() === screen) Focus.set(grid.querySelector('.lcard'));
    }
    function run(focusFirst) {
      clearTimeout(timer);
      const q = text.trim();
      if (q.length < 2) return;
      if (!focusFirst && q === lastQ) return;
      lastQ = q;
      const my = ++gen;
      status.textContent = 'Buscando “' + q + '”…' + (kind === 'tv' && !tvIndex ? ' (na primeira busca, a lista completa de canais é baixada)' : '');
      if (kind === 'tv') {
        loadTvIndex((err, idx) => {
          if (my !== gen || screen.destroyed) return;
          if (err) { status.textContent = 'A busca falhou. Confira a conexão.'; return; }
          const words = norm(q).split(/\s+/);
          const res = idx.filter((x) => words.every((w) => x._n.indexOf(w) >= 0));
          res.sort((a, b) => (a._n.indexOf(words[0]) === 0 ? 0 : 1) - (b._n.indexOf(words[0]) === 0 ? 0 : 1));
          show(res, q, focusFirst);
        });
      } else {
        Radio.search({ name: q, limit: '120' }, (err, res) => {
          if (my !== gen || screen.destroyed) return;
          if (err) { status.textContent = 'A busca falhou. Confira a conexão.'; return; }
          show(res, q, focusFirst);
        });
      }
    }
    screen.onHide = () => clearTimeout(timer);
    screen.initialFocus = () => kb.querySelector('.key');
    return screen;
  }

  // ================================================================ motores de reprodução

  const Diag = { backend: '', url: '', error: '', events: [], keys: [] };
  function diagLog(m) {
    Diag.events.push(new Date().toLocaleTimeString('pt-BR') + ' ' + m);
    if (Diag.events.length > 14) Diag.events.shift();
  }
  const hasAvPlay = () => { try { return !!(window.webapis && webapis.avplay); } catch (e) { return false; } };

  // Player nativo da Samsung (HLS, MPEG-TS, MP3, AAC…). Desenha o vídeo atrás da página.
  function AvPlayMedia(container, cb) {
    const av = webapis.avplay;
    const obj = document.createElement('object');
    obj.type = 'application/avplayer';
    obj.setAttribute('tabindex', '-1');
    obj.className = 'avplayer mini';
    container.appendChild(obj);
    let gen = 0, alive = true, paused = true;
    function closeIt() { try { av.stop(); } catch (e) { /* ok */ } try { av.close(); } catch (e) { /* ok */ } }
    function load(src) {
      const my = ++gen;
      closeIt();
      paused = true;
      cb.onWaiting();
      Diag.url = src.url;
      try {
        av.open(src.url);
        try { av.setDisplayRect(0, 0, 1920, 1080); } catch (e) { /* ok */ }
        try { av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e) { /* ok */ }
        if (src.ua) { try { av.setStreamingProperty('USER_AGENT', src.ua); } catch (e) { diagLog('user-agent não aceito'); } }
        try { obj.blur(); window.focus(); } catch (e) { /* ok */ }
        av.setListener({
          onbufferingstart: () => cb.onWaiting(),
          onbufferingprogress: () => {},
          onbufferingcomplete: () => cb.onPlaying(),
          oncurrentplaytime: () => {},
          onstreamcompleted: () => { paused = true; cb.onEnded(); },
          onerror: (e) => { diagLog('avplay erro ' + e); cb.onError(String(e)); },
          onevent: (t, d) => diagLog('avplay evento ' + t + ' ' + (d || '')),
          onsubtitlechange: (dur, text) => { if (cb.onSubtitle) cb.onSubtitle(String(text || ''), +dur || 4000); },
          ondrmevent: () => {},
        });
        av.prepareAsync(() => {
          if (my !== gen || !alive) return;
          try { av.play(); paused = false; cb.onPlaying(); if (cb.onTracks) cb.onTracks(); } catch (e) { cb.onError(String(e)); }
        }, (e) => { if (my === gen) { diagLog('prepare falhou ' + e); cb.onError(String(e)); } });
      } catch (e) {
        diagLog('avplay exceção ' + e);
        cb.onError(String(e));
      }
    }
    let selected = -1;
    return {
      kind: 'avplay',
      load: load,
      // faixas de legenda (TEXT) que a transmissão traz; só existem depois de o vídeo abrir
      textTracks() {
        let info = [];
        try { info = av.getTotalTrackInfo() || []; } catch (e) { return []; }
        const out = [];
        for (let i = 0; i < info.length; i++) {
          const t = info[i];
          if (t.type !== 'TEXT') continue;
          let extra = t.extra_info;
          try { if (typeof extra === 'string') extra = JSON.parse(extra); } catch (e) { extra = {}; }
          const lang = (extra && (extra.track_lang || extra.language)) || '';
          out.push({ id: t.index, label: langLabel(lang) || 'Legenda ' + (out.length + 1) });
        }
        return out;
      },
      selectText(id) {
        selected = id;
        try {
          if (id == null || id < 0) { av.setSilentSubtitle(true); return; }
          av.setSelectTrack('TEXT', id);
          av.setSilentSubtitle(false);
        } catch (e) { diagLog('legenda avplay: ' + e); }
      },
      selectedText: () => selected,
      play() { try { av.play(); paused = false; cb.onPlaying(); } catch (e) { /* estado errado */ } },
      pause() { try { av.pause(); paused = true; cb.onPause(); } catch (e) { /* ok */ } },
      paused: () => paused,
      destroy() { alive = false; gen++; closeIt(); obj.remove(); },
    };
  }

  // Player do navegador com hls.js — o mesmo caminho da Famelack. Ele lê o closed caption
  // (CEA-608/708) que vem dentro do vídeo e as legendas WebVTT da transmissão.
  const hasHlsJs = () => !!(window.Hls && Hls.isSupported());
  function HlsMedia(container, cb) {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.setAttribute('playsinline', '');
    container.appendChild(v);
    let hls = null, selected = -1, cueHandler = null;
    v.addEventListener('waiting', () => cb.onWaiting());
    v.addEventListener('playing', () => cb.onPlaying());
    v.addEventListener('pause', () => cb.onPause());
    v.addEventListener('ended', () => cb.onEnded());
    v.addEventListener('error', () => { if (v.getAttribute('src') || hls) cb.onError('video ' + (v.error ? v.error.code : '')); });
    v.textTracks.addEventListener('addtrack', () => { if (cb.onTracks) setTimeout(() => cb.onTracks(), 0); });
    function drop() { if (hls) { try { hls.destroy(); } catch (e) { /* ok */ } hls = null; } }
    function trackList() {
      return Array.prototype.filter.call(v.textTracks, (t) => t.kind === 'captions' || t.kind === 'subtitles');
    }
    return {
      kind: 'hlsjs',
      load(src) {
        drop();
        selected = -1;
        Diag.url = src.url;
        cb.onWaiting();
        if (hasHlsJs() && !/\.(mp4|m4v|webm)(\?|$)/i.test(src.url)) {
          hls = new Hls({ enableCEA708Captions: true, renderTextTracksNatively: true, enableWebVTT: true, lowLatencyMode: false });
          let netRetry = 0, mediaRetry = 0;
          hls.on(Hls.Events.ERROR, (ev, d) => {
            if (!d.fatal) return;
            diagLog('hls.js erro ' + d.type + ' ' + d.details);
            // como recomenda o hls.js: rede -> startLoad(); mídia -> recoverMediaError() (e depois troca o codec de áudio)
            if (d.type === Hls.ErrorTypes.NETWORK_ERROR && netRetry < 1) { netRetry++; hls.startLoad(); return; }
            if (d.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetry < 2) {
              if (mediaRetry++ === 1) { try { hls.swapAudioCodec(); } catch (e) { /* ok */ } }
              hls.recoverMediaError();
              return;
            }
            cb.onError('hls.js ' + d.details);
          });
          hls.on(Hls.Events.MANIFEST_PARSED, () => { v.play().catch(() => {}); });
          hls.loadSource(src.url);
          hls.attachMedia(v);
        } else {
          v.src = src.url;
          v.load();
          v.play().catch(() => {});
        }
      },
      textTracks() {
        return trackList().map((t, i) => ({ id: i, label: langLabel(t.language) || t.label || (t.kind === 'captions' ? 'Closed caption ' + (i + 1) : 'Legenda ' + (i + 1)) }));
      },
      selectText(id) {
        selected = id;
        trackList().forEach((t, i) => {
          if (cueHandler) t.removeEventListener('cuechange', cueHandler);
          t.mode = i === id ? 'hidden' : 'disabled';   // "hidden": o app desenha o texto, não o navegador
        });
        cueHandler = function () {
          const cues = this.activeCues || [];
          const text = Array.prototype.map.call(cues, (c) => c.text).join('\n');
          if (cb.onSubtitle) cb.onSubtitle(text, 0);
        };
        const t = trackList()[id];
        if (t) {
          t.addEventListener('cuechange', cueHandler);
          setTimeout(() => cueHandler.call(t), 50);   // mostra já a fala atual, mesmo pausado
        }
        if (id < 0 && cb.onSubtitle) cb.onSubtitle('', 0);
      },
      selectedText: () => selected,
      play() { v.play().catch(() => {}); },
      pause() { v.pause(); },
      paused: () => v.paused,
      destroy() { drop(); v.pause(); v.removeAttribute('src'); try { v.load(); } catch (e) { /* ok */ } v.remove(); },
    };
  }

  const LANG_LABELS = { por: 'Português', pt: 'Português', 'pt-br': 'Português', eng: 'English', en: 'English', spa: 'Español', es: 'Español', fra: 'Français', fre: 'Français', fr: 'Français', deu: 'Deutsch', ger: 'Deutsch', de: 'Deutsch', ita: 'Italiano', it: 'Italiano' };
  function langLabel(code) { code = String(code || '').toLowerCase(); return LANG_LABELS[code] || (code && code !== 'und' ? code.toUpperCase() : ''); }

  // <video>/<audio> do navegador (fora da TV, ou rádios comuns em MP3/AAC)
  function Html5Media(container, cb, audioOnly) {
    const v = document.createElement(audioOnly ? 'audio' : 'video');
    v.preload = 'auto';
    v.setAttribute('playsinline', '');
    container.appendChild(v);
    v.addEventListener('waiting', () => cb.onWaiting());
    v.addEventListener('playing', () => cb.onPlaying());
    v.addEventListener('pause', () => cb.onPause());
    v.addEventListener('ended', () => cb.onEnded());
    v.addEventListener('error', () => {
      if (!v.getAttribute('src')) return;
      const err = v.error ? 'código ' + v.error.code : 'erro';
      diagLog('html5 erro ' + err);
      cb.onError(err);
    });
    return {
      kind: audioOnly ? 'audio' : 'html5',
      load(src) { Diag.url = src.url; v.src = src.url; v.load(); cb.onWaiting(); v.play().catch(() => {}); },
      play() { v.play().catch(() => {}); },
      pause() { v.pause(); },
      paused: () => v.paused,
      destroy() { v.pause(); v.removeAttribute('src'); try { v.load(); } catch (e) { /* ok */ } v.remove(); },
    };
  }

  // Cada tentativa de reprodução tem seu próprio player e seus próprios avisos: um aviso que chega
  // de uma tentativa antiga (canal anterior, fonte anterior) é ignorado.
  function guardCb(cb, isCurrent) {
    const g = {};
    Object.keys(cb).forEach((k) => { g[k] = function () { if (isCurrent()) return cb[k].apply(cb, arguments); return undefined; }; });
    return g;
  }
  const NullMedia = (kind) => ({ kind: kind, load() {}, play() {}, pause() {}, paused: () => true, textTracks: () => [], selectText() {}, selectedText: () => -1, destroy() {} });

  // ================================================================ player de TV

  function TvPlayer(list, index, ctx) {
    const root = el('div', 'screen player');
    const surface = el('div', 'surface');
    root.appendChild(surface);
    const spinner = el('div', 'spinner');
    root.appendChild(spinner);
    const big = el('div', 'bigicon');
    root.appendChild(big);
    const subEl = el('div', 'subtitle');
    root.appendChild(subEl);

    const info = el('div', 'live-info');
    const logoWrap = el('div', 'live-logo');
    const infoText = el('div');
    const nameEl = el('div', 'live-name'), metaEl = el('div', 'live-meta'), numEl = el('div', 'live-num');
    infoText.appendChild(nameEl); infoText.appendChild(metaEl); infoText.appendChild(numEl);
    info.appendChild(logoWrap); info.appendChild(infoText);
    root.appendChild(info);

    const osd = el('div', 'osd');
    const ctl = el('div', 'row controls carousel');
    ctl.dataset.idx = '1';
    const bPrev = button('Anterior', () => zap(-1), 'prev', 'prev');
    const bPP = button('Pausar', () => toggle(), 'pause', 'pp');
    bPP.classList.add('pp');
    const bNext = button('Próximo', () => zap(1), 'next', 'next');
    const bFav = button('Favorito', () => toggleFav(), 'star', 'fav');
    const bCC = button('Legendas', () => openCC(), 'cc', 'cc');
    const bExit = button('Sair', () => App.pop(), 'back', 'exit');
    [bPrev, bPP, bNext, bFav, bCC, bExit].forEach((b) => ctl.appendChild(b));
    const tips = el('div', 'osd-tips', 'CH+ / CH− ou ▲ ▼ trocam de canal · OK mostra os controles · amarelo: legendas · vermelho: diagnóstico');
    osd.appendChild(ctl);
    osd.appendChild(tips);
    root.appendChild(osd);
    const msg = el('div', 'pmsg');
    msg.hidden = true;
    root.appendChild(msg);

    let idx = index, streamIdx = 0, watchdog = null, osdTimer = null, failed = false, started = false, zapTimer = null;
    let subTimer = null, triedFallback = false, attempt = 0, engine = null, pendingFails = [];
    const screen = { el: root };
    const CC = { get: () => Store.get('cc', { on: false, label: '' }), set: (v) => Store.set('cc', v) };
    const cb = {
      onSubtitle(text, dur) {
        text = String(text || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
        subEl.textContent = text;
        clearTimeout(subTimer);
        if (text && dur > 0) subTimer = setTimeout(() => { subEl.textContent = ''; }, dur);
      },
      onTracks() {
        const tracks = media.textTracks ? media.textTracks() : [];
        diagLog('faixas de legenda: ' + (tracks.map((t) => t.label).join(', ') || 'nenhuma'));
        const pref = CC.get();
        if (pref.on && tracks.length && media.selectedText() < 0) {
          let t = tracks.find((x) => x.label === pref.label) || tracks[0];
          media.selectText(t.id);
        }
        syncCC();
      },
      onWaiting() { spinner.hidden = false; },
      onPlaying() {
        spinner.hidden = true;
        clearTimeout(watchdog);
        syncPP();
        if (!started) {
          started = true;
          const it = list[idx];
          Fail.ok(it.streams[streamIdx].url);
          // se esta fonte abriu, a internet está funcionando: as fontes anteriores falharam de verdade
          pendingFails.splice(0).forEach((u) => Fail.mark(u));
          Lists.addRecent(it);
          diagLog('tocando ' + it.name);
        }
      },
      onPause() { syncPP(); },
      onEnded() { onError('a transmissão terminou'); },
      onError(e) { onError(e); },
    };
    let media = null;
    // cria um player novo para cada tentativa; avisos de tentativas anteriores são descartados
    function makeMedia(kind) {
      if (media) media.destroy();
      engine = kind;
      const token = ++attempt;
      const g = guardCb(cb, () => token === attempt && !screen.destroyed);
      media = kind === 'hlsjs' ? HlsMedia(surface, g) : kind === 'avplay' ? AvPlayMedia(surface, g) : Html5Media(surface, g, false);
      Diag.backend = media.kind;
    }
    function stopMedia() {
      attempt++;
      clearTimeout(watchdog);
      if (media) media.destroy();
      media = NullMedia(engine);
    }
    // com o closed caption ligado, os canais abrem pelo hls.js (que lê o CC); senão, pelo player da Samsung
    const defaultEngine = () => (CC.get().on && hasHlsJs() ? 'hlsjs' : hasAvPlay() ? 'avplay' : hasHlsJs() ? 'hlsjs' : 'html5');
    engine = defaultEngine();
    media = NullMedia(engine);

    function syncCC() {
      const tracks = media.textTracks ? media.textTracks() : [];
      const sel = media.selectedText ? media.selectedText() : -1;
      const t = tracks.find((x) => x.id === sel);
      bCC.querySelector('.lbl').textContent = t ? 'Legendas: ' + t.label : (CC.get().on && media.kind === 'hlsjs' ? 'Legendas: procurando…' : 'Legendas');
    }
    function switchEngine(kind) {
      engine = kind;
      diagLog('motor de vídeo: ' + kind);
      play(true);
    }
    function openCC() {
      const tracks = media.textTracks ? media.textTracks() : [];
      const sel = media.selectedText ? media.selectedText() : -1;
      const opts = [{ label: 'Desligadas', act: 'off' }];
      tracks.forEach((t) => opts.push({ label: t.label, act: 'track', id: t.id }));
      if (media.kind !== 'hlsjs' && hasHlsJs()) opts.push({ label: 'Procurar closed caption no sinal (modo legendas)', act: 'hls' });
      if (media.kind === 'hlsjs' && !tracks.length) opts.push({ label: 'Nenhuma legenda chegou deste canal até agora', act: 'none' });
      if (media.kind === 'hlsjs' && hasAvPlay()) opts.push({ label: 'Voltar ao player padrão da TV', act: 'avplay' });
      const cur = Math.max(0, opts.findIndex((o) => o.act === 'track' && o.id === sel));
      App.push(PickerScreen('Legendas', opts, cur, (i) => {
        const o = opts[i];
        if (o.act === 'off') { CC.set({ on: false, label: '' }); if (media.selectText) media.selectText(-1); cb.onSubtitle('', 0); toast('Legendas desligadas'); }
        else if (o.act === 'track') { CC.set({ on: true, label: o.label }); media.selectText(o.id); toast('Legendas: ' + o.label); }
        else if (o.act === 'hls') { CC.set({ on: true, label: '' }); toast('Abrindo no modo legendas…'); switchEngine('hlsjs'); }
        else if (o.act === 'avplay') { CC.set({ on: false, label: '' }); switchEngine('avplay'); }
        syncCC();
        showOsd();
      }));
    }

    function osdVisible() { return root.classList.contains('osd-on'); }
    function showOsd(sticky) {
      root.classList.add('osd-on');
      if (!Focus.cur || !osd.contains(Focus.cur)) Focus.set(bPP);
      clearTimeout(osdTimer);
      if (!sticky && !media.paused() && msg.hidden) osdTimer = setTimeout(hideOsd, 5000);
    }
    function hideOsd() { clearTimeout(osdTimer); if (App.top() === screen) root.classList.remove('osd-on'); }
    function syncPP() {
      const p = media.paused();
      bPP.querySelector('.lbl').textContent = p ? 'Continuar' : 'Pausar';
      bPP.querySelector('.ico').innerHTML = ICONS[p ? 'play' : 'pause'];
    }
    function syncFav() {
      const f = Lists.isFav(list[idx]);
      bFav.querySelector('.lbl').textContent = f ? 'Favorito' : 'Favoritar';
      bFav.querySelector('.ico').innerHTML = ICONS[f ? 'starfull' : 'star'];
    }
    function renderInfo() {
      const it = list[idx];
      logoWrap.innerHTML = '';
      logoWrap.appendChild(logoBox('live-logo-in', it));
      nameEl.textContent = it.name;
      const s = it.streams[streamIdx] || {};
      metaEl.textContent = [s.q, (it.labels || []).join(' · '), it.streams.length > 1 ? 'fonte ' + (streamIdx + 1) + ' de ' + it.streams.length : ''].filter(Boolean).join('  ·  ');
      numEl.textContent = (ctx && ctx.title ? ctx.title + '  ·  ' : '') + 'canal ' + (idx + 1) + ' de ' + list.length;
      syncFav();
    }
    function play(sameSource) {
      const it = list[idx];
      const s = it.streams[streamIdx];
      failed = false;
      started = false;
      if (!sameSource) triedFallback = false;
      cb.onSubtitle('', 0);
      msg.hidden = true;
      renderInfo();
      showOsd();
      clearTimeout(watchdog);
      // o hls.js não consegue mandar user-agent próprio; o player da Samsung consegue
      makeMedia(s.ua && engine === 'hlsjs' && hasAvPlay() ? 'avplay' : engine);
      const token = attempt;
      // se nada tocar em 20 s, considera que a fonte não funciona
      watchdog = setTimeout(() => { if (token === attempt && !started) onError('tempo esgotado'); }, 20000);
      diagLog('abrindo ' + it.name + ' [' + (streamIdx + 1) + '/' + it.streams.length + '] ' + s.url);
      media.load(s);
      syncCC();
    }
    function onError(e) {
      if (screen.destroyed || failed) return;
      failed = true;
      clearTimeout(watchdog);
      Diag.error = e;
      const it = list[idx];
      // no modo legendas, antes de desistir da fonte, tenta pelo player da Samsung
      if (media.kind === 'hlsjs' && hasAvPlay() && !triedFallback) {
        triedFallback = true;
        diagLog('modo legendas falhou (' + e + '); tentando o player padrão');
        engine = 'avplay';
        play(true);
        return;
      }
      if (triedFallback && CC.get().on && hasHlsJs() && media.kind !== 'hlsjs') engine = 'hlsjs';
      const s = it.streams[streamIdx];
      // a TV não consegue mandar o "referer" que algumas fontes exigem: a falha delas não conta
      if (!s.ref) pendingFails.push(s.url);
      else diagLog('esta fonte exige referer, que a TV não envia');
      if (streamIdx < it.streams.length - 1) { streamIdx++; diagLog('tentando outra fonte'); play(); return; }
      stopMedia();
      spinner.hidden = true;
      showMsg('Este canal não está transmitindo agora.', it.streams.every((x) => x.ref)
        ? 'Este canal exige um cabeçalho que a TV não consegue enviar. Use Próximo (ou CH+).'
        : 'Use Próximo (ou CH+) para seguir para o canal seguinte.');
      // só anota a falha se a TV estiver com internet; senão o problema é a conexão, não o canal
      const urls = pendingFails.splice(0), here = idx;
      checkOnline((online) => {
        if (online) { urls.forEach((u) => Fail.mark(u)); return; }
        if (!screen.destroyed && here === idx && !msg.hidden) showMsg('A TV parece estar sem internet.', 'Confira a conexão. Este canal não foi marcado como fora do ar.');
      });
    }
    function showMsg(title, small) {
      msg.innerHTML = '';
      msg.appendChild(document.createTextNode(title));
      msg.appendChild(el('small', null, small));
      msg.hidden = false;
      showOsd(true);
      Focus.set(bNext);
    }
    function zap(dir) {
      if (list.length < 2) return;
      // para o canal atual na hora: nada que ele ainda avisar vale para o próximo
      stopMedia();
      pendingFails = [];
      failed = false;
      idx = (idx + dir + list.length) % list.length;
      streamIdx = 0;
      msg.hidden = true;
      spinner.hidden = false;
      renderInfo();
      showOsd();
      // espera um instante para não abrir cada canal no meio de uma sequência de cliques
      clearTimeout(zapTimer);
      zapTimer = setTimeout(play, 450);
    }
    function toggle() {
      if (media.paused()) { media.play(); } else { media.pause(); }
      syncPP();
      showOsd(media.paused());
    }
    function toggleFav() {
      toast(Lists.toggleFav(list[idx]) ? 'Adicionado aos favoritos' : 'Removido dos favoritos');
      syncFav();
    }

    screen.onKey = (e) => {
      const k = e.keyCode;
      const isBack = k === K.BACK || k === K.ESC || k === K.BKSP;
      switch (k) {
        case K.RED: case K.DIAG: return false;
        case K.YELLOW: showOsd(true); openCC(); return true;
        case K.CHUP: case K.PGUP: zap(1); return true;
        case K.CHDOWN: case K.PGDN: zap(-1); return true;
        case K.PLAYPAUSE: toggle(); return true;
        case K.PLAY: if (media.paused()) toggle(); return true;
        case K.PAUSE: if (!media.paused()) toggle(); return true;
        case K.STOP: App.pop(); return true;
        case K.FF: zap(1); return true;
        case K.RW: zap(-1); return true;
        default: break;
      }
      if (!osdVisible()) {
        if (isBack) { App.pop(); return true; }
        if (k === K.UP) { zap(1); return true; }
        if (k === K.DOWN) { zap(-1); return true; }
        if (k === K.ENTER || k === K.LEFT || k === K.RIGHT) { showOsd(); return true; }
        return true;
      }
      if (isBack) { if (!msg.hidden) { App.pop(); return true; } hideOsd(); return true; }
      showOsd(!msg.hidden);
      if (k === K.UP) { zap(1); return true; }
      if (k === K.DOWN) { zap(-1); return true; }
      if (k === K.LEFT || k === K.RIGHT || k === K.ENTER) return false;
      return true;
    };
    screen.onShow = () => {
      document.documentElement.classList.add('playing');
      screensaver(false);
      play();
    };
    screen.onHide = () => {
      screensaver(true);
      clearTimeout(osdTimer); clearTimeout(zapTimer); clearTimeout(subTimer);
      stopMedia();
      document.documentElement.classList.remove('playing');
    };
    screen.initialFocus = () => bPP;
    return screen;
  }

  // ================================================================ player de rádio

  function RadioPlayer(list, index, ctx) {
    const root = el('div', 'screen radio-screen');
    const surface = el('div', 'surface');
    root.appendChild(surface);
    const now = el('div', 'radio-now');
    const art = el('div', 'radio-art');
    const infoBox = el('div', 'radio-info');
    const kindEl = el('div', 'radio-kind', 'Rádio ao vivo');
    const nameEl = el('div', 'radio-name'), metaEl = el('div', 'radio-meta'), tagsEl = el('div', 'radio-tags'), status = el('div', 'radio-status');
    const ctl = el('div', 'row controls carousel');
    ctl.dataset.idx = '1';
    const bPrev = button('Anterior', () => zap(-1), 'prev', 'prev');
    const bPP = button('Pausar', () => toggle(), 'pause', 'pp');
    bPP.classList.add('pp');
    const bNext = button('Próxima', () => zap(1), 'next', 'next');
    const bFav = button('Favorita', () => toggleFav(), 'star', 'fav');
    const bExit = button('Sair', () => App.pop(), 'back', 'exit');
    [bPrev, bPP, bNext, bFav, bExit].forEach((b) => ctl.appendChild(b));
    [kindEl, nameEl, metaEl, tagsEl, status, ctl].forEach((x) => infoBox.appendChild(x));
    now.appendChild(art);
    now.appendChild(infoBox);
    root.appendChild(now);

    let idx = index, media = null, engine = null, started = false, failed = false, watchdog = null, zapTimer = null, triedOther = false, attempt = 0;
    const screen = { el: root };
    const cb = {
      onWaiting() { if (!started) setStatus('Sintonizando…'); },
      onPlaying() {
        clearTimeout(watchdog);
        setStatus('');
        syncPP();
        if (!started) {
          started = true;
          const it = list[idx];
          Fail.ok(it.url);
          Lists.addRecent(it);
          Radio.click(it.id);
          diagLog('tocando ' + it.name + ' via ' + media.kind);
        }
      },
      onPause() { syncPP(); },
      onEnded() { onError('a transmissão terminou'); },
      onError(e) { onError(e); },
    };
    function setStatus(t, isErr) {
      status.innerHTML = '';
      if (!t) {
        const eq = el('span', 'eq');
        for (let i = 0; i < 4; i++) eq.appendChild(el('i'));
        status.appendChild(eq);
        status.appendChild(document.createTextNode(media && media.paused() ? 'Pausada' : 'No ar'));
      } else status.textContent = t;
      status.style.color = isErr ? '#c98a6a' : '';
    }
    function makeMedia(kind) {
      if (media) media.destroy();
      engine = kind;
      const token = ++attempt;
      const g = guardCb(cb, () => token === attempt && !screen.destroyed);
      media = kind === 'avplay' ? AvPlayMedia(surface, g) : Html5Media(surface, g, true);
      Diag.backend = media.kind;
    }
    function stopMedia() { attempt++; clearTimeout(watchdog); if (media) media.destroy(); media = null; }
    function arm() {
      const token = attempt;
      clearTimeout(watchdog);
      watchdog = setTimeout(() => { if (token === attempt && !started) onError('tempo esgotado'); }, 15000);
    }
    // rádios em HLS vão para o AVPlay; MP3/AAC tocam no <audio> do navegador
    function preferred(it) { return it.hls && hasAvPlay() ? 'avplay' : 'audio'; }
    function render() {
      const it = list[idx];
      art.innerHTML = '';
      const lb = logoBox('radio-art-in', it);
      while (lb.firstChild) art.appendChild(lb.firstChild);
      nameEl.textContent = it.name;
      metaEl.textContent = [PT_COUNTRIES[it.cc] || it.country, it.codec && it.bitrate ? it.codec + ' · ' + it.bitrate + ' kbps' : it.codec, (ctx && ctx.title ? ctx.title + ' · ' : '') + (idx + 1) + ' de ' + list.length].filter(Boolean).join('   ·   ');
      tagsEl.textContent = (it.tags || []).join(' · ');
      const f = Lists.isFav(it);
      bFav.querySelector('.lbl').textContent = f ? 'Favorita' : 'Favoritar';
      bFav.querySelector('.ico').innerHTML = ICONS[f ? 'starfull' : 'star'];
    }
    function play() {
      const it = list[idx];
      started = false; failed = false; triedOther = false;
      render();
      setStatus('Sintonizando…');
      makeMedia(preferred(it));
      arm();
      diagLog('abrindo rádio ' + it.name + ' ' + it.url);
      media.load({ url: it.url });
    }
    function onError(e) {
      if (screen.destroyed || failed) return;
      Diag.error = e;
      const it = list[idx];
      // antes de desistir, tenta o outro motor (AVPlay <-> <audio>)
      if (!triedOther && hasAvPlay()) {
        triedOther = true;
        diagLog('trocando de motor após: ' + e);
        makeMedia(engine === 'avplay' ? 'audio' : 'avplay');
        arm();
        media.load({ url: it.url });
        return;
      }
      failed = true;
      stopMedia();
      setStatus('Esta rádio não está transmitindo agora. Use Próxima.', true);
      Focus.set(bNext);
      const here = idx;
      checkOnline((online) => {
        if (online) { Fail.mark(it.url); return; }
        if (!screen.destroyed && here === idx && failed) setStatus('A TV parece estar sem internet. Confira a conexão.', true);
      });
    }
    function zap(dir) {
      if (list.length < 2) return;
      stopMedia();
      started = false; failed = false;
      idx = (idx + dir + list.length) % list.length;
      render();
      setStatus('Sintonizando…');
      clearTimeout(zapTimer);
      zapTimer = setTimeout(play, 450);
    }
    function syncPP() {
      const p = media && media.paused();
      bPP.querySelector('.lbl').textContent = p ? 'Continuar' : 'Pausar';
      bPP.querySelector('.ico').innerHTML = ICONS[p ? 'play' : 'pause'];
      root.classList.toggle('paused', !!p);
      if (started && !failed) setStatus('');
    }
    function toggle() { if (!media) return; if (media.paused()) media.play(); else media.pause(); syncPP(); }
    function toggleFav() { toast(Lists.toggleFav(list[idx]) ? 'Adicionada às favoritas' : 'Removida das favoritas'); render(); }

    screen.onKey = (e) => {
      switch (e.keyCode) {
        case K.RED: case K.DIAG: return false;
        case K.CHUP: case K.PGUP: case K.FF: zap(1); return true;
        case K.CHDOWN: case K.PGDN: case K.RW: zap(-1); return true;
        case K.PLAYPAUSE: toggle(); return true;
        case K.PLAY: if (media && media.paused()) toggle(); return true;
        case K.PAUSE: if (media && !media.paused()) toggle(); return true;
        case K.STOP: App.pop(); return true;
        case K.UP: zap(1); return true;
        case K.DOWN: zap(-1); return true;
        default: return false;
      }
    };
    screen.onShow = () => play();
    screen.onHide = () => { clearTimeout(zapTimer); stopMedia(); };
    screen.initialFocus = () => bPP;
    return screen;
  }

  // ================================================================ diagnóstico (vermelho)

  function toggleDiag() {
    let box = document.getElementById('diag');
    if (box) { box.remove(); return; }
    box = el('div', null);
    box.id = 'diag';
    let tv = '';
    try { tv = 'Tizen ' + tizen.systeminfo.getCapability('http://tizen.org/feature/platform.version'); } catch (e) { tv = 'fora da TV'; }
    const lines = [
      'TVComum ' + VERSION + ' · ' + tv + ' · janela ' + window.innerWidth + '×' + window.innerHeight,
      'player: ' + (Diag.backend || '—') + ' · AVPlay: ' + (hasAvPlay() ? 'sim' : 'não'),
      'rede: ' + Net.ok + ' ok, ' + Net.fail + ' falhas' + (Net.last ? ' · última: ' + Net.last.slice(0, 140) : ''),
      'Radio Browser: ' + (Radio.servers ? Radio.servers.join(', ') : 'ainda não consultado'),
      'falhas registradas: ' + Object.keys(Fail.all()).length,
      'último erro: ' + (Diag.error || '—'),
      'url: ' + (Diag.url || '—'),
      'teclas: ' + Diag.keys.join(' '),
      '',
    ].concat(Diag.events);
    box.textContent = lines.join('\n');
    App.stage.appendChild(box);
  }

  // ================================================================ partida

  function fitStage() {
    const w = window.innerWidth, h = window.innerHeight;
    const z = Math.min(w / 1920, h / 1080);
    const st = App.stage.style;
    st.zoom = Math.abs(z - 1) < 0.001 ? '' : String(z);
    st.left = Math.max(0, (w - 1920 * z) / 2 / z) + 'px';
    st.top = Math.max(0, (h - 1080 * z) / 2 / z) + 'px';
  }
  function registerKeys() {
    ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'ChannelUp', 'ChannelDown', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow']
      .forEach((k) => { try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* fora da TV */ } });
  }

  function start() {
    App.stage = document.getElementById('stage');
    App.stage.appendChild(document.getElementById('toast'));
    fitStage();
    window.addEventListener('resize', fitStage);
    registerKeys();
    document.addEventListener('keydown', (e) => {
      App.userActed = true;
      Diag.keys = Diag.keys.concat(e.keyCode).slice(-10);
      const s = App.top();
      if (!s) return;
      if (s.onKey) {
        const r = s.onKey(e);
        if (r === 'pass') return;
        if (r) { e.preventDefault(); return; }
      }
      switch (e.keyCode) {
        case K.LEFT: Focus.move('left'); break;
        case K.RIGHT: Focus.move('right'); break;
        case K.UP: Focus.move('up'); break;
        case K.DOWN: Focus.move('down'); break;
        case K.ENTER: if (Focus.cur && Focus.cur._onSelect) Focus.cur._onSelect(); break;
        case K.BACK: case K.ESC: case K.BKSP: App.pop(); break;
        case K.RED: case K.DIAG: toggleDiag(); break;
        case K.GREEN: if (!s.el.classList.contains('search') && !s.el.classList.contains('player')) App.push(SearchScreen(Store.get('mode', 'tv'))); break;
        default: return;
      }
      e.preventDefault();
    });
    document.addEventListener('click', (e) => {
      const f = e.target.closest('.focusable');
      if (!f || !Focus.root || !Focus.root.contains(f)) return;
      App.userActed = true;
      Focus.set(f);
      if (f._onSelect) f._onSelect();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      const s = App.top();
      if (s && (s.el.classList.contains('player') || s.el.classList.contains('radio-screen'))) App.pop();
    });
    try {
      const d = document.createElement('div');
      d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
      d.appendChild(document.createElement('div'));
      d.appendChild(document.createElement('div'));
      document.body.appendChild(d);
      if (d.scrollHeight !== 1) document.documentElement.classList.add('no-flexgap');
      d.parentNode.removeChild(d);
    } catch (e) { /* ok */ }
    App.push(HomeScreen());
  }

  window.TVComum = { parseM3U: parseM3U, Fail: Fail, isLocalUrl: isLocalUrl, initials: initials };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
