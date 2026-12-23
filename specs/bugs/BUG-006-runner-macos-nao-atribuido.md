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

## Tentativas
1. `macos-15` no lugar de `macos-latest`: cancelado do mesmo jeito (run 51330170310).
2. Runner `macos-15-intel`, que usa outra fila, compilando para `aarch64-apple-darwin`.

## Verificação
`package (macos-15-intel)` verde e o artefato `tvcomum-macOS` publicado.
