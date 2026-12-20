"""Teste da versão Orsay do TVComum num Chrome em 1280x720, com as mesmas listas simuladas do teste Tizen."""
import os, sys, urllib.parse
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _check import check, finish

ROOT = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(ROOT, 'test_tvcomum.py')).read()
exec(src[:src.index('def app_files')])          # reaproveita os dados simulados e o roteador `handle`
APP = os.path.join(ROOT, '..', 'orsay', 'TVComum')

def app_files(route, request):
    p = urllib.parse.urlparse(request.url).path.lstrip('/') or 'index.html'
    fp = os.path.join(APP, p)
    if not os.path.isfile(fp): return route.fulfill(status=404, body='')
    ct = {'html': 'text/html', 'css': 'text/css', 'js': 'application/javascript', 'png': 'image/png'}.get(p.rsplit('.', 1)[-1], 'application/octet-stream')
    route.fulfill(status=200, headers={'Content-Type': ct + '; charset=utf-8'}, body=open(fp, 'rb').read())

errs = []
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=os.environ.get('CHROME'), args=['--autoplay-policy=no-user-gesture-required'])
    pg = br.new_context(viewport={'width': 1280, 'height': 720}).new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    for pat in ['https://iptv-org.github.io/**', 'https://*.radio-browser.info/**', 'https://logos.test/**', 'https://stream.test/**', 'https://radio.test/**']:
        pg.route(pat, handle)
    pg.route('http://tvcomum.test/**', app_files)
    pg.goto('http://tvcomum.test/index.html'); pg.wait_for_timeout(2500)
    def shot(n): pg.wait_for_timeout(400); pg.screenshot(path=os.path.join(OUT, 'orsay_' + n + '.png'))
    def key(k, n=1, w=140):
        for _ in range(n): pg.keyboard.press(k); pg.wait_for_timeout(w)
    def focused():
        return pg.evaluate("(() => { const f=document.querySelector('.screen:not([hidden]) .focused'); return f ? (f.getAttribute('data-key')||'')+' | '+f.textContent.slice(0,40) : null })()")
    def txt(sel): return pg.evaluate("(s => { const e=document.querySelector(s); return e ? e.textContent : null })", sel)
    shot('01_home'); print('home:', focused())
    print('shelves:', pg.evaluate("[...document.querySelectorAll('.shelf:not([hidden]) .shelf-title')].map(h=>h.textContent)"))
    sh = pg.evaluate("[...document.querySelectorAll('.shelf:not([hidden]) .shelf-title')].map(h=>h.textContent)")
    check('fileiras da TV, com Brasil e Notícias EUA', 'Brasil' in sh and 'Notícias EUA' in sh, sh)
    print('logos loaded:', pg.evaluate("document.querySelectorAll('.lthumb img').length"))
    check('logotipos carregados', pg.evaluate("document.querySelectorAll('.lthumb img').length") > 0)
    key('ArrowDown', 2); key('ArrowRight', 2); shot('02_nav'); print('nav:', focused())
    key('Enter'); pg.wait_for_timeout(2500); shot('03_tv')
    print('tv:', txt('.ch-num'), '|', txt('.live .osd-title'), '|', txt('.live .osd-part'), '| src:', pg.evaluate("(document.querySelector('video')||{}).currentSrc"))
    check('o player abre o stream', 'stream.test/ok' in (pg.evaluate("(document.querySelector('video')||{}).currentSrc") or ''))
    key('PageUp'); pg.wait_for_timeout(1500); print('CH+ ->', txt('.ch-num'), txt('.live .osd-title'))
    pg.wait_for_timeout(5500); print('osd hidden after 5s:', pg.evaluate("!document.querySelector('.player').classList.contains('osd-on')"))
    check('os controles somem depois de 5 s', pg.evaluate("!document.querySelector('.player').classList.contains('osd-on')"))
    key('ArrowUp'); pg.wait_for_timeout(1500); print('▲ ->', txt('.ch-num'), txt('.live .osd-title'))
    for _ in range(8):
        if txt('.ch-num').startswith('5/'): break
        key('PageUp'); pg.wait_for_timeout(900)
    pg.wait_for_timeout(2500); shot('04_dead')
    print('dead:', txt('.ch-num'), pg.evaluate("!document.querySelector('.pmsg').hidden"), (txt('.pmsg') or '')[:50], '| fails:', pg.evaluate("Object.keys(TVComum.Fail.all()).length"))
    check('canal sem sinal mostra a mensagem e anota a falha', pg.evaluate("!document.querySelector('.pmsg').hidden") and pg.evaluate("Object.keys(TVComum.Fail.all()).length") >= 1)
    key('Escape'); pg.wait_for_timeout(500); print('back to:', pg.evaluate("document.querySelector('.screen:not([hidden])').className"), '| focus', focused())
    # rádio
    key('Escape'); key('ArrowRight'); key('Enter'); pg.wait_for_timeout(2000); shot('05_radio_home')
    print('radio shelves:', pg.evaluate("[...document.querySelectorAll('.shelf:not([hidden]) .shelf-title')].map(h=>h.textContent)"))
    key('ArrowDown', 2); key('Enter'); pg.wait_for_timeout(2500); shot('06_radio')
    print('radio:', txt('.radio-name'), '|', txt('.radio-state'), '| audio playing:', pg.evaluate("(()=>{const a=document.querySelector('video,audio'); return a && !a.paused})()"))
    check('a rádio toca', pg.evaluate("(()=>{const a=document.querySelector('video,audio'); return !!a && !a.paused})()"))
    key('Enter'); pg.wait_for_timeout(400); print('after stop:', txt('.radio-state'), focused())
    check('a rádio para', txt('.radio-state') == 'Parada', txt('.radio-state'))
    key('Enter'); pg.wait_for_timeout(1500); print('after play:', txt('.radio-state'))
    key('PageUp'); pg.wait_for_timeout(1500); print('CH+ radio:', txt('.radio-name'), txt('.radio-state'))
    key('Escape'); pg.wait_for_timeout(500)
    # gêneros, busca, ajustes
    key('Escape'); key('ArrowDown'); key('ArrowRight'); key('Enter'); pg.wait_for_timeout(800); shot('07_genres'); print('genres:', focused())
    key('Enter'); pg.wait_for_timeout(1500); shot('08_list'); print('list:', txt('.list-title'), txt('.list-sub'), focused())
    key('Escape'); key('Escape'); pg.wait_for_timeout(300)
    key('ArrowUp'); key('ArrowRight', 2); print('search?', focused()); key('Enter'); pg.wait_for_timeout(300)
    key('ArrowRight', 2); key('Enter'); key('ArrowRight', 9); key('Enter'); pg.wait_for_timeout(1800); shot('09_search'); print('search:', txt('.search-status'))
    check('a busca acha rádios', 'resultados' in (txt('.search-status') or ''), txt('.search-status'))
    key('Escape'); pg.wait_for_timeout(300)
    key('ArrowLeft', 2); key('Enter'); pg.wait_for_timeout(1500)
    key('ArrowDown'); key('ArrowRight', 3); key('Enter'); pg.wait_for_timeout(500); shot('10_settings'); print('settings:', focused())
    key('Enter'); pg.wait_for_timeout(700); shot('11_picker'); print('picker:', focused())
    key('ArrowDown'); key('Enter'); pg.wait_for_timeout(400); print('country:', pg.evaluate("TVComum.Settings.get().country"))
    key('Escape'); pg.wait_for_timeout(1500); shot('12_after'); print('shelves after:', pg.evaluate("[...document.querySelectorAll('.shelf:not([hidden]) .shelf-title')].map(h=>h.textContent)")[:4])
    before = counts['m3u']; pg.reload(); pg.wait_for_timeout(2500); print('m3u on reload:', counts['m3u'] - before)
    check('ao recarregar, as listas vêm do cache', counts['m3u'] - before == 0)
    # endereços com a ponte
    print('streamUrl sem ponte:', pg.evaluate("TVComum.streamUrl({url:'https://x.test/a.m3u8'}, 'sef')"))
    check('sem ponte, HLS ganha o sufixo do player antigo', pg.evaluate("TVComum.streamUrl({url:'https://x.test/a.m3u8'}, 'sef')") == 'https://x.test/a.m3u8|COMPONENT=HLS')
    br.close()
finish(errs)
