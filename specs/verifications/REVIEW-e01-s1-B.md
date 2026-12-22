# Revisão independente B — epic e01, fatia S1 (alvo desktop)

Revisor B (dupla-cega), 2026-12-22. Branch `feat/desktop`, diff `main..HEAD` (11 commits,
`2312989`→`683f6ce`). Revisão somente-leitura: nenhum arquivo do repositório foi alterado além
deste relatório. Scripts de sonda rodados em `/tmp`.

## 1. Veredito

**FAIL** — nota **82/100**.

Há **1 must-fix** (bypass silencioso do invariante central da ponte — IP público conferido e
fixado por salto — quando há proxy de ambiente) e 8 should-fix (contrato `/p` em IPv6 literal,
paridade de faixas de IP com `global_ip`, LNA mascarado pelo smoke, `TIMEOUT_CLIENTE` morto,
CORS ausente nas respostas de erro, CI sem os gates novos, smoke aceitando binário velho,
teste de rede local sem contador de pedidos). A base é boa: contrato `/p` quase todo fiel a
`orsay/ponte.py`, testes verdes (28 Rust + 17 estáticos + 10 do smoke + suíte de sempre com
0 falhas), convenções de estilo, tamanho e commits atendidas. Com o must-fix e os should-fix
corrigidos, é PASS.

## 2. Findings

### MF-1 — must-fix — proxy de ambiente desliga a fixação de IP (`Alto`, T-01/T-02)

- **Onde:** `desktop/src-tauri/src/seam/fetch.rs:83` (`cliente_fixado`, `Client::builder()` sem
  `.no_proxy()`).
- **Cenário concreto:** `reqwest` 0.13 chama `ProxyMatcher::system()` sempre que
  `auto_sys_proxy` está ligado (`client.rs:417`), e `from_system()` inclui `from_env()` mesmo com
  `default-features = false` (o `default-features=false` só desliga as configurações de proxy do
  SO de macOS/Windows, **não** `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`). Com uma dessas variáveis
  no ambiente (terminal do `pnpm --dir desktop dev`, notebook corporativo, CI, ferramenta de
  depuração como mitmproxy/Clash), o pedido **não** vai para o IP conferido: vai para o proxy, que
  resolve o nome por conta própria.
  Evidência (sonda em `/tmp/revisor_proxy2.py`, binário `tvcomum-ponte` debug, proxy falso em
  loopback):

  ```
  HTTP_PROXY=http://127.0.0.1:<porta-falsa>  /p?u=http://localhost:8080/x
  -> resposta 200 "ok" do proxy falso
  -> proxy recebeu: ['GET http://localhost:8080/x HTTP/1.1']
  ```

  Impacto: o invariante "só IP público, IP resolvido e fixado em cada salto" (THREAT_MODEL T-01 e
  T-02, ambos **Alto**; `specs/security/REVIEW.md` SEC-005/SEC-006 declarados "verificados") fica
  nulo nesse cenário: quem decide o destino é o proxy, inclusive para `localhost`/rede local se
  ele assim resolver. Efeito colateral funcional: com um proxy configurado e fora do ar, todo
  `/p` vira 502.
- **Correção:** uma linha em `cliente_fixado`:
  `.no_proxy()` (existe em reqwest 0.13, `client.rs:1438`, zera `proxies` e `auto_sys_proxy`).
  Sugestão de teste de regressão em `tests/seam.rs`: fixar `HTTP_PROXY` para uma porta onde há um
  listener que registra o pedido e afirmar (a) que o stub em `127.0.0.2` respondeu 200 e (b) que o
  listener não viu nada (o `std::env::set_var` é global; serializar o teste ou marcar com um guarda).

### SF-1 — should-fix — `/p` com IPv6 literal devolve 502 em vez de 403 (e IPv6 público não funciona)

- **Onde:** `desktop/src-tauri/src/seam/fetch.rs:150` (`url.host_str()` seguido de
  `host.parse::<IpAddr>()`).
