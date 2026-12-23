"""Smoke do alvo desktop (e01s04): abre desktop/app com a ponte Rust de verdade.

Sobe um stub iptv-org em loopback (127.0.0.2 quando dá), o binário tvcomum-ponte com
TVCOMUM_PONTE_TEST_MAP apontando para o stub, e o Chrome em http://tauri.localhost
(origem de app do Tauri v2, na lista de origens permitidas da ponte).

Rode:  CHROME=/caminho/do/chrome python3 tests/test_desktop.py
"""
import base64
import http.server
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _check import check, finish

ROOT = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(ROOT, '..', 'desktop', 'app')
OUT = os.path.join(ROOT, 'shots')
os.makedirs(OUT, exist_ok=True)

CHROME = os.environ.get('CHROME') or ('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
                                      if os.path.exists('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') else '')
if not CHROME or not os.path.exists(CHROME):
    sys.exit('defina CHROME=/caminho/do/chrome (Chrome instalado) para rodar o smoke do desktop')

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sys.exit('falta o playwright: rode "python3 -m pip install playwright" (ou use o .venv do repo)')

# PNG 1x1 vermelho válido (Image.new('RGBA',(1,1),(200,30,30,255)) salvo em PNG)
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4ISf3HwAEugIEPlcfxwAAAABJRU5ErkJggg==')

counts = {'m3u': 0}


def m3u(path):
    counts['m3u'] += 1
    slug = re.sub(r'\W+', '', path)
    linhas = ['#EXTM3U']
    for i in range(8):
        linhas.append('#EXTINF:-1 tvg-id="%s%d.br" tvg-logo="https://logos.test/%d.png" group-title="News",Canal %s %d'
                      % (slug, i, i % 4, slug[:8], i))
        linhas.append('https://stream.test/ok/%s%d.mp4' % (slug, i))
    return '\n'.join(linhas) + '\n'


