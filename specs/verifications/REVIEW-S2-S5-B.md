# Revisão B (dupla-cega) — fatias S2 a S5 do alvo desktop (e02–e05)

Revisor: **B** (contexto limpo, não participou da implementação).
Worktree: `/tmp/audit-s2s5`, branch `claude/project-thread-a1qcbr`, `HEAD` = `4fb452f`.
Alvo: `git diff 1cc8c16..HEAD` (14 commits, 29 arquivos, +795/−34).
Revisão somente-leitura: nenhum arquivo do repositório foi editado; só este relatório foi escrito.

---

## 1. Veredito

# FAIL — nota **63/100**

O **código** das fatias S2 e S4 está correto, é mínimo e está coberto por testes que de fato
discriminam (verifiquei o comportamento, não só o verde). O que reprova é o **estado de entrega**:

- o CI no `HEAD` revisado está **vermelho** (`package (macos-15)`), e o último commit
  (`4fb452f fix(ci): empacota o macOS no runner macos-15`) **não** corrigiu o BUG-006 — o run
  posterior ao commit falha com a mesma anotação de fila;
- o **ledger** (`epic.yaml`, `*-tasks.yaml`, `release-plan.yaml`, `execution-status.yaml`) ainda
  declara e02–e05 como `todo`/`failing` e não lista as stories em `execution-status.yaml`;
- os comandos **`verify:`** das tasks apontam para o teste errado (`tests/test_desktop.py`), que
  **não roda** nenhum dos testes novos de e02/e03/e04;
- **não existe** nenhuma evidência de `verify-work` em `specs/verifications/` para e02s01..e05s01
  (a S1 tem 4 arquivos `e01sNN-verify.yaml`; a S2–S5 tem zero);
- a **revisão de segurança** do próprio diff descreve o mecanismo da porta de depuração de forma
  errada (variável de ambiente ≠ feature `smoke-cdp`).

São 5 must-fix (M-01..M-05). Com zero must-fix e os should-fix resolvidos, o código em si
sustentaria nota ≥ 90.

Confirmações pedidas pelo brief:
- **S6 (Linux/WebKitGTK) não existe** neste diff: sem `specs/epics/e06-*`, sem capsule, sem
  entrada na matriz do CI (`os: [macos-15, windows-latest]`), sem código, sem doc. Confirmado
  (já é must-fix conhecido da auditoria do autor; não conta duas vezes).
- **`seam/hls.rs` não veio neste diff**: já estava em `1cc8c16` (commit `cd44656`, BUG-002). O
  brief afirma que veio junto; revisei mesmo assim (§3).

---

## 2. Findings

### 2.1 Must-fix

#### M-01 — CI vermelho no `HEAD` revisado; o "fix" do BUG-006 não funciona e o `.dmg` nunca foi produzido
- **Onde:** `.github/workflows/test-build-release.yml:98` (`os: [macos-15, windows-latest]`),
  `specs/bugs/BUG-006-runner-macos-nao-atribuido.md:16-20`, commit `4fb452f`.
