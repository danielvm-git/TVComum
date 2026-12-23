"""Reprodução no alvo desktop (e02, e03 e e04): TV, rádio, busca, filtros e fora do ar.

Mesmo arranjo de tests/test_desktop.py: stub das listas em loopback, binário tvcomum-ponte e
Chrome em http://tauri.localhost. Pedido direto a um host externo é abortado e conta como falha.

Rode:  CHROME=/caminho/do/chrome python3 tests/test_desktop_play.py
"""
import http.server
import json
import os
import socket
import subprocess
import sys
import threading
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _check import check, finish
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(ROOT, '..', 'desktop', 'app')
CARGO_TOML = os.path.join(ROOT, '..', 'desktop', 'src-tauri', 'Cargo.toml')
CHROME = os.environ.get('CHROME') or sys.exit('defina CHROME=/caminho/do/chrome')

if not os.path.isfile(os.path.join(ROOT, 'video.mp4')):
    subprocess.run([sys.executable, os.path.join(ROOT, 'make_assets.py')], check=True, cwd=ROOT)
VIDEO = open(os.path.join(ROOT, 'video.mp4'), 'rb').read()
RADIO = open(os.path.join(ROOT, 'radio.mp3'), 'rb').read()

pedidos = []

CANAIS = [('Canal Claro', 'claro.br', 'News', 'http://stream.test/ok/claro.mp4'),
          ('Canal Dois', 'dois.pt', 'News', 'https://stream.test/ok/dois.mp4'),
          ('Canal Quebrado', 'quebrado.br', 'Music', 'https://stream.test/sumiu.mp4')]
M3U = '#EXTM3U\n' + ''.join('#EXTINF:-1 tvg-id="%s" group-title="%s",%s\n%s\n' % (i, g, n, u) for n, i, g, u in CANAIS)
RADIOS = [{'stationuuid': 'r%d' % n, 'name': nome, 'url_resolved': 'http://radio.test/%d.mp3' % n,
           'tags': tag, 'countrycode': cc, 'codec': 'MP3', 'bitrate': 64}
          for n, (nome, tag, cc) in enumerate([('Radio Samba', 'samba', 'BR'), ('Radio Jazz', 'jazz', 'PT')])]


class Stub(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        caminho = urllib.parse.urlparse(self.path).path
        pedidos.append(caminho)
        code, tipo, corpo = 200, 'application/json', b''
        if caminho.endswith('.m3u'):
            tipo, corpo = 'audio/x-mpegurl', M3U.encode()
        elif caminho.endswith('countries.json'):
            corpo = json.dumps([{'name': 'Brazil', 'code': 'BR'}, {'name': 'Portugal', 'code': 'PT'}]).encode()
        elif caminho == '/json/stations/search':
            corpo = json.dumps(RADIOS).encode()
        elif caminho.startswith('/json/'):
            corpo = b'[]'
        elif caminho.startswith('/ok/'):
            tipo, corpo = 'video/mp4', VIDEO
        elif caminho.endswith('.mp3'):
            tipo, corpo = 'audio/mpeg', RADIO
        else:
            code = 404
        self.send_response(code)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(corpo)))
        self.end_headers()
        try:
            self.wfile.write(corpo)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *a):
        pass


def ip_do_stub():
    s = socket.socket()
    try:
        s.bind(('127.0.0.2', 0))
        return '127.0.0.2'
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


def binario():
    r = subprocess.run([os.environ.get('CARGO', 'cargo'), 'build', '--manifest-path', CARGO_TOML,
                        '--bin', 'tvcomum-ponte', '--message-format=json'], capture_output=True, text=True, check=True)
    for linha in r.stdout.splitlines():
        obj = json.loads(linha)
        if obj.get('reason') == 'compiler-artifact' and obj.get('executable'):
            return obj['executable']
    sys.exit('não achei o executável do tvcomum-ponte')


ip = ip_do_stub()
stub = http.server.ThreadingHTTPServer((ip, 0), Stub)
threading.Thread(target=stub.serve_forever, daemon=True).start()
alvo = 'http://%s:%d' % (ip, stub.server_address[1])
origens = ['https://iptv-org.github.io', 'http://stream.test', 'https://stream.test', 'http://radio.test',
           'https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info',
           'https://fi1.api.radio-browser.info']
ponte = subprocess.Popen([binario()], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                         env=dict(os.environ, TVCOMUM_PONTE_TEST_PUBLIC=ip,
                                  TVCOMUM_PONTE_TEST_MAP=','.join('%s=%s' % (o, alvo) for o in origens)))
base = ponte.stdout.readline().strip()
externos, errs = [], []


