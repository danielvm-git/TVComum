# Revisão independente A — rodada 3 — fatias S2 a S5 (e02–e05, alvo desktop)

Revisor **A** (dupla-cega, rodada 3). Worktree `/tmp/audit-s2s5`, branch
`fix/s2-s5-review`, `HEAD` = `d4d8260` (respostas em `123d8f5`, merge do PR #5 em `10d4b55`,
evidência de CI em `d4d8260`). Alvo desta rodada: `git diff 1cc8c16..HEAD` lido contra a minha
rodada 2 (`specs/verifications/REVIEW-S2-S5-A-r2.md`) e contra o brief
(`specs/verifications/REVIEW-BRIEF-s2-s5.md`). Revisão somente-leitura: nenhum arquivo do
repositório foi alterado; o único artefato escrito foi este
`specs/verifications/REVIEW-S2-S5-A-r3.md`. (Não li `REVIEW-S2-S5-B*.md`.)

---

## 1. Veredito

**PASS — nota 94 / 100.**

Os três achados que decidiam a rodada 2 estão **corrigidos e medidos**:

- **M-1 (flake de `tests/vagas.rs`)**: corrigido pela causa raiz (opção 1 da minha rodada 2):
  `ocupar_vagas` agora lê a linha de status de cada uma das 24 conexões cruas antes de sondar
  (`tests/vagas.rs:54-64` + `ler_linha` em `:39-49`), então as 24 vagas estão comprovadamente
  ocupadas quando o teste pede o 503, e `ponte_com_prazo` subiu para 3 s (`:90`) para cobrir a
  abertura dos 24 pedidos. **0 falhas em 40 execuções isoladas do binário `vagas-1938ef868e94c7b9`**
  (inclui 4 processos em paralelo e 10 execuções com `--test-threads=1`), **0 falhas em 5
  execuções completas do `cargo test`** e 0/10 em `seam` e 0/10 em `seam_servidor`.
- **S-1 (sniff HLS com prazo → playlist crua)**: corrigido no caminho que apontei
  (`entrega.rs:60-72`: `terminou.is_none() && hls::eh_playlist(&buf)` → **502** em texto puro com
  CORS, sem entregar bytes parciais; o log é `warn`/`falha_busca`/`playlist sem fim`), com teste
  novo/reescrito `sniff_hls_gotejando_vira_502_no_prazo` (`tests/vagas.rs:109-129`) que passa e
  verifica 502 em < 4 s com `prazo = 500 ms`.
- **S-2 (linha vazia zerava `proxima_eh_playlist`)**: corrigido em `hls.rs:103-105`
  (`return (linha.to_string(), proxima)`), restaurando a paridade com `orsay/ponte.py`.

Além disso, o commit `123d8f5` refatorou bem: `servidor.rs` caiu de 290 para **215** linhas com
a extração de `seam/entrega.rs` (163), `seam/fetch.rs` (291) e `seam/mod.rs` (297) continuam
abaixo de 300; os 27 testes de seam foram só divididos (`seam.rs` 6 + `seam_publico.rs` 12 +
`seam_servidor.rs` 9 = 27, mais 12 unit, 1 proxy e 2 vagas = **42**); `cors.rs` ganhou newline no
fim; `cargo fmt --check` limpo; clippy limpo; suítes Python 17/20/12 e `rodar-todos.sh` com
`testes com falha: 0`; `actionlint` exit 0. O CI verde citado na evidência da e05 foi
**conferido por `gh run view 51361761529`** (`conclusion: success`, `headSha 10d4b55` — o próprio
commit de merge). O merge `10d4b55` preservou os dois lados (workflow final tem `concurrency`,
timeouts do apt, `needs: [test, desktop]` e não tem mais `continue-on-error`).

O que impede nota máxima (não bloqueia o PASS): **1 should-fix** de evidência/ledger
desatualizada depois de `123d8f5` e **9 consider** (quase todos os *consider* das rodadas 1/2 que
seguem abertos, mais um resíduo de endurecimento do *sniff*). Nenhum gate falha, nenhum arquivo
proibido foi tocado (`tizen/`, `orsay/`, `desktop/app/js/app.js` intocados), nenhum rodapé de IA
nos commits.

