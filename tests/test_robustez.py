"""Troca de canal, regra de canais fora do ar, endereços locais e compatibilidade, com asserts.
Uso: python3 test_robustez.py [tizen|orsay]

Um servidor local (slow.test) responde com erro só depois de 1,5 s, para simular um canal que
falha quando a pessoa já trocou para o seguinte.
"""
import json, os, sys, threading, time, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(ROOT, 'test_tvcomum.py')).read()
exec(src[:src.index('def app_files')])
VARIANT = sys.argv[1] if len(sys.argv) > 1 else 'tizen'
APP = os.environ.get('TVCOMUM_APP') or os.path.join(ROOT, '..', 'tizen' if VARIANT == 'tizen' else 'orsay/TVComum')
OFFLINE = [False]


class Slow(BaseHTTPRequestHandler):
    def do_GET(self):
        time.sleep(1.5)
        self.send_response(404); self.send_header('Content-Length', '0'); self.end_headers()
    def log_message(self, *a): pass


slow = ThreadingHTTPServer(('127.0.0.1', 0), Slow)
threading.Thread(target=slow.serve_forever, daemon=True).start()
SLOW = 'http://slow.test:%d/lento.mp4' % slow.server_address[1]
BOM, REF, CAIDO = 'https://stream.test/ok/bom.mp4', 'https://stream.test/fail/ref.mp4', 'https://stream.test/fail/caido.mp4'


def m3u(path):
    counts['m3u'] += 1
    return '\n'.join([
        '#EXTM3U',
        '#EXTINF:-1 tvg-id="Lento.br" group-title="News",Canal Lento', SLOW,
        '#EXTINF:-1 tvg-id="Bom.br" tvg-logo="http://192.168.0.1/logo.png" group-title="News",Canal Bom', BOM,
        '#EXTINF:-1 tvg-id="Referer.br" group-title="News",Canal Referer', '#EXTVLCOPT:http-referrer=https://site.example/', REF,
        '#EXTINF:-1 tvg-id="Caido.br" group-title="News",Canal Caído', CAIDO,
        '#EXTINF:-1 tvg-id="Camera.br" group-title="News",Câmera da Casa', 'http://192.168.0.1/cam.mp4',
    ]) + '\n'


def handle2(route, request):
    if 'online=' in request.url and OFFLINE[0]:
        return route.abort()
    return handle(route, request)


def app_files(route, request):
    p = urllib.parse.urlparse(request.url).path.lstrip('/') or 'index.html'
    fp = os.path.join(APP, p)
    if not os.path.isfile(fp): return route.fulfill(status=404, body='')
    ct = {'html': 'text/html', 'css': 'text/css', 'js': 'application/javascript', 'png': 'image/png'}.get(p.rsplit('.', 1)[-1], 'application/octet-stream')
    route.fulfill(status=200, headers={'Content-Type': ct + '; charset=utf-8'}, body=open(fp, 'rb').read())


errs, checks = [], []
def check(name, cond, info=''):
    checks.append((name, bool(cond)))
    print(('ok    ' if cond else 'FALHOU') + '  ' + name + ('' if cond else '  -> ' + str(info)))


