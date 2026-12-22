# Revisão independente A — rodada 2 — epic e01, fatia S1 (alvo desktop)

Revisor: **A** (dupla-cega, rodada 2; mesmo revisor da rodada 1, sem participação na
implementação). Alvo reexaminado: `git diff main..HEAD`, HEAD `4c4ccbf`
(`fix(desktop): responde à revisão dupla-cega (M-01 + should-fix)`). Data: 2026-12-22.
Revisão somente-leitura: nenhum arquivo do repositório foi alterado além deste relatório;
sondas rodadas com `/tmp` e com o binário `tvcomum-ponte` (debug e release).

## 1. Veredito

**PASS** — nota **95 / 100**.

**Zero must-fix.** Todos os 5 should-fix e o must-fix da rodada 1 foram corrigidos e
verificados por código e por sonda; sobra um resíduo pequeno de paridade IPv6 (should-fix
não bloqueante, mesma classe do S-03 original, fora das três faixas que o S-03 nomeava) e
duas inconsistências de documentação (should-fix não bloqueante). Os 7 itens "consider"
foram respondidos ou permanecem como risco residual registrado; nenhum bloqueia a S1.

Distribuição da rodada 2: 0 must-fix, 2 should-fix, 5 consider.
Os gates continuam verdes: clippy limpo, 35 testes Rust (9 unitários + 25 integração + 1
proxy), 17 checagens estáticas, 10 do smoke, `rodar-todos.sh` com 0 falhas, `actionlint`
limpo no workflow novo.

## 2. Findings

### 2.1 Status dos achados da rodada 1

| Rodada 1 | Status na rodada 2 | Evidência |
|---|---|---|
| **M-01** must-fix — proxy de ambiente desliga a fixação de IP | **Corrigido** | `seam/fetch.rs:86-93` tem `.no_proxy()` (reqwest 0.13.5 `client.rs:1436-1440` zera `proxies` e `auto_sys_proxy`); `tests/proxy.rs` sobe proxy falso, exporta `HTTP_PROXY/HTTPS_PROXY/ALL_PROXY` (maiúsc. e minúsc.) e exige 0 conexões no proxy e resposta do stub. Sonda com o binário **release** e `HTTP_PROXY=127.0.0.1:<falso>` + `/p?u=http://1.1.1.1/`: `200` direto do upstream e **0 conexões** no proxy falso. |
| **S-01** should-fix — IPv6 literal 502 em vez de 403 | **Corrigido** | `fetch.rs:155-180` usa `url.host()` (`Host::Ipv4/Ipv6/Domain`); teste unitário `ipv6_literal_vai_pelo_caminho_de_ip`. Sondas: `[::1]`, `[::ffff:127.0.0.1]`, `[fe80::1]` → `403`; `[2606:4700:4700::1111]` é aceito; ponta a ponta com stub em `::1` e `TVCOMUM_PONTE_TEST_PUBLIC=::1` → `200` (o `.resolve("[::1]", …)` não quebra o literal). |
| **S-02** should-fix — `0.0.0.0/8` aceito | **Corrigido** | `mod.rs:94` `a == 0`; testes `0.0.0.1`, `0.1.2.3`, `0.255.255.255`; sondas `0.0.0.0`, `0.0.0.1`, `0.1.2.3`, `0.255.255.255` → `403`. |
| **S-03** should-fix — paridade de faixas IPv6 | **Corrigido em parte** | `100::/64`, `2001::/23` e `2002::/16` agora dão `403` (sondas). **Restam duas faixas** que `ponte.py` recusa e o Rust aceita → R2-S1 abaixo. |
| **S-04** should-fix — faltavam testes do AC 6j e do stub de rede local | **Corrigido (com ressalva de teste)** | `tests/common/mod.rs:145-180` sobe stub `127.0.0.3` ou `::1` com contador; `tests/seam.rs:113-135` prova 403 sem pedido ao stub (direto e via 302) e sem vazar `SEGREDO`; `servidor_cliente_fecha_no_meio` adicionado. Ressalva: o teste do AC 6j não prova liberação da vaga nem ausência de log → C2-3. |
| **S-05** should-fix — CI sem gates do desktop | **Corrigido** | `.github/workflows/test-build-release.yml:50-83` tem job `desktop` (clippy, cargo test, release + SEC-001, smoke) e o `lint` roda `test_desktop_copy.py`. `actionlint` sai 0. Ressalva: o passo release só exercita `TEST_PUBLIC`, não `TEST_MAP` → C2-1; job novo ainda não rodou em runner real → §4. |
| **C-01** consider — Host fail-open/duplicado | **Corrigido** | `servidor.rs:115-124`: `Host` obrigatório e único (`get_all(HOST)`), inclusive em `GET /` (`servidor.rs:35-40`). Sondas cruas: sem `Host` (HTTP/1.0 e 1.1) → `403`; `Host: ` vazio → `403`; duplicado (ordem normal e inversa) → `403`; `localhost`, maiúsculas e `[::1]` → `200`; `localhost.` → `403`. |
| **C-02** consider — `TIMEOUT_CLIENTE` morto | **Corrigido no código; doc incompleta** | Constante removida de `mod.rs`; NFR de `e01s02` atualizado; `grep` em `desktop/` não acha mais. Restam citações em specs → R2-S2. |
| **C-03** consider — CSP `null` | **Em aberto (S4)** | `tauri.conf.json:14` continua `csp: null`; não bloqueia S1 (sem sink de injeção; declarado para S4). |
| **C-04** consider — pedido sem `Origin` | **Registrado** | `THREAT_MODEL.md` §"Riscos residuais aceitos" agora descreve o caso sem `Origin` (ligado a `C-04`). README ainda descreve mal o controle → R2-S2. |
| **C-05** consider — números de teste defasados | **Corrigido em parte** | README sem número; `security/REVIEW.md` e `AUDIT-e01-s1.md` com 35 (real: 35). `e01s02-verify.yaml:19` e `specs/state.yaml:60` ainda têm 27/24 → C2-4. |
| **C-06** consider — `gen/schemas` versionado | **Corrigido** | `git ls-files desktop/src-tauri/gen` → 0; `.gitignore` cobre `gen/schemas/`; `tauri-build` regenera no build (verificado: arquivos existem ignorados após build). |
| **C-07** consider — SEC-001 sem teste | **Corrigido em parte** | CI compila release e exige 403 com `TVCOMUM_PONTE_TEST_PUBLIC`; reproduzi no release (`403`), e `TEST_MAP` também é ignorado (`502` sem tocar o destino) e `strings` não contém `TVCOMUM_PONTE_TEST`. Falta cobrir `TEST_MAP` no CI → C2-1. |