- **Cenário concreto:** `Url::host_str()` devolve o IPv6 **com colchetes** (`"[::1]"`), então o
  `parse::<IpAddr>()` falha e o código cai em `tokio::net::lookup_host(("[::1]", porta))`, que
  falha → `Falha::Rede` → **502**. Medido com o binário headless:

  | pedido | esperado (§5.4 / AC 6a de `e01s02-ponte-rust.md`) | obtido |
  |---|---|---|
  | `/p?u=http://[::1]:9/x` | 403 "a ponte só busca endereços da internet" | **502** |
  | `/p?u=http://[2606:4700:4700::1111]/` | 200 (IPv6 público) | **502** |

  Não abre conexão nenhuma (segurança preservada), mas o código de erro diverge de
  `orsay/ponte.py` (`ipaddress.ip_address("[::1]")` não se aplica: lá o `urlsplit().hostname` já
  vem sem colchetes) e nenhum stream com IPv6 literal abre.
- **Correção:** usar `url.host()` (`url::Host::Ipv4`/`Host::Ipv6`) em vez de `host_str()` +
  `parse`, e manter `host_str()` só para o nome de SNI/`resolve`. Testes T5 para `[::1]`,
  `[::ffff:127.0.0.1]`, `[fe80::1]` (403) e `[2606:4700:4700::1111]` (200).

### SF-2 — should-fix — `ip_publico` mais permissivo que `global_ip` do `ponte.py`

- **Onde:** `desktop/src-tauri/src/seam/mod.rs:92-121` (`ipv4_publico`/`ipv6_publico`).
- **Cenário concreto:** comparando com `ipaddress.ip_address(x).is_global` (o `global_ip` de
  `orsay/ponte.py`), passam como "públicos" no Rust e são recusados no Python:

  | valor | `is_global` (Py) | `ip_publico` (Rust) | risco |
  |---|---|---|---|
  | `0.1.2.3`, `0.0.0.1` | False | **True** | `is_unspecified()` só pega `0.0.0.0`; 0/8 é "esta rede" em várias pilhas |
  | `2002:c0a8:101::1` | False | **True** | 6to4: embute `192.168.1.1` |
  | `2001::1`, `2001:2::1` | False | **True** | 2001::/23 (Teredo/benchmark) |
  | `100::1` | False | **True** | 100::/64 (descarte) |

  (No macOS verifiquei que `0.1.2.3` dá "No route to host", então o impacto prático é baixo; a
  divergência deixa de ser defensiva e quebra o item "mesma regra de `global_ip`" declarado em
  `mod.rs:77`, na ADR-0001 ("public IPs only") e em `specs/security/REVIEW.md` SEC-005.)
- **Correção:** recusar `a == 0` (0/8 inteiro) e, no IPv6, os prefixos `100::/64`, `2001::/23`
  (preservando `2001:db8::/32`), `2002::/16`; ou trocar a tabela artesanal por uma biblioteca
  mantida de faixas (`ipnet`/`iprange` com a tabela IANA). Testes de borda (T5) com exatamente
  esses valores.

### SF-3 — should-fix — o smoke desliga a checagem que quebra o app no Chromium (T-15)

- **Onde:** `tests/test_desktop.py:135` (`'--disable-features=LocalNetworkAccessChecks'`).
- **Cenário concreto:** rodei o mesmo smoke **sem** esse argumento (cópia em
  `/tmp/test_desktop_lna.py`, Chrome 159, macOS): **2 de 10 verificações falham** e o console
  mostra, para cada lista do iptv-org:

  ```
  Access to XMLHttpRequest at 'http://127.0.0.1:54257/p?u=https%3A%2F%2Fiptv-org.github.io%2F...'
  from origin 'http://tauri.localhost' has been blocked by CORS policy:
  Permission was denied for this request to access the `loopback` address space.
  ```

  Ou seja: a evidência "10 verificações, 0 falharam" prova o caminho de rede **apenas com uma
  proteção do navegador desligada**. No WKWebView (macOS) a regra não existe, então o app real de
  macOS funciona; no WebView2 (Windows) o mesmo bloqueio é esperado. O risco está registrado
  (THREAT_MODEL T-15 + README), mas registro não é o mesmo que evidência — e a ADR-0001 afirma
  apenas que "loopback is exempt from mixed-content blocking", o que é verdade e não cobre LNA.
  Hoje nada no S1 mostra
  que o app funciona num WebView de verdade, e `OPTIONS /p` responde `405 allow: GET,HEAD` sem
  nenhum cabeçalho de CORS — não há como um preflight de rede local ser atendido.
