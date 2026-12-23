---
bug_id: BUG-006
status: open
severity: medium
scope: ci
title: Job do macOS é cancelado sem receber um runner
---

## Sintoma
`package (macos-latest)` fica na fila cerca de 15 minutos e é cancelado, sem rodar nenhum passo.

## Causa
Anotação do GitHub: "The job was not acquired by Runner of type hosted even after multiple attempts" e
aviso de falta de capacidade nos runners macOS arm64. Não há erro no código.

## Tentativa
1. `macos-latest` → ficou na fila ~15 min e foi cancelado (run 51248606029 e anteriores).
2. `macos-15` (commit 4fb452f) → **refutada**: o run 51330170310 (SHA 4fb452f) cancelou o job
   `package (macos-15)` em 15 min com a mesma anotação `The job was not acquired by Runner of type
   hosted even after multiple attempts`.

## Situação atual
O job do macOS saiu da matriz: virou `package-macos` com `if: vars.MACOS_CI == '1'`
(desligado por padrão). Para tentar de novo:
`gh variable set MACOS_CI --body 1`. Enquanto isso o run diário fica verde com Windows + testes.
**O `.dmg`/`.app` ainda não foi produzido pelo CI** — quem precisar do instalador macOS hoje usa
`pnpm --dir desktop build` local (foi assim que o `TVComum.app` foi gerado em 2026-12-22).

## Verificação (para fechar)
`package (macos-15)` verde (ou rótulo que seja atribuído) e o artefato `tvcomum-macOS` publicado.

## Evidência (2026-12-23)
Run 51361761529 (PR #4) verde em ~5 min com `package-macos` em `skipping`; `package` (Windows)
gera `.msi`/`.exe` e roda o smoke do WebView2.