### 2.2 Findings da rodada 2

#### R2-S1 — should-fix — `desktop/src-tauri/src/seam/mod.rs:119-123` (`ipv6_publico`)

**A paridade com `global_ip` do `ponte.py` ainda falha em duas faixas IPv6; a correção do S-03
fechou só as três faixas nomeadas.**

`orsay/ponte.py:70-76` usa `ipaddress.ip_address(...).is_global` (Python 3.13.13 nesta
máquina). Sondas contra o binário debug e contra `ponte.global_ip`:

| Valor | `ponte.global_ip` | ponte Rust | Observação |
|---|---|---|---|
| `3fff::1` | **False** | **502** (aceito, tentou conectar) | `3fff::/20` (documentação, RFC 9637) |
| `64:ff9b:1::1` | **False** | **502** (aceito, tentou conectar) | `64:ff9b:1::/48` (NAT64 local-use, RFC 8215) |
| `2001:20::1` | True | **403** (recusado) | excesso: `2001::/23` inteiro bloqueia as exceções `2001:20::/28` etc. do Python; direção segura, sem risco |

Risco prático baixo (faixa de documentação e prefixo NAT64 local, não roteados na internet
em geral), mas `mod.rs:77` promete "mesma regra de `global_ip`" e a divergência é exatamente
a classe que o teste diferencial sugerido no S-03 pegaria.

**Correção**: somar `(seg[0] == 0x3fff && (seg[1] & 0xf000) == 0)` e
`(seg[0] == 0x0064 && seg[1] == 0xff9b && seg[2] == 0x0001)` à negação; opcionalmente
documentar ou ajustar as exceções de `2001::/23`, e adicionar um teste com tabela
`(ip, ip_publico)` cobrindo as bordas acima (ideal: confrontar com `ponte.global_ip`).

#### R2-S2 — should-fix — documentação desalinhada após as correções

Três pontos concretos, todos baratos de corrigir:

