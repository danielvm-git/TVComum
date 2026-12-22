# Impact Analysis — epic e01 (fatia S1 do desktop)

Skill `assess-impact`, 2026-12-22. Alvo: o conjunto de mudanças da capsule
`specs/epics/e01-casca-desktop/` (e01s01–e01s04).

## Target

1. **Novo**: `desktop/` (Tauri v2 + front-end copiado + seam Rust) — não existe hoje.
2. **Cópia** (leitura, sem edição): `orsay/TVComum/js/app.js` (1822 linhas),
   `orsay/TVComum/css/style.css` (210 linhas), `orsay/TVComum/index.html` (24 linhas),
   `tizen/js/vendor/hls.min.js` + `hls.LICENSE`.
3. **Editados**: `README.md`, `AGENTS.md`, `.gitignore`, e novos `tests/test_desktop.py`,
   `tests/test_desktop_copy.py`. Já aplicados nesta sessão: `tests/test_ponte.py` (portabilidade
   macOS), `pyproject.toml`, `requirements.txt`, `.github/workflows/test-build-release.yml`,
   `scripts/`, `docs/templates/`.

## Dependents (7 arquivos fora de `desktop/`)

- `tests/test_orsay.py` — carrega `orsay/TVComum` via rota estática (não muda com a cópia).
- `tests/test_filters.py orsay` — idem.
- `tests/test_robustez.py orsay` — idem.
- `tests/test_ponte.py` — testa `orsay/ponte.py`; é a **referência de contrato** do seam Rust.
  Editado nesta sessão para funcionar em macOS (ver § Test Coverage).
- `empacotar.sh` — empacota `tizen/` e `orsay/`; não deve ser afetado (nenhuma linha desses
  diretórios é tocada).
- `tests/rodar-todos.sh` — roda as 8 suítes existentes; não muda nesta fatia.
- `.github/workflows/test-build-release.yml` — chama `tests/rodar-todos.sh`.

Fan-out de `window.TVComum` (`parseM3U`, `streamUrl`, `Fail`, `Settings`, `isLocalUrl`,
`viaPonte`): usado por `tests/test_tvcomum.py`, `tests/test_orsay.py`, `tests/test_robustez.py`.
A cópia do desktop mantém o mesmo objeto (byte a byte), então o contrato não muda.

## Affected Stories

- **e01s01** — cria `desktop/package.json`, `desktop/src-tauri/`, `desktop/app/index.html`
  (placeholder). Nenhum dependente existente.
- **e01s02** — cria `desktop/src-tauri/src/seam/` e o binário `tvcomum-ponte`. Consome o
  contrato de `orsay/ponte.py` (leitura). Novo consumidor: `tests/test_desktop.py`.
- **e01s03** — copia `orsay/TVComum/{js/app.js,css/style.css}` e `tizen/js/vendor/hls.*`.
  Se a cópia divergir do original, `tests/test_desktop_copy.py` acusa; os testes do Orsay
  continuam apontando para `orsay/`, não para `desktop/`.
- **e01s04** — cria `tests/test_desktop.py`, edita `README.md` e `AGENTS.md`.
- Fora da capsule: **S2** (player) vai consumir `desktop/app/js/app.js`; **S4** (endurecimento)
  vai consumir `seam/`; **S5** (CI/build) vai consumir `desktop/package.json` e o workflow.

## Test Coverage

- `tests/test_ponte.py` — cobre o contrato `/p` de `orsay/ponte.py` (17 testes): IP local
  recusado, redirecionamento, CORS, 502 genérico, HLS reescrito, Range, limite de conexões.
  **Gap**: não cobre `desktop/src-tauri/src/seam/` (história e01s02 cria `tests/seam.rs`).
- `tests/test_orsay.py` — 10 verificações da UI Orsay; serve de molde ao smoke do desktop.
  **Gap**: não exercita `desktop/app/`.
- `tests/test_desktop_copy.py` (novo, e01s03) — guarda de deriva das cópias + ordem de scripts.
- `tests/test_desktop.py` (novo, e01s04) — Home via seam Rust, teclado, diagnóstico.
- `cargo test --manifest-path desktop/src-tauri/Cargo.toml` (novo, e01s02) — `tests/seam.rs`.
- **Gap conhecido nesta sessão**: `test_ponte.py` falhava em macOS porque `127.0.0.2/3` não
  são atribuíveis sem alias (`OSError 49`). Corrigido com sonda `_pode_escutar()` e fallback
  `NET=127.0.0.1` (liberado por `PONTE_TEST_PUBLIC`) + `LAN=::1` (nunca público). Smoke:
  `sh tests/rodar-todos.sh` → `testes com falha: 0`.

## Risk: Low

Nenhum arquivo de `tizen/` ou `orsay/` é editado; a superfície de regressão é o `tests/rodar-todos.sh`
(verde, 8/8 suítes) e o empacotamento (`sh empacotar.sh`, que só lê `tizen/` e `orsay/`).
O risco sobe para **Medium** nas histórias que criam código novo de rede (e01s02 — coberto pelo
threat model em `specs/security/epics/e01/THREAT_MODEL.md`).
