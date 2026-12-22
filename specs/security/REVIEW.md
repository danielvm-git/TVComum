# Security Review — fatia S1 (epic e01)

`security-review` (verify-work passo 5), 2026-12-22, branch `feat/desktop`, diff contra
`main` (commits `ea7ed76`, `ce7e26a`, `4d6d75c`, `2275a5f` + os de ambiente/specs).

Alvo da varredura: `desktop/src-tauri/src/seam/*` (fronteira de rede), `desktop/app/*`
(front-end copiado + overlay), `tests/test_desktop*.py`, `scripts/`, `.github/workflows/`.

## 1. Resolução de escopo

Linguagens: Rust (seam, Tauri), ES5 JS (front-end copiado), Python (testes), YAML (CI).
Entrada não confiável: parâmetros `u`, `ua`, `ref` de `/p`; `Origin`, `Host`, `Range` de qualquer
pedido; conteúdo de listas `.m3u` remotas (só consumido no browser, não no Rust).

## 2. Padrões existentes no repositório

`orsay/ponte.py` é a referência: allowlist de origem, `Host` local, IP público por salto, teto de
redirecionamentos, erros genéricos, limite de conexões. O seam Rust replica o desenho; teste
diferencial em `desktop/src-tauri/tests/seam.rs` (20 casos) e `tests/test_ponte.py` (17, ponte
Python).

## 3. Achados

| ID | Severidade | Categoria / CWE | Arquivo:linha | Cenário | Correção |
|---|---|---|---|---|---|
| SEC-001 | **Média** (corrigido) | Gancho de teste honrado em release / CWE-489 (debug code) | `desktop/src-tauri/src/seam/mod.rs` `testes_publicos()`, `seam/fetch.rs` `mapear_teste()` | num build release, `TVCOMUM_PONTE_TEST_PUBLIC=192.168.0.1` faria a ponte tratar um IP da rede local como público e `TVCOMUM_PONTE_TEST_MAP` desviaria qualquer host — SSRF/redirect para a rede de casa se a variável estivesse no ambiente do usuário | ganchos agora retornam vazio quando `!cfg!(debug_assertions)`; o job `desktop` do CI compila o binário release e confere 403 |
| SEC-012 | **Média** (corrigido na revisão dupla-cega) | Proxy do ambiente anula a fixação de IP / CWE-441 | `seam/fetch.rs` `cliente_fixado` | com `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY` no ambiente, o `reqwest` mandava o pedido ao proxy e quem resolvia o DNS era o proxy — SSRF/DNS rebinding de volta | `.no_proxy()` no builder + regressão em `desktop/src-tauri/tests/proxy.rs` |
| SEC-002 | Baixa (aceito) | Exposição de dado sensível em log / CWE-532 | `seam/mod.rs` `linha_json()` | a URL logada é truncada em 120 caracteres, mas o início pode conter token de query de stream | aceito: log só em stderr local, sem envio; recomendação para S4: logar só esquema+host+path |
| SEC-003 | Baixa (aceito, decisão ADR-0001) | Ausência de autenticação no loopback / CWE-306 | `seam/servidor.rs` | qualquer processo local pode chamar `/p` | mitigado por `Host` local + allowlist de `Origin` (pedido de página web é recusado com 403) e por só buscar IP público; token exigiria segredo no front-end copiado |
| SEC-004 | Info (verificado) | Injeção de cabeçalho / CWE-113 | `seam/fetch.rs` `cabecalho_seguro()` | `ua`/`ref` com CR, LF ou NUL quebrariam a requisição upstream | coberto por teste `fetch_cabecalho_com_quebra_recusado` |
| SEC-005 | Info (verificado) | SSRF / CWE-918 | `seam/fetch.rs` `alvo_publico()` | `u` apontando para 192.168/10/127/169.254.169.254/100.64/::1/ULA/link-local | `ip_publico` recusa todas as faixas; `publico_lan_recusado` + `publico_redirecionamento_lan_recusado` verdes |
| SEC-006 | Info (verificado) | DNS rebinding / CWE-350 | `seam/fetch.rs` | nome resolve público e depois privado | resolve uma vez, confere **todos** os endereços, fixa o IP com `ClientBuilder::resolve`, mantendo o nome para SNI/certificado |
| SEC-007 | Info (verificado) | CORS permissivo / CWE-942 | `seam/cors.rs` | página de outro site lendo respostas da ponte | `Access-Control-Allow-Origin` só ecoa as 3 origens do app, com `Vary: Origin`; origem estranha → 403; `grep` garante ausência de `*` |
| SEC-008 | Info (verificado) | Exaustão de recursos / CWE-400 | `seam/servidor.rs` | 25º pedido simultâneo | semáforo de 24 → 503 vazio (`limite_conexoes`) |
| SEC-009 | Info (aceito) | Capability do Tauri | `desktop/src-tauri/capabilities/default.json` | WebView com fs/shell/http | só `core:default` |
| SEC-010 | Info (aceito) | Script remoto no front-end / CWE-829 | `desktop/app/index.html` | supply chain | nenhum script remoto; `hls.min.js` vendorizado do Tizen com licença; guarda de igualdade byte a byte em `tests/test_desktop_copy.py` |
| SEC-011 | Info (aceito) | Build não assinado | pacote desktop | distribuição | decisão de escopo v1 (`SCOPE_LATEST.yaml`), documentada no README |

Nenhum achado **ALTO** com confiança ≥ 8. Nenhum segredo, chave ou certificado no diff.

## 4. Filtro de falso-positivo

- `seam/fetch.rs` monta a URL com `Url::parse` e junta redirecionamento com `url.join` — o
  parser do `url` normaliza IPv4 em notação alternativa (`http://0x7f000001/` vira `127.0.0.1`),
  então não há contorno por notação numérica; conferido em `alvo_publico` a cada salto.
- `Host` é conferido antes de qualquer busca; `pedir` no teste usa `Host` do cliente, o que
  exercita o caminho de recusa.
- Erros 403/404/502/503 são literais estáticos: não há eco de entrada (XSS por corpo de erro
  não se aplica; `Content-Type` é `text/plain`).

## 5. Veredito

**PASS** — 0 achados altos; 1 médio corrigido nesta revisão (SEC-001), 2 baixos aceitos com
justificativa (SEC-002, SEC-003). Evidência dos testes: `cargo test` 35 verdes (9 unitários + 25 de integração + 1 de proxy),
`tests/test_ponte.py` 17 verdes, `tests/test_desktop.py` 10 verdes.
