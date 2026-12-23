# Revisão independente A — epic e01, fatia S1 (alvo desktop)

Revisor: **A** (dupla-cega, contexto limpo, sem participação na implementação).
Alvo: `git diff main..HEAD` (commits `76cd178`..`683f6ce`), branch `feat/desktop`.
Data: 2026-12-22. Revisão somente-leitura.

## 1. Veredito

**FAIL** — nota **82 / 100**.

Motivo do FAIL: **1 must-fix** que anula, de forma silenciosa e em ambiente comum, o
controle T-02 (DNS rebinding / fixação de IP) declarado como mitigado no
`THREAT_MODEL.md`. A base do seam é sólida (fixação de IP por salto verificada, CORS
fechado, injeção de cabeçalho bloqueada, teto de conexões eficaz, cópia do front-end
guardada byte a byte, smoke verde), mas enquanto o must-fix existir o invariante central
da fatia não é verdadeiro em todas as execuções.

Distribuição: 1 must-fix, 5 should-fix, 7 consider. Todos os comandos de verificação do
brief estão verdes (evidência em §3), então o FAIL é de **conteúdo**, não de gate.

## 2. Findings

### M-01 — must-fix — `desktop/src-tauri/src/seam/fetch.rs:83-90` (`cliente_fixado`)

**O proxy do ambiente (`HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY`) desliga a fixação de IP
sem nenhum aviso.**

`reqwest` 0.13.5 tem `auto_sys_proxy = true` de padrão, e `ClientBuilder::build()` **sempre**
empurra o matcher de sistema (`src/async_impl/client.rs:416-419`), e esse matcher chama
`hyper_util::client::proxy::matcher::Matcher::from_system()`, que **lê as variáveis de
ambiente** (`hyper-util-0.1.22/src/client/proxy/matcher.rs:109 → 238-249 → Builder::from_env()`)
independente da feature `system-proxy` — logo `default-features = false` no `Cargo.toml:25`
**não** desliga esse caminho.

Cenário concreto (executado, com `http://127.0.0.1:52970` fingindo ser proxy):

```
HTTP_PROXY=http://127.0.0.1:52970 tvcomum-ponte &
curl "$base/p?u=http%3A%2F%2F93.184.216.34%2F"   → HTTP/1.1 200 OK, corpo "proxy-ok"
log do proxy: PROXY_RECEBEU: GET http://93.184.216.34/ HTTP/1.1 Host= 93.184.216.34
```

Repetido com o **binário de release** (`cargo build --release --bin tvcomum-ponte`, compilado
nesta revisão): mesma resposta `200 proxy-ok` e o proxy logou o pedido de novo — não é
artefato do perfil de debug.

Consequência: quando o usuário tem proxy configurado (Clash/Surge/mitmproxy/corporativo —
comum em máquina de desenvolvedor e em rede corporativa), o pedido vai para o proxy em
forma absoluta e **quem resolve o DNS é o proxy**. A checagem de `alvo_publico` acontece
antes, e o `resolve(host, endereco)` deixa de ser o que conecta: o TOCTOU que T-02 diz
mitigar volta a existir (host do atacante devolve IP público na checagem e o proxy resolve
`127.0.0.1`/`169.254.169.254` na conexão), e T-01/T-03 perdem a garantia "nenhuma conexão
para IP não público". Não há log nem erro: a ponte responde 200 com o que o proxy devolver.

**Correção** (uma linha, no builder):

```rust
reqwest::Client::builder()
    .no_proxy()                      // <- desliga o proxy de ambiente e o do sistema
    .redirect(Policy::none())
    .resolve(host, endereco)
    .timeout(Duration::from_secs(TIMEOUT_UPSTREAM))
```

`no_proxy()` também zera `auto_sys_proxy`, então cobre macOS/Windows se a feature
`system-proxy` for habilitada no futuro. Teste sugerido (`tests/seam.rs`): subir um stub de
proxy em loopback, exportar `HTTP_PROXY`/`HTTPS_PROXY` para ele (com mutex, ou em processo
filho), pedir `/p?u=<stub público>/ok` e afirmar que **o proxy não recebeu nada** e que a
resposta veio do stub. Sem esse teste a regressão volta na próxima atualização do reqwest.

### S-01 — should-fix — `desktop/src-tauri/src/seam/fetch.rs:150-156` (`alvo_publico`)

