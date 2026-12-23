# Revisão independente A — rodada 2 — fatias S2 a S5 (e02–e05, alvo desktop)

Revisor **A** (dupla-cega, rodada 2). Worktree `/tmp/audit-s2s5`, branch
`claude/project-thread-a1qcbr`, `HEAD` = `0329dcf` (respostas em `de9ad7c` + `0329dcf`).
Alvo desta rodada: `git diff 4fb452f..HEAD` (as correções) lido contra `git diff 1cc8c16..HEAD`
(a entrega das S2–S5) e contra a minha rodada 1 (`specs/verifications/REVIEW-S2-S5-A.md`).
Revisão somente-leitura: nenhum arquivo do repositório foi alterado; o único artefato escrito
foi este `specs/verifications/REVIEW-S2-S5-A-r2.md`. (Não li `REVIEW-S2-S5-B*.md`.)

---

## 1. Veredito

**FAIL — nota 84 / 100.**

Os cinco should-fix da minha rodada 1 (S-1 ledger/evidência, S-2 `verify:` errado, S-3
`REVIEW-e02-e05.md`, S-4 *sniff* HLS sem prazo, S-5 tamanho de `servidor.rs`/`combinar_fluxo`)
estão **corrigidos** e os gates que rodei estão verdes (clippy limpo, **42 testes Rust**,
17/20/10 checagens Python, `rodar-todos.sh` com `testes com falha: 0`, `actionlint` exit 0).
A arquitetura da correção do T-08 (`seam/fluxo.rs` + `tarefa_de_envio` + `ler_ate_com_prazo`)
está correta e o `Vaga` volta de fato nos caminhos que testei.