- **Correção (barata, tira a classe inteira do caminho):** (a) rota `OPTIONS` respondendo 204 para
  origem da allowlist com `Access-Control-Allow-Origin: <origem>`, `Access-Control-Allow-Methods:
  GET,HEAD,OPTIONS`, `Access-Control-Allow-Headers: Range`, `Vary: Origin` e
  `Access-Control-Allow-Private-Network: true` quando vier `Access-Control-Request-Private-Network:
  true`; (b) no smoke, **não** desligar a flag (ou rodar duas vezes: com e sem, registrando o
  resultado); (c) para WebView2, planejar `additionalBrowserArgs`/tratamento do evento de permissão
  na S5, como o próprio T-15 já diz.

### SF-4 — should-fix — `TIMEOUT_CLIENTE` é constante morta e o NFR de 60 s não existe

- **Onde:** `desktop/src-tauri/src/seam/mod.rs:24`; nenhuma referência em `servidor.rs`
  (`grep -rn TIMEOUT_CLIENTE desktop/src-tauri/src` → só a declaração).
- **Cenário concreto:** `e01s02-ponte-rust.md` §14 promete "tempo limite de cliente: 60 s"
  (paridade com `Ponte.timeout = CLIENT_TIMEOUT` do `ponte.py`) e §6j cobre o cliente que fecha no
  meio da cópia. No Rust, um cliente local lento que abre 24 pedidos e nunca lê o corpo segura as
  24 permissões para sempre (o `OwnedSemaphorePermit` vive no `Body`, `servidor.rs:126-134`), e o
  `/p` seguinte recebe 503 até o processo ser morto; além disso é código morto (CONVENTIONS:
  Boy Scout, "NEVER leave dead code").
- **Correção:** ou aplicar o timeout de leitura por bloco no fluxo do corpo (envolver
  `bytes_stream()` com `tokio::time::timeout(Duration::from_secs(TIMEOUT_CLIENTE), …)` por
  `next()`), ou remover a constante e registrar o adiamento em `§18 Out of scope`/S4.

### SF-5 — should-fix — respostas de erro não levam CORS, então o diagnóstico mostra "HTTP 0"

- **Onde:** `desktop/src-tauri/src/seam/servidor.rs:40` (`texto()`) usado em `:56` (403 CORS),
  `:115` (403/Recusado), `:119` (502), `:60` (503), `:37` (404).
- **Cenário concreto:** a página do app faz XHR para `http://127.0.0.1:<porta>/p` a partir de
  `http://tauri.localhost`/`tauri://localhost`. Se o upstream cair, a ponte devolve 502 **sem**
  `Access-Control-Allow-Origin`; para o XHR isso é erro de rede: `r.status === 0`, `Net.lastError =
  'HTTP 0'` (`desktop/app/js/app.js:157`), e a tela de diagnóstico (`#diag`) fica sem o 502 e
  sem a mensagem em pt-BR. Justamente o caminho que o app usa para explicar "canal fora do ar"
  (S2/S3).
- **Correção:** propagar o `cab_cors` já calculado para `texto()` (assinatura
  `texto(status, msg, cab_cors)`) nos casos em que a origem **foi** aceita; nunca na recusa de
  origem (mantém o AC "origem estranha não recebe ACAO"). Um teste em `tests/seam.rs`: 502 com
  `Origin: http://tauri.localhost` deve trazer `access-control-allow-origin`.

### SF-6 — should-fix — o CI não roda nenhum gate novo da S1

- **Onde:** `.github/workflows/test-build-release.yml:44-46` (o job `test` só roda
  `sh tests/rodar-todos.sh`).
- **Cenário concreto:** a S1 entrega `desktop/`, `tests/test_desktop_copy.py`, `tests/test_desktop.py`
  e `cargo test/clippy` do crate — nada disso é executado no CI. `gh pr checks` verde hoje não diz
  nada sobre o código novo; `[always-green]` (P0) fica sem cobertura justamente na fatia avaliada.
  `tests/test_desktop_copy.py` roda em < 2 s e não precisa de navegador nem de Rust: é o mínimo
  viável agora.
- **Correção:** acrescentar ao job `test` uma etapa `python3 tests/test_desktop_copy.py`; e um job
  Rust (`apt-get install -y libwebkit2gtk-4.1-dev libsoup-3.0-dev libgtk-3-dev` para o Tauri no
  Ubuntu) rodando `cargo clippy -- -D warnings`, `cargo test` e
  `CHROME=$(command -v google-chrome) python3 tests/test_desktop.py`.

### SF-7 — should-fix — `garantir_binario()` aceita binário velho (falso verde)