**IPv6 literal nunca passa pela checagem de IP: `url.host_str()` devolve `[::1]` com
colchetes, então `host.parse::<IpAddr>()` falha sempre e o pedido cai no ramo de DNS.**

Verificado no binário de debug:

| URL | ponte Rust | `orsay/ponte.py` |
|---|---|---|
| `/p?u=http://[::1]/` | `502` "a ponte não conseguiu buscar este endereço" (log `falha_busca`) | `403` "a ponte só busca endereços da internet" |
| `/p?u=http://[2606:4700:4700::1111]/` | `502` | (equivalente: `200`) |

Três efeitos: (a) quebra de paridade com a referência (`urlsplit.hostname` do Python tira os
colchetes) e com o AC 6g/T-01 ("403 sem abrir conexão"); (b) **defeito funcional**: nenhuma
URL com IPv6 literal pode ser buscada pela ponte, nem pública; (c) a garantia para IPv6
literal é acidental — hoje é o `getaddrinfo("[::1]")` falhando, não o `ip_publico`. Pior: o
`tests/test_ponte.py` (ramo macOS, `LAN = '::1'`) exercita exatamente `http://[::1]:port`
contra a ponte Python, então um teste diferencial equivalente no Rust reprovaria.

**Correção**: usar `url.host()` (enum `url::Host`) em vez de `host_str().parse()`:
`Host::Ipv4(v4) => …`, `Host::Ipv6(v6) => …` (sem colchetes, com `ip_publico(IpAddr::V6(v6))`),
`Host::Domain(d) => …lookup_host…`. Testes: `http://[::1]/`, `http://[::ffff:127.0.0.1]/`,
`http://[fe80::1]/` → 403.

### S-02 — should-fix — `desktop/src-tauri/src/seam/mod.rs:92-110` (`ipv4_publico`)

**`0.0.0.0/8` não é bloqueado.** `is_unspecified()` só pega `0.0.0.0`; `is_private/loopback/
link_local` não pegam `0.0.0.1`..`0.255.255.255`.

Verificado: `/p?u=http://0.0.0.1/` → **502** (IP aceito, conexão tentada);
`ponte.py` (`ip.is_global`) para a mesma URL → **403**. `0.0.0.0/8` é "this network"
(RFC 1122) e é vetor clássico de bypass de filtro de SSRF (algumas pilhas tratam como
próprio host).

**Correção**: somar `a == 0` à disjunção de reservados (junto de `cgnat`/`benchmark`/
`reservado`/`ietf`) e casos de teste `0.0.0.1`, `0.1.2.3`, `0.255.255.255`.

### S-03 — should-fix — `desktop/src-tauri/src/seam/mod.rs:112-121` (`ipv6_publico`)

Faixas que o `ipaddress.is_global` do Python recusa e a versão Rust aceita:

| Prefixo | Exemplo | `python is_global` | `ipv6_publico` |
|---|---|---|---|
| `2002::/16` (6to4, embute IPv4) | `2002:7f00:1::` (= 127.0.0.1) | **False** | true |
| `2001::/32` (Teredo) | `2001::1` | **False** | true |
| `100::/64` (discard) | `100::1` | **False** | true |

Risco prático baixo (essas faixas não roteiam na maioria das redes), mas a paridade com a
referência custa três testes de máscara.

**Correção**: negar também `(seg[0] == 0x2002)`, `(seg[0] & 0xffe0) == 0x2000 && seg[1] == 0`
(Teredo) e `(seg[0], seg[1], seg[2], seg[3]) == (0x0100, 0, 0, 0)`; idealmente um teste
diferencial contra a lista do `ipaddress`.

### S-04 — should-fix — `desktop/src-tauri/tests/seam.rs:95-99` e `tests/common/mod.rs:24-40`

**Dois cenários de aceite da e01s02 §17 não têm teste:**

1. *"IP da rede local é recusado — Given um stub em 127.0.0.3 … And o stub em 127.0.0.3 não
   registrou nenhum pedido"*: `grep -rn "127.0.0.3" desktop/src-tauri --include=*.rs` → **ausente**;
   o harness tem **um** stub (`publico`), e a tarefa 1 das `e01s02-tasks.yaml` também promete
   "stubs em 127.0.0.2 (internet falsa) e 127.0.0.3 (rede local falsa)". `publico_lan_recusado`
   só afirma status 403 para 4 literais — nenhum teste prova a afirmação do §15 ("nenhuma
   conexão é aberta para IP recusado"), que é justamente a mais difícil de manter (uma
   checagem movida para *depois* do connect passaria nos testes atuais).