1. `specs/epics/e01-casca-desktop/e01s02-ponte-rust.md:87` ainda lista
   `TIMEOUT_CLIENTE = 60s` nas constantes (o código removeu; a própria spec na linha 126 já
   diz "tempo limite por salto: 30 s"). `specs/security/epics/e01/THREAT_MODEL.md:30`
   (T-08) ainda diz "timeouts 30 s/60 s". Um leitor conclui que existe um prazo de cliente
   de 60 s que não existe; numa cadeia de redirects o teto real é ~6 × 30 s (um salto por
   requisição, `MAX_SALTOS = 5`). Atualizar as duas linhas (e, se o NFR de 60 s for
   desejado de fato, envolver a resposta num `timeout(60s)` em vez de só remover).
2. `README.md:60` afirma que a ponte "recusa pedidos feitos por páginas da web (com
   `Origin` ou `Sec-Fetch-Site` de outro site)". O código **não** examina `Sec-Fetch-Site`
   (exclusão registrada no brief) e aceita pedido sem `Origin` (ex.: `<img>`/no-cors),
   conforme o próprio risco residual do `THREAT_MODEL.md` agora documenta. Reescrever para
   "recusa `Origin` fora da lista do app; pedidos sem `Origin` não são distinguíveis de
   cliente local (ver Riscos residuais no THREAT_MODEL)".
3. `specs/epics/e01-casca-desktop/e01s02-ponte-rust.md:84` cita `Estado { limite: … }`,
   mas o campo real é `vagas` (`servidor.rs:19-21`). Ajuste de nome.

#### C2-1 — consider — CI release cobre SEC-001 só para `TEST_PUBLIC`

`.github/workflows/test-build-release.yml:73-80` verifica apenas
`TVCOMUM_PONTE_TEST_PUBLIC=192.168.0.1` → 403. `mapear_teste` (`seam/fetch.rs:203`) tem
guarda separada (`cfg!(debug_assertions)`); remover só essa guarda passaria no CI. Barato:
no mesmo passo, subir um stub ou usar uma porta fechada, rodar o release com
`TVCOMUM_PONTE_TEST_MAP=https://x=http://127.0.0.1:<porta>` e afirmar `502` (sem conectar),
ou afirmar `strings .../release/tvcomum-ponte | grep -c TVCOMUM_PONTE_TEST` = 0. Verifiquei
manualmente que o release atual passa nos dois critérios.

#### C2-2 — consider — teste de `Host` ausente não omite de fato o `Host`

`desktop/src-tauri/tests/seam.rs:219-228` (`cors_host_ausente_ou_duplicado_recusado`): o
helper `pedir` (`tests/common/mod.rs:213-215`) sempre acrescenta `Host: <base>`;
`pedir("GET", &ctx.base, "/p", &[])` manda `Host` e recebe 403 por falta de `u`, não por
`Host`. A linha com `Host: ""` testa cabeçalho vazio, não ausente. O comportamento do
produto está correto (sonda crua sem `Host` → 403 em `/` e `/p`, HTTP/1.0 e 1.1); só o
teste não fixa a regressão. Sugestão: conexão TCP crua como em
`servidor_cliente_fecha_no_meio`, com `/p?u=…/ok` sem `Host`.

#### C2-3 — consider — teste do AC 6j não prova liberação da vaga nem silêncio

`tests/seam.rs:334-349`: após fechar o cliente, o teste só espera 150 ms e faz um `p /ok`
esperando 200. Com 24 vagas, um vazamento de uma única permissão não apareceria; e o AC
também fala "sem log de erro", que não é capturado (o processo da ponte está em outro
thread/contexto). Sugestão: capturar stderr da ponte do teste ou rodar 24 ciclos
fechando no meio e então exigir que 24 pedidos novos caibam / que a vaga voltou.

#### C2-4 — consider — contagens de teste ainda defasadas em specs

`specs/verifications/e01s02-verify.yaml:19` diz "27 testes Rust (7 unitários + 20 de
integração)"; `specs/state.yaml:60` diz "24 testes Rust (4 unit + 20 integração)". O real
é 35 (9 unitários + 25 integração + 1 proxy). Já corrigido em README/REVIEW/AUDIT.

#### C2-5 — consider — resíduos de teste/observabilidade menores

- `servidor_cliente_fecha_no_meio` também não valida que a resposta foi de fato
  interrompida no meio (só lê 64 bytes), mas isso é aceitável para o AC.
- O fallback de método (`servidor.rs:27,48-50`) responde 405 sem passar por
  `cabecalhos_de_cors`; não há vazamento (texto fixo, sem CORS), só assimetria de contrato.