Distribuição: **0 must-fix, 1 should-fix, 9 consider**.

---

## 2. Findings

### Should-fix

#### S-1 — should-fix — evidência de verify-work desatualizada depois de `123d8f5` (e04 cita teste que não existe mais; e02/e03 com contagem antiga)

- **Onde:**
  - `specs/verifications/e04s01-verify.yaml:26-29`: `actual: "ok (sniff_hls_gotejando_comeca_a_entregar_no_prazo)"`
    e `expected: "o corpo começa a chegar dentro do prazo, sem segurar a vaga"` — mas esse teste
    **não existe mais**: em `desktop/src-tauri/tests/vagas.rs:109` ele virou
    `sniff_hls_gotejando_vira_502_no_prazo`, e o comportamento agora é **502** (não "corpo começa a
    chegar"). A linha 7/38 também usa `cargo test --test vagas` sem `--manifest-path` (não roda
    do root do worktree).
  - `specs/verifications/e02s01-verify.yaml:19,42` e `e03s01-verify.yaml:42`: dizem
    `10 checagens` / `output_tail: "10 verificações, 0 falharam"`; hoje `tests/test_desktop_play.py`
    imprime **12 verificações, 0 falharam** (o `123d8f5` acrescentou o check de PageDown e o de
    filtro combinado, `tests/test_desktop_play.py:125-129,143-145`).
- **Cenário concreto:** quem seguir a evidência da e04 procura um teste inexistente e uma
  promessa que foi deliberadamente trocada por 502; quem auditar a e02/e03 vê contagem que não
  bate com a execução atual (mesmo tipo de desvio que a rodada 1 cobrou no ledger).
- **Correção:** em `e04s01-verify.yaml` trocar `expected`/`actual` para "playlist HLS que goteja
  no *sniff* vira 502 dentro do prazo (sem entregar bytes crus)" e citar
  `sniff_hls_gotejando_vira_502_no_prazo`, e incluir `--manifest-path desktop/src-tauri/Cargo.toml`
  nos comandos; em `e02s01-verify.yaml`/`e03s01-verify.yaml` atualizar para 12 verificações (ideal:
  reexecutar `python3 tests/test_desktop_play.py` e colar o `output_tail` real com novo
  `captured_at`). Não bloqueia: é documentação de evidência, os gates estão verdes.

### Consider

#### C-1 — consider — resíduo do *sniff*: timeout **antes** de a playlist ser reconhecida ainda repassa bytes crus

- **Onde:** `desktop/src-tauri/src/seam/entrega.rs:60` (`if terminou.is_none() && hls::eh_playlist(&buf)`)
  e `entrega.rs:79-90` (`sniff`).
- **Cenário concreto:** upstream responde 200 + `Content-Type: application/vnd.apple.mpegurl` (ou
  caminho `.m3u8`, que liga `dica`) e **não manda nada** por `prazo` (60 s em produção, 500 ms no
  teste). `sniff` devolve `None` com `buf` vazio (ou só `#EXTM3U\n`, sem `#EXT-X-`); a condição de
  502 exige `eh_playlist(&buf)` verdadeiro, então cai em `repassar(...)` e o fluxo cru segue ao
  cliente. Quando o upstream então manda o resto da playlist com URLs absolutas, elas não foram
  reescritas — é a mesma classe do S-1, só trocando "goteja no meio" por "demora o primeiro byte".
- **Por que consider e não must-fix:** na prática o consumidor HLS do app é o `hls.js` com
  `manifestLoadingTimeOut: 10s` e `manifestLoadingMaxRetry: 1` (defaults em
  `desktop/app/js/vendor/hls.min.js`, `desktop.js` só seta `lowLatencyMode`), então uma resposta
  cujos cabeçalhos só saem depois de 60 s é abortada pelo próprio `hls.js` bem antes de receber
  byte algum; e o `REVIEW-e02-e05.md` registra que "se nunca foi playlist, o prefixo lido segue
  para o cliente como antes". É uma brecha de endurecimento (valeria para um cliente que esperasse
  > 60 s, p.ex. HLS nativo do WKWebView se `Hls.isSupported()` for falso), não um caminho que
  entregue playlist crua ao player hoje.
