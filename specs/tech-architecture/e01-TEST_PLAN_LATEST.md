# Test Plan — e01 (casca desktop, S1)

`plan-tests`, 2026-12-22. Herda o threat model `specs/security/epics/e01/THREAT_MODEL.md` e as
tarefas de `specs/epics/e01-casca-desktop/`. IDs: `SC-e01sNN-Px-NN` (P0 = crítico, P1 = alto,
P2 = médio). O `develop-tdd` implementa P0 antes de P1; P2 é opcional por orçamento.

## Estratégia por nível

| Nível | Ferramenta | Onde | O que cobre |
|---|---|---|---|
| Unitário Rust | `cargo test` | `desktop/src-tauri/src/seam/*.rs` (`#[cfg(test)]`) | regras puras: `ip_publico`, `origem_do_app`, sangramento de cabeçalho, montagem de URL |
| Integração Rust | `cargo test --test seam` | `desktop/src-tauri/tests/seam.rs` | contrato HTTP `/p` e `/`, com stubs em 127.0.0.2 (internet falsa) e 127.0.0.3 / ::1 (rede local falsa) |
| Estático Python | `python3 tests/test_desktop_copy.py` | `tests/` | igualdade byte a byte das cópias, `index.html` sem Samsung, ordem de scripts, `config.js`, vendor hls |
| E2E Playwright | `CHROME=… python3 tests/test_desktop.py` | `tests/` | Home pelas listas via seam Rust, teclado, diagnóstico, tela cheia, nenhum host externo |
| Regressão | `CHROME=… sh tests/rodar-todos.sh` | `tests/` | as 8 suítes existentes (tizen, orsay, ponte, cc, filtros, robustez) |

## Fixtures

- Stub "internet" (Python): `ThreadingHTTPServer` em `127.0.0.2:0` (fallback `127.0.0.1:0` se a
  plataforma não aceitar 127.0.0.2) — reaproveita o gerador de listas falsas de `tests/test_tvcomum.py`.
- Stub "rede local": `127.0.0.3` (ou `::1` em macOS sem alias), devolve `SEGREDO-DO-ROTEADOR`.
- Ganchos do seam (só teste): `TVCOMUM_PONTE_TEST_PUBLIC`, `TVCOMUM_PONTE_TEST_MAP`.
- Binário headless `tvcomum-ponte` (porta efêmera, imprime a base).
- Chrome via `CHROME=`; Playwright Python instalado em `.venv` (`--system-site-packages`).

## Cenários P0 (implementar primeiro)

| ID | Cenário | Verificação | Origem |
|---|---|---|---|
| SC-e01s02-P0-01 | IP da rede local é recusado sem abrir conexão | `tests/seam.rs` `publico_lan_recusado` | T-01 |
| SC-e01s02-P0-02 | Redirecionamento para IP local é recusado | `publico_redirecionamento_lan_recusado` | T-03 |
| SC-e01s02-P0-03 | Teto de 5 redirecionamentos | `publico_teto_de_saltos` | T-03 |
| SC-e01s02-P0-04 | Esquema/host inválidos (`ftp:`, `file:`, `u` ausente) → 403 | `publico_esquema_recusado` | T-03 |
| SC-e01s02-P0-05 | Origem do app recebe ACAO + `Vary: Origin`; origem estranha → 403 sem ACAO; nunca `*` | `cors_*` | T-04 |
| SC-e01s02-P0-06 | `Host` fora de 127.0.0.1/localhost/[::1] → 403 | `cors_host_estranho_recusado` | T-05 |
| SC-e01s02-P0-07 | 502 sem host, IP, DNS, TLS nem mensagem de sistema | `erro_502_generico` | T-06 |
| SC-e01s02-P0-08 | `ua`/`ref` com CR/LF/NUL não chegam ao upstream | `fetch_cabecalho_com_quebra_recusado` | T-07 |
| SC-e01s02-P0-09 | Limite de 24 conexões → 25ª recebe 503 vazio | `limite_conexoes` | T-08 |
| SC-e01s02-P0-10 | Nenhum `Access-Control-Allow-Origin: *` no crate | grep em `desktop/src-tauri/src/` | T-04 |
| SC-e01s01-P0-11 | Capability do Tauri só com `core:default` | revisão de `capabilities/default.json` | T-13 |
| SC-e01s03-P0-12 | Cópia idêntica de `app.js`/`style.css`; `index.html` sem tag Samsung | `test_desktop_copy.py` | T-11, T-12 |
| SC-e01s04-P0-13 | Nenhum pedido do navegador sai para host externo | `test_desktop.py` | T-04 |
| SC-e01s04-P0-14 | Suíte existente verde (regressão) | `sh tests/rodar-todos.sh` → 0 falhas | gate Always Green |