- `seam/fetch.rs:116-122`: `Location` não-UTF-8 → `Falha::Recusado` → 403 com a mensagem
  "a ponte só busca endereços da internet"; seguro, mensagem imprecisa para o caso.

## 3. O que verifiquei

### Comandos rodados (todos verdes)

| Comando | Resultado |
|---|---|
| `/opt/homebrew/bin/cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | limpo |
| `/opt/homebrew/bin/cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **35/35** (9 unitários + 1 `tests/proxy.rs` + 25 `tests/seam.rs`; doc-tests 0) |
| `python3 tests/test_desktop_copy.py` | 17 verificações, 0 falharam |
| `PATH=.venv/bin:$PATH CHROME=… python3 tests/test_desktop.py` | 10 verificações, 0 falharam |
| `PATH=.venv/bin:$PATH CHROME=… sh tests/rodar-todos.sh` | testes com falha: 0 |
| `/opt/homebrew/bin/actionlint .github/workflows/test-build-release.yml` | exit 0 (jobs `lint`, `test`, `desktop`) |
| `/opt/homebrew/bin/cargo build --release --manifest-path desktop/src-tauri/Cargo.toml --bin tvcomum-ponte` | ok (21 s) |
| `git diff --name-only main..HEAD -- tizen orsay` | vazio (alvos originais intactos) |
| `git ls-files desktop/src-tauri/gen` | 0 (schemas ignorados/regenerados por `tauri-build`) |

### Sondas adversariais (binário debug, exceto onde indicado)

| Sonda | Resultado |
|---|---|
| Release + `HTTP_PROXY/HTTPS_PROXY/ALL_PROXY` (maiúsc. e minúsc.) para proxy falso em loopback, `/p?u=http://1.1.1.1/` | `200` direto do upstream; proxy falso recebeu **0** conexões (M-01 confirmado) |
| Release `TVCOMUM_PONTE_TEST_PUBLIC=192.168.0.1` em `/p?u=http://192.168.0.1/` | `403` (gancho ignorado) |
| Release `TVCOMUM_PONTE_TEST_MAP=https://x=http://127.0.0.1:<falso>` em `/p?u=https://x/` | `502`, proxy falso 0 conexões; `strings` release: 0 ocorrências de `TVCOMUM_PONTE_TEST` |
| `http://[::1]/`, `http://[::ffff:127.0.0.1]/`, `http://[fe80::1]/`, `http://[100::1]/`, `http://[2001::1]/`, `http://[2001:2::1]/`, `http://[2001:db8::1]/`, `http://[2002:7f00:1::]/` | `403` (S-01/S-02/S-03 fechados) |
| `http://[::1]:<porta-isso>/` com `TVCOMUM_PONTE_TEST_PUBLIC=::1` e stub em `::1` | `200 ok-stub` — IPv6 literal funciona ponta a ponta |
| `http://[3fff::1]/`, `http://[64:ff9b:1::1]/` | `502` (aceitos; divergem de `ponte.global_ip` = False) → R2-S1 |
| `http://[2001:20::1]/` | `403` (ponte.py aceita; excesso conservador) |
| `http://[fec0::1]/`, `http://[64:ff9b::7f00:1]/` | `502` (aceitos; `ponte.global_ip` também True — sem divergência) |
| `http://0.0.0.0/`, `http://0.0.0.1/`, `http://0.1.2.3/`, `http://0.255.255.255/`, `192.0.2.1`, `198.51.100.1`, `203.0.113.1`, `100.64.0.1`, `169.254.1.1`, `224.0.0.1`, `240.0.0.1`, `255.255.255.255` | `403` |
| `python3` comparando `ponte.global_ip`/`is_global` com a lógica Rust (IPv4 e IPv6, lista acima + exceções Python 3.13) | divergências: R2-S1 + `192.0.0.9/.10` e exceções de `2001::/23` (Rust mais restritivo, seguro) |
| `GET /` e `GET /p…` sem `Host` (HTTP/1.1 e 1.0), `Host: ` vazio, `Host` duplicado (2 ordens), `Host: localhost.:porta` | **403** "pedido recusado" |
| `GET /` com `Host: localhost:porta`, `LOCALHOST:porta`, `[::1]:porta` | `200` |
| `GET /` com `Origin: https://evil` | `403` sem ACAO |
| `GET /p?u=http://10.0.0.1/` com `Origin: http://tauri.localhost` / `tauri://localhost` | `403` com `Access-Control-Allow-Origin` ecoado + `Vary: Origin` |
| mesmo pedido com `Origin: https://evil` ou sem `Origin` | `403`; evil sem ACAO; sem `Origin` sem ACAO |
| `OPTIONS /p` com `Origin` do app + `Access-Control-Request-Headers: range` + `…Private-Network: true` | `204` com ACAO, `Vary: Origin`, `Allow-Methods: GET, HEAD, OPTIONS`, `Allow-Headers: Range`, `Allow-Private-Network: true`; sem o pedido PNA não manda o cabeçalho PNA |
| `OPTIONS /p` com origem estranha | `403` sem ACAO; sem `Origin` → `204` sem ACAO (inofensivo) |
| `POST /p` | `405` "método não permitido" com `Allow: GET,HEAD,OPTIONS`; `OPTIONS /` → `405`; rota desconhecida → `404` |
| `grep -rn "unsafe" desktop/src-tauri/src desktop/src-tauri/tests` | vazio |
| `grep -rn TIMEOUT_CLIENTE desktop/` | vazio (só specs → R2-S2) |
| `git status --short` | limpo (só `target/`/`gen/schemas`/`tests/shots` ignorados) |