- **Correção (1 linha):** em `entregar_ou_reescrever`, tratar **todo** `terminou.is_none()` como 502
  (estamos dentro de `talvez`; um upstream que estourou o prazo no *sniff* não deve ser repassado
  cru) — ou, mais conservador, 502 quando `terminou.is_none()` e `!buf.is_empty() || dica ||
  tipo_mpegurl`. Ajustar o comentário do `REVIEW-e02-e05.md` e, se quiser, um caso de teste
  (`sem_fim`/stub que não manda nada por > prazo em `.m3u8`).

#### C-2 — consider — `hls::linha_reescrita` corrigido (S-2) mas sem teste de linha vazia

- **Onde:** `desktop/src-tauri/src/seam/hls.rs:103-105` (correto) vs `hls.rs:198-231` (os três
  testes unitários não têm linha em branco entre `#EXT-X-STREAM-INF` e a URI).
- **Cenário:** uma regressão futura no `return (linha.to_string(), proxima)` não é pega por
  nenhum teste (o bug original passou por isso).
- **Correção:** acrescentar um `#[test]` com `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n\nvariante?id=1\n`
  e conferir que a URI da variante sai embrulhada com `hls=1`. Cosmético.

#### C-3 — consider — prazo do *sniff* continua por fase (pior caso 2 × `prazo`)

- **Onde:** `desktop/src-tauri/src/seam/entrega.rs:79-90` (duas chamadas a
  `hls::ler_ate_com_prazo(..., prazo)` com o `prazo` cheio cada uma) — era o C-1 da rodada 2.
- **Cenário:** upstream manda 64 KiB (fase 1 encerra sem timeout) e depois goteja na fase 2: a
  vaga fica com o *sniff* até 60 s + 60 s antes do primeiro byte ao cliente, embora
  `PRAZO_CLIENTE` (`seam/mod.rs:25`) seja 60 s. Continua limitado e agora vira 502 no estouro.
- **Correção:** deadline único (`Instant::now() + prazo` + `timeout_at`) ou passar o prazo
  restante para a fase 2.

#### C-4 — consider — `resposta_de_falha` continua com `evento` duplicado em `motivo` no log JSON

- **Onde:** `desktop/src-tauri/src/seam/servidor.rs:200-214` (`log_json("warn", evento, url_log,
  Some(status.as_u16()), evento)`), C-2 da rodada 2.
- **Cenário:** Log de 403/502 perde o `motivo` descritivo (`"endereco ou esquema"` / `"rede"`);
  `evento` e `motivo` são a mesma string (`"recusado"`/`"falha_busca"`). Status e corpo estão
  corretos; o 502 novo do *sniff* (`entrega.rs:62-68`) esse sim usa `evento` e `motivo`
  distintos (`"playlist sem fim"`).
- **Correção:** voltar o `motivo` específico na tupla do `match`.

#### C-5 — consider — `entregar_ou_reescrever` com 38 linhas (regra 4–20 do `CONVENTIONS.md`)

- **Onde:** `desktop/src-tauri/src/seam/entrega.rs:38-77` — cresceu de 18 (rodada 2) para 38 com o
  bloco do 502. Também passam de 20: `hls.rs:95` (24), `servidor.rs:104` (23), `servidor.rs:129`
  (23), `fetch.rs:48` (21), `fetch.rs:149` (25), `mod.rs:151` (23); destes, só
  `entregar_ou_reescrever` piorou nesta rodada (vários já existiam em `1cc8c16`).
- **Correção:** extrair o bloco do 502 para um helper `resposta_sem_fim(cli.cors)` (ou o `if` de
  reescrita) e deixar `entregar_ou_reescrever` ≤ 20. Cosmético; `servidor.rs` mesmo com a
  função grande está em 215/300.

#### C-6 — consider — `epic.yaml` da e05 ainda fala em `continue-on-error`, que não existe mais no workflow

