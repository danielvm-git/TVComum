# e03s01 — Rádio, busca e filtros no desktop

Formato compacto. Fatia S3 de `specs/product/SCOPE_LATEST.yaml`. Risco P1.

## Contexto

As telas vêm da cópia Orsay, mas nada comprova no desktop que rádio, busca e filtros funcionam através da Ponte. Estações costumam ser http://.

## Valor

Rádio toca pela Ponte; busca e filtros combinados funcionam.

## Requisitos

ADDED: rádio http:// toca pela Ponte; busca e filtros combinados têm teste no alvo desktop.

### 17. Acceptance criteria

- Dado uma rádio http://, quando abro a rádio, então o áudio toca pela Ponte.
- Dado a tela de busca, quando digito um nome, então aparecem resultados.
- Dado uma lista completa, quando escolho um filtro, então a contagem de itens diminui.

## Fora do escopo

Mudanças em `tizen/` e `orsay/`, assinatura de código, closed caption.
