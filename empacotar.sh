#!/bin/sh
# Gera dist/TVComum.wgt (Tizen, para o Apps2Samsung) e dist/TVComum-Orsay.zip (TVs 2012-2014, para pendrive).
set -e
cd "$(dirname "$0")"
mkdir -p dist
# a TV recusa o pacote se o id do pacote não tiver exatamente 10 letras ou números
PKG=$(sed -n 's/.*package="\([^"]*\)".*/\1/p' tizen/config.xml)
echo "$PKG" | grep -Eq '^[0-9A-Za-z]{10}$' || { echo "id do pacote inválido: '$PKG' (precisa de 10 letras ou números)"; exit 1; }
rm -f dist/TVComum.wgt dist/TVComum-Orsay.zip
(cd tizen && zip -q -X -r ../dist/TVComum.wgt config.xml index.html icon.png css js)
(cd orsay && zip -q -X -r ../dist/TVComum-Orsay.zip TVComum ponte.py preparar-pendrive.sh)
ls -l dist