- **Onde:** `specs/epics/e05-windows-ci/epic.yaml:7-8` ("job com continue-on-error enquanto o BUG
  estiver aberto") vs `.github/workflows/test-build-release.yml` (o `package` é Windows sem
  `continue-on-error`; o macOS virou `package-macos` com `if: vars.MACOS_CI == '1'`). C-3 da
  rodada 2 está de fato resolvido no workflow; só o texto do epic ficou defasado. Idem o rótulo
  "package (windows-latest)" na evidência da e05 (o job agora se chama só `package`).
- **Correção:** atualizar o `note` do epic (e a evidência da e05) para "macOS atrás de
  `vars.MACOS_CI`; Windows bloqueante sem `continue-on-error`".

#### C-7 — consider — ledger/rastros que continuam ausentes (C-4 da rodada 2)

- **Onde:** `specs/verifications/REVIEW-BRIEF-s2-s5.md:45` ainda cita
  `specs/verifications/AUDIT-S1-S5-2026-12-23.md`, que não existe em `specs/` nem no histórico
  (só aparece no próprio brief e nos pareceres); a S6 continua só como linha em
  `specs/state.yaml:73`, no comentário novo de `specs/release-plan.yaml:8` e em
  `specs/product/SCOPE_LATEST.yaml`, sem capsule/epic nem BUG de escopo; não há BCP-e02..e05 (a
  e01 tem `BCP-e01-2026-12-22.md` e `execution-status.yaml` diz "BCPs recontados").
- **Cenário:** agente que siga o brief procura arquivo inexistente; a pendência da S6 não
  aparece como item acionável no `release-branch`.
- **Correção:** registrar a S6 como epic `status: todo` (ou BUG-007 de escopo) e ajustar/remover a
  citação ao AUDIT no próximo brief.

#### C-8 — consider — *consider* da rodada 1 que seguem abertos (nenhum bloqueia)

Reconferidos no HEAD:
- **C-2 (r1)** — `desktop/app/js/desktop.js:65-67`: `pelaPonte` lê `window.__TVCOMUM_PONTE__` cru
  (sem normalizar barra final), 2ª fonte para o valor que `app.js` normaliza; hoje `lib.rs:11`
  injeta sem barra.
- **C-3 (r1)** — `<img src>` com `http://` (`app.js:615,1651`) via `viaPonte` (que só embrulha
  `https:`); logo `http://` de logo/fonte não passa pelo seam; continua fora do `THREAT_MODEL`.
- **C-4 (r1)** — `tests/test_desktop_play.py` ainda não tem canal HLS `http://`/`m3u8` (o ramo HLS
  do overlay só é exercitado em `test_desktop.py`).
- **C-5 (r1)** — `tests/desktop_harness.py:74-82` (`subir_ponte`) não valida que
  `stdout.readline()` devolveu `http://127.0.0.1:...`; se o binário morrer, `base = ''` e o
  `roteador` deixa tudo passar (`url.startswith('')` é sempre true).
- **C-6 (r1)** — `tests/test_webview2.py` melhorou nesta rodada (`sys.argv` validado `:20-21`,
  `PERFIL` limpo no `finally`, `shots` relativo a `ROOT`, `evaluate` protegido), mas
  `finish([])` (`:90`) ainda ignora `pageerror`/console (os `avisos` só saem em diagnóstico).
- **C-7 (r1)** — CI sem trinco que prove que o binário de release publicado não contém
  `remote-debugging-port`; `smoke-cdp` continua não-default, fora dos instaladores (upload antes
  do rebuild).
- **C-8 (r1)** — cliente que lê devagar (1 pedaço a cada < 60 s) continua segurando a vaga; o
  `THREAT_MODEL` registra só o resíduo do **upstream** que goteja.

#### C-9 — consider — nits de forma/evidência pré-existentes

- `specs/verifications/e01s01-verify.yaml:19` (S1, pré-existente) continua YAML inválido
  (`mapping values are not allowed here`); só ele falha no `safe_load_all` dos `specs/**/*.yaml`.
- `specs/verifications/e04s01-verify.yaml:13,16` usa clippy como "typecheck" e de novo como
  "lint"; `e04s01-tasks.yaml:10,15` usa `cargo test` inteiro como `verify:` da tarefa 1.

---

## 3. O que verifiquei

### 3.1 Comandos (PATH=`/Users/danielvm/Developer/TVComum-fork/.venv/bin:/opt/homebrew/bin:$PATH`, CHROME=`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`)

