# Revisão independente B — rodada 2 — epic e01, fatia S1 (alvo desktop)

Revisor B (dupla-cega, rodada 2). Branch `feat/desktop`, `HEAD` `4c4ccbf`
("fix(desktop): responde à revisão dupla-cega (M-01 + should-fix)"), diff `main..HEAD`.
Revisão somente-leitura: nenhum arquivo do repositório foi alterado além deste relatório.
Sondas rodadas em `/tmp`.

## 1. Veredito

**PASS** — nota **94/100**.

**Zero must-fix.** O MF-1 da rodada 1 (proxy de ambiente anulando a fixação de IP) está
corrigido por código e por teste/sonda; os should-fix SF-1, SF-5, SF-6, SF-7 e SF-8 estão
corrigidos. Resta **1 should-fix residual** (SF-4: a remoção de `TIMEOUT_CLIENTE` eliminou a
constante morta, mas a nova afirmação de que o timeout de 30 s libera cliente lento é
desmentida por sonda, e três documentos ainda citam 60 s) e alguns **consider** (paridade de
dois prefixos IPv6 não listados em SF-2, smoke ainda dependente da flag LNA, contadores
desatualizados, CI desktop novo não executado em Ubuntu nesta revisão). Nenhum deles anula
os invariantes centrais da S1 nem os ACs funcionais; por isso o veredito é PASS, no piso da
faixa (94).

## 2. Findings

### Must-fix

Nenhum.

### Should-fix

#### R2-SF-1 — should-fix (residual de SF-4) — cliente lento continua segurando vaga além dos 30 s, e a nova documentação afirma o contrário

- **Onde:** `desktop/src-tauri/src/seam/mod.rs:23-24` (comentário "limita também o cliente
  lento"), `desktop/src-tauri/src/seam/servidor.rs:161-169` (`corpo_de` prende o
  `OwnedSemaphorePermit` ao `Body`), `specs/epics/e01-casca-desktop/e01s02-ponte-rust.md:126`
  ("é o que libera a vaga de cliente lento"), `:87` (ainda lista
  `TIMEOUT_CLIENTE = 60s`) e `specs/security/epics/e01/THREAT_MODEL.md:30` (T-08 ainda diz
  "timeouts 30 s/60 s").
- **Cenário concreto (sonda `/tmp/probe_r2_slow.py`, binário debug, stub em `127.0.0.1`
  servindo corpo infinito):** 24 clientes TCP crus pedem `/p?u=…/stream`, leem só o
  cabeçalho e param de ler (backpressure). O 25º pedido recebe **503**. Depois de **33 s**
  (mais que o `TIMEOUT_UPSTREAM` de 30 s), o 25º **continua recebendo 503**; só depois de
  fechar os 24 sockets o pedido seguinte recebe **200**. Motivo: o timeout total do reqwest
  é um `TotalTimeoutBody` que só é votado quando o `Body` é votado; com o cliente sem ler, o
  hyper/axum para de votar o stream e o `Sleep` não é observado. O teste novo
  `servidor_cliente_fecha_no_meio` (`tests/seam.rs:334-349`) cobre socket **fechado**, não
  cliente lento que mantém a conexão aberta.
- **Correção:** escolher uma das duas:
  1. implementar um limite real que não dependa do poll do corpo (ex.: watchdog por pedido
     que derrube/cancele o stream/body ao vencer o prazo, ou timeout de conexão/escrita no
     servidor) e cobrir com regressão de 24 sockets que não leem; ou
  2. registrar honestamente o risco residual em `THREAT_MODEL` T-08 e em §18 (cliente local
     lento segura até 24 vagas até fechar; adiado para S4), corrigir os comentários de
     `mod.rs:23`/`e01s02:126` e remover `TIMEOUT_CLIENTE = 60s` de §8 (`e01s02:87`) e
     "30 s/60 s" de T-08.
- **Bloqueia?** Não para a S1: é DoS local (qualquer processo local já alcança a porta),
  não quebra AC 6j nem expõe rede; a opção 2 é barata e deve entrar antes de arquivar a S1.

### Consider

#### R2-C-1 — consider (residual de SF-2) — dois prefixos IPv6 ainda passam como públicos e o Python recusa

- **Onde:** `desktop/src-tauri/src/seam/mod.rs:112-123` (`ipv6_publico`).
- **Cenário concreto:** comparando com `ipaddress.ip_address(x).is_global` (Python 3.13,
  `global_ip` do `ponte.py`):
  `64:ff9b:1::1` (NAT64 de uso local, RFC 8215) e `3fff::1` (documentação, RFC 9637) dão
  `is_global=False` no Python e `ipv6_publico=True` no Rust. As faixas pedidas em SF-2
  (`0.0.0.0/8`, `100::/64`, `2001::/23`, `2002::/16`, `2001:db8::/32`) estão corretas, e o
  Rust é mais estrito que o Python em `2001:20::/28`/`2001:30::/28` etc. (seguro). O risco
  prático dos dois restantes é baixo (documentação não roteia; NAT64 local só existe em rede
  com tradutor configurado), mas fere a afirmação "mesma regra de `global_ip`".