2. *AC 6j — "Cliente fecha a conexão no meio da cópia → a ponte encerra em silêncio, sem log
   de erro, e o pedido seguinte responde 200"*: não existe teste algum (grep por `fecha`/`meio`
   em `tests/seam.rs` só acha `servidor_sem_tamanho_fecha_conexao`).

**Correção**: (1) segundo stub em `127.0.0.3` (ou `::1` no macOS) com contador de pedidos
+= assert de contador 0, e incluir `127.0.0.1`/`127.0.0.3` na lista de `publico_lan_recusado`;
(2) teste com `TcpStream` que lê os primeiros bytes de `/sem_tamanho` e fecha, seguido de um
`/ok` que deve responder 200.

### S-05 — should-fix — `.github/workflows/test-build-release.yml:37-46`

**O CI não roda nenhum gate do desktop.** O job `test` só executa `sh tests/rodar-todos.sh`
(tizen/orsay/ponte) e o `lint` só faz `compileall`/`bash -n`. Ficam fora do CI exatamente os
gates em que a aceitação desta fatia se apoia: `cargo clippy -- -D warnings`, `cargo test`
(28 testes do seam), `python3 tests/test_desktop_copy.py` (guarda da cópia) e
`python3 tests/test_desktop.py` (smoke). Com isso, a regra "Never proceed on red CI" do
`AGENTS.md` não protege o alvo novo: um seam quebrado ou uma cópia divergente ficaria verde
no CI.

**Correção**: job com `dtolnay/rust-toolchain`, cache de `desktop/src-tauri/target`, e passos
`cargo clippy … -- -D warnings`, `cargo test …`, `python3 tests/test_desktop_copy.py`,
`CHROME=$(command -v google-chrome || command -v google-chrome-stable) python3 tests/test_desktop.py`
(o runner `ubuntu-latest` já tem Chrome) e o build release de verificação de S-06/consider 13.

### C-01 — consider — `desktop/src-tauri/src/seam/servidor.rs:84-88` (`cabecalhos_de_cors`)

A checagem de `Host` é **fail-open** quando o cabeçalho está ausente (`if let Some(host)`).
Verificado: `GET /p?u=http://192.168.0.1/ HTTP/1.0` sem `Host` e `HTTP/1.1` sem `Host` passam
pelo portão e chegam ao `fetch` (403 posterior vem do IP, não do Host). Isso espelha
`orsay/ponte.py:191-193` ("clientes HTTP/1.0 antigos não mandam Host") e navegador sempre
manda `Host`, então não há exploit cross-site; ainda assim a ponte desktop só serve o WebView,
que sempre manda `Host` — fail-closed custa nada. Verificado também que `headers().get(HOST)`
usa o **primeiro** de `Host` duplicados (`Host: 127.0.0.1:P` + `Host: atacante.example` →
aceito; ordem inversa → 403). **Correção opcional**: recusar `Host` ausente e `get_all(HOST).iter().count() > 1`.

### C-02 — consider — `desktop/src-tauri/src/seam/mod.rs:24` (`TIMEOUT_CLIENTE`)

Constante declarada e **nunca usada** (`grep -rn TIMEOUT_CLIENTE desktop/` → 1 ocorrência), mas
o AC §14 e o T-08 anunciam "tempo limite de cliente: 60 s", e `ponte.py` aplica de fato
(`timeout = CLIENT_TIMEOUT` no handler, `ponte.py:182`). O limite efetivo no Rust é o
`timeout(30s)` do reqwest, que **cobre o corpo** (`reqwest-0.13.5/src/async_impl/body.rs:280`
`TotalTimeoutBody`, montado em `response.rs:39-45`).

Verificação empírica de exaustão (24 clientes que abrem `/p?u=…/big` e **nunca leem** a
resposta, corpo de 200 MB no stub): 25º pedido → `503` em t=2 s e t=20 s; → `200` em t=40 s;
→ `200` depois de fechar os 24. Ou seja: **não** há pinning indefinido das 24 vagas (o
deadline de 30 s acorda a task mesmo sob backpressure) e T-08 se sustenta. **Correção**:
remover a constante e corrigir a doc, ou envolver a resposta num `tokio::time::timeout` de 60 s.

