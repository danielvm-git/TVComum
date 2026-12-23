# e02s01 — TV ao vivo no desktop

Formato compacto. Fatia S2 de `specs/product/SCOPE_LATEST.yaml`. Risco P1.

## Contexto

O front-end só manda pela Ponte endereços https, HLS ou com user-agent/referer. Um canal http:// comum vai direto do WebView, sujeito às regras de conteúdo misto do sistema e sem a política de redirecionamento da Ponte.

## Valor

Todo vídeo passa pela Ponte; zapear, favoritar e recentes comprovados.

## Requisitos

MODIFIED: **Antes:** mídia http:// sem HLS/ua/ref era pedida direto pelo WebView. **Depois:** todo `src` http(s) externo de mídia passa pela Ponte (overlay `desktop.js`, sem editar `app.js`).

### 17. Acceptance criteria

- Dado canal http:// comum, quando abro o canal, então o vídeo toca e o pedido sai da Ponte.
- Dado um canal tocando, quando aperto PageUp/PageDown, então o canal troca e toca.
- Dado um canal aberto, quando favorito e volto, então ele aparece em Favoritos e em Recentes.

## Fora do escopo

Mudanças em `tizen/` e `orsay/`, assinatura de código, closed caption.