- **Cenário concreto (observado):** `gh run view 51330170310` (run do PR #2 no SHA `4fb452f`) →
  `lint ✓`, `test ✓`, `desktop ✓`, `package (windows-latest) ✓ (5m13s)`,
  **`package (macos-15) ✗ em 15m01s`** com a anotação
  `The job was not acquired by Runner of type hosted even after multiple attempts`
  — exatamente o sintoma do BUG-006. A hipótese registrada em BUG-006 ("macos-15 tem fila menos
  cheia") está **refutada pelo próprio run**. Consequências:
  1. `CONVENTIONS.md` P0 `[always-green]`: "CI MUST be green before forward work" (e "Never
     proceed on red CI"). O único run no SHA revisado está vermelho.
  2. O critério de aceite de e05 ("quando o CI roda, então há artefatos .dmg e .msi") **nunca foi
     satisfeito**: o job do macOS morre antes do primeiro passo, então `pnpm install
     --frozen-lockfile`, `pnpm build` (Tauri no macOS) e o glob
     `desktop/src-tauri/target/release/bundle/dmg/*.dmg` com `if-no-files-found: error` nunca
     foram exercitados. Não há artefato `tvcomum-macOS`.
  3. O título do commit (`fix(ci): empacota o macOS no runner macos-15`) afirma uma correção que
     os fatos desmentem; o BUG-006 continua `open` mas com "Verificação" redigida como se fosse
     um critério a cumprir (não uma evidência).
- **Correção:** (a) registrar no BUG-006 a tentativa falha (run `51330170310`) e retirar a
  afirmação de fix do histórico/descrição; (b) escolher um caminho que feche de fato — rótulo
  alternativo (`macos-13`/`macos-14`), job do macOS em `continue-on-error: true` enquanto o BUG
  estiver aberto (com o BUG-006 apontando o artefato ausente), ou empacotar o macOS fora do
  runner hospedado; (c) só então marcar e05 como `done` e persistir a evidência do `.dmg`.

#### M-02 — Ledger defasado: e02–e05 aparecem como não feitos
- **Onde:** `specs/epics/e02-tv-ao-vivo/epic.yaml:4` (`status: todo`), idem `e03/epic.yaml:4`,
  `e04/epic.yaml:4`, `e05/epic.yaml:4`; `specs/epics/e02..e05/*/e0Ns01-tasks.yaml:4` e `:11`/`:16`
  (`status: failing` em todas as 8 tasks); `specs/release-plan.yaml:20,29,38,47`
  (`status: todo` para e02..e05); `specs/execution-status.yaml` (só lista `e01`/`e01s01..04`).
- **Cenário concreto:** qualquer agente que abra `specs/execution-status.yaml` ("Story done/todo
  source of truth") conclui que S2–S5 não existem e re-planeja trabalho já entregue. Compare com
  a S1: `specs/epics/e01-casca-desktop/epic.yaml:6` (`status: done`), tasks `status: passing` com
  bloco `allure:` e `verify:` granular por task.
- **Correção:** atualizar os 4 `epic.yaml` (status/nota/wsjf/sequence), as 8 tasks
  (`status: passing`), `release-plan.yaml` (e02–e05) e acrescentar as 4 stories em
  `execution-status.yaml` (`development_status` + `stories:`), no mesmo formato da e01.

#### M-03 — Os comandos `verify:` das tasks não rodam os testes novos (e05 incluso é vacío)
- **Onde:** `specs/epics/e02-tv-ao-vivo/e02s01-tasks.yaml:10` e `:15`;
  `specs/epics/e03-radio-busca-filtros/e03s01-tasks.yaml:10` e `:15`;
  `specs/epics/e04-ponte-robusta/e04s01-tasks.yaml:15`;
  `specs/epics/e05-windows-ci/e05s01-tasks.yaml:10` e `:15`.
- **Cenário concreto:** os testes de e02/e03/e04 foram escritos em `tests/test_desktop_play.py`,
  mas o `verify:` manda rodar `python3 tests/test_desktop.py`. Verifiquei o conteúdo desse
  arquivo: a lista de canais dele (`tests/test_desktop.py:60`) usa **só** `https://stream.test/…`;
  ele nunca pede mídia `http://`, nunca exercita `pelaPonte`, PageUp, rádio, busca nem a regra de
  duas falhas. Ou seja: **apagar `desktop.js:63-76` inteiro deixa o `verify:` de e02 verde**.
  Em e05, `python3 tests/test_desktop_copy.py` não toca no workflow, e
  `grep -q test_webview2.py .github/workflows/test-build-release.yml` passa mesmo com o job
  quebrado (foi o que aconteceu: o grep passou e o job ficou vermelho em 6 commits).
  Viola `CONVENTIONS.md` P1 `[verify-per-story]` ("Every story and task has runnable verify:
  commands").
- **Correção:** `CHROME=… python3 tests/test_desktop_play.py` nas tasks de e02/e03 e na task 2 de
  e04 (a task 1 de e04 já está certa: `cargo test …`); na e05, trocar o grep por algo que
  verifique o resultado (`gh run view --json jobs`/presença do artefato) ou por
  `python3 -m compileall -q tests && python3 tests/test_desktop_copy.py` + nota de que o gate
  real é o run do CI.

#### M-04 — Sem evidência de `verify-work` para e02s01..e05s01
- **Onde:** `specs/verifications/` (existem `e01s01-verify.yaml` … `e01s04-verify.yaml` com fases
  smoke/build/typecheck/lint/tests/manual e `passed`; **não existe** nenhum `e02s01..e05s01-verify.yaml`).
- **Cenário concreto:** o brief afirma que `specs/verifications/AUDIT-S1-S5-2026-12-23.md` faz
  parte dos artefatos a ler; esse arquivo **não está neste HEAD** (mora no branch
  `docs/audit-s1-s5`, que é baseado em `main`/`14687e5` e **não contém** S2–S5 — foi por isso que
  o run `51331497644` desse branch ficou verde: ele não tem o job `package`). Resultado: não há
  nenhum artefato de verificação das S2–S5 dentro do diff revisado.
- **Correção:** rodar `verify-work` das 4 stories e persistir `e02s01-verify.yaml` …
  `e05s01-verify.yaml` no formato da S1, com a saída dos comandos (41 testes Rust, 17/20/10
  checagens, `rodar-todos.sh` 0 falhas) e o link do run do CI. Para e05, registrar explicitamente
  o que está provado (Windows `.msi`/`.exe` + smoke WebView2) e o que **não** está (`.dmg`).

#### M-05 — Revisão de segurança descreve errado o controle que decide se a porta 9222 vai para produção
- **Onde:** `specs/security/REVIEW-e02-e05.md:7`.
- **Cenário concreto:** o texto diz "A porta de depuração do WebView2 só é ligada pela **variável
  de ambiente** no smoke, não pelo app". O código faz outra coisa: `desktop/src-tauri/Cargo.toml:19`
  declara a feature `smoke-cdp = []` (sem `default`) e `desktop/src-tauri/src/lib.rs:20-24` usa
  `#[cfg(all(windows, feature = "smoke-cdp"))]` + `additional_browser_args("--disable-features=…
  --remote-debugging-port=9222")`. O próprio BUG-005 (`specs/bugs/BUG-005-…md:13`) registra que a
  variável de ambiente **não tem efeito** com o wry. Um leitor do documento de segurança conclui
  que existe um caminho de runtime (env var) que pode abrir a porta em produção — o que é falso —
  e não vê revisado o mecanismo real (feature de compilação + substituição dos defaults do wry).
  Além disso o documento é auto-revisão declarada (`:3`), num diff marcado
  `security-sensitive: true` (T-08/T-15).
- **Correção:** corrigir o parágrafo (feature `smoke-cdp`, `additional_browser_args`, instaladores
  gerados **antes** do rebuild com a feature — `test-build-release.yml:133-136`) e registrar a
  revisão independente (dupla-cega) das S2–S5.

### 2.2 Should-fix

#### S-01 — `seam/servidor.rs` passou de 291 para 316 linhas (limite 300)
- **Onde:** `desktop/src-tauri/src/seam/servidor.rs` (316 linhas; `git show 1cc8c16:… | wc -l` = 291).
- **Cenário:** `CONVENTIONS.md` § File-Size Exceptions: "`desktop/src-tauri/src/` — new Rust
  modules **MUST** stay under 300 lines; split by seam". O diff estourou o limite por 16 linhas.
- **Correção:** extrair `seam/entrega.rs` com `corpo_de` + `combinar_fluxo` + `Vaga` (é o seam
  natural: "entrega do corpo em fluxo"), deixando `servidor.rs` ~270 linhas.

#### S-02 — `combinar_fluxo` tem 28 linhas (limite 4–20)
- **Onde:** `desktop/src-tauri/src/seam/servidor.rs:255-282`.
- **Cenário:** o corpo (linhas 263–281) tem 19 linhas, mas a função inteira tem 28 com assinatura
  e `where`. Antes do diff ela tinha 18. `CONVENTIONS.md` § Code Style: "Functions: 4–20 lines".
- **Correção:** extrair `fn tarefa_de_envio(envio: mpsc::Sender<…>, fluxo: impl Stream…, vaga: Vaga)`
  com o `loop`/`select!` e deixar `combinar_fluxo` com 5 linhas (canal + `tokio::spawn` + `unfold`).

#### S-03 — `pelaPonte(u)` avaliado duas vezes na mesma linha
- **Onde:** `desktop/app/js/desktop.js:75` (`if (pelaPonte(u) !== u) { this.setAttribute('src', pelaPonte(u)); }`).
- **Cenário:** dois `encodeURIComponent` + duas concatenações por `load()`; se `pelaPonte` ganhar
  efeito colateral no futuro, o par deixa de ser atômico.
- **Correção:** `var p = pelaPonte(u); if (p !== u) { this.setAttribute('src', p); }`.

#### S-04 — Harness duplicado entre `test_desktop_play.py` e `test_desktop.py`
- **Onde:** `tests/test_desktop_play.py:1-119` (stub HTTP, `ip_do_stub`, `binario`, subida da
  ponte com `TVCOMUM_PONTE_TEST_MAP`, `rotear`, lista `externos`) × `tests/test_desktop.py`.
- **Cenário:** as duas cópias já divergiram (a de `play` usa `ThreadingHTTPServer`, a outra não);
  corrigir um bug de harness exige editar dois arquivos.
- **Correção:** extrair `tests/desktop_harness.py` e importar nos dois.

#### S-05 — `tests/vagas.rs` depende de um `sleep` de 300 ms para afirmar o 503
- **Onde:** `desktop/src-tauri/tests/vagas.rs:39-41`.
- **Cenário:** o teste abre 24 sockets crus e dorme 300 ms antes de exigir `503`. Em máquina
  carregada (ou CI lento), parte das 24 conexões pode ainda não ter chegado ao `pegar_vaga`, o
  pedido novo ganha uma vaga e o teste **falha em verde** (falso vermelho). O prazo de 500 ms é
  apertado contra os 300 ms de espera.
- **Correção:** repetir o pedido novo até 2 s até obter 503 (ou contar vagas ocupadas via
  `limite_conexoes`), e/ou usar prazo 1 s com espera de 5 s. O resto do teste (24 clientes que
  não leem, vaga volta depois do prazo) está correto e prova o que diz — ver §3.

#### S-06 — `tests/test_webview2.py`: argumento sem validação, tempdir vazado, `evaluate` fora de `try`
- **Onde:** `tests/test_webview2.py:20` (`sys.argv[1]` → `IndexError` se faltar o argumento),
  `:22` (`tempfile.mkdtemp()` nunca removido), `:71` (caminho relativo ao CWD), `:74`
  (`pg.evaluate(...)` é avaliado sempre, mesmo com o check verde, e sem `try`; se a página
  navegar, a exceção escapa e o script morre sem imprimir o resumo).
- **Correção:** `if len(sys.argv) < 2: sys.exit('uso: …')`; `shutil.rmtree(dados, ignore_errors=True)`
  no `finally`; `ROOT`-relativo para `shots`; envolver o `evaluate` de diagnóstico em `try/except`.

#### S-07 — AC e teste não batem em e02 e e03
- **Onde:** `specs/epics/e02-tv-ao-vivo/e02s01-tv-ao-vivo.md:19` (AC cita "PageUp/PageDown") ×
  `tests/test_desktop_play.py:160` (só `PageUp`); `specs/epics/e03-radio-busca-filtros/e03s01-radio-busca-filtros.md:16`
  ("filtros combinados") × `tests/test_desktop_play.py:164-169` (só o filtro de país).
- **Correção:** acrescentar `PageDown` ao teste de zap e um segundo filtro (ex.: país + categoria)
  ou ajustar o texto dos ACs.

#### S-08 — Specs de e02–e05 em "formato compacto", abaixo do padrão da S1
- **Onde:** `specs/epics/e02..e05/*/e0Ns01-*.md` (24–25 linhas, só "### 17. Acceptance criteria",
  ACs em bullets, numeração que começa em 17 sem as seções 1–16) ×
  `specs/epics/e01-casca-desktop/e01s04-smoke-desktop.md` (formato contável completo, ACs em
  Gherkin). Os `epic.yaml` novos também não têm `wsjf`, `sequence`, `note`, `bcp_method`.
- **Correção:** promover ao formato de e01 ou registrar a exceção em `specs/state.yaml`.

#### S-09 — BUG-006 registra "Tentativa" e "Verificação" que os fatos já contradizem
- **Onde:** `specs/bugs/BUG-006-runner-macos-nao-atribuido.md:16-20`.
- **Cenário:** "Hipótese não comprovada" + "Verificação: `package (macos-15)` verde" — mas o run
  no commit que trocou o rótulo falhou igual (M-01). O arquivo lê como pendência e não como
  tentativa refutada.
- **Correção:** atualizar com o resultado do run `51330170310`.

### 2.3 Consider

- **C-01 — `additional_browser_args` replicando defaults do wry à mão.** Conferi na fonte
  (`~/.cargo/registry/src/*/wry-0.58.2/src/webview2/mod.rs:346-353`): o padrão é
  `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection` + `--autoplay-policy=no-user-gesture-required`
  quando `attributes.autoplay` (que é `true` por padrão, `wry-0.58.2/src/lib.rs:882`). Os dois
  primeiros argumentos de `lib.rs:22-23` batem exatamente — **correto**. Mas é uma cópia frágil:
  um upgrade do wry que acrescente um argumento padrão o perde silenciosamente. Sugestão: citar a
  versão do wry no comentário e/ou um teste que compare com o default do crate.
- **C-02 — Ações de terceiros por tag, não por SHA** (`pnpm/action-setup@v4`,
  `actions/setup-node@v4`, `actions/upload-artifact@v4`, `Swatinem/rust-cache@v2`,
  `dtolnay/rust-toolchain@stable`). O run de `4fb452f` mostra ainda avisos de depreciação do
  Node 20 nessas ações. Prender por SHA (o `REVIEW-e02-e05.md:7` já reconhece, mas não resolve).
- **C-03 — Autor dos 14 commits é `Claude <noreply@anthropic.com>`.** Não há rodapé de IA na
  mensagem (verifiquei `%b` de todos) e todos são Conventional em pt-BR — a regra do
  `CONVENTIONS.md` está cumprida na letra. Se a intenção é atribuir ao dono do fork, reescrever o
  autor antes do merge.
- **C-04 — `package` sem `needs:`** (`.github/workflows/test-build-release.yml:93`): empacota e
  publica artefatos mesmo com `lint`/`test`/`desktop` vermelhos.
- **C-05 — Nome do passo fala em "`.dmg`/`.app`"** (`:112`) mas o artefato só sobe `*.dmg`
  (`:122`); o `.app` não é publicado. Ajustar o texto ou o glob.
- **C-06 — Artefatos de rastreabilidade defasados:** `specs/TRACEABILITY_LATEST.md` (gerado em
  2026-12-22, "Total stories: 0") e `specs/traceability-matrix.json` não conhecem e01–e05.
- **C-07 — `pelaPonte` grava a URL da ponte no atributo `src`** (`desktop.js:75`): hoje só
  `destroy`/`erro` olham o atributo (checam existência), então é inofensivo; se algum dia algo
  comparar `getAttribute('src')` com a URL original, verá a URL reescrita. Um `data-*` ou um
  campo no elemento (`el._urlOriginal`) evitaria a surpresa.
- **C-08 — Correção do brief:** `seam/hls.rs` **não** veio neste diff (já estava em `1cc8c16`).

---

## 3. O que verifiquei

### 3.1 Comandos (todos em `/tmp/audit-s2s5`, `PATH` com `.venv` e `/opt/homebrew/bin`)

| Comando | Resultado |
|---|---|
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | **limpo**, sem warnings |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **41 ok / 0 falhas** (12 unit `lib` + 27 `seam` + 1 `proxy` + 1 `vagas`; `vagas` em 4,3 s) |
| `python3 tests/test_desktop_copy.py` | **17/17 ok** (inclui `app.js` idêntico ao Orsay, `desktop.js` ES5 e < 110 linhas) |
| `python3 tests/test_desktop.py` | **20/20 ok** |
| `python3 tests/test_desktop_play.py` | **10/10 ok** |
| `sh tests/rodar-todos.sh` | **`testes com falha: 0`** (rc=0) |
| `gh run view 51330170310` / `--job=158575045391` | run do PR #2 no SHA `4fb452f`: `package (macos-15)` **X** — "not acquired by Runner of type hosted" (15m01s); `package (windows-latest)` ✓ com artefatos `tvcomum-Windows` e `tvcomum-webview2-tela` |
| `gh run view 51331497644` | branch `docs/audit-s1-s5` verde, **sem** o job `package` (base `main`, não contém S2–S5) |
| `git log --format='%h\|%an\|%s' 1cc8c16..HEAD` + grep de rodapé em `%b` | 14 commits Conventional pt-BR, **sem** `Co-authored-by`/rodapé de IA; autor `Claude <noreply@anthropic.com>` |
| `git diff --name-only 1cc8c16..HEAD` | nenhum arquivo de `tizen/` ou `orsay/` |
| `yaml.safe_load` em registry/release-plan/execution-status/epics | todos válidos |
| `wc -l` nos arquivos novos/tocados | `servidor.rs` **316** (era 291), `tests/seam.rs` 397 (pré-existente), `vagas.rs` 48, `test_desktop_play.py` 218, `test_webview2.py` 77, `desktop.js` 85 |
| `grep` em `wry-0.58.2` (registry local) | default args do WebView2 conferem com `lib.rs:22-23`; `autoplay: true` por padrão |

### 3.2 O que li

- Brief, `CONVENTIONS.md`, `AGENTS.md`, `README.md` (seção Desktop), `specs/product/SCOPE_LATEST.yaml`,
  `specs/release-plan.yaml`, `specs/execution-status.yaml`, `specs/planning-status.yaml`,
  `specs/security/epics/e01/THREAT_MODEL.md` (T-01..T-15), `specs/security/REVIEW-e02-e05.md`,
  `specs/bugs/{BUG-005,BUG-006,registry.yaml}`, `specs/epics/e01..e05/**`,
  `specs/verifications/*` (incl. `AUDIT-S1-S5-2026-12-23.md` lido do branch `docs/audit-s1-s5`,
  que **não** está neste HEAD).
- Código: `desktop/app/js/desktop.js` (inteiro), `desktop/app/js/app.js` nas partes relevantes
  (`fromPonte`/`viaPonte`/`isHls`/`streamUrl` 26-38 e 1373-1385, `Html5Player` 1335-1363,
  `RadioPlayer` 1595-1730), `desktop/src-tauri/src/lib.rs`, `seam/{mod,servidor,hls,fetch}.rs`,
  `tests/common/mod.rs`, `tests/vagas.rs`, `Cargo.toml`, `tauri.conf.json`, `package.json`,
  `.github/workflows/test-build-release.yml`, `tests/test_desktop_play.py`,
  `tests/test_webview2.py`, `tests/_check.py`.

### 3.3 Análise de correção (as incertezas do autor)

1. **Tarefa própria de `combinar_fluxo` (T-08) — está correta.** Analisei os quatro caminhos:
   - *cliente fecha*: o `Body` é descartado → `recebe` cai → `envio.closed()` (cancel-safe)
     resolve no `select!` → `break` → `envio` e `vaga` são descartados → permissão volta ao
     semáforo. Não depende de o cliente ler nada.
   - *cliente para de ler*: o canal(4) enche, `send_timeout(pedaco, vaga.prazo)` (60 s) estoura →
     `break` → vaga volta. É o caso que o teste cobre (verde em 4,3 s com prazo de 500 ms).
   - *upstream para de mandar*: o `select!` continua ouvindo `closed()`; se o cliente sumir, sai.
     Se o cliente continuar conectado, o `read_timeout` de 30 s do reqwest (`fetch.rs:94`) derruba
     a leitura e o `fluxo.next()` devolve `Some(Err)` → fim do stream. Não vaza vaga.
   - *erro no meio*: `map_err(io::Error::other)` mantém o contrato anterior.
   - Sem vazamento de task: não há `spawn` que não termine por um dos quatro caminhos acima; o
     `select!` só usa futuros cancel-safe (`envio.closed()`, `StreamExt::next`).
   - `Vaga` é movida inteira para a task (`let vaga = vaga;`, `servidor.rs:267`) — o comentário
     está certo (edition 2021 capturaria só `prazo` por campo). `OwnedSemaphorePermit` é `Send`.
   - O `prazo` é *por pedaço* (não total): um cliente que lê devagar mas continua lendo nunca é
     cortado, o que é o comportamento desejado. Documentação em `seam/mod.rs:24-27` coerente.
   - Caminho HEAD (`corpo_de` devolve `Body::empty()`): a vaga é descartada na hora.
   - Caminho HLS reescrito (`resposta_hls`): `vaga` é descartada no fim de
     `entregar_ou_reescrever` — também libera.
2. **`pelaPonte` (e02)** — cobre `video.src` e `audio.src` porque `Html5Player.load()` (o único
   lugar que define `src`, `app.js:1354`) sempre chama `v.src = url; v.load();`. Caminhos
   verificados: `https`/HLS/`ua`/`ref` já chegam embrulhados por `streamUrl` (`app.js:1379-1384`,
   que acrescenta `&hls=1`) e `pelaPonte` reconhece o prefixo `base + '/'` e não embrulha de novo
   (sem laço); `blob:`/`data:`/`file:`/relativo não casam `/^https?:/i`; `base` ausente devolve a
   URL intacta; `encodeURIComponent` impede injeção no parâmetro `u`; `destroy()` faz
   `removeAttribute('src')` → `u === ''` → nada a reescrever. O fallback de erro do hls.js
   (`desktop.js:57`) faz `setAttribute('src', u)` sem passar por `load()`, mas ali `u` já é URL da
   ponte (HLS sempre é embrulhado por `streamUrl`). Não abre destino novo: a ponte continua com IP
   público, IP fixado e allowlist de `Origin`.
3. **`tests/vagas.rs` prova o que diz?** Sim, com uma ressalva de robustez (S-05). Abre exatamente
   `MAX_CONEXOES` sockets crus que escrevem `GET /p?u=…/sem_fim` e não leem; o `503` do pedido
   novo prova que as 24 vagas estão ocupadas; os sockets seguem abertos (`parados` só é
   descartado no fim); 4 s depois (8× o prazo de 500 ms) o mesmo pedido devolve 200. Ou seja: a
   vaga volta por causa do prazo, não porque o cliente fechou. O stub `/sem_fim` é um
   `repeat_with` de 64 KiB — fluxo infinito, como um canal ao vivo.
4. **`smoke-cdp` + `additional_browser_args`** — correto: feature sem `default`, `#[cfg(all(windows,
   feature = "smoke-cdp"))]`, então o binário de produção não tem a porta; os instaladores são
   gerados e enviados (`test-build-release.yml:110-122`) **antes** do rebuild com a feature
   (`:135`), com comentário explícito. Os dois primeiros argumentos batem com o default do wry
   0.58.2 (conferido na fonte). O `--autoplay-policy=no-user-gesture-required` também é default do
   wry (`autoplay: true`), então não é um desvio.
5. **Job `package` do CI** — `permissions: contents: read` herdado do topo (`:15-16`) ✔;
   `pnpm-lock.yaml` existe ✔ (`--frozen-lockfile` ok); `bundle.targets: "all"` produz
   `dmg`/`msi`/`nsis` ✔; `if-no-files-found: error` com globs multi-linha funciona (basta um
   casar) ✔; `runner.os` dá nomes de artefato distintos ✔; `fail-fast: false` ✔. Nenhum segredo,
   nenhuma porta exposta nos instaladores. O que **não** fecha é o macOS (M-01).
6. **`seam/hls.rs` (fora do diff, revisado por pedido do brief)** — contrato respeitado: só
   reescreve quando `eh_playlist` (BOM/espaço + `#EXTM3U` + `#EXT-X-`), respeita `MAX_PLAYLIST`
   (8 MiB) e `SNIFF` (64 KiB), resolve URI relativa contra `url_final` (`Url::join`), reescreve
   `URI="…"` de tags e as linhas de URI, preserva `ua`/`ref` só quando não vazios, marca `hls=1`
   em sub-playlists e não em segmento `.ts`. Sem achado.

---

## 4. Riscos residuais / dúvidas

1. **`package (macos-15)` nunca rodou** — todo o caminho de empacotamento do macOS (incluindo
   `pnpm build` no macOS e o glob `dmg/*.dmg`) está por verificar. É o maior risco não coberto do
   diff.
2. **`tests/test_webview2.py` depende da internet real e de uma janela real** (já conhecido e
   excluído como novidade). Continua sendo o único teste do diff que não é Repeatable; foi a causa
   de 6 execuções vermelhas (BUG-005). Um stub local das listas eliminaria a maior fonte de
   vermelho intermitente do CI.
3. **Duas gerações de harness de teste** (S-04) e **specs em dois formatos** (S-08): a dívida
   cresce a cada fatia.
4. **`smoke-cdp` acopla o `lib.rs` aos defaults do wry** (C-01): um upgrade de wry pode perder um
   argumento padrão silenciosamente; o smoke do Windows pegaria (o app pararia de carregar), mas
   só no CI.
5. **Não consegui executar o job do Windows localmente** — aceito como evidência o run
   `51330170310` (`package (windows-latest) ✓`, artefatos `tvcomum-Windows` e
   `tvcomum-webview2-tela` publicados), que confirma o critério de e05 para o Windows.
6. **Dúvida sobre a fila do macOS:** o BUG-006 sugere que é capacidade do GitHub; o run mostra
   que `macos-15` também não é atribuído. Se o runner hospedado continuar indisponível, o critério
   "há artefatos .dmg" precisa de outra estratégia (ou de uma decisão registrada de que o `.dmg`
   fica fora do CI v1).
7. **Ordem de correção sugerida:** M-01 (CI/macOS) → M-02/M-03 (ledger + verify) → M-04 (evidência)
   → M-05 (segurança) → S-01/S-02 (tamanhos) → S-05/S-06 (robustez dos testes) → S-03/S-04/S-07/S-08
   → C-01..C-08.
