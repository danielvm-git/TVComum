---
bug_id: BUG-005
status: fixed
severity: high
scope: desktop
title: Smoke do WebView2 falha no CI do Windows
---

## Sintoma
`package (windows-latest)` vermelho no passo "Smoke na janela real do WebView2" (commits 1894229 a 5268ec1).

## Causa raiz
Defeito no próprio smoke, não no app (os instaladores eram gerados):
1. o wry passa os argumentos do WebView2 por código, então `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` e a política do registro não abriam a porta de depuração;
2. o smoke conectava antes de a janela existir como alvo.

## Correção
Binário só de smoke com a feature `smoke-cdp` e conexão depois de `/json/list` mostrar a janela.

## Verificação
`package (windows-latest)` verde em b11c523 (duas execuções).
