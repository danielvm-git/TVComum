# e05s01 — Build do Windows e matriz de CI

Formato compacto. Fatia S5 de `specs/product/SCOPE_LATEST.yaml`. Risco P1.

## Contexto

O WebView2 (Chromium) pode bloquear pedidos de http://tauri.localhost para 127.0.0.1 (risco T-15), o que deixaria o app sem listas no Windows.

## Valor

CI gera .dmg e .msi e confere a janela real no Windows.

## Requisitos

ADDED: job de CI que empacota em macOS e Windows e publica os instaladores; no Windows, o app empacotado é aberto e precisa mostrar canais.

### 17. Acceptance criteria

- Dado um push no PR, quando o CI roda, então há artefatos .dmg e .msi.
- Dado o app no Windows, quando ele abre, então a Home mostra canais vindos da Ponte.

## Fora do escopo

Mudanças em `tizen/` e `orsay/`, assinatura de código, closed caption.