### C-03 — consider — `desktop/src-tauri/tauri.conf.json:14`

`"csp": null` — WebView sem CSP. Hoje `desktop/app/js/app.js` não tem `innerHTML`,
`outerHTML`, `document.write` nem `eval` (grep) e não tem `setRequestHeader`, então não há
sink de injeção; mas a S4 introduz reescrita de playlist e a janela carrega
`window.__TVCOMUM_PONTE__`. **Sugestão**: CSP na S4 (`default-src 'self'; script-src 'self';
connect-src 'self' http://127.0.0.1:*; img-src 'self' data: http://127.0.0.1:*;
media-src 'self' http://127.0.0.1:*`), validando hls.js sob ela. Nota correlata para S2/S4: a
ponte não tem rota `OPTIONS`, e `Range` não é cabeçalho CORS-safelisted — um XHR com `Range`
dispararia preflight que hoje dá 404 sem CORS (não afeta S1: `<video>`/`<img>` são no-cors e
`app.js` não usa `setRequestHeader`).

### C-04 — consider — `desktop/src-tauri/src/seam/cors.rs:12` + `THREAT_MODEL.md` (linha S1/T-04)

Pedido **sem** `Origin` é aceito (`None => Some(Vec::new())`). Consequência: uma página
qualquer ainda alcança `/p` via `<img src>`/`fetch(…,{mode:'no-cors'})` (navegador não manda
`Origin` em GET no-cors) — não lê a resposta (sem ACAO), o filtro de IP continua valendo, mas
(a) pode queimar as 24 vagas por até 30 s (503 para o app, ver C-02) e (b) usa a ponte como
retransmissor de URL pública a partir do IP do usuário. Explorabilidade é baixa: a porta é
efêmera e aleatória (65 535) e não é anunciada fora do processo. **Não é** o item excluído
"ausência de token" — a decisão de projeto (sem `Origin` = cliente local, paridade com
`ponte.py`) está certa; o que falta é **registrar isso na lista de riscos residuais** do
`THREAT_MODEL.md`, cuja linha S1/T-04 dá a entender que página web está inteiramente coberta.

### C-05 — consider — `README.md:85` e `specs/security/REVIEW.md` §5

Números de teste defasados: README diz "seam Rust (24 testes)" e o REVIEW diz "27 verdes
(7 unitários + 20 de integração)"; o `cargo test` real dá **28** (8 unitários + 20 de
integração). Ajustar (ou remover o número do README, que envelhece).

### C-06 — consider — `.gitignore` / `desktop/src-tauri/gen/schemas/*.json`

`gen/schemas/desktop-schema.json` e `macOS-schema.json` (2 400 linhas cada) e
`acl-manifests.json`/`capabilities.json` estão versionados; no template Tauri v2
`gen/schemas` é gerado e ignorado. **Sugestão**: `desktop/src-tauri/gen/schemas/` no
`.gitignore` (higiene de diff; sem impacto de segurança).

### C-07 — consider — `desktop/src-tauri/src/seam/mod.rs:66` / `fetch.rs:203` (SEC-001 sem teste)

A correção do SEC-001 (`cfg!(debug_assertions)`) está **correta e verificada por mim em build
de release**: com `TVCOMUM_PONTE_TEST_PUBLIC=192.168.0.1` → `403 a ponte só busca endereços da
internet`; com `TVCOMUM_PONTE_TEST_MAP=http://x.test=…` → `502` (mapa ignorado, stub não
chamado); e `grep -c TVCOMUM_PONTE_TEST` no binário release → **0** (as strings nem ficam no
binário). O que falta é **teste automatizado**: o smoke roda o binário de **debug**
(`tests/test_desktop.py:105` → `target/debug/tvcomum-ponte`), então uma regressão futura (ex.:
trocar `cfg!` por `#[cfg]` mal aplicado, ou um gancho novo sem guarda) passaria verde.
**Sugestão**: passo de CI que compila `--release --bin tvcomum-ponte` e afirma os dois casos
acima.

## 3. O que verifiquei

**Comandos rodados (todos verdes):**