def rotear(route, request):
    url = request.url
    if url.startswith('http://tauri.localhost/'):
        nome = urllib.parse.urlparse(url).path.lstrip('/') or 'index.html'
        fp = os.path.join(APP, nome)
        if not os.path.isfile(fp):
            return route.fulfill(status=404, body='')
        ct = {'html': 'text/html', 'css': 'text/css', 'js': 'application/javascript'}.get(nome.rsplit('.', 1)[-1], '')
        return route.fulfill(status=200, content_type=ct + '; charset=utf-8', path=fp)
    if url.startswith(base):
        return route.continue_()
    externos.append(url)
    return route.abort()


NA_TELA = ".screen:not([hidden]) "
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required',
                                                             '--disable-features=LocalNetworkAccessChecks'])
        pg = br.new_context(viewport={'width': 1280, 'height': 720}).new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        pg.add_init_script("window.__TVCOMUM_PONTE__ = '%s';" % base)
        pg.route('**/*', rotear)
        pg.goto('http://tauri.localhost/index.html')
        pg.wait_for_selector('.shelf .lcard')

        def clicar(seletor, espera=500):
            pg.evaluate("s => document.querySelector(s).click()", NA_TELA + seletor)
            pg.wait_for_timeout(espera)

        def cartao(nome, espera=500):
            pg.evaluate("([s, n]) => [...document.querySelectorAll(s)].find(c => c.textContent.includes(n)).click()",
                        [NA_TELA + '.lcard', nome])
            pg.wait_for_timeout(espera)

        def tocando():
            """Espera a mídia andar; devolve False se não andar em 8 s."""
            try:
                pg.wait_for_function("(() => { const v = document.querySelector('video');"
                                     " return v && !v.paused && v.currentTime > 0.3; })()", timeout=8000)
                return True
            except Exception:
                return False

        def texto(seletor):
            return pg.evaluate("s => [...document.querySelectorAll(s)].map(e => e.textContent).join(' | ')",
                               NA_TELA + seletor)

        def voltar_para_home():
            for _ in range(4):
                if pg.evaluate("!!document.querySelector('.screen.home:not([hidden])')"):
                    return
                pg.keyboard.press('Escape')
                pg.wait_for_timeout(350)

        # e02 — TV ao vivo
        cartao('Canal Claro')
        check('canal http:// comum toca', tocando())
        check('canal http:// comum passa pela ponte', '/ok/claro.mp4' in pedidos and not externos, externos[:2])
        pg.keyboard.press('PageUp')
        pg.wait_for_timeout(1500)
        check('PageUp troca para o próximo canal e ele toca',
              'Canal Dois' in texto('.live-info') and tocando(), texto('.live-info'))
        clicar('[data-key="fav"]')
        voltar_para_home()
        fileiras = pg.evaluate("Object.fromEntries([...document.querySelectorAll('.screen:not([hidden]) .shelf')]"
                               ".map(s => [s.querySelector('.shelf-title').textContent, s.textContent]))")
        check('favorito aparece em Favoritos', 'Canal Dois' in fileiras.get('Favoritos', ''))
        check('assistidos aparecem em recentes', 'Canal Claro' in fileiras.get('Assistidos recentemente', ''))

        # e03 — filtros, rádio e busca
        clicar('[data-key="x:cats"]')
        clicar('.btn', 1500)
        antes = texto('.list-sub')
        clicar('[data-key="f:cc:pt"]')
        check('o filtro por país reduz a lista', antes.startswith('3 canais') and texto('.list-sub').startswith('1 canal'),
              (antes, texto('.list-sub')))
        voltar_para_home()
        clicar('[data-key="tab:radio"]', 1500)
        cartao('Radio Samba')
        check('rádio http:// toca', tocando())
        check('rádio http:// passa pela ponte', '/0.mp3' in pedidos and not externos, externos[:2])
        voltar_para_home()
        clicar('[data-key="search"]')
        for letra in 'jazz':
            clicar('[data-key="k%s"]' % letra, 80)
        clicar('[data-key="go"]', 1500)
        check('a busca de rádio mostra resultados', 'Radio Jazz' in texto('.grid .ctitle'), texto('.search-status'))

        # e04 — canal que falha duas vezes some
        voltar_para_home()
        clicar('[data-key="tab:tv"]', 1500)
        for vez in (1, 2):
            cartao('Canal Quebrado')
            pg.wait_for_selector('.pmsg:not([hidden])', timeout=15000)
            # a falha é anotada só depois que o app confere a internet
            pg.wait_for_function("n => Object.values(TVComum.Fail.all()).some(t => t.length >= n)", arg=vez, timeout=20000)
            voltar_para_home()
        clicar('[data-key="x:cats"]')
        clicar('.btn', 1500)
        check('canal com duas falhas é escondido',
              'Canal Quebrado' not in texto('.grid .ctitle') and 'fora do ar' in texto('.list-sub'), texto('.list-sub'))
        br.close()
finally:
    ponte.kill()
    stub.shutdown()

finish(errs + (['pedidos externos: %s' % externos[:5]] if externos else []))
