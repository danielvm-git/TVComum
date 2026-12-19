#!/bin/sh
# Gera dist/TVComum.wgt (Tizen, para o Apps2Samsung) e dist/TVComum-Orsay.zip (TVs 2012-2014, para pendrive).
set -e
cd "$(dirname "$0")"
mkdir -p dist
rm -f dist/TVComum.wgt dist/TVComum-Orsay.zip
(cd tizen && zip -q -X -r ../dist/TVComum.wgt config.xml index.html icon.png css js)
(cd orsay && zip -q -X -r ../dist/TVComum-Orsay.zip TVComum ponte.py preparar-pendrive.sh)
ls -l dist