| Comando | Resultado |
|---|---|
| `/opt/homebrew/bin/cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | limpo (`Finished dev profile`) |
| `/opt/homebrew/bin/cargo test --manifest-path desktop/src-tauri/Cargo.toml` | 28/28 (`20 passed` em `tests/seam.rs` + 8 unitários) |
| `python3 tests/test_desktop_copy.py` | `17 verificações, 0 falharam` |
| `CHROME=… .venv/bin/python3 tests/test_desktop.py` | `10 verificações, 0 falharam` (ponte `127.0.0.1:53251`, stub `127.0.0.1:53250`) |
| `CHROME=… sh tests/rodar-todos.sh` | `testes com falha: 0` (rodada final com todas as suítes) |

Observação de ambiente: `python3` do Homebrew não tem Playwright; o smoke precisa do
`.venv/bin/python3` (o README/AGENTS dizem `python3 tests/test_desktop.py`, o que falha com
"falta o playwright" se o venv não estiver na frente do PATH). Vale ajustar o comando na doc
(consider, não listado acima por ser ruído de doc).

**Sondas adversariais executadas contra o binário `tvcomum-ponte` (debug), com cliente HTTP cru:**

| Sonda | Resultado |
|---|---|
| `HTTP_PROXY=http://127.0.0.1:52970` + `/p?u=http://93.184.216.34/` | **200 com o corpo do proxy**; proxy logou `GET http://93.184.216.34/` → M-01 |
| `http://[::1]/`, `http://[2606:4700:4700::1111]/` | **502** `falha_busca` (esperado 403; ponte.py dá 403) → S-01 |
| `http://0.0.0.1/`, `http://0.1.2.3/` | **502** (aceito como público; ponte.py dá 403) → S-02 |
| `http://[::ffff:127.0.0.1]/`, `http://[::127.0.0.1]/`, `http://[fec0::1]/`, `http://[64:ff9b::7f00:1]/`, `http://[2002:7f00:1::]/` | 502 (não chegam à checagem por S-01; `ipv6_publico` os aceitaria) → S-01/S-03 |
| `http://0177.0.0.1/`, `http://2130706433/` | **403** — o parser do `url` normaliza IPv4 não decimal antes da checagem. Confirmado, sem contorno |
| `http://169.254.169.254/`, `http://100.64.0.1/` | 403 |
| `GET /p?u=…` **sem `Host`** (HTTP/1.0 e HTTP/1.1) | passa pelo portão (403 só pelo IP) → C-01 |
| `Host` duplicado (local primeiro / atacante primeiro) | aceito / 403 → C-01 |
| `Host: LOCALHOST:<porta>`, `Host: [::1]:<porta>` | aceitos; `Host: localhost.:<porta>` → 403 |
| `/p?u=%FF` (UTF-8 inválido na query) | 403 com a mensagem do contrato (sem vazar detalhe do parser) |
| 24 clientes pendurados sem ler a resposta (corpo 200 MB) | 25º pedido: 503 em t=2 s e t=20 s; **200 em t=40 s**; 200 após fechar → C-02 (T-08 OK) |
| `grep -rn unsafe desktop/src-tauri/src desktop/src-tauri/tests` | vazio (zero `unsafe`) |
| `grep -rn Allow-Origin desktop/src-tauri/src` | só o comentário de `cors.rs`; nunca `*` |
| `grep -rn "no_proxy\|\.proxy(" desktop/src-tauri/src` | vazio (origem de M-01) |
| `cargo build --release --bin tvcomum-ponte` + `HTTP_PROXY=…` | **200 `proxy-ok`** — M-01 também no release |
| binário release + `TVCOMUM_PONTE_TEST_PUBLIC=192.168.0.1` / `TEST_MAP=http://x.test=…` | `403` / `502` (ganchos ignorados) e `strings … \| grep -c TVCOMUM_PONTE_TEST` → **0** (SEC-001 confirmado) |
| `grep -rn innerHTML\|eval(\|document.write desktop/app/js/app.js` | vazio (sem sink de injeção) |
| `grep -rn setRequestHeader desktop/app/js/app.js` | vazio (sem preflight em S1) |
| `grep -rn "127.0.0.3" desktop/src-tauri --include=*.rs` | ausente → S-04 |
| `ponte.py 8791` + `/p?u=http://[::1]:9/x` e `/p?u=http://0.0.0.1/` | 403 nos dois (referência para S-01/S-02) |

