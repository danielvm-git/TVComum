"""Harness comum dos testes do alvo desktop (test_desktop.py e test_desktop_play.py).

Sobe o stub HTTP em loopback, o binário `tvcomum-ponte` com TVCOMUM_PONTE_TEST_MAP apontando
para o stub e o roteador do Chrome que serve `desktop/app` em http://tauri.localhost.
"""
import http.server
import json
import os
import socket
import subprocess
import sys
import threading
import urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(ROOT, '..', 'desktop', 'app')
CARGO_TOML = os.path.join(ROOT, '..', 'desktop', 'src-tauri', 'Cargo.toml')
TELA = '.screen:not([hidden]) '


def achar_cargo():
    return os.environ.get('CARGO') or ('/opt/homebrew/bin/cargo' if os.path.exists('/opt/homebrew/bin/cargo') else 'cargo')


def garantir_binario():
    """Compila sempre (é incremental) e devolve o executável informado pelo cargo.

    Não monta `target/debug/...` à mão: assim um binário velho nunca passa por novo (SF-7).
    """
    r = subprocess.run([achar_cargo(), 'build', '--manifest-path', CARGO_TOML,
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


def pode_escutar(ip):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind((ip, 0))
        return True
    except OSError:
        return False
    finally:
        s.close()


def ip_do_stub():
    """127.0.0.2 quando dá (Linux); no macOS só 127.0.0.1 sem alias."""
    return os.environ.get('DESKTOP_STUB_IP') or ('127.0.0.2' if pode_escutar('127.0.0.2') else '127.0.0.1')


def video_falso():
    """Lê tests/video.mp4 (gera com make_assets.py se faltar)."""
    fp = os.path.join(ROOT, 'video.mp4')
    if not os.path.isfile(fp):
        subprocess.run([sys.executable, os.path.join(ROOT, 'make_assets.py')], check=True, cwd=ROOT)
    with open(fp, 'rb') as f:
        return f.read()


def subir_stub(handler_cls):
    """Sobe o stub HTTP em loopback numa porta efêmera; devolve (ip, servidor)."""
    ip = ip_do_stub()
    srv = http.server.ThreadingHTTPServer((ip, 0), handler_cls)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return ip, srv


def subir_ponte(ip, porta, origens, log=subprocess.DEVNULL):
    """Sobe o binário da ponte com TVCOMUM_PONTE_TEST_PUBLIC/TEST_MAP; devolve (processo, base)."""
    alvo = 'http://%s:%d' % (ip, porta)
    env = dict(os.environ, TVCOMUM_PONTE_TEST_PUBLIC=ip,
               TVCOMUM_PONTE_TEST_MAP=','.join('%s=%s' % (o, alvo) for o in origens))
    proc = subprocess.Popen([garantir_binario()], stdout=subprocess.PIPE, stderr=log,
                            text=True, env=env)
    return proc, proc.stdout.readline().strip()


def roteador(base, externos):
    """Rota do Chrome: serve desktop/app em tauri.localhost, deixa a ponte passar, aborta o resto."""
    def rotear(route, request):
        url = request.url
        if url.startswith('http://tauri.localhost/'):
            nome = urllib.parse.urlparse(url).path.lstrip('/') or 'index.html'
            fp = os.path.join(APP, nome)
            if not os.path.isfile(fp):
                return route.fulfill(status=404, body='')
            ct = {'html': 'text/html', 'css': 'text/css', 'js': 'application/javascript'}.get(
                nome.rsplit('.', 1)[-1], 'application/octet-stream')
            return route.fulfill(status=200, content_type=ct + '; charset=utf-8', path=fp)
        if url.startswith(base):
            return route.continue_()
        externos.append(url)
        return route.abort()
    return rotear


def texto(pg, seletor):
    return pg.evaluate("s => [...document.querySelectorAll(s)].map(e => e.textContent).join(' | ')", TELA + seletor)


def focada(pg):
    return pg.evaluate("(() => { const f = document.querySelector('.screen:not([hidden]) .focused');"
                       " return f ? (f.getAttribute('data-key') || '') + ' | ' + f.textContent.slice(0, 40) : null })()")


def clicar(pg, seletor, espera=500):
    pg.evaluate("s => document.querySelector(s).click()", TELA + seletor)
    pg.wait_for_timeout(espera)


def tocando(pg, timeout=8000):
    """Espera a mídia andar; devolve False se não andar dentro do tempo."""
    try:
        pg.wait_for_function("(() => { const v = document.querySelector('video');"
                             " return v && !v.paused && v.currentTime > 0.3; })()", timeout=timeout)
        return True
    except Exception:
        return False