### Arquivos lidos

`seam/fetch.rs`, `seam/mod.rs`, `seam/servidor.rs`, `seam/cors.rs`, `lib.rs`,
`bin/tvcomum-ponte.rs`, `Cargo.toml`, `Cargo.lock` (reqwest 0.13.5),
`tests/common/mod.rs`, `tests/seam.rs`, `tests/proxy.rs`, `tests/test_desktop.py`,
`tests/test_desktop_copy.py`, `tests/_check.py`, `.github/workflows/test-build-release.yml`,
`README.md` (trecho desktop), `AGENTS.md`, `specs/epics/e01-casca-desktop/e01s02-ponte-rust.md`,
`specs/security/epics/e01/THREAT_MODEL.md`, `specs/security/REVIEW.md`,
`specs/verifications/e01s02-verify.yaml`, `specs/state.yaml`,
`specs/tech-architecture/DESIGN_PLAN_LATEST.md`, `orsay/ponte.py` (`global_ip`),
fontes de terceiros: `reqwest-0.13.5` (`async_impl/client.rs` 400-450/1436-1440,
`dns/resolve.rs`, `proxy.rs`) e `tauri-build-2.8.1` (geração de `gen/schemas`).

## 4. Riscos residuais / dúvidas

1. **WebView real não exercitado**: o smoke roda Chrome com
   `--disable-features=LocalNetworkAccessChecks`; o app Tauri real (WKWebView no macOS,
   WebView2 no Windows) não foi aberto nesta revisão (`pnpm --dir desktop tauri dev` não
   rodou). O T-15 foi atualizado com a medição ("sem a flag falha 2 de 10") e a rota
   `OPTIONS /p` foi adicionada, mas o WebView2 pode ainda precisar de
   `additionalBrowserArgs`/tratamento de permissão na S5. Risco registrado; não bloqueia S1
   (mesma condição da rodada 1, agora com evidência e plano).
2. **Job `desktop` do CI não rodou em runner GitHub de verdade** (só `actionlint` local). O
   ponto mais frágil é o `sleep 1` + leitura de `/tmp/ponte.txt` no passo SEC-001 e a
   disponibilidade de `google-chrome` no `ubuntu-latest`; ambos seguem o padrão dos outros
   jobs. Confirmar no primeiro PR.
3. **`no_proxy()` é decisão deliberada**: quem usa proxy corporativo deixa de tê-lo no
   tráfego da ponte; é o preço de manter T-01/T-02. Registrado no `THREAT_MODEL.md`.
4. **CSP `null`** (`tauri.conf.json:14`) continua para S4, quando entrar reescrita HLS e
   houver mais superfície de HTML/JS; hoje não há sink de injeção.
5. **`tests/test_desktop.py` agora compila a cada execução** (incremental): custo pequeno,
   elimina binário velho (SF-7). Não observar regressão no smoke local.
6. **Sem teste diferencial contínuo** Rust × `ponte.py`: a divergência R2-S1 mostra de novo
   que a paridade depende de tabela manual; um caso comum com a mesma lista de IPs/URLs
   rodando os dois binários fecharia a classe (sugestão para S4/S5, não bloqueia).
7. **Segredos/credenciais**: nenhum encontrado; `tizen/` e `orsay/` intocados no diff.