| Comando | Resultado |
|---|---|
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | **OK** — `Finished dev profile`, zero warning. |
| `cargo fmt --manifest-path desktop/src-tauri/Cargo.toml -- --check` | **OK** — exit 0. |
| `cargo check --manifest-path desktop/src-tauri/Cargo.toml --features smoke-cdp` | **OK** — `Finished dev profile` (1.85 s). |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **OK** — 12 (lib) + 1 (proxy) + 6 (`seam`) + 12 (`seam_publico`) + 9 (`seam_servidor`) + 2 (`vagas`) = **42 passaram**; repetido **5×**, 0 falhas. |
| `vagas-1938ef868e94c7b9` (binário do teste) **40×** em loop | **OK** — `falhas=0/40` (mesmo binário/seed da rodada 2). |
| `vagas` 4 processos em paralelo + 10× `--test-threads=1` | **OK** — 0 falhas. |
| `cargo test --test seam` 10×; `--test seam_servidor` 10× | **OK** — 0/10 em ambos (`limite_conexoes` sem flake). |
| `python3 tests/test_desktop_copy.py` | **OK** — 17 verificações, 0 falharam (inclui `desktop.js` 86 linhas, ES5). |
| `python3 tests/test_desktop.py` | **OK** — 20 verificações, 0 falharam. |
| `python3 tests/test_desktop_play.py` | **OK** — 12 verificações, 0 falharam (2 a mais que a rodada 2: PageDown e filtro combinado). |
| `sh tests/rodar-todos.sh` | **OK** — `25 verificações, 0 falharam`, `erros de página: []`, `testes com falha: 0`. |
| `actionlint .github/workflows/test-build-release.yml` | **OK** — exit 0. |
| `yaml.safe_load_all` em `specs/**/*.yaml` | Só `e01s01-verify.yaml` (pré-existente) falha; os demais fazem parse (inclui o `ci_run` novo da e05). |
| `gh run view 51361761529 --json conclusion,headSha,displayTitle` | **OK** — `success`, `headSha 10d4b556d8c1d74673088d72b248f3c60f54e088` ("fatias S2 a S5…"): a evidência de CI da e05/BUG-006 é real e cobre o merge. |
| `git diff --name-only 1cc8c16..HEAD \| grep -E '^(tizen\|orsay)/'` | **vazio** — alvos intocados. |
| `git diff --name-only 1cc8c16..HEAD -- desktop/app/js/app.js desktop/app/css/style.css` | **vazio** — `app.js` byte a byte igual. |
| `git log --format='%h %s%n%b' 1cc8c16..HEAD \| grep -iE 'co-authored\|generated\|🤖\|\bAI\b\|claude'` | **vazio** — sem rodapé de IA; commits convencionais em pt-BR. |
| tamanho de arquivos (`wc -l`) e funções >20 linhas (script) | `servidor.rs` 215, `entrega.rs` 163, `fetch.rs` 291, `mod.rs` 297, `cors.rs` 68, `fluxo.rs` 73, `hls.rs` 233; testes novos todos <300 (`seam_publico.rs` 247, `seam_servidor.rs` 235, `stub.rs` 236, `mod.rs` 126, `vagas.rs` 129); funções >20 em `src/` listadas em C-5. |

### 3.2 Rodada 2 → HEAD

