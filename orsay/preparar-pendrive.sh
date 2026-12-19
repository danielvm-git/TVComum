#!/bin/sh
# Copia o TVComum (e, se encontrar, o AcervoTV) para um pendrive no formato que TVs Samsung
# com Orsay (2012-2014) reconhecem: uma pasta com o nome de cada app na raiz do pendrive.
# Os dois apps convivem no mesmo pendrive; esta cópia não mexe em outras pastas.
#
# Uso:  sh preparar-pendrive.sh /run/media/SEU_USUARIO/PENDRIVE [http://IP_DA_PONTE:8090] [pasta/do/AcervoTV]
set -e
DEST="$1"
PONTE="$2"
ACERVO="$3"
AQUI="$(cd "$(dirname "$0")" && pwd)"
if [ -z "$DEST" ] || [ ! -d "$DEST" ]; then
  echo "Diga onde o pendrive está montado, ex.: sh $0 /run/media/$USER/PENDRIVE"
  exit 1
fi
rm -rf "$DEST/TVComum"
cp -r "$AQUI/TVComum" "$DEST/TVComum"
if [ -n "$PONTE" ]; then
  sed -i "s#ponte: ''#ponte: '$PONTE'#" "$DEST/TVComum/js/config.js"
fi
echo "TVComum copiado para $DEST/TVComum"
if [ -n "$ACERVO" ] && [ -d "$ACERVO" ]; then
  rm -rf "$DEST/AcervoTV" "$DEST/Acervo"   # "Acervo" era o nome das primeiras versões
  cp -r "$ACERVO" "$DEST/AcervoTV"
  if [ -n "$PONTE" ]; then sed -i "s#ponte: ''#ponte: '$PONTE'#" "$DEST/AcervoTV/js/config.js"; fi
  echo "AcervoTV copiado para $DEST/AcervoTV"
fi
[ -n "$PONTE" ] && echo "Ponte configurada: $PONTE"
sync
echo "Agora: desligue a TV, espete o pendrive, ligue a TV e procure os apps em Smart Hub > Mais apps."
