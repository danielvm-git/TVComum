#!/bin/sh
# Roda todos os testes. Precisa de Python 3, Playwright e um Chrome (CHROME=/caminho/do/chrome).
# Os arquivos de exemplo (vídeo, rádio, logos) são gerados por make_assets.py na primeira vez.
cd "$(dirname "$0")"
[ -f video.mp4 ] || python3 make_assets.py
falhas=0
for t in "test_ponte.py" "test_tvcomum.py" "test_cc.py" "test_filters.py tizen" "test_filters.py orsay" \
         "test_orsay.py" "test_robustez.py tizen" "test_robustez.py orsay"; do
  echo "=== $t"
  python3 $t || falhas=$((falhas + 1))
done
echo "testes com falha: $falhas"
[ "$falhas" -eq 0 ]