| Achado (r2) | Situação | O que conferi |
|---|---|---|
| **M-1** flake `cliente_parado_libera_a_vaga` | **Corrigido** | `tests/vagas.rs:54-64` lê a linha de status de cada conexão crua (`ler_linha`, `:39-49`) antes da sondagem; `ponte_com_prazo(3s)` (`:90`, commit `4717eb8` via merge `10d4b55`); 40/40 isolado + 4 paralelos + 10 serial + 5 `cargo test` completos = 0 falhas (era 5/36). |
| **S-1** *sniff* HLS → cru | **Corrigido no caminho apontado** (resíduo em C-1) | `entrega.rs:56-72`: `terminou.is_none() && hls::eh_playlist(&buf)` → 502 texto puro via `texto_com` (CORS de `cli.cors`), log `warn`/`falha_busca`/`playlist sem fim`; `vaga` é dropada no early return. `tests/vagas.rs:109-129` (`sniff_hls_gotejando_vira_502_no_prazo`) espera 502 em <4 s e passa. `REVIEW-e02-e05.md` registra a decisão. |
| **S-2** linha vazia zera `proxima_eh_playlist` | **Corrigido** (teste ausente, C-2) | `hls.rs:103-105` devolve `(linha.to_string(), proxima)`; o cálculo de `proxima` para `#EXT-X-STREAM-INF` e o `eh_hls` de `#EXT-X-MEDIA`/`#EXT-X-I-FRAME-STREAM-INF` inalterados; paridade com `ponte.py` restaurada. |
| **C-1** (r2) 2×prazo no *sniff* | **Aberto** (C-3) | `entrega.rs:79-90` segue com `prazo` cheio nas duas fases. |
| **C-2** (r2) `motivo` do log | **Aberto** (C-4) | `servidor.rs:213`. |
| **C-3** (r2) `continue-on-error` no macOS | **Resolvido no workflow** (texto do epic defasado, C-6) | Workflow final não tem `continue-on-error`; `package` (Windows) é bloqueante com `needs: [test, desktop]`; `package-macos` tem `if: vars.MACOS_CI == '1'` e `needs: [test, desktop]`. |
| **C-4** (r2) AUDIT ausente / S6 sem registro / BCP | **Parcial** (C-7) | `release-plan.yaml:8` cita S6 como "(sem epic)"; AUDIT continua inexistente e citado no brief. |
| **C-6** (r2) descrição do teste do *sniff* na evidência | **Aberto e pior** (S-1) | `e04s01-verify.yaml:26-29` agora cita teste que foi renomeado e expectativa que virou 502. |
| **C-7** (r2) newline em `cors.rs` / YAML da e01 | newline **corrigido**; **e01s01-verify.yaml continua inválido** (C-9) | `cors.rs` agora termina com `}` + `\n`. |

### 3.3 Regressões novas verificadas (123d8f5, 10d4b55, d4d8260)

- **Split `servidor.rs` → `seam/entrega.rs` + `servidor.rs`:** `entregar`, `entregar_ou_reescrever`,
  `sniff`, `repassar`, `resposta_hls`, `montar`, `aplicar_cors`, `aplicar_cabecalhos` migraram sem
  mudança de contrato (mesmos status/cabeçalhos; único acréscimo comportamental é o 502 do
  *sniff*). `talvez` continua `status==200 && !HEAD && (dica || tipo_mpegurl)`. `texto_com` e
  `Cors`/`Cliente` ficaram `pub(super)` corretamente. `preflight` e `cors::preflight` inalterados
  na semântica (204; private-network só com `true`; 403 sem CORS para origem estranha).
- **`fluxo.rs` / `Vaga` (T-08):** inalterado em relação à rodada 1 — `Vaga` por valor na
  `tarefa_de_envio`; saídas por `fluxo.next()==None`, `envio.closed()` ou `send_timeout` →
  `break` → drop do `Vaga`; sem `spawn` em cascata. O 502 do *sniff* devolve a vaga no drop do
  parâmetro; o rewrite HLS também (corpo em memória ≤8 MiB).
- **`fetch.rs`:** 291 linhas, sem novas condições; `cliente_fixado` mantém `.no_proxy()` e
  `resolver_dns`/`conferir_enderecos`/`literal` iguais; teste `proxy.rs` passa em processo próprio.
- **`cors.rs`:** `permitir` e `preflight` só reformatados; newline no EOF.
- **`mod.rs`:** só formatação e `mod entrega;`; 297 linhas (limite 300 — apertado, mas ok).
- **Split `tests/seam*.rs` + `tests/common/stub.rs`:** 27 testes de seam preservados
  (6+12+9); harness `ctx()` com `OnceLock`, stub em `127.0.0.2`/`::1` e `subir_stub_lan` como
  antes; `limite_conexoes` ainda com `sleep(250ms)` e 10/10 verde.