class Stub(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def _send(self, code, corpo, tipo='text/plain'):
        if isinstance(corpo, str):
            corpo = corpo.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        caminho = urllib.parse.urlparse(self.path).path
        if caminho.endswith('.m3u'):
            return self._send(200, m3u(caminho), 'audio/x-mpegurl')
        if caminho.endswith('countries.json'):
            return self._send(200, json.dumps([{'name': 'Brazil', 'code': 'BR', 'flag': '🇧🇷'}]),
                              'application/json')
        if caminho.endswith('.png'):
            return self._send(200, PNG, 'image/png')
        if caminho == '/index.m3u':
            return self._send(200, m3u('index'), 'audio/x-mpegurl')
        return self._send(404, '')

    def log_message(self, *a):
        pass


def pode_escutar(ip):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind((ip, 0))
        return True
    except OSError:
        return False
    finally:
        s.close()


def achar_cargo():
    escolhido = os.environ.get('CARGO') or ('/opt/homebrew/bin/cargo' if os.path.exists('/opt/homebrew/bin/cargo') else 'cargo')
    return escolhido


def garantir_binario():
    """Compila sempre (é incremental) e devolve o executável informado pelo cargo.

    Não monta `target/debug/...` à mão: assim um binário velho nunca passa por novo (SF-7).
    """
    r = subprocess.run([achar_cargo(), 'build', '--manifest-path',
                        os.path.join(ROOT, '..', 'desktop', 'src-tauri', 'Cargo.toml'),
                        '--bin', 'tvcomum-ponte', '--message-format=json'],
                       capture_output=True, text=True, check=True)
    for linha in r.stdout.splitlines():
        try:
            obj = json.loads(linha)
        except ValueError:
            continue
        if obj.get('reason') == 'compiler-artifact' and obj.get('executable'):
            return obj['executable']
    sys.exit('não achei o executável do tvcomum-ponte na saída do cargo build')


stub_ip = os.environ.get('DESKTOP_STUB_IP') or ('127.0.0.2' if pode_escutar('127.0.0.2') else '127.0.0.1')
stub = http.server.ThreadingHTTPServer((stub_ip, 0), Stub)
stub_porta = stub.server_address[1]
threading.Thread(target=stub.serve_forever, daemon=True).start()

binario = garantir_binario()
ambiente = dict(os.environ,
                TVCOMUM_PONTE_TEST_PUBLIC=stub_ip,
                TVCOMUM_PONTE_TEST_MAP='https://iptv-org.github.io=http://%s:%d,https://logos.test=http://%s:%d'
                                       % (stub_ip, stub_porta, stub_ip, stub_porta))
ponte = subprocess.Popen([binario], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env=ambiente)
base = ponte.stdout.readline().strip()
print('nota: Chrome roda com --disable-features=LocalNetworkAccessChecks (T-15); sem isso o XHR de')
print('      http://tauri.localhost para 127.0.0.1 e bloqueado pelo Chromium (2 de 10 checagens falham)')
print('ponte:', base, '| stub:', '%s:%d' % (stub_ip, stub_porta))
check('a ponte anunciou o endereço', re.match(r'^http://127\.0\.0\.1:[0-9]+$', base) is not None, base)

errs = []
externos = []
try:
    with sync_playwright() as pw:
        # O Chrome 130+ bloqueia pedido de origem "local" (http://tauri.localhost) para o espaco
        # loopback por Local Network Access; o WKWebView do macOS nao aplica essa regra. No
        # WebView2 (Windows) isso e risco a verificar na fatia S5 (ver THREAT_MODEL, T-15).
        br = pw.chromium.launch(executable_path=CHROME,
                                args=['--autoplay-policy=no-user-gesture-required',
                                      '--disable-features=LocalNetworkAccessChecks'])
        pg = br.new_context(viewport={'width': 1280, 'height': 720}).new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        pg.on('console', lambda m: errs.append('CONSOLE ' + m.text)
              if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.add_init_script("window.__TVCOMUM_PONTE__ = '%s';" % base)

        def rotear(route, request):
            url = request.url
            if url.startswith('http://tauri.localhost/'):
                p = urllib.parse.urlparse(url).path.lstrip('/') or 'index.html'
                fp = os.path.join(APP, p)
                if not os.path.isfile(fp):
                    return route.fulfill(status=404, body='')
                ct = {'html': 'text/html', 'css': 'text/css', 'js': 'application/javascript'}.get(
                    p.rsplit('.', 1)[-1], 'application/octet-stream')
                with open(fp, 'rb') as f:
                    return route.fulfill(status=200, headers={'Content-Type': ct + '; charset=utf-8'}, body=f.read())
            if url.startswith(base):
                return route.continue_()
            externos.append(url)
            return route.abort()

        pg.route('**/*', rotear)
        pg.goto('http://tauri.localhost/index.html')
        pg.wait_for_timeout(2500)

        def txt(sel):
            return pg.evaluate("(s => { const e = document.querySelector(s); return e ? e.textContent : null })", sel)

        def focada():
            return pg.evaluate("(() => { const f = document.querySelector('.screen:not([hidden]) .focused');"
                               " return f ? (f.getAttribute('data-key') || '') + ' | ' + f.textContent.slice(0, 40) : null })()")

        def tecla(k, w=160):
            pg.keyboard.press(k)
            pg.wait_for_timeout(w)

        pg.screenshot(path=os.path.join(OUT, 'desktop_01_home.png'))
        fileiras = pg.evaluate("[...document.querySelectorAll('.shelf:not([hidden]) .shelf-title')].map(h => h.textContent)")
        print('home:', focada(), '| fileiras:', fileiras[:5])
        check('Home tem "Em português", "Notícias" e "Notícias EUA"',
              all(t in fileiras for t in ('Em português', 'Notícias', 'Notícias EUA')), fileiras)
        check('nenhum pedido direto a host externo', not externos, externos[:3])

        tecla('ArrowDown', 400)
        tecla('ArrowRight', 500)
        logos = pg.evaluate("document.querySelectorAll('.lthumb img').length")
        check('logotipos carregados pela ponte', logos > 0, logos)
        check('setas movem o foco para um canal', (focada() or '').startswith('tv:'), focada())

        # o botão "Categorias" vive na fileira Explorar: clicar é o caminho curto e estável
        pg.evaluate("document.querySelector('[data-key=\"x:cats\"]').click()")
        pg.wait_for_timeout(900)
        pg.screenshot(path=os.path.join(OUT, 'desktop_02_lista.png'))
        titulo = txt('.list-title')
        check('"Categorias" abre uma tela de lista', bool(titulo), titulo)
        tecla('Escape', 500)
        check('Escape volta para a Home',
              pg.evaluate("!!document.querySelector('.screen:not([hidden]) .shelf-title')"))

        tecla('`', 400)
        diag = pg.evaluate("(() => { const d = document.getElementById('diag');"
                           " return d && !d.hasAttribute('hidden') ? d.textContent : '' })()")
        check('a tecla ` abre o diagnóstico com o endereço da ponte', base in (diag or ''), (diag or '')[:120])
        tecla('`', 300)

        pg.evaluate("document.documentElement.requestFullscreen = () => { window.__fsChamado = true;"
                    " return Promise.resolve(); }")
        tecla('f', 300)
        check('F chama requestFullscreen', pg.evaluate("window.__fsChamado === true") is True)
        tecla('ArrowDown', 350)
        antes = focada()
        tecla('ArrowRight', 350)
        check('setas continuam funcionando depois do F', focada() != antes, (antes, focada()))

        # BUG-001: o palco (1920x1080 com zoom) tem que acompanhar o tamanho da janela
        zoom_antes = pg.evaluate("document.getElementById('stage').style.zoom")
        pg.set_viewport_size({'width': 960, 'height': 540})
        pg.wait_for_timeout(400)
        zoom_depois = pg.evaluate("document.getElementById('stage').style.zoom")
        esperado = min(960 / 1920, 540 / 1080)
        check('o palco reescala quando a janela muda de tamanho',
              zoom_depois and abs(float(zoom_depois) - esperado) < 0.01 and zoom_depois != zoom_antes,
              (zoom_antes, zoom_depois, esperado))
        br.close()
finally:
    ponte.kill()
    stub.shutdown()

finish(errs + (['pedidos externos: %s' % externos] if externos else []))