## Cenários P1

| ID | Cenário | Verificação |
|---|---|---|
| SC-e01s01-P1-01 | Projeto instala e CLI Tauri responde 2.x | `pnpm --dir desktop exec tauri --version` |
| SC-e01s01-P1-02 | Janela criada em Rust (título, 1280x720, `WebviewUrl::App`) | `grep` + `cargo check` |
| SC-e01s02-P1-03 | Cabeçalhos pedidos (`ua`, `ref`) chegam ao upstream; `UA_PADRAO` quando ausentes | `fetch_*` |
| SC-e01s02-P1-04 | `Range` repassado em mídia; não em playlist | `range_*` |
| SC-e01s02-P1-05 | Redirecionamento 303 vira GET sem `Range` | `publico_303_vira_get` |
| SC-e01s02-P1-06 | `HEAD /p` devolve cabeçalhos sem corpo | `servidor_head` |
| SC-e01s02-P1-07 | Resposta sem `Content-Length` → `Connection: close` | `servidor_sem_tamanho` |
| SC-e01s02-P1-08 | `hls=1` aceito sem alterar corpo | `servidor_hls_passa_intacto` |
| SC-e01s02-P1-09 | Cliente fecha no meio → sem log de erro; próximo pedido 200 | `servidor_cliente_fecha` |
| SC-e01s02-P1-10 | `/` → 200 "Ponte do desktop no ar."; 404 "caminho não permitido" | `servidor_*` |
| SC-e01s02-P1-11 | `window.__TVCOMUM_PONTE__` injetado na janela | `grep` em `main.rs`/`lib.rs` + `cargo check` |
| SC-e01s03-P1-12 | `config.js` lê `__TVCOMUM_PONTE__` e cai em `''` | `test_desktop_copy.py` + `test_desktop.py` |
| SC-e01s03-P1-13 | F/F11 alternam tela cheia (com prefixo webkit e saída quando ativa) | `test_desktop.py` |
| SC-e01s03-P1-14 | Setas/Enter/Esc/P preservados; `desktop.js` não consome | `test_desktop.py` |
| SC-e01s04-P1-15 | Home: fileiras "Em português", "Notícias", "Notícias EUA" + logos | `test_desktop.py` |
| SC-e01s04-P1-16 | Enter abre lista; Escape volta; `` ` `` abre `#diag` com a ponte | `test_desktop.py` |
| SC-e01s04-P1-17 | Sem `pageerror`/console de erro | `test_desktop.py` |

## Cenários P2

| ID | Cenário | Verificação |
|---|---|---|
| SC-e01s01-P2-01 | Ícones gerados de `logo.svg` existem | `test -f` dos 5 ícones |
| SC-e01s03-P2-02 | Vendor `hls.min.js` idêntico ao do Tizen + `hls.LICENSE` | `test_desktop_copy.py` |
| SC-e01s04-P2-03 | Mensagens de erro acionáveis (sem `CHROME`, sem Playwright) | saída do teste |
| SC-e01s04-P2-04 | README/AGENTS documentam os comandos do desktop | `grep` |

## Cobertura de risco (do threat model)

- P0: T-01..T-08, T-11..T-13 → todos com cenário acima.
- P1/P2: T-09 (TLS) e T-10 (script de inicialização) são garantidos por construção e revisão de
  código (não têm cenário executável nesta fatia); T-14 (build não assinado) é decisão de escopo.

## Ordem de implementação (para `develop-tdd`)

1. e01s01: `SC-e01s01-P1-01`, `-P1-02`, `-P0-11`, `-P2-01`.
2. e01s02: `SC-e01s02-P0-01..10`, depois `P1-03..11`.
3. e01s03: `SC-e01s03-P0-12`, `P1-12..14`, `P2-02`.
4. e01s04: `SC-e01s04-P0-13`, `P0-14`, `P1-15..17`, `P2-03..04`.
