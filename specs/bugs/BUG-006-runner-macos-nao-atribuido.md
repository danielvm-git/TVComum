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
Trocar o rótulo para `macos-15`. Hipótese não comprovada de que essa fila esteja menos cheia.

## Verificação
`package (macos-15)` verde e o artefato `tvcomum-macOS` publicado.
