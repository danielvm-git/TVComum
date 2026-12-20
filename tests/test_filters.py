"""Filtros combinados (ex.: Brasil + Comédia) nas listas, nas versões Tizen e Orsay. Uso: python3 test_filters.py [tizen|orsay]"""
import os, sys, urllib.parse
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _check import check, finish

ROOT = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(ROOT, 'test_tvcomum.py')).read()
exec(src[:src.index('def app_files')])
VARIANT = sys.argv[1] if len(sys.argv) > 1 else 'tizen'
APP = os.path.join(ROOT, '..', 'tizen' if VARIANT == 'tizen' else 'orsay/TVComum')
GROUPS = ['Comedy', 'News', 'Comedy;Entertainment', 'Kids', 'Undefined', 'Music']
CCS = ['br', 'br', 'pt', 'us', 'br', 'fr', 'us']

def m3u(path):  # canais de vários países e categorias
    counts['m3u'] += 1
    lines = ['#EXTM3U']
    for i in range(30):
        g, cc = GROUPS[i % len(GROUPS)], CCS[i % len(CCS)]
        lines.append(f'#EXTINF:-1 tvg-id="Canal{i}.{cc}@SD" tvg-logo="https://logos.test/{i % 8}.png" group-title="{g}",Canal {i} {cc.upper()} {g.split(";")[0]}')
        lines.append(f'https://stream.test/ok/c{i}.mp4')
    return '\n'.join(lines) + '\n'

def app_files(route, request):
    p = urllib.parse.urlparse(request.url).path.lstrip('/') or 'index.html'
    fp = os.path.join(APP, p)
    if not os.path.isfile(fp): return route.fulfill(status=404, body='')
    ct = {'html': 'text/html', 'css': 'text/css', 'js': 'application/javascript', 'png': 'image/png'}.get(p.rsplit('.', 1)[-1], 'application/octet-stream')
    route.fulfill(status=200, headers={'Content-Type': ct + '; charset=utf-8'}, body=open(fp, 'rb').read())

errs = []
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=os.environ.get('CHROME'), args=['--autoplay-policy=no-user-gesture-required'])
    vp = {'width': 1920, 'height': 1080} if VARIANT == 'tizen' else {'width': 1280, 'height': 720}
    pg = br.new_context(viewport=vp).new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    for pat in ['https://iptv-org.github.io/**', 'https://*.radio-browser.info/**', 'https://logos.test/**', 'https://stream.test/**', 'https://radio.test/**']:
        pg.route(pat, handle)
    pg.route('http://tvcomum.test/**', app_files)
    pg.goto('http://tvcomum.test/index.html'); pg.wait_for_timeout(2500)
    def key(k, n=1, w=150):
        for _ in range(n): pg.keyboard.press(k); pg.wait_for_timeout(w)
    def focused():
        return pg.evaluate("(() => { const f=document.querySelector('.screen:not([hidden]) .focused'); return f ? (f.getAttribute('data-key')||'')+' | '+f.textContent.slice(0,40) : null })()")
    def facets():
        return pg.evaluate("[...document.querySelectorAll('.screen:not([hidden]) .facet')].map(r => [...r.querySelectorAll('.facet-label,.btn')].map(b => (b.classList.contains('active')?'*':'')+b.textContent).join(' | '))")
    def sub(): return pg.evaluate("document.querySelector('.screen:not([hidden]) .list-sub').textContent")
    def cards(): return pg.evaluate("[...document.querySelectorAll('.screen:not([hidden]) .grid .lcard .ctitle')].map(e=>e.textContent)")
    # abre Categorias > Comédia pela tela inicial
    pg.evaluate("() => { const b=[...document.querySelectorAll('.focusable')].find(e=>e.getAttribute('data-key')==='x:cats'); b._onSelect ? b._onSelect() : b.click(); }")
    pg.wait_for_timeout(800)
    pg.evaluate("() => { const b=[...document.querySelectorAll('.screen:not([hidden]) .focusable')].find(e=>e.getAttribute('data-key')==='chip:comedy'); b._onSelect ? b._onSelect() : b.click(); }")
    pg.wait_for_timeout(1500)
    print('sub:', sub()); print('facets:', facets()); print('focus:', focused())
    key('ArrowUp'); print('up ->', focused())
    # sobe até a fileira de categoria e escolhe Comédia
    for _ in range(3):
        if (focused() or '').startswith('f:cat'): break
        key('ArrowUp')
    while not (focused() or '').startswith('f:cat:comedy'):
        key('ArrowRight')
        if (focused() or '').endswith('null'): break
    key('Enter'); pg.wait_for_timeout(300)
    print('after Comédia:', sub(), '| focus', focused())
    key('ArrowDown')
    while not (focused() or '').startswith('f:cc:br'):
        key('ArrowRight')
    key('Enter'); pg.wait_for_timeout(300)
    print('after Brasil:', sub(), '| focus', focused())
    check('Comédia + Brasil filtra a lista', sub().startswith('4 canais · Comédia + Brasil'), sub())
    print('facets:', facets())
    print('cards:', cards())
    check('só canais brasileiros de comédia', cards() and all(' BR Comedy' in c for c in cards()), cards())
    pg.screenshot(path=os.path.join(OUT, VARIANT + '_filters.png'))
    key('ArrowDown'); key('Enter'); pg.wait_for_timeout(2000)
    n = pg.evaluate("(document.querySelector('.ch-num')||document.querySelector('.live-num')||{}).textContent")
    print('player list position:', n)
    key('Escape'); pg.wait_for_timeout(300); key('Escape'); pg.wait_for_timeout(300)
    print('back:', sub(), '| focus', focused())
    check('o filtro continua ao voltar do player', 'Comédia + Brasil' in sub(), sub())
    br.close()
finish(errs)