**Arquivos lidos por inteiro:** `seam/mod.rs`, `seam/fetch.rs`, `seam/servidor.rs`,
`seam/cors.rs`, `lib.rs`, `main.rs` (4 linhas), `bin/tvcomum-ponte.rs`, `Cargo.toml`,
`tauri.conf.json`, `capabilities/default.json`, `tests/seam.rs`, `tests/common/mod.rs`,
`tests/test_desktop.py`, `tests/test_desktop_copy.py`, `desktop/app/index.html`,
`js/config.js`, `js/desktop.js`, `AGENTS.md`, `CONVENTIONS.md`, `README.md` (diff),
`.github/workflows/test-build-release.yml`, `.gitignore`, `specs/adr/0001-…`,
`specs/security/REVIEW.md`, `specs/security/epics/e01/THREAT_MODEL.md`,
`specs/verifications/AUDIT-e01-s1.md`, `specs/epics/e01-casca-desktop/e01s02-ponte-rust.md`,
`e01s02-tasks.yaml`, `orsay/ponte.py` (linhas 56–345), diff de `tests/test_ponte.py`.
**Fontes de terceiros lidas** para fundamentar M-01/C-02: `reqwest-0.13.5`
(`async_impl/client.rs` 405-430 e 1425-1452, `async_impl/body.rs`, `async_impl/response.rs`,
`proxy.rs` 505-560, `Cargo.toml` features) e `hyper-util-0.1.22/src/client/proxy/matcher.rs`.

**O que confirmei estar correto (ataque sem sucesso):**

- **Fixação de IP por salto** (fora M-01): `Policy::none()`, cliente **novo por salto**
  (`cliente_fixado` dentro de `um_salto`) → sem reuso de pool, sem *connection coalescing*
  (e a feature `http2` nem está ligada); `conferir_enderecos` exige **todos** os A/AAAA
  públicos; o literal IPv4 é checado antes de conectar; `url.join` + revalidação de esquema
  a cada salto (`http`/`https` só) e teto de 5 saltos verificado (`publico_teto_de_saltos`);
  303 → GET sem `Range` verificado; `resolve(host, endereco)` preserva SNI/certificado
  (rustls, sem `danger_accept_invalid_certs` em nenhum lugar).
- **Injeção de cabeçalho**: CR/LF/NUL em `ua`/`ref` → 403 antes de montar o pedido
  (`fetch.rs:196-202` + teste). Valores de cabeçalho do upstream passam por
  `HeaderValue::from_str` e só os 10 nomes de `CABECALHOS_REPASSADOS` são repassados — sem
  `set-cookie`, sem ACAO vindo do upstream, sem smuggling. Nada de `ua`/`ref`/`u` é ecoado
  em corpo de resposta (erros são literais estáticos, `text/plain`).
- **CORS**: só as 3 origens do Tauri são ecoadas, com `Vary: Origin`; origem estranha → 403
  sem ACAO; `/` e 404 não mandam ACAO. `origem_do_app` compara ignorando caixa
  (`eq_ignore_ascii_case`), então `TAURI://localhost` é aceito e o valor **ecoado é a string do
  cliente** (`o.trim()`) — a comparação já garante que ele é igual a uma das 3 origens, então
  não há como ecoar valor arbitrário; só é um eco desnecessário da caixa original (um
  navegador real nunca manda essa variação, e a comparação de `Origin` no browser é
  byte-exata, então o pior caso é uma resposta inútil). Sem impacto de segurança.
- **Limite de conexões**: a vaga é obtida **depois** do portão de Origin/Host (origem
  recusada não consome vaga) e vive no stream do corpo, liberada ao fim/erro/drop; HEAD
  libera na hora; o deadline de 30 s do reqwest fecha o caso de cliente parado (C-02).
- **Vazamento em erro/log**: 502 é literal fixo (teste `fetch_erro_502_generico_sem_vaza_rede`
  cobre "refused", "Errno" e o IP); `linha_json` escapa `\`, `"`, CR/LF e trunca a URL em 120
  (`mod.rs:126-146`), formato de uma linha em stderr.
