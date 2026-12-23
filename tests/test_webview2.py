"""Smoke da janela real no Windows (e05): abre o app empacotado e confere os canais na Home.

Pede um binário compilado com a feature `smoke-cdp`, que abre a porta de depuração do WebView2
(o wry passa os próprios argumentos e a variável de ambiente e o registro não têm efeito). Precisa de internet (listas reais).

Rode (Windows):  python tests/test_webview2.py caminho\\para\\tvcomum-desktop.exe
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _check import check, finish

ROOT = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright

if len(sys.argv) < 2:
    sys.exit('uso: python tests/test_webview2.py <caminho do tvcomum-desktop.exe>')
exe = os.path.abspath(sys.argv[1])
# pasta de dados própria: o Chromium recente ignora a porta de depuração na pasta padrão
PERFIL = tempfile.mkdtemp(prefix='tvcomum-webview2-')
app = subprocess.Popen([exe], env=dict(os.environ, WEBVIEW2_USER_DATA_FOLDER=PERFIL))


def processos():
    """Diagnóstico para o log do CI: o app segue vivo? com que argumentos o WebView2 subiu?"""
    consulta = ("Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | "
                "Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.CommandLine }")
    saida = subprocess.run(['powershell', '-NoProfile', '-Command', consulta], capture_output=True, text=True).stdout
    return 'app=%s webview2=%s' % (app.poll(), saida.strip()[:1500] or 'nenhum')

try:
    with sync_playwright() as pw:
        br = None
        alvos = []
        for _ in range(90):
            # só conecta quando a janela já é um alvo de depuração: conectar antes pode não vê-la
            try:
                alvos = json.load(urllib.request.urlopen('http://127.0.0.1:9222/json/list', timeout=5))
            except Exception:
                alvos = []
            if not any(a.get('type') == 'page' and 'tauri.localhost' in a.get('url', '') for a in alvos):
                time.sleep(1)
                continue
            try:
                br = pw.chromium.connect_over_cdp('http://127.0.0.1:9222')
                break
            except Exception:
                time.sleep(1)
        if br is None:
            print(processos(), 'alvos=%s' % [(a.get('type'), a.get('url')) for a in alvos], flush=True)
        check('o WebView2 aceitou a conexão de depuração', br is not None)
        if br is not None:
            # a porta abre antes de a janela existir: espera a página aparecer
            pg = None
            for _ in range(60):
                paginas = [p for c in br.contexts for p in c.pages if p.url.startswith(('http://tauri.', 'https://tauri.'))]
                if paginas:
                    pg = paginas[0]
                    break
                time.sleep(1)
            check('a janela do app apareceu', pg is not None, [p.url for c in br.contexts for p in c.pages])
        if br is not None and pg is not None:
            avisos = []
            pg.on('console', lambda m: avisos.append(m.text))
            try:
                pg.wait_for_selector('.shelf .lcard', timeout=90000)
                carregou = True
            except Exception:
                carregou = False
            os.makedirs(os.path.join(ROOT, 'shots'), exist_ok=True)
            pg.screenshot(path=os.path.join(ROOT, 'shots', 'webview2_home.png'))
            try:
                texto = pg.evaluate('document.body.innerText.slice(0, 300)')
            except Exception as e:  # diagnóstico nunca deve derrubar o teste
                texto = 'erro ao ler o texto: %s' % e
            check('a Home mostra canais vindos da ponte', carregou, (pg.url, texto, avisos[:3]))
finally:
    app.kill()
    shutil.rmtree(PERFIL, ignore_errors=True)
finish([])