with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=os.environ.get('CHROME'), args=[
        '--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP slow.test 127.0.0.1', '--no-proxy-server',
        '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults'])
    vp = {'width': 1920, 'height': 1080} if VARIANT == 'tizen' else {'width': 1280, 'height': 720}
    ctx = br.new_context(viewport=vp)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    for pat in ['https://iptv-org.github.io/**', 'https://*.radio-browser.info/**', 'https://logos.test/**', 'https://stream.test/**', 'https://radio.test/**']:
        pg.route(pat, handle2)
    pg.route('http://tvcomum.test/**', app_files)
    pg.goto('http://tvcomum.test/index.html'); pg.wait_for_timeout(2500)

    def key(k, n=1, w=150):
        for _ in range(n): pg.keyboard.press(k); pg.wait_for_timeout(w)
    ev = pg.evaluate
    fails = lambda: ev("JSON.parse(localStorage.getItem('tvcomum.fail2') || '{}')")
    name_sel = '.live-name' if VARIANT == 'tizen' else '.live .osd-title'
    cur_name = lambda: ev("(s => (document.querySelector(s) || {}).textContent)", name_sel)
    msg_text = lambda: ev("(() => { const m = document.querySelector('.pmsg'); return m && !m.hidden && m.offsetParent !== null ? m.textContent : '' })()")

    # ---- listas: endereços da rede local ficam de fora
    names = ev("[...document.querySelectorAll('.shelf:not([hidden]) .lcard .ctitle')].map(e => e.textContent)")
    check('canal com endereço local não entra na lista', 'Câmera da Casa' not in names and 'Canal Bom' in names, names)
    parsed = ev("(t => TVComum.parseM3U(t))", m3u('x'))
    bom = [c for c in parsed if c['name'] == 'Canal Bom'][0]
    check('logotipo com endereço local é descartado', bom['logo'] == '', bom['logo'])
    table = {'http://192.168.0.1/': True, 'http://10.1.2.3/x': True, 'http://127.0.0.1:8080/': True, 'http://localhost/': True,
             'http://camera.local/': True, 'http://[::1]/': True, 'http://[fd00::1]/': True, 'http://100.64.1.1/': True,
             'http://2130706433/': True, 'http://0x7f.1/': True, 'http://roteador/': True, 'file:///etc/passwd': True,
             'https://iptv-org.github.io/iptv/index.m3u': False, 'http://8.8.8.8/a.m3u8': False, 'https://cdn.example.com/live.m3u8': False}
    got = ev("(t => Object.keys(t).filter(u => TVComum.isLocalUrl(u) !== t[u]))", table)
    check('isLocalUrl classifica endereços', not got, got)

    # ---- canal que falha depois da troca não contamina o seguinte
    key('Enter'); pg.wait_for_timeout(300)
    check('abre o Canal Lento', cur_name() == 'Canal Lento', cur_name())
    check('o Canal Lento ainda não falhou quando a troca acontece', msg_text() == '' and fails() == {}, (msg_text(), fails()))
    key('PageUp'); pg.wait_for_timeout(4000)
    check('troca para o Canal Bom', cur_name() == 'Canal Bom', cur_name())
    check('erro atrasado do canal anterior não aparece no novo', msg_text() == '', msg_text())
    check('nenhuma falha anotada (Lento foi trocado antes de falhar; Bom tocou)', fails() == {}, fails())
    check('Canal Bom está tocando', ev("(() => { const v = document.querySelector('video'); return !!v && !v.paused })()"))

    # ---- fonte que exige referer
    key('PageUp'); pg.wait_for_timeout(3000)
    check('troca para o Canal Referer', cur_name() == 'Canal Referer', cur_name())
    check('mostra a mensagem de canal sem sinal', msg_text() != '', msg_text())
    if VARIANT == 'tizen':
        check('explica que a TV não envia o cabeçalho', 'cabeçalho' in msg_text(), msg_text())
    check('falha de fonte com referer não conta', REF not in fails(), fails())

    # ---- canal caído, com internet: conta
    key('PageUp'); pg.wait_for_timeout(700)
    check('troca para o Canal Caído', cur_name() == 'Canal Caído', cur_name())
    for _ in range(100):   # a falha só é anotada depois que o app confere a internet: espera, não adivinha
        if CAIDO in fails():
            break
        pg.wait_for_timeout(200)
    f = fails()
    check('com internet, a falha é anotada com data', CAIDO in f and isinstance(f[CAIDO], list) and len(f[CAIDO]) == 1, f)

    # ---- sem internet: não conta e avisa
    ev("TVComum.Fail.clear()")
    OFFLINE[0] = True
    pg.wait_for_timeout(31000)          # passa o cache de 30 s da checagem de internet
    key('PageDown'); pg.wait_for_timeout(200); key('PageUp'); pg.wait_for_timeout(3500)
    for _ in range(100):
        if 'sem internet' in msg_text():
            break
        pg.wait_for_timeout(200)
    check('sem internet: avisa em vez de dar o canal como fora do ar', 'sem internet' in msg_text(), msg_text())
    check('sem internet: nada é anotado', CAIDO not in fails(), fails())
    OFFLINE[0] = False
    key('Escape'); pg.wait_for_timeout(400)
    if VARIANT == 'orsay' and pg.evaluate("!!document.querySelector('.screen.live')"):
        key('Escape'); pg.wait_for_timeout(400)

    # ---- janela de 3 dias
    old = ev("Date.now() - 4 * 24 * 3600 * 1000")
    ev("(t => localStorage.setItem('tvcomum.fail2', JSON.stringify(t)))", {BOM: [old, old + 1000]})
    check('falhas com mais de 3 dias não escondem o canal', not ev("(u => TVComum.Fail.isDead({kind:'tv', streams:[{url:u}]}))", BOM))
    recent = ev("Date.now() - 3600 * 1000")
    ev("(t => localStorage.setItem('tvcomum.fail2', JSON.stringify(t)))", {BOM: [recent, recent + 1000]})
    check('duas falhas recentes escondem o canal', ev("(u => TVComum.Fail.isDead({kind:'tv', streams:[{url:u}]}))", BOM))

    # ---- favoritos e recentes nunca somem
    item = {'kind': 'tv', 'id': 'Bom.br', 'name': 'Canal Bom', 'logo': '', 'group': 'News', 'labels': [], 'streams': [{'url': BOM, 'q': ''}]}
    ev("(i => { localStorage.setItem('tvcomum.fav:tv', JSON.stringify([i])); localStorage.setItem('tvcomum.rec:tv', JSON.stringify([i])); })", item)
    pg.reload(); pg.wait_for_timeout(2500)
    shelves = ev("[...document.querySelectorAll('.shelf:not([hidden])')].map(s => [s.querySelector('.shelf-title').textContent, [...s.querySelectorAll('.lcard .ctitle')].map(e => e.textContent)])")
    sh = {t: n for t, n in shelves}
    fav_t = 'Favoritos'; rec_t = 'Assistidos recentemente'
    check('canal fora do ar continua nos Favoritos', 'Canal Bom' in sh.get(fav_t, []), shelves)
    check('canal fora do ar continua nos Recentes', 'Canal Bom' in sh.get(rec_t, []), shelves)
    br_title = [t for t in sh if 'Brasil' in t]
    check('mas some da fileira do país', br_title and 'Canal Bom' not in sh[br_title[0]], shelves)

    if VARIANT == 'tizen':
        # ---- letras iniciais sem \p{L}
        got = ev("['Канал Россия', '¡Hola TV!', '🇧🇷 Brasil', '', 'tv5'].map(TVComum.initials)")
        check('iniciais em qualquer alfabeto', got == ['КР', 'HT', 'B', '?', 'T'], got)
        # ---- rádio para quando o app vai para o fundo
        key('Escape'); key('ArrowRight'); key('Enter'); pg.wait_for_timeout(1500)
        key('ArrowDown', 2); key('Enter'); pg.wait_for_timeout(2000)
        on_radio = ev("!!document.querySelector('.screen.radio-screen')")
        check('abre uma rádio', on_radio)
        ev("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))")
        pg.wait_for_timeout(500)
        check('rádio fecha quando o app sai da tela', not ev("!!document.querySelector('.screen.radio-screen')"))
        check('nenhum áudio continua tocando', ev("[...document.querySelectorAll('audio,video')].every(a => a.paused)"))
    else:
        # ---- com ponte: uma URL da ponte nunca é embrulhada de novo
        ponte = 'http://ponte.test:8090'
        pg2 = ctx.new_page()
        pg2.route('http://tvcomum.test/**', app_files)   # a rota registrada por último tem prioridade
        pg2.route('http://tvcomum.test/js/config.js', lambda r, q: r.fulfill(status=200, headers={'Content-Type': 'application/javascript'}, body="var TVCOMUM_CONFIG = { ponte: '%s' };" % ponte))
        pg2.goto('http://tvcomum.test/index.html'); pg2.wait_for_timeout(1200)
        orig = 'https://cdn.example/live/index.m3u8'
        wrapped = ponte + '/p?u=' + urllib.parse.quote(orig, safe='')
        check('a página de teste usa a ponte', pg2.evaluate("TVComum.viaPonte('https://x.example/a')").startswith(ponte))
        r = pg2.evaluate("(a => [TVComum.viaPonte(a[1]), TVComum.streamUrl({url: a[1]}, 'sef'), TVComum.streamUrl({url: a[0]}, 'sef')])", [orig, wrapped])
        check('viaPonte não embrulha de novo', r[0] == wrapped, r[0])
        check('URL já da ponte: HLS detectado pelo endereço original, uma vez só', r[1] == wrapped + '&hls=1|COMPONENT=HLS', r[1])
        check('URL original: mesmo resultado', r[2] == r[1], r[2])
        pg2.close()
    br.close()

print('erros de página:', errs)
bad = [n for n, ok in checks if not ok]
print('%d verificações, %d falharam' % (len(checks), len(bad)))
sys.exit(1 if bad or errs else 0)