- **Cópia do front-end**: `app.js`/`style.css` idênticos byte a byte ao Orsay, `hls.min.js`/
  `hls.LICENSE` idênticos ao Tizen, `index.html` sem tags Samsung, ordem dos scripts conferida
  (17/17), `desktop.js` ES5 sem `let/const/arrow` (17/17).
- **Overlay de teclado** (dúvida 5 do autor): `desktop.js` usa `addEventListener` registrado
  antes de `document.onkeydown = onKey` (`app.js:1804`), e 70/122 não são teclas tratadas por
  `onKey` (cai no `return` sem `preventDefault`) → sem conflito de ordem; `requestFullscreen`
  dentro de handler de teclado é gesto de usuário válido; smoke confirma "F chama
  requestFullscreen" e "setas continuam funcionando depois do F".
- **Injeção no script de inicialização** (T-10): `format!("window.__TVCOMUM_PONTE__ = '{}';", ponte.base)`
  com `base` montada de `u16` — nenhum texto externo entra.
- Smoke Playwright: intercepta tudo (`pg.route('**/*')`), aborta e conta qualquer pedido que
  não seja `http://tauri.localhost/` nem a ponte, e afirma `nenhum pedido direto a host externo`;
  sobe a ponte **real** (não um mock); 10/10.

## 4. Riscos residuais / dúvidas

1. **`--disable-features=LocalNetworkAccessChecks` no smoke (dúvida 4 do autor).** O risco está
   registrado no `THREAT_MODEL.md` (T-15) e o README diz "ainda não funciona nesta fatia:
   Linux (S6)", mas **não** está na lista "Riscos residuais aceitos" do threat model nem na
   seção de riscos conhecidos do README. Continuo sem saber se o WebView2 (Windows) bloqueia
   `http://tauri.localhost` → `http://127.0.0.1:<porta>`; se bloquear, o app no Windows nasce
   sem rede e só S5 descobre. Sugiro: (a) registrar em "riscos residuais aceitos"; (b) já deixar
   `additional_browser_args("--disable-features=LocalNetworkAccessChecks")` condicional ao
   Windows, ou um teste manual documentado em S1.
2. **Não comprovei WKWebView/macOS.** O smoke roda Chrome; o app real usa WKWebView. A
   afirmação "WKWebView não aplica a regra" está justificada por conhecimento geral, não por
   evidência deste repositório (nenhum teste com o app Tauri de verdade). `pnpm --dir desktop
   tauri dev` não foi executado nesta revisão (exigiria Rust + janela).
3. **Release build compilado e sondado**: SEC-001 confirmado (ganchos ignorados e strings
   ausentes do binário); o que falta é só o teste automatizado (C-07). O que **não** comprovei
   em runtime foi o app Tauri completo (`pnpm --dir desktop tauri dev`) e o WebView2/WKWebView.
4. **M-01 depende de ambiente**, então máquinas sem proxy passam; é justamente por isso que
   passa despercebido em revisão e em CI. Não testei `HTTPS_PROXY`/`ALL_PROXY` isolados (só
   `HTTP_PROXY`), mas o matcher é o mesmo e `from_env()` lê os três.
5. **`conferir_enderecos` e múltiplos A/AAAA**: exige todos públicos (bom); não há mitigação de
   "o único IP público é do atacante e o resto é CDN" — fora de escopo.
6. **Sem limite de tamanho de corpo** na ponte (o repasse é em fluxo, sem buffer, então não há
   risco de memória); quem consome é que precisa se limitar (`app.js` tem timeouts de 45 s/90 s).
   A reescrita HLS da S4 vai precisar do `MAX_PLAYLIST` do `ponte.py` — anotado para S4.
7. **Paridade a conferir na S4** (dúvida 6 do autor): reescrita HLS (`hls=1` hoje é aceito sem
   efeito — declarado em §6k/§13 do AC e no README, OK), rotas do AcervoTV (declaradas fora de
   escopo no §18), e o `TIMEOUT_CLIENTE` (C-02). Nada mais de `ponte.py` ficou de fora sem
   declaração de adiamento.
8. **Porta em stdout** e `--imprimir`: uso de teste, já registrado como risco residual.
9. **`differential` contínuo**: hoje os testes Rust e o `test_ponte.py` são dois universos; o
   caso IPv6 literal (S-01) mostra que paridade só se mantém com teste diferencial real. Vale
   um caso comum executando os dois binários com a mesma lista de URLs e comparando status.
