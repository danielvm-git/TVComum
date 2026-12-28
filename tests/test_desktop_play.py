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
import tempfile
import threading
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _check import check, finish
from desktop_harness import (ROOT, clicar as clicar_pg, roteador, subir_ponte, subir_stub,
                             texto as texto_pg, tocando as tocando_pg, video_falso)
from playwright.sync_api import sync_playwright

CHROME = os.environ.get('CHROME') or sys.exit('defina CHROME=/caminho/do/chrome')

VIDEO = video_falso()
if not os.path.isfile(os.path.join(ROOT, 'radio.mp3')):
    subprocess.run([sys.executable, os.path.join(ROOT, 'make_assets.py')], check=True, cwd=ROOT)
RADIO = open(os.path.join(ROOT, 'radio.mp3'), 'rb').read()

# o mesmo vídeo como MPEG-TS cru, sem extensão na URL (como os canais que não abriam)
TS = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', os.path.join(ROOT, 'video.mp4'), '-t', '30',
                     '-c', 'copy', '-f', 'mpegts', '-'], capture_output=True, check=True).stdout

pedidos = []

CANAIS = [('Canal Claro', 'claro.br', 'News', 'http://stream.test/ok/claro.mp4'),
          ('Canal Dois', 'dois.pt', 'News', 'https://stream.test/ok/dois.mp4'),
          ('Canal TS', 'ts.br', 'Sports', 'http://stream.test/ao-vivo/ts'),
          ('Canal Recusado', 'recusado.br', 'Sports', 'http://stream.test/recusado.m3u8'),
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
        elif caminho == '/ao-vivo/ts':
            tipo, corpo = 'application/octet-stream', TS
        elif caminho == '/recusado.m3u8':
            code = 403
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


ip, stub = subir_stub(Stub)
alvo = 'http://%s:%d' % (ip, stub.server_address[1])
origens = ['https://iptv-org.github.io', 'http://stream.test', 'https://stream.test', 'http://radio.test',
           'https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info',
           'https://fi1.api.radio-browser.info']
log = tempfile.TemporaryFile('w+')
ponte, base = subir_ponte(ip, stub.server_address[1], origens, log)
externos, errs = [], []


NA_TELA = ".screen:not([hidden]) "
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required',
                                                             '--disable-features=LocalNetworkAccessChecks'])
        pg = br.new_context(viewport={'width': 1280, 'height': 720}).new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        pg.add_init_script("window.__TVCOMUM_PONTE__ = '%s';" % base)
        pg.route('**/*', roteador(base, externos))
        pg.goto('http://tauri.localhost/index.html')
        pg.wait_for_selector('.shelf .lcard')

        def clicar(seletor, espera=500):
            clicar_pg(pg, seletor, espera)

        def cartao(nome, espera=500):
            pg.evaluate("([s, n]) => [...document.querySelectorAll(s)].find(c => c.textContent.includes(n)).click()",
                        [NA_TELA + '.lcard', nome])
            pg.wait_for_timeout(espera)

        def tocando():
            return tocando_pg(pg)

        def texto(seletor):
            return texto_pg(pg, seletor)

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
        pg.keyboard.press('PageDown')
        pg.wait_for_timeout(1500)
        check('PageDown volta para o canal anterior e ele toca',
              'Canal Claro' in texto('.live-info') and tocando(), texto('.live-info'))
        clicar('[data-key="fav"]')
        voltar_para_home()
        fileiras = pg.evaluate("Object.fromEntries([...document.querySelectorAll('.screen:not([hidden]) .shelf')]"
                               ".map(s => [s.querySelector('.shelf-title').textContent, s.textContent]))")
        check('favorito aparece em Favoritos', 'Canal Claro' in fileiras.get('Favoritos', ''))
        check('assistidos aparecem em recentes', 'Canal Claro' in fileiras.get('Assistidos recentemente', ''))

        cartao('Canal TS')
        check('canal em MPEG-TS cru toca', tocando(), texto('.live-info'))
        voltar_para_home()

        cartao('Canal Recusado', 0)
        try:
            pg.wait_for_selector('.pmsg:not([hidden])', timeout=8000)
            avisou = True
        except Exception:
            avisou = False
        check('canal recusado (403) avisa sem esperar os 20 s', avisou)
        voltar_para_home()

        # e03 — filtros, rádio e busca
        clicar('[data-key="x:cats"]')
        clicar('.btn', 1500)
        antes = texto('.list-sub')
        clicar('[data-key="f:cc:pt"]')
        check('o filtro por país reduz a lista', antes.startswith('5 canais') and texto('.list-sub').startswith('1 canal'),
              (antes, texto('.list-sub')))
        clicar('[data-key="f:cat:news"]')
        check('filtro combinado (país + categoria) mantém só quem casa com os dois',
              texto('.list-sub').startswith('1 canal') and 'Notícias' in texto('.list-sub'), texto('.list-sub'))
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
        for _ in range(2):
            cartao('Canal Quebrado')
            pg.wait_for_selector('.pmsg:not([hidden])', timeout=15000)
            pg.wait_for_timeout(1500)
            voltar_para_home()
        clicar('[data-key="x:cats"]')
        clicar('.btn', 1500)
        check('canal com duas falhas é escondido',
              'Canal Quebrado' not in texto('.grid .ctitle') and 'fora do ar' in texto('.list-sub'), texto('.list-sub'))
        br.close()
finally:
    ponte.kill()
    stub.shutdown()

log.seek(0)
eventos = [json.loads(linha) for linha in log if linha.startswith('{')]


def anotado(evento, canal):
    return any(e['evento'] == evento and canal in e['motivo'] for e in eventos)


check('o log anota o canal que abriu e tocou', anotado('abrindo', 'Canal Claro') and anotado('tocando', 'Canal Claro'))
passos = [e['evento'] for e in eventos if 'Canal TS' in e['motivo']]
check('o log anota cada passo do MPEG-TS', all(p in passos for p in ('ts_detectado', 'ts_carregando', 'ts_midia', 'tocando')), passos)
check('o log anota o erro do canal quebrado', anotado('erro_player', 'Canal Quebrado'),
      sorted({(e['evento'], e['motivo']) for e in eventos if 'Quebrado' in e['motivo']}))

finish(errs + (['pedidos externos: %s' % externos[:5]] if externos else []))