**Mas o commit `de9ad7c` introduziu uma regressão em `tests/vagas.rs`: o teste P0
`cliente_parado_libera_a_vaga` ficou intermitente (~14%: falhou em 5 de 36 execuções
isoladas do binário de teste, sempre em `tests/vagas.rs:71`, "as 24 vagas deveriam estar
ocupadas").** O próprio commit alega "`vagas.rs` serializado + espera tolerante (S-05) — sem
flake"; a sonda desmente. Isso viola `[always-green]`/P0 (o teste está no Preflight e no CI) e
por si só derruba o PASS, mesmo com o restante muito melhor que na rodada 1.

Distribuição: **1 must-fix, 2 should-fix, 7 consider** (vários são os *consider* da rodada 1
que permanecem abertos, sem bloquear).

---

## 2. Findings

### Must-fix

#### M-1 — must-fix — `tests/vagas.rs:71` (`cliente_parado_libera_a_vaga`) é intermitente (~14%)

- **Onde:** `desktop/src-tauri/tests/vagas.rs:36-46` (`ocupar_vagas`) e `:49-60`
  (`espera_status`), usados em `:69-71`.
- **Cenário concreto (reproduzido):** `ocupar_vagas` escreve os 24 `GET` e retorna assim que o
  último `write!` termina; o servidor ainda está aceitando/despachando essas 24 conexões.
  `espera_status` começa **imediatamente** com um `common::pedir` de sondagem. Quando a
  sondagem é processada antes de uma das 24 conexões cruas, ela ocupa a 24ª vaga (segurando-a
  durante o `fetch /ok`), e a conexão crua que chega depois recebe **503** (é o
  `{"level":"warn","message":"limite","evento":"limite","status":503,"motivo":"conexoes"}`
  que aparece no log mesmo quando o teste falha) e **desiste**. Sobram 23 vagas ocupadas; a
  partir daí toda sondagem recebe 200 e o `assert!` de 503 em `:71` estoura depois de 3 s.
  O `prazo = 500 ms` (`:67`) estreita mais a janela: a vaga só fica ocupada entre a aquisição
  das 24 e os 500 ms do `send_timeout`.
- **Evidência (medida nesta máquina, binário `vagas-1938ef868e94c7b9`, sem carga):**
  - lote 1 (`for` de 3 via `cargo test`): **1 falha** (`1 passed; 1 failed`, 6.53 s);
  - lote 2 (12 execuções diretas do binário): **1 falha** (run 11, `panicked at
    tests/vagas.rs:71`, `test result: FAILED. 1 passed; 1 failed`, 6.69 s);
  - lote 3 (15 execuções diretas): **3 falhas** (runs 3, 11 e 13, sempre `:71`, 6.60–6.71 s);
  - lote 4 (15 execuções com `--nocapture`): **1 falha** (run 1; um único log `limite`/503,
    exatamente o descrito acima, e `cliente_parado_libera_a_vaga ... FAILED`);
  - `--test-threads=1` passou 5/5 (muda o escalonamento; não elimina a corrida).
  - Total: **5 falhas em 36 execuções (~14%)**; todas na mesma asserção (`:71`).
  - O teste irmão `sniff_hls_gotejando_comeca_a_entregar_no_prazo` não falhou em nenhuma
    execução (obs.: ele gasta ~3 s sempre, porque `ler_ate_bytes(..., 200, ...)` espera o
    timeout de 3 s: a resposta 200 + cabeçalhos + `#EXTM3U...` tem menos de 200 bytes).
- **Por que é regressão desta rodada:** o teste antigo (`4fb452f`) tinha
  `std::thread::sleep(Duration::from_millis(300))` **antes** da verificação de 503, o que
  deixava as 24 conexões ocuparem as vagas antes da sondagem. A reescrita em `de9ad7c`
  trocou o sleep por "sondar já" (`espera_status`) e criou a corrida; o comentário
  "tolera conexão ainda não contada pelo servidor" (`:48`) só cobre o caso "ainda não ocupou",
  não o caso "a sondagem roubou a vaga de uma conexão crua".
- **Regra violada:** `CONVENTIONS.md` §Always Green / P0 `[always-green]` (gate
  intermitente) e §Tests F.I.R.S.T ("Repeatable").
- **Correção (mínima e determinística):** antes de sondar 503, sincronizar com as 24 conexões
  sem roubar vaga. Duas opções:
  1. ler a **linha de status** de cada uma das 24 conexões cruas (`read` de ~1 byte/linha até
     `\n`, sem ler o corpo — o cliente continua "parado" para o `send_timeout`) e só então
     sondar; a conexão só escreve cabeçalhos depois de `pegar_vaga` + `fetch`, logo as 24
     vagas estão comprovadamente ocupadas;
  2. (mais simples, menos rigorosa) `std::thread::sleep(Duration::from_millis(300))` depois
     de `ocupar_vagas` e **antes** da primeira sondagem (como no teste antigo), com
     `prazo = 1 s` para alargar a janela observável; ainda sujeita a carga de CI, então prefira
     a opção 1.
  Ajustar também `ler_ate_bytes` do teste irmão para parar quando já tem o que interessa
  (ex.: ler até ver `#EXTM3U`), para não gastar 3 s por execução.

### Should-fix

#### S-1 — should-fix — no timeout do *sniff*, playlist HLS reconhecida é repassada crua (URLs absolutas chegam ao `hls.js` sem reescrita)

- **Onde:** `desktop/src-tauri/src/seam/servidor.rs:202-210` (`sniff(...).await == Some(true)`
  é a condição para reescrever; `None` cai em `repassar(...)` em `:210`) e
  `desktop/src-tauri/src/seam/hls.rs:27-37` (`ler_ate_com_prazo` devolve `None`).
- **Cenário concreto:** upstream (canal escolhido pelo usuário) responde
  `Content-Type: application/vnd.apple.mpegurl` (ou caminho `.m3u8`, que liga `dica`) e manda
  `#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nhttp://<qualquer>/x.ts\n` e **para de
  mandar**. Passados `prazo` (60 s, 500 ms no teste), `sniff` devolve `None` e `repassar` manda
  os bytes **não reescritos** ao cliente; o `hls.js` no WebView resolve e busca
  `http://<qualquer>/x.ts` **direto** (sem passar por `/p`), fora da fixação de IP e da
  checagem de IP público do seam. É a mesma classe do `.m3u` sem `#EXT-X-` e do >8 MiB, que o
  projeto aceita de propósito ("listas .m3u comuns passam intactas"), mas é um **caminho novo**
  introduzido pela correção do S-4: antes do timeout o corpo nunca era entregue parcialmente.
  Também vale para o segundo `ler_ate_com_prazo` (playlist iniciada e terminada? não: só quando
  estoura o prazo no meio).
- **Correção:** distinguir "acabou" de "estourou o prazo" no `entregar_ou_reescrever`: se
  `sniff` devolveu `None` **e** `hls::eh_playlist(&buf)` já é verdadeiro, responder erro
  (`502` / `504` em texto puro, com CORS, sem entregar bytes parciais de playlist) em vez de
  `repassar`. Bytes parciais de não-playlist continuam indo por `repassar` (comportamento
  atual). Ajustar `tests/vagas.rs` (`/goteja.m3u8`) para esperar o erro (ou para o prefixo não
  ser uma playlist reconhecida) e registrar o caso em `THREAT_MODEL`/`REVIEW-e02-e05.md`.

#### S-2 — should-fix — `hls::linha_reescrita` zera `proxima_eh_playlist` em linha vazia (diverge de `orsay/ponte.py`)

- **Onde:** `desktop/src-tauri/src/seam/hls.rs:93-103` (`:95-97`: linha vazia devolve
  `(linha, false)`), contra `orsay/ponte.py:214-233` (linha vazia faz `continue` **sem**
  mexer em `next_is_playlist`) e contra o próprio código anterior (`4fb452f`, que também
  preservava o flag).
- **Cenário concreto:** master playlist com linha em branco entre `#EXT-X-STREAM-INF:BANDWIDTH=…`
  e a URI da variante, e URI de variante que não termina em `.m3u8` (ex.: `/live/variante?id=1`).
  Antes (e no `ponte.py`), a URI seguinte era embrulhada com `hls=1`; agora não é. Na prática a
  ponte ainda detecta a playlist pelo `Content-Type` (`tipo_mpegurl`) no pedido seguinte, então
  o impacto é pequeno — mas é uma mudança de comportamento não intencional num refactor que
  devia ser só extração de funções, e quebra a paridade que `CONVENTIONS.md` §TVComum Rules
  exige ("The Rust network seam MUST keep the `orsay/ponte.py` invariants: … HLS rewrite").
  Nenhum teste cobre linha vazia (os stubs de `tests/common/mod.rs` não têm linha em branco).
- **Correção:** em `linha_reescrita`, linha vazia deve devolver `(linha.to_string(), proxima)`
  (preserva o flag) e adicionar um caso ao teste unitário
  `reescreve_master_com_relativo_absoluto_e_uri_em_tag` (ou um novo) com branco entre
  `#EXT-X-STREAM-INF` e a URI.

### Consider

#### C-1 — consider — o prazo do *sniff* é por fase: pior caso 2 × `prazo` = 120 s

- **Onde:** `desktop/src-tauri/src/seam/servidor.rs:219-222` (duas chamadas a
  `ler_ate_com_prazo(..., prazo)` em sequência).
- **Cenário:** upstream manda >64 KiB (fase 1 encerra no limite, sem timeout) e depois goteja
  na fase 2: a vaga fica na fase de *sniff* até 60 s + 60 s antes de o primeiro byte chegar ao
  cliente, embora `PRAZO_CLIENTE` (`seam/mod.rs:25`, "tempo sem o cliente ler nada") seja 60 s
  e `THREAT_MODEL` fale em 60 s. Continua limitado (não é mais o "sem prazo" do S-4).
- **Correção:** um único deadline (`tokio::time::Instant::now() + prazo` + `timeout_at` nas
  duas chamadas) ou passar `prazo` restante. Não bloqueia.

#### C-2 — consider — `resposta_de_falha` perdeu o `motivo` específico no log JSON

- **Onde:** `desktop/src-tauri/src/seam/servidor.rs:170-177` — `log_json("warn", evento, url_log,
  Some(status.as_u16()), evento)`: `evento` e `motivo` passaram a ser a mesma string
  (`"recusado"`/`"falha_busca"`), em vez de `"endereco ou esquema"`/`"rede"` como antes
  (`4fb452f`).
- **Cenário:** quem lê o log para distinguir "URL privada recusada" de "falha de rede"
  (`motivo` é o campo documentado em `AGENTS.md` §Observability) agora vê o nome do evento
  duplicado. Nenhum teste depende disso (os testes passam), o status e o corpo da resposta
  estão iguais.
- **Correção:** manter `motivo` descritivo (`"endereco ou esquema"` / `"rede"`) e ajustar a
  assinatura de `resposta_de_falha` (ex.: `match` com tripla `(status, msg, evento, motivo)`).

#### C-3 — consider — `continue-on-error` no job `package (macos-15)` mascara falha real do macOS

- **Onde:** `.github/workflows/test-build-release.yml:100-102`.
- **Cenário:** `continue-on-error: ${{ matrix.os == 'macos-15' }}` vale para **qualquer**
  falha do job do macOS, não só "runner não atribuído". Enquanto o BUG-006 estiver aberto, um
  erro real de empacotamento no macOS (compile quebrado sob macOS, `pnpm install
  --frozen-lockfile` divergente, `tauri build` falhando, glob de artefato sem casar) não trava
  o PR — só aparece na UI. O job do Windows continua bloqueante (expressão só é true para
  `macos-15`), `actionlint` passa e a decisão está documentada em `BUG-006` e no
  `epic.yaml`/`note` do e05. Não é bug de configuração; é diluição temporária e aceita do
  gate.
- **Correção:** manter, mas garantir que a remoção do `continue-on-error` faz parte do
  fechamento do BUG-006 (idealmente com um comentário com data/condição de saída, já feito no
  workflow) e que qualquer falha do `package (macos-15)` que não seja "not acquired" seja
  lida no log do run (não há como discriminar por expressão).

#### C-4 — consider — ledger: `AUDIT-S1-S5-2026-12-23.md` continua citado no brief e ausente; S6 só no handoff; sem BCP e02–e05

- **Onde:** `specs/verifications/REVIEW-BRIEF-s2-s5.md:45` cita
  `specs/verifications/AUDIT-S1-S5-2026-12-23.md` (não existe em `specs/` nem no histórico —
  `find`/`grep` só acham a citação no brief e nos pareceres); a ausência da S6 está só em
  `specs/state.yaml:73` e em `specs/product/SCOPE_LATEST.yaml:30` (fatia listada, sem
  capsule/epic/registro de pendência); não há `BCP-e02..e05` (a rodada 1 só pedia os
  `verify.yaml`, que agora existem e estão coerentes com o medido).
- **Cenário:** quem seguir o brief continua procurando um arquivo inexistente; a decisão "S6
  não entregue" fica só numa linha de handoff, sem um artefato de pendência (epic/BUG) que o
  `release-branch` ou outro agente encontre.
- **Correção:** criar um registro mínimo da S6 (ex.: `specs/epics/e06-.../epic.yaml` com
  `status: todo` ou um `BUG-007` de escopo) e remover/ajustar a citação ao AUDIT no próximo
  brief. Não bloqueia.

#### C-5 — consider — *consider* da rodada 1 que permanecem abertos (nenhum bloqueia)

Todos reconferidos no HEAD:
- **C-2 (rodada 1)** — `desktop/app/js/desktop.js:65-67`: `pelaPonte` continua lendo
  `window.__TVCOMUM_PONTE__` cru (sem normalizar barra final) e é uma 2ª fonte para o valor
  que `app.js:13` deriva de `CFG.ponte` com `replace(/\/+$/, '')`. Hoje `lib.rs:11` injeta sem
  barra; se o formato mudar, duplo embrulho → 403 em toda mídia.
- **C-3 (rodada 1)** — `desktop.js:69-78` só embrulha `HTMLMediaElement`; `<img src>` com
  `http://` (`app.js:614,1651`) continua indo direto do WebView, fora do seam
  (`THREAT_MODEL` ainda não registra esse resíduo).
- **C-4 (rodada 1)** — `desktop.js:74` ainda testa `ehHls(u)` **antes** de `pelaPonte` e
  `tests/test_desktop_play.py` não tem canal HLS `http://` (o ramo só é exercitado em
  `test_desktop.py`, com URL https já embrulhada). A one-pass de C-1 foi corrigida
  (`desktop.js:75-76`: `var pela = pelaPonte(u); if (pela !== u) …`).
- **C-5 (rodada 1)** — `tests/desktop_harness.py:74-82` (`subir_ponte`) não valida que
  `stdout.readline()` devolveu `http://127.0.0.1:…`; se o binário morrer, `base` fica `''` e
  `url.startswith(base)` é `True` para tudo no `roteador` (`:92-93`), passando a falar com a
  internet real em vez de falhar alto.
- **C-6 (rodada 1)** — `tests/test_webview2.py` sem mudanças: `sys.argv[1]` sem checagem
  (`:20`), espera de até ~13 min (`:36-51` + `:67`), `tempfile.mkdtemp()` sem limpeza (`:22`),
  `os.makedirs('tests/shots')` relativo ao CWD (`:71`), `finish([])` ignora `pageerror`/console
  (`:65`, `:77`).
- **C-7 (rodada 1)** — CI sem trinco que prove que o binário de release publicado não contém
  `remote-debugging-port`; e `name: tvcomum-${{ runner.os }}` (`:121`) colidiria se a matriz
  ganhar outro runner do mesmo OS.
- **C-8 (rodada 1)** — cliente que lê devagar (1 pedaço a cada < 60 s) continua segurando a
  vaga; o `THREAT_MODEL` agora registra só o resíduo do **upstream** que goteja (T-08, texto
  "Resíduo: um upstream que goteja bytes a cada < 30 s…"), não o do cliente lento.

#### C-6 — consider — `specs/verifications/e04s01-verify.yaml` descreve o teste do *sniff* com mais do que ele prova

- **Onde:** `specs/verifications/e04s01-verify.yaml:26-28` ("o corpo começa a chegar dentro do
  prazo, sem segurar a vaga") vs. `tests/vagas.rs:79-91`: o teste prova que a **resposta
  começa** dentro do prazo (o *sniff* não bloqueia além dos 500 ms), não que a vaga volta —
  depois de `repassar` a vaga fica com a tarefa de envio (comportamento normal de stream).
- **Correção:** reescrever `expected`/`actual` para "o corpo começa a chegar dentro do prazo do
  *sniff*". Não bloqueia.

#### C-7 — consider — nits de forma

- `desktop/src-tauri/src/seam/cors.rs` ficou **sem newline no fim do arquivo**
  (`git diff` mostra `\ No newline at end of file`).
- `specs/verifications/e01s01-verify.yaml:19` (pré-existente, S1) não é YAML válido
  (`mapping values are not allowed here` ao `yaml.safe_load`); o resto dos YAMLs novos
  (`epic.yaml`, `*-tasks.yaml`, `e02..e05-verify.yaml`, `release-plan.yaml`,
  `execution-status.yaml`) faz parse sem erro. Como o ledger foi mexido nesta rodada, vale
  consertar junto.
- `specs/epics/e04-ponte-robusta/e04s01-tasks.yaml` tarefa 1 usa `cargo test` inteiro como
  `verify:` (roda, mas não isola); `e04s01-verify.yaml:14` usa clippy como "lint" e `:12`
  repete clippy como "typecheck". Cosmético.

---

## 3. O que verifiquei

### 3.1 Comandos (PATH=`/Users/danielvm/Developer/TVComum-fork/.venv/bin:/opt/homebrew/bin:$PATH`, CHROME=`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`)

| Comando | Resultado |
|---|---|
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | **OK** — `Finished dev profile`, zero warning. |
| `cargo check --manifest-path desktop/src-tauri/Cargo.toml --features smoke-cdp` | **OK** — `Finished dev profile in 0.47s`. |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **OK** — 12 (lib) + 18 (`seam`) + 9 (`seam_servidor`) + 1 (`proxy`) + 2 (`vagas`) = **42 passaram** (12+27+1+2; `seam.rs` foi dividido e manteve os 27). |
| `cargo test --test vagas` (repetido) | **FALHA INTERMITENTE** — 5 falhas em 36 execuções do binário, sempre `tests/vagas.rs:71` (`ver M-1`). |
| `cargo test --test seam` (8×) | **OK** — 8/8 com 18 passaram; `limite_conexoes` não falhou (tem `sleep(250ms)` antes da sonda). |
| `python3 tests/test_desktop_copy.py` | **OK** — 17 verificações, 0 falharam (inclui `desktop.js` 86 linhas < 110 e ES5). |
| `python3 tests/test_desktop.py` | **OK** — 20 verificações, 0 falharam. |
| `python3 tests/test_desktop_play.py` | **OK** — 10 verificações, 0 falharam (canal http:// + ponte, PageUp, favorito, recente, filtro por país, rádio http:// + ponte, busca, canal com duas falhas escondido). |
| `sh tests/rodar-todos.sh` | **OK** — `testes com falha: 0`, `25 verificações, 0 falharam`, `erros de página: []`. |
| `actionlint .github/workflows/test-build-release.yml` | **OK** — exit 0, sem avisos. |
| `yaml.safe_load_all` em todos `specs/**/*.yaml` | Só `e01s01-verify.yaml` (pré-existente) falha; os 4 `epic.yaml`, os 4 `*-tasks.yaml`, os 4 `*-verify.yaml` novos, `release-plan.yaml`, `execution-status.yaml` e `state.yaml` fazem parse. |
| `git log --format='%h %s%n%b' 1cc8c16..HEAD \| grep -iE 'co-authored\|generated\|🤖\|\bAI\b'` | **vazio** — sem rodapé de IA; commits `fix(desktop)` / `docs(specs)` em pt-BR. |
| `git diff --name-only 1cc8c16..HEAD \| grep -E '^(tizen\|orsay)/'` | **vazio** — `tizen/` e `orsay/` intocados. |

### 3.2 Rodada 1 → HEAD: cada must-fix/should-fix

| Item (r1) | Situação | O que conferi |
|---|---|---|
| **S-1** ledger/evidência | **Corrigido** (com C-4) | `epic.yaml` e `*-tasks.yaml` de e02/e03/e04 `done`/`passing`; e05 `in_progress` com `note`; `release-plan.yaml` coerente; `execution-status.yaml` com e02–e05; `state.yaml:73` sem a frase defasada; `specs/verifications/e02s01..e05s01-verify.yaml` existem, fazem parse, e os números batem com o medido (10 checagens; `cargo test --test vagas` "2 passed"; `cargo check --features smoke-cdp` "Finished dev profile"); e05 honesto (`gaps.closed: false`, ".dmg/.app NÃO entregue", `continue-on-error` citado). Resta C-4 (AUDIT citado no brief inexistente, S6 só no handoff). |
| **S-2** `verify:` errado | **Corrigido** | `e02s01-tasks.yaml:10,15`, `e03s01-tasks.yaml:10,15`, `e04s01-tasks.yaml:10,15` apontam para `tests/test_desktop_play.py` / `cargo test`; `e05s01-tasks.yaml:10,15` usam `cargo check --features smoke-cdp` + `grep -q test_webview2.py`. (Obs.: `$PWD/.venv` não existe neste worktree por ser destacado; no repo principal existe — mesmo padrão da e01.) |
| **S-3** `REVIEW-e02-e05.md` / T-15 | **Corrigido** | `specs/security/REVIEW-e02-e05.md:7` agora descreve a feature `smoke-cdp` + `#[cfg(all(windows, feature = "smoke-cdp"))]` + ordem "instaladores antes do rebuild de smoke" e que env/registro não funcionam no wry. `THREAT_MODEL.md` T-15 registra o veredito medido (WebView2 do Windows não aplica o LNA; smoke verde em `package (windows-latest)`) e T-08 registra o fechamento na S4. |
| **S-4** *sniff* HLS sem prazo | **Corrigido no essencial** (com C-1 e S-1) | `hls::ler_ate_com_prazo` (`hls.rs:27-37`) = `tokio::time::timeout(prazo, ler_ate(...)).ok()`; `servidor.rs:215-224` (`sniff`) usa nas duas fases; `entregar_ou_reescrever:202` com `None` cai em `repassar` com o `buf` já lido. `tests/vagas.rs:79-91` (`/goteja.m3u8`, stub `common/mod.rs:102-113` com `stream::pending`) passa e a resposta chega em ~500 ms. `timeout` faz poll do futuro interno primeiro, então um pedaço pronto não se perde na corrida do cancelamento. |
| **S-5** tamanho | **Corrigido** | `seam/servidor.rs` = **290** linhas (< 300); `seam/fluxo.rs` = 64 linhas; todas as funções de `src/` que contei ≤ 20 linhas (`combinar_fluxo` 14, `tarefa_de_envio` 16, `entregar_ou_reescrever` 18, `ponte` 19, `montar` 12, `aplicar_cabecalhos` 10, `linha_reescrita` 11, `cortar_uri` 7, `faixa_v6_reservada` 11, `janela` 14, `resolver_dns` 7). |

### 3.3 Regressões da correção (lidas linha a linha + sonda)

- **`seam/fluxo.rs` (`Vaga`, `combinar_fluxo`, `tarefa_de_envio`):** `vaga` é **parâmetro por
  valor** de `tarefa_de_envio` (async fn), logo o `Vaga` inteiro (permissão + prazo) vive no
  futuro da task até o `break`/fim/drop — o `let vaga = vaga;` da S1 virou desnecessário e está
  corretamente ausente (o teste 503→200 prova na prática). Saídas da task: `fluxo.next()` →
  `None` (upstream acabou/erro), `envio.closed()` (receiver dropado, cliente fechou),
  `send_timeout` → `Err` (cliente parado ≥ prazo) — todas fazem `break` e dropam a `Vaga`; não
  há `spawn` de segunda geração nem canal que sobreviva. `send_timeout` em canal fechado
  retorna `Err(Closed)` na hora. Sem vazamento nem corrida encontrados.
- **`hls::ler_ate_com_prazo`:** wrapper correto; `ler_ate` inalterado; só a diferença de
  `linha_reescrita` em linha vazia (**S-2**).
- **`cors::preflight`:** saída idêntica ao bloco inline antigo (allow-methods GET/HEAD/OPTIONS,
  allow-headers Range, private-network só com `true`, preservando `allow-origin`+`vary` de
  `permitir`); `servidor_options_preflight` cobre 204 + 403.
- **`resposta_de_falha`:** status/corpo iguais (403 e 502, com CORS); única diferença é o
  `motivo` do log (**C-2**).
- **`seam/fetch.rs` (`literal`/`resolver_dns`)** e **`seam/mod.rs` (`faixa_v6_reservada`):**
  refatorações fiéis (mesma semântica de IP público, `conferir_enderecos` e faixas IPv6);
  27 testes de seam verdes.
- **`seam/servidor.rs`:** `entregar`/`entregar_ou_reescrever`/`repassar` mantêm o contrato
  anterior (HEAD → `Body::empty()` e vaga devolvida; `!talvez` → `corpo_de`; `talvez` → sniff
  + rewrite ou repasse). Única mudança de comportamento: timeout do sniff → repasse
  (**S-1**) e 2×prazo (**C-1**).
- **`desktop/app/js/desktop.js`:** `pelaPonte(u)` agora é calculado uma vez (`:75-76`), ES5;
  `desktop.js` continua com 86 linhas; `test_desktop_copy.py` verde. C-2/C-3/C-4 abertos.
- **`tests/desktop_harness.py`:** extração fiel de `garantir_binario`, `subir_stub`,
  `subir_ponte`, `roteador`, `texto`/`focada`/`clicar`/`tocando`/`video_falso`; `roteador`
  responde `tauri.localhost` do disco, deixa a ponte passar e aborta/registra o resto
  (`externos`), como antes; os dois testes que o usam passam (20 e 10 checagens). Regressão
  real só em `vagas.rs` (**M-1**), que não usa o harness Python.
- **`tests/vagas.rs`:** **M-1** (corrida na asserção de 503) e a espera de 3 s no teste irmão
  (nota em M-1).
- **Workflow (`continue-on-error`):** ver **C-3**; sintaxe válida (`actionlint`), escopo só
  `macos-15` via expressão, `package (windows-latest)` continua bloqueante, ordem
  instaladores→smoke→upload preservada, `permissions: contents: read` intacto.

---

## 4. Riscos residuais / dúvidas

1. **O gate Rust não é reproduzível hoje** por causa de M-1: `cargo test` (que está no job
   `desktop` do CI e no Preflight) falha ~1 em 7 execuções nesta máquina. É o item que decide
   o veredito.
2. **T-08 fechado nos caminhos medidos, com dois resíduos:** (a) timeout do *sniff* →
   playlist parcial crua no `hls.js` (**S-1**); (b) cliente que lê devagar mantém a vaga
   (C-8 da rodada 1; o `THREAT_MODEL` agora só descreve o upstream que goteja). Nenhum dos
   dois reintroduz o "cliente parado segura para sempre" — o `send_timeout`/`closed()`/prazo do
   sniff seguram os casos que a e04s01 nomeia.
3. **A evidência de verificação da e04s01 foi capturada de uma execução só**
   (`e04s01-verify.yaml`: "single run") que passou, enquanto a sonda mostra flake; depois de
   corrigir M-1, vale rodar `cargo test --test vagas` algumas vezes (ou o CI verde em dois
   runs) e citar isso na evidência.
4. **`continue-on-error` do macOS (C-3)** segue valendo até o BUG-006 fechar; qualquer
   regressão real de empacotamento no macOS nesse período só aparece na UI do run.
5. **Credenciais/porta:** nada novo vazou; `smoke-cdp` continua fora do default e do
   instalador (upload antes do rebuild com a feature), `permissions: contents: read`, ações de
   terceiros por tag (já registrado na revisão de segurança). O trinco que impediria mover o
   rebuild para antes do upload continua ausente (C-7 da rodada 1).
6. **`desktop/src-tauri/src/seam/servidor.rs` está em 290/300 linhas** — dentro do teto, mas
   sem folga; o próximo acréscimo no servidor deve nascer em outro módulo.
