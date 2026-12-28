"""Guarda estática do alvo desktop (e01s03).

Confere que a cópia do front-end Orsay não derivou, que o index.html do desktop não tem
tags Samsung, que os scripts estão na ordem certa, que config.js lê a injeção do Rust e que
o overlay de teclado só cuida de tela cheia. Sem rede, roda em menos de 2 s.
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _check import check, finish

ROOT = os.path.dirname(os.path.abspath(__file__))
ORSAY = os.path.join(ROOT, '..', 'orsay', 'TVComum')
TIZEN_VENDOR = os.path.join(ROOT, '..', 'tizen', 'js', 'vendor')
APP = os.path.join(ROOT, '..', 'desktop', 'app')


def ler(*partes):
    fp = os.path.join(*partes)
    if not os.path.isfile(fp):
        return None
    with open(fp, 'rb') as f:
        return f.read()


# 1. cópias byte a byte do Orsay
for rel in ('js/app.js', 'css/style.css'):
    original, copia = ler(ORSAY, *rel.split('/')), ler(APP, *rel.split('/'))
    check('cópia idêntica de %s' % rel, original is not None and original == copia,
          'desktop/app/%s difere de orsay/TVComum/%s' % (rel, rel))

# 2. vendor hls igual ao do Tizen
for nome in ('hls.min.js', 'hls.LICENSE'):
    original, copia = ler(TIZEN_VENDOR, nome), ler(APP, 'js', 'vendor', nome)
    check('vendor %s idêntico ao do Tizen' % nome, original is not None and original == copia,
          'desktop/app/js/vendor/%s ausente ou diferente' % nome)

check('vendor mpegts.js com a licença ao lado',
      bool(ler(APP, 'js', 'vendor', 'mpegts.js')) and bool(ler(APP, 'js', 'vendor', 'mpegts.LICENSE')))

# 3. index.html enxuto
html = (ler(APP, 'index.html') or b'').decode('utf-8')
check('index.html existe', bool(html))
for proibido in ('MANAGER_WIDGET', 'pluginPlayer', 'pluginNNavi', 'SAMSUNG-INFOLINK'):
    check('index.html sem %s' % proibido, proibido not in html, proibido)
ordem = ['js/vendor/hls.min.js', 'js/vendor/mpegts.js', 'js/config.js',
         'js/registro.js', 'js/ts.js', 'js/desktop.js', 'js/app.js']
achados = re.findall(r'<script[^>]*src="([^"]+)"', html)
check('scripts na ordem esperada', achados == ordem, achados)
check('index.html tem #anchor e #stage', 'id="anchor"' in html and 'id="stage"' in html)
check('index.html tem menos de 28 linhas', 0 < len(html.splitlines()) < 28, len(html.splitlines()))

# 4. config.js lê a injeção do Rust
cfg = (ler(APP, 'js', 'config.js') or b'').decode('utf-8')
check('config.js lê window.__TVCOMUM_PONTE__', '__TVCOMUM_PONTE__' in cfg and 'TVCOMUM_CONFIG' in cfg)
check('config.js cai em string vazia quando não há injeção',
      re.search(r"typeof\s+window\.__TVCOMUM_PONTE__\s*===\s*'string'", cfg) is not None)

# 5. desktop.js (mapa de teclas do desktop: só tela cheia)
djs = (ler(APP, 'js', 'desktop.js') or b'').decode('utf-8')
check('desktop.js alterna tela cheia em F (70) e F11 (122)',
      'requestFullscreen' in djs and 'webkitRequestFullscreen' in djs and '70' in djs and '122' in djs)
check('desktop.js tem menos de 110 linhas', 0 < len(djs.splitlines()) < 110, len(djs.splitlines()))
check('desktop.js é ES5 (sem let/const/arrow)', not re.search(r'\b(let|const)\b|=>', djs))

finish([])