- **Correção:** acrescentar `seg[0]==0x0064 && seg[1]==0xff9b && seg[2]==0x0001` e
  `seg[0]==0x3fff && seg[1] <= 0x0fff` à disjunção de recusa + testes de borda.

#### R2-C-2 — consider (residual de SF-3) — smoke continua desligando LNA, agora com nota e medição

- **Onde:** `tests/test_desktop.py:132-133` e `:146`
  (`'--disable-features=LocalNetworkAccessChecks'`); `THREAT_MODEL.md` T-15; `DESIGN_PLAN`.
- **Cenário concreto:** o smoke só passa com a proteção desligada; a nota impressa e T-15
  agora registram que sem a flag o Chromium ≥ 142 bloqueia o XHR (2 de 10 falham). A rota
  `OPTIONS /p` (`servidor.rs:67-82`) responde preflight corretamente (204, `ACAO`,
  `Vary: Origin`, `Allow-Methods: GET, HEAD, OPTIONS`, `Allow-Headers: Range`,
  `Allow-Private-Network: true` quando pedido), mas não resolve a permissão LNA do Chrome. A
  limitação é inerente ao Chromium em S1 e foi medida/declarada; a S5 precisa tratar
  WebView2/Windows. Não bloqueia o PASS, mas "10/10 verde" segue sendo só no caminho com a
  flag.

#### R2-C-3 — consider — contadores e algumas referências de documentação ainda desatualizados

- **Onde:** `specs/state.yaml:60` ("24 testes Rust (4 unit + 20 integração)"),
  `specs/verifications/e01s02-verify.yaml:19` ("27 testes Rust (7 unitários + 20 de
  integração)"), `specs/security/REVIEW.md:19` ("20 casos"), `specs/verifications/AUDIT-e01-s1.md:62`
  ("20 casos"), `specs/security/epics/e01/THREAT_MODEL.md` T-01 ("`ip_publico = IpAddr::is_global`",
  nome que não existe no código; hoje é tabela manual) e `THREAT_MODEL.md:30` (T-08, já citado
  em R2-SF-1).
- **Cenário concreto:** a contagem real medida é **35** testes Rust (9 unitários + 25
  integração + 1 proxy); os artefatos acima contradizem `REVIEW.md` §5/`AUDIT` §Rodapé, que já
  foram atualizados para 35 (mas mantêm "20 casos" nas seções de cima).
- **Correção:** atualizar os números/linhas; vale incluir a verificação de que
  `e01s02-verify.yaml`, `state.yaml` e `REVIEW.md` não se contradizem.

#### R2-C-4 — consider — 404/405 continuam sem CORS e `Host` agora é obrigatório em `GET /` (fail-closed)

- **Onde:** `servidor.rs:45-53` (`texto` para 404/405), `servidor.rs:36-42` (`raiz`),
  `servidor.rs:102-108` (`cabecalhos_de_cors`).
- **Cenário concreto:** `POST /p` com `Origin: http://tauri.localhost` devolve 405 com texto
  pt-BR e `Allow: GET,HEAD,OPTIONS`, mas **sem** `Access-Control-Allow-Origin`; `GET /` sem
  `Origin` segue 200 (curl/health check confirmado); `GET /` sem `Host` (HTTP/1.0) agora 403,
  diferente de `ponte.py` (`_client_ok` aceita Host ausente), decisão fail-closed consciente
  mas não registrada na história §5. Nada disso afeta o fluxo do app/WebView (que manda Host
  e Origin), e o `GET /` sem `Host` é endurecimento, não regressão funcional; só vale
  registrar se houver cliente HTTP/1.0 previsto.

#### R2-C-5 — consider — CI desktop novo ainda não executado em Ubuntu; dependências e Chrome são hipótese

- **Onde:** `.github/workflows/test-build-release.yml:54-84` (novo job `desktop`).
- **Cenário concreto:** o YAML parses (jobs `lint`, `test`, `desktop`), e o job cobre
  `clippy -D warnings`, `cargo test`, build release + checagem de `TVCOMUM_PONTE_TEST_PUBLIC`
  ignorado em release e o smoke. Não há execução do worktree no Ubuntu nesta revisão (só
  macOS). O passo `apt-get` instala `libwebkit2gtk-4.1-dev`, `libsoup-3.0-dev`, `libgtk-3-dev`,
  `librsvg2-dev`, `patchelf`; o `cargo tree` mostra `libdbus-sys`/`dbus` (feature padrão do
  tauri) e `webkit2gtk`, então a imagem do runner precisa ter `dbus-1`/dev compatível (o
  `ubuntu-latest` usual costuma ter, mas não foi medido aqui); o smoke depende de
  `google-chrome`/`google-chrome-stable` no runner e de Chrome sem precisar de
  `--no-sandbox`. O teste de release só verifica `TVCOMUM_PONTE_TEST_PUBLIC`, não
  `TVCOMUM_PONTE_TEST_MAP`.