- **`tests/vagas.rs`:** `ocupar_vagas` determinístico; `sniff_hls_gotejando_vira_502_no_prazo`
  sem o antigo gasto de 3 s (`ler_linha` lê só a linha de status). O loop `ler_linha` tem
  `read_timeout` de 5 s e `assert` de `HTTP/1.1 200` — falha alto, não silencioso.
- **Workflow (merge `10d4b55` + `9a140ca`):** `concurrency` no workflow; `timeout-minutes` em
  `test` (15), `desktop` (20), `package` (25) e passo do apt (10) com `Acquire::Retries=2` e
  timeouts de 15 s; `needs: [test, desktop]` em `package` e `package-macos`; `smoke-cdp` continua
  recompilado **depois** do upload dos instaladores e o binário de smoke não é artefato;
  `permissions: contents: read` intacto; `actionlint` exit 0.
- **`lib.rs` `smoke-cdp`:** `janela()` só acrescenta `additional_browser_args` sob
  `#[cfg(all(windows, feature = "smoke-cdp"))]`, repetindo os defaults do wry
  (`--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection`,
  `--autoplay-policy=no-user-gesture-required`) + `--remote-debugging-port=9222`; feature sem
  `default`. `cargo check --features smoke-cdp` ok.
- **`tests/test_robustez.py` (merge):** troca o `sleep(3000)` por 700 ms + espera ativa da
  anotação (até 20 s) e polling de "sem internet"; rodou dentro de `rodar-todos.sh` com
  `testes com falha: 0`.
- **`tests/test_webview2.py`:** valida `sys.argv`, limpa `PERFIL`, grava em `tests/shots` a partir
  de `ROOT` (casa com o upload `tests/shots/webview2_home.png`), protege `evaluate`; ainda chama
  `finish([])` (C-8).
- **`d4d8260`:** só documentação (BUG-006 + `e05s01-verify.yaml:39` `ci_run` real, conferido por
  `gh`).

---

## 4. Riscos residuais / dúvidas

1. **Gate de teste de vaga agora é sólido, com uma margem:** `ponte_com_prazo(3s)` cobre a
   abertura sequencial das 24 conexões. Em runner de CI muito lento, se os 24 handshakes crus
   somarem >3 s, a primeira vaga expiraria antes da sondagem de 503. Medido aqui: 40/40 isolado,
   4 em paralelo, 10 serial e 5 `cargo test` completos sem falha; a margem real é de ordem de
   grandeza (cada handshake é local).
2. **Resíduo do *sniff* (C-1):** um upstream que demora > `prazo` antes de mandar o primeiro byte
   (ou só `#EXTM3U\n`) ainda cai em `repassar` cru. Hoje o `hls.js` (timeout 10 s < 60 s) aborta
   antes de receber bytes; um cliente que esperasse mais de 60 s (HLS nativo se `hls.js` não
   suportado) veria a playlist sem reescrita. Correção de 1 linha sugerida em C-1.
3. **Evidência desatualizada (S-1):** `e04s01-verify.yaml` cita teste extinto e descreve o
   comportamento pré-502; `e02/e03` dizem 10 verificações e a suíte imprime 12. Vale reexecutar e
   recapturar `output_tail`/`captured_at` para o ledger ficar coerente com o HEAD.
4. **`continue-on-error` não existe mais** (o risco da rodada 2 sumiu); no lugar, o macOS só roda
   com `MACOS_CI=1` e o instalador `.dmg/.app` segue não entregue pelo CI (BUG-006 aberto). A
   evidência do CI (run 51361761529) foi conferida por `gh` e é verde para `10d4b55`.
5. **Pendências de escopo/segurança de rodadas anteriores:** S6 sem capsule/BUG (C-7), `<img>`
   `http://` fora do seam (`app.js` usa `viaPonte` só para `https:`), cliente lento segurando
   vaga, `subir_ponte` sem validar o endereço e ausência de trinco contra `remote-debugging-port`
   em release. Nenhuma é regressão desta rodada.
6. **Tamanho:** `seam/mod.rs` (297) e `seam/fetch.rs` (291) estão a 3–9 linhas do teto de 300;
   `entregar_ou_reescrever` passou de 18 para 38 linhas. Qualquer acréscimo no servidor ou no
   fetch deve nascer em outro módulo.