- **Onde:** `tests/test_desktop.py:101-108`.
- **Cenário concreto:** se `desktop/src-tauri/target/debug/tvcomum-ponte` já existir,
  `garantir_binario()` devolve esse arquivo sem recompilar. Depois de qualquer mudança em
  `seam/*.rs`, o smoke valida **o binário anterior** e passa (F.I.R.S.T: fere *Repeatable* e
  *Self-Validating*). Também quebra com `CARGO_TARGET_DIR` ou build em perfil `release`, já que o
  caminho é fixo.
- **Correção:** sempre rodar `cargo build --bin tvcomum-ponte` (é incremental: 0,5 s quando nada
  mudou) e obter o caminho com `cargo metadata`/`--message-format=json` em vez de montar o
  `target/debug/...` à mão.

### SF-8 — should-fix — o teste de "não toca na rede local" não prova o que o AC pede

- **Onde:** `desktop/src-tauri/tests/seam.rs:93` e `:104`;
  `desktop/src-tauri/tests/common/mod.rs:24-34`.
- **Cenário concreto:** o AC de `e01s02` §17 diz "Given um stub em 127.0.0.3 … And o stub em
  127.0.0.3 **não registrou nenhum pedido**", e §8 promete stubs em `127.0.0.2` (internet) e
  `127.0.0.3` (rede local). O que existe: pedidos a IPs literais (`192.168.0.1`, `10.0.0.1`,
  `169.254.169.254`, `100.64.0.1`) sem nenhum servidor escutando, então "nenhuma conexão foi
  aberta" não é observável. Pior: no macOS (onde `127.0.0.2/3` não existem — confirmado,
  `Errno 49`), `common/mod.rs` cai para `TVCOMUM_PONTE_TEST_PUBLIC=127.0.0.1`, isto é, o próprio
  loopback passa a contar como "internet" no processo de teste, enfraquecendo qualquer regressão
  que envolvesse `127/8`. Além disso, nenhum caso de teste cobre IPv6 literal (SF-1) nem as faixas
  de SF-2 (T5, condições de fronteira).
- **Correção:** subir o "stub de rede local" no endereço que existir (`127.0.0.3` ou `::1`, que
  nunca é público) com um contador de pedidos e afirmar `contador == 0` depois de
  `/p?u=http://<lan>:<p>/segredo` e do redirecionamento para ele; documentar no cabeçalho do
  harness qual fallback foi usado.

### Considerações (não bloqueiam)

- **C-1** `servidor.rs:67` — `busca_de(q, _cabecalhos)` tem parâmetro morto; remover.
- **C-2** `servidor.rs:32` — `GET /` não passa por `cabecalhos_de_cors`/`host_local`, ao contrário
  do `ponte.py`, onde `_client_ok()` vale para todas as rotas. Hoje qualquer origem/página lê
  "Ponte do desktop no ar." (fingerprint). Barato aplicar a mesma checagem.
- **C-3** `fetch.rs:111` — `Location` com bytes não-UTF-8 (`to_str().ok()` → `None`) faz a resposta
  3xx ser repassada como final e **sem** `Location` (não está em `CABECALHOS_REPASSADOS`): o
  cliente recebe um 302 sem destino. `ponte.py` sempre segue. Tratar "redirect com Location
  inválido" como `Falha::Recusado`.
- **C-4** `servidor.rs:27` — `POST /p` e `OPTIONS /p` devolvem `405` com corpo vazio em inglês
  (`allow: GET,HEAD`); `ponte.py` devolve 501 em texto. Alinhar a mensagem (pt-BR, `text/plain`)
  ou registrar a diferença.
- **C-5** `desktop/src-tauri/tauri.conf.json:14` — `"csp": null`: a WebView não tem CSP enquanto a
  página interpreta listas remotas e a ponte aceita qualquer script da página. Sugestão para a S4:
  `default-src 'self'; script-src 'self'; connect-src http://127.0.0.1:*; media-src http://127.0.0.1:*;
  img-src http://127.0.0.1:* data:`.
- **C-6** Números desatualizados na documentação: `README.md:85` diz "seam Rust (24 testes)";
  `specs/verifications/e01s02-verify.yaml:19` diz "27 testes Rust (7 unitários + 20)";
  `specs/security/REVIEW.md` §5 idem. O real é **28** (8 unitários + 20 de integração).