- **Correção:** acompanhar o primeiro `gh pr checks`; se faltar pacote, incluir
  `libdbus-1-dev`/`libxdo-dev` (conforme erro); opcionalmente cobrir `TEST_MAP` em release.

#### R2-C-6 — consider — riscos antigos ainda abertos (C-5/C-7)

- `desktop/src-tauri/tauri.conf.json:14` mantém `"csp": null` (os itens de CSP continuam
  adiados para S4).
- `desktop/src-tauri/tests/common/mod.rs:32` ainda usa `std::env::set_var` dentro de
  `OnceLock` no processo multithread dos testes (edition 2021, seguro na prática; o concorrente
  `tests/proxy.rs` foi para processo próprio, bom). Risco de flake por relógio/paralelismo:
  numa execução concorrente com duas sondas pesadas, `sh tests/rodar-todos.sh` acusou 1 suíte
  com falha; repetida isolada, 0 falhas — tratar como flakiness sob carga já existente, não
  como regressão deste diff.

## 3. O que verifiquei

Comandos rodados (evidência):

| comando / sonda | resultado |
|---|---|
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | limpo (`Finished`, sem avisos) |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **35** verdes, 0 falhas (9 unitários + 25 `tests/seam.rs` + 1 `tests/proxy.rs`) |
| `CHROME=… python3 tests/test_desktop_copy.py` | 17 verificações, 0 falharam |
| `CHROME=… python3 tests/test_desktop.py` | 10 verificações, 0 falharam (nota LNA impressa) |
| `CHROME=… sh tests/rodar-todos.sh` | `testes com falha: 0` (execução isolada; 1 falha em execução concorrente com sondas pesadas — ver R2-C-6) |
| `/tmp/probe_r2_b.py` (binário debug + stub + proxy falso em loopback, `HTTP_PROXY/HTTPS_PROXY/ALL_PROXY` e minúsculas) | `/p?u=http://127.0.0.1:<stub>/ok` → **200 STUB-OK**, contadores `stub=1`, `proxy=0` (MF-1 corrigido) |
| `tests/proxy.rs` | `proxy_do_ambiente_nao_desvia_a_ponte` verde |
| `/tmp/probe_r2_v6.py` (stub IPv6 em `::1`, `TVCOMUM_PONTE_TEST_PUBLIC=::1`) | `/p?u=http://[::1]:<porta>/x` → **200 V6-OK** (SF-1 corrigido e `.resolve` com host entre colchetes funciona); `http://[2606:4700:4700::1111]/` passou da validação e falhou só na rede local (502) |
| `/tmp/probe_r2_http.py` (cliente HTTP cru) | `GET /` sem `Origin` → 200 texto; `GET /` HTTP/1.0 sem `Host` → 403; `POST /p` → 405 `allow: GET,HEAD,OPTIONS` texto pt-BR; `OPTIONS /p?u=…` com Origin app + PNA → 204 com `ACAO`, `Vary: Origin`, `Allow-Methods`, `Allow-Headers: Range`, `Allow-Private-Network: true`; `GET /p` Origin app para IP privado → 403 com `ACAO`; `GET /` Origin estranho → 403 sem `ACAO` |
| `/tmp/probe_r2_slow.py` (24 clientes TCP que param de ler após cabeçalho) | 25º pedido **503** antes e **após 33 s**; só após fechar os 24 sockets volta a **200** (R2-SF-1) |
| script Python comparando `ipaddress.is_global` (3.13) com a lógica de `ip_publico` | `0.0.0.0/8`, `100::/64`, `2001::/23`, `2002::/16`, `2001:db8::/32`, `::ffff:` etc. agora batem; restam `64:ff9b:1::/48` e `3fff::/20` aceitos no Rust (R2-C-1) |
| parse YAML de `.github/workflows/test-build-release.yml` | jobs `lint`, `test`, `desktop` |
| `git status`, `git log`, `git diff main..HEAD -- tizen orsay` | sem alterações rastreadas (só relatórios r2 não rastreados); `tizen/`/`orsay/` intocados; commits Conventional em pt-BR sem atribuição de IA |

