#!/bin/sh
# Gera dist/TVComum.wgt para instalar com o Apps2Samsung ou o Tizen Studio.
set -e
cd "$(dirname "$0")"
mkdir -p dist
rm -f dist/TVComum.wgt
(cd tizen && zip -q -X -r ../dist/TVComum.wgt config.xml index.html icon.png css js)
ls -l dist