- **C-7** `tests/common/mod.rs:32` — `std::env::set_var` dentro de `OnceLock::get_or_init` num
  processo de teste multithread (na edition 2024 isso é `unsafe`); e a ponte/semáforo
  compartilhados entre os 20 testes paralelos (19 pedidos concorrentes contra 24 vagas) tornam o
  `503` um risco de flake quando a suíte crescer. `limite_conexoes` já usa ponte própria — vale
  estender o padrão ou serializar.
- **C-8** `desktop/src-tauri/gen/schemas/*.json` (≈4.800 linhas geradas) entram no diff; são
  regenerados pelo `tauri_build` e não precisam de revisão — considerar `.gitignore` (ou manter,
  se a intenção é o schema versionado: registrar a razão).
- **C-9** `desktop/app/css/style.css` e `js/app.js` são cópias byte a byte (confirmado); só o
  overlay `desktop.js` é novo. Sem conflito com `app.js`: `app.js:1804` usa
  `document.onkeydown = onKey` (propriedade) e `desktop.js` usa `addEventListener('keydown')`
  registrado antes; `keyCode` 70 e 122 não existem na tabela `K` de `app.js:82-87`. O smoke cobre
  F + setas depois do F.

## 3. O que verifiquei

Comandos rodados (evidência):

