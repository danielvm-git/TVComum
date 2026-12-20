#!/bin/sh
# Gera os pacotes em dist/, sempre com o número da versão no nome:
#   TVComum-<versão>.wgt         TVs com Tizen, para o Apps2Samsung (versão de tizen/config.xml)
#   TVComum-Orsay-<versão>.zip   TVs de 2012-2014, para pendrive (versão de orsay/TVComum/config.xml)
set -e
cd "$(dirname "$0")"
# a TV recusa o pacote se o id do pacote não tiver exatamente 10 letras ou números
PKG=$(sed -n 's/.*package="\([^"]*\)".*/\1/p' tizen/config.xml)
echo "$PKG" | grep -Eq '^[0-9A-Za-z]{10}$' || { echo "id do pacote inválido: '$PKG' (precisa de 10 letras ou números)"; exit 1; }
VT=$(sed -n 's/.*<widget [^>]*version="\([^"]*\)".*/\1/p' tizen/config.xml)
VO=$(sed -n 's/.*<ver>\([^<]*\)<\/ver>.*/\1/p' orsay/TVComum/config.xml)
[ -n "$VT" ] && [ -n "$VO" ] || { echo "não achei a versão nos config.xml"; exit 1; }
mkdir -p dist
rm -f dist/TVComum-*.wgt dist/TVComum-Orsay-*.zip dist/TVComum.wgt dist/TVComum-Orsay.zip
(cd tizen && zip -q -X -r "../dist/TVComum-$VT.wgt" config.xml index.html icon.png css js)
(cd orsay && zip -q -X -r "../dist/TVComum-Orsay-$VO.zip" TVComum ponte.py preparar-pendrive.sh)
ls -l dist