Arquivos lidos integralmente ou nas partes afetadas: `desktop/src-tauri/src/seam/{mod,fetch,servidor,cors}.rs`,
`desktop/src-tauri/src/{lib,main,bin/tvcomum-ponte}.rs`,
`desktop/src-tauri/tests/{seam,proxy,common/mod}.rs`, `desktop/src-tauri/Cargo.toml`,
`desktop/src-tauri/tauri.conf.json`, `desktop/app/js/{app.js,config.js,desktop.js}` (partes de
rede/XHR), `tests/{test_desktop.py,test_desktop_copy.py,rodar-todos.sh}`, `.github/workflows/test-build-release.yml`,
`.gitignore`, `README.md`, `AGENTS.md`, `specs/epics/e01-casca-desktop/e01s02-ponte-rust.md` e
`e01s02-tasks.yaml`, `specs/security/REVIEW.md`, `specs/security/epics/e01/THREAT_MODEL.md`,
`specs/tech-architecture/DESIGN_PLAN_LATEST.md`, `specs/verifications/{e01s02-verify.yaml,e01s04-verify.yaml,AUDIT-e01-s1.md}`,
`specs/state.yaml`, `orsay/ponte.py`, e fontes de `reqwest-0.13.5` (`ClientBuilder::no_proxy`,
`TotalTimeoutBody`) para explicar MF-1 e R2-SF-1.

Status da rodada 1:

- **MF-1** — **corrigido**: `.no_proxy()` em `fetch.rs:88`; teste `tests/proxy.rs` verde;
  sonda manual sem conexão ao proxy.
- **SF-1** — **corrigido**: `alvo_publico` usa `url.host()` (`fetch.rs:154-187`); testes de
  unidade para IPv6 literal; sonda `[::1]` com stub responde 200.
- **SF-2** — **corrigido para as faixas pedidas**; sobram dois prefixos não listados (R2-C-1).
- **SF-3** — **parcial**: `OPTIONS /p` implementado e testado; smoke continua com a flag LNA,
  agora com nota e T-15 medido (R2-C-2).
- **SF-4** — **parcial**: constante morta removida; a alegação de que 30 s libera cliente
  lento é falsa por sonda e docs ainda citam 60 s (R2-SF-1).
- **SF-5** — **corrigido**: `texto_com` propaga CORS da origem aceita em 403/502/503; recusa
  de origem continua sem ACAO; teste `cors_raiz_e_erros_seguem_a_allowlist` verde.
- **SF-6** — **corrigido no arquivo** (job `desktop` + guarda estática no lint); execução em
  Ubuntu não medida aqui (R2-C-5).
- **SF-7** — **corrigido**: `garantir_binario()` sempre roda `cargo build` e lê o
  `executable` do `--message-format=json`; smoke passou.
- **SF-8** — **corrigido**: stub de rede local com contador em `127.0.0.3` ou `::1`, testes
  direto e por redirecionamento verdes, segredo ausente; C-1/C-2/C-3/C-4/C-6/C-8 da rodada 1
  também foram atendidos (com os residuals acima).

## 4. Riscos residuais / dúvidas

- **TLS/HTTPS continua sem teste de integração**: todos os stubs são `http://`; SNI,
  validação por nome via `resolve` e redirecionamento https→http só aparecem em uso real.
  Um stub TLS self-signed local esperando 502 (nunca 200) fecharia o buraco.
- **WebView2/Windows e LNA**: não verificáveis neste ambiente; o smoke só passa com
  `--disable-features=LocalNetworkAccessChecks`; a S5 precisa decidir `additionalBrowserArgs`
  ou outro tratamento. A nota impressa pelo smoke agora evita o falso verde silencioso, mas
  não prova o caminho WebView2.
- **CI job `desktop` não executado**: YAML válido e comandos coerentes, mas pacotes de
  sistema (`dbus`), Chrome do runner e tempo do build release não foram exercitados; o
  primeiro `gh pr checks` é a prova real. `state.yaml` e `e01s02-verify.yaml` ainda têm
  números antigos (R2-C-3).
- **Release sem teste local**: o hook `cfg!(debug_assertions)` está correto por leitura, e
  o job novo tenta cobrir `TVCOMUM_PONTE_TEST_PUBLIC`; `TEST_MAP` em release não tem teste.
- **`gen/schemas` agora ignorado**: `cargo build` local regenera, mas não simulei um clone
  limpo sem `desktop/src-tauri/gen/`; o primeiro build no CI valida.
- **Flake sob carga**: `rodar-todos.sh` isolado deu 0 falhas; em paralelo com sondas pesadas
  houve 1 falha não reproduzida. Não atribuo ao diff, mas o risco de timing da suíte
  existente permanece (C-7 da rodada 1).
- **CSP**: `tauri.conf.json` segue `"csp": null`; recomendação de CSP da rodada 1 continua
  em aberto para S4.