| comando | resultado |
|---|---|
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | limpo, `Finished` sem avisos |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **28** verdes (8 unitários + 20 `tests/seam.rs`), 0 falhas |
| `python3 tests/test_desktop_copy.py` | 17 verificações, 0 falharam |
| `CHROME=… python3 tests/test_desktop.py` | 10 verificações, 0 falharam (stub em `127.0.0.1`; `127.0.0.2` não existe neste macOS) |
| `CHROME=… sh tests/rodar-todos.sh` | `testes com falha: 0` |
| sonda `/tmp/revisor_proxy2.py` (HTTP_PROXY falso + binário headless) | **proxy recebeu** `GET http://localhost:8080/x` → MF-1 |
| sonda `/tmp/revisor_head_p.py` (cliente HTTP cru) | HEAD `/p` OK (200, `content-length: 100`, corpo vazio); `POST`/`OPTIONS /p` → 405 sem CORS; `GET /` com `Host` estranho → 200; `[::1]`/`[2606:…]` → 502 (SF-1) |
| sonda `/tmp/test_desktop_lna.py` (smoke sem `--disable-features=…)` | **2 de 10 falham**, "Permission was denied … `loopback` address space" (SF-3) |
| `ipaddress.is_global` (Python) vs `ip_publico` (leitura do código) | divergências de SF-2 |
| script de contagem de linhas por `fn` em `desktop/src-tauri/src/**` | 0 funções > 20 linhas; arquivos: `fetch.rs` 226, `mod.rs` 224, `servidor.rs` 175, `seam.rs` 251, `common/mod.rs` 188 |
| `git log main..HEAD` | 11 commits, Conventional Commits em pt-BR, sem `Co-authored-by`/atribuição de IA |
| `wc -l` / `git diff --stat main..HEAD -- tizen orsay` | `tizen/` e `orsay/` intocados (só `tests/test_ponte.py`, permitido) |

Arquivos lidos integralmente: `seam/mod.rs`, `seam/fetch.rs`, `seam/servidor.rs`, `seam/cors.rs`,
`lib.rs`, `main.rs`, `bin/tvcomum-ponte.rs`, `tests/seam.rs`, `tests/common/mod.rs`,
`desktop/app/{index.html,js/config.js,js/desktop.js}`, `desktop/package.json`,
`desktop/src-tauri/{Cargo.toml,tauri.conf.json,capabilities/default.json,build.rs}`,
`tests/test_desktop.py`, `tests/test_desktop_copy.py`, `tests/rodar-todos.sh`, `tests/_check.py`,
`orsay/ponte.py` (referência de contrato), `.github/workflows/test-build-release.yml`,
`CONVENTIONS.md`, `AGENTS.md`, `README.md`,
`specs/epics/e01-casca-desktop/e01s02-ponte-rust.md`, `specs/security/epics/e01/THREAT_MODEL.md`,
`specs/security/REVIEW.md`, `specs/verifications/AUDIT-e01-s1.md`,
`specs/verifications/e01s02-verify.yaml`, `specs/adr/0001-desktop-network-seam-loopback-ponte.md`.
Fontes de dependência lidas para confirmar MF-1: `reqwest-0.13.5`
(`Cargo.toml` features, `async_impl/client.rs:417,1438,2306-2325`, `dns/resolve.rs:148-158`) e
`hyper-util-0.1.22` (`client/proxy/matcher.rs:109,238-249`).

### Respostas diretas às incertezas do autor (§ "Onde quero olhos frescos")

1. **Fixação de IP / DNS rebinding:** `resolve()` funciona (a checagem e a conexão usam o mesmo
   IP; `Policy::none()` elimina redirect interno; `http2` está desligado, então não há coalescing;
   `rustls` + `rustls-platform-verifier` mantém SNI e validação pelo nome). O buraco **não** é o
   reqwest em si: é o **proxy de ambiente** (MF-1). IPv6 literal cai no caminho de DNS errado
   (SF-1).
2. **`host_local()` e `cabecalhos_de_cors()`:** cobrem `127.0.0.1`, `localhost`, `[::1]`, com ou
   sem porta, maiúsculas, e `Host` malformado (403). `Host` ausente (HTTP/1.0) passa, igual ao
   `ponte.py`. `origin_do_app` normaliza espaço/caixa e ecoa só o valor da allowlist (sem `*`).
   Falta só aplicar a checagem em `GET /` (C-2).
3. **Limite de 24 conexões:** não é contornável por origem web (a checagem de `Origin`/`Host` vem
   antes do semáforo, `servidor.rs:54-60`); é contornável por um processo local lento, porque o
   `permit` fica preso ao `Body` e não há timeout de leitura (SF-4). Streaming lento do upstream
   também segura a vaga até o timeout de 30 s do upstream, igual ao `ponte.py`.
4. **`LocalNetworkAccessChecks`:** esconde um problema real (SF-3) — medido: sem a flag, o app não
   carrega as listas no Chromium. Está registrado em T-15, mas o smoke não deveria depender da
   flag para passar.
5. **`desktop.js` convive bem com `app.js`:** sim (C-9). Sem `preventDefault` conflitante:
   `desktop.js` só chama `preventDefault` em 70/122, que `app.js` ignora.
6. **Invariantes de `orsay/ponte.py` fora da S1:** reescrita HLS, rotas do AcervoTV, regras de
   fora do ar e `SNIFF`/`MAX_PLAYLIST` estão **declarados** em §18/§6k e no README. Não estão
   declarados: o timeout de cliente de 60 s (SF-4), o `is_global` completo (SF-2), o `Range`
   descartado em `hls=1` (só relevante na S4) e a checagem de Host/Origin em todas as rotas (C-2).

## 4. Riscos residuais / dúvidas

- **WebView2 (Windows) sem prova.** Não há como validar LNA, `Host`/`Origin` reais e
  `additionalBrowserArgs` neste ambiente; SF-3 só foi medido em Chrome. Até a S5, "funciona no
  Windows" é hipótese.
- **Nenhum teste HTTPS.** Todos os stubs são `http://`; SNI, `rustls-platform-verifier` (que no
  macOS lê o Keychain), TLS com `resolve()` e redirecionamento https→http não são exercitados. Um
  erro de cadeia de certificados só apareceria em uso real. Sugestão: um caso com certificado
  self-signed local esperando 502 (nunca 200) já provaria que a validação não é afrouxada.
- **Não testado em release.** `cfg!(debug_assertions)` desliga `TVCOMUM_PONTE_TEST_PUBLIC`/`MAP`
  em release (SEC-001 corrigido), mas nenhum teste compila em `--release` para provar que os
  ganchos somem.
- **`tauri` não compila/roda nesta revisão** (`pnpm --dir desktop dev` não foi executado, só o
  binário `tvcomum-ponte` e o smoke em Chrome). A janela 1280x720, a injeção de
  `window.__TVCOMUM_PONTE__` e a capability `core:default` foram verificadas por leitura.
- **`desktop/src-tauri/Cargo.lock` e `pnpm-lock.yaml`** não foram auditados linha a linha; a
  afirmação de "slopcheck OK" vem do `AUDIT-e01-s1.md` (autoavaliação do autor).
- **Dúvida de contrato:** `GET /` do desktop responde "Ponte do desktop no ar." e o do Orsay
  "Ponte da TV no ar." — está escrito assim na história (§5.8/§16) e no `AGENTS.md`, então tratei
  como intencional, mas é a única divergência textual do contrato `/p`+`/`.
- **Falso-positivo declarado no brief** que confirmei não reportar: `Sec-Fetch-Site`, ausência de
  token no loopback, build sem assinatura, tamanho de `app.js`, `hls.min.js` sem uso, HTTP cru em
  `tests/seam.rs`.
