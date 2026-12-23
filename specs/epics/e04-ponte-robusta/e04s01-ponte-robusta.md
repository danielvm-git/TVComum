# e04s01 — Endurecimento da Ponte e regra de fora do ar

Formato compacto. Fatia S4 de `specs/product/SCOPE_LATEST.yaml`. Risco P0.

## Contexto

As invariantes do ponte.py (IP público, IP fixado, CORS, 24 conexões, reescrita HLS) já entraram na S1. Falta o risco T-08: um cliente que para de ler segura a vaga. Falta comprovar a regra de fora do ar no desktop.

## Valor

Cliente parado libera a vaga; canal com falha repetida some da lista.

## Requisitos

MODIFIED: **Antes:** a vaga do semáforo durava enquanto a conexão existisse. **Depois:** sem leitura do cliente por 60 s, a Ponte encerra o envio e libera a vaga.

### 17. Acceptance criteria

- Dado 24 clientes que não leem, quando passa o prazo, então um novo pedido é atendido.
- Dado um canal cuja fonte falha duas vezes, quando volto à lista, então ele fica escondido.

## Fora do escopo

Mudanças em `tizen/` e `orsay/`, assinatura de código, closed caption.
