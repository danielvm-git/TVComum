# Revisão B (dupla-cega) — rodada 2 — fatias S2 a S5 do alvo desktop (e02–e05)

Revisor: **B** (contexto limpo; não participou da implementação; não leu
`specs/verifications/REVIEW-S2-S5-A.md` para manter a independência).
Worktree: `/tmp/audit-s2s5`, branch `claude/project-thread-a1qcbr`, `HEAD` = `0329dcf`.
Alvo: `git diff 1cc8c16..HEAD` (16 commits, 47 arquivos, +2466/−414; a resposta à rodada 1 está
nos commits `de9ad7c` e `0329dcf`, 37 arquivos, +1864/−573).
Revisão somente-leitura: nenhum arquivo do repositório foi editado; só este relatório foi escrito.

---

## 1. Veredito

# FAIL — nota **90/100**

**Um** must-fix restante, e é só de **evidência de CI** — não há achado de código, de teste ou de
ledger que bloqueie. Todos os 4 must-fix "de conteúdo" da rodada 1 (M-02 ledger, M-03 `verify:`,
M-04 verificação, M-05 segurança) estão **corrigidos e conferidos por execução**; o refactor
grande que veio junto (`seam/fluxo.rs`, `seam/servidor.rs`, `seam/hls.rs`, `seam/cors.rs`,
`seam/fetch.rs`, `lib.rs`, split de `tests/seam*.rs`) **não introduziu regressão** e ainda fechou
uma brecha que eu não tinha apontado (o *sniff* HLS segurava a vaga sem prazo — agora tem
`hls::ler_ate_com_prazo`, com teste que discrimina). Os 5 should-fix de código (S-01..S-05) estão
corrigidos.

O que reprova é que **o HEAD revisado nunca rodou no CI**: `0329dcf` está no branch
`fix/s2-s5-review` (sem PR), e o workflow só dispara em `pull_request` ou push na `main`
(`gh api .../commits/0329dcf/check-runs` → `total_count: 0`; as 3 check-suites que existem são dos
apps Cursor/Sentry/Claude, com 0 runs). Os dois runs reais do branch (`51333682782` em `72cea4d2`
e `51336683285` em `5526f767`) terminaram **`failure`**, e neles a perna macOS foi cancelada em
15 min com a mesma anotação do BUG-006. Ou seja: a mitigação que o HEAD adota —
`continue-on-error: ${{ matrix.os == 'macos-15' }}` — **nunca foi exercitada**, e o único estado de
CI observável do branch continua vermelho (11 runs seguidos).

Com o M-01 fechado (um run verde no SHA entregue, ou uma forma de gate que dispense a perna macOS
enquanto o BUG-006 estiver aberto), a nota projetada é **95** e o veredito é PASS: o resto está
sólido.

---

## 2. Findings

### 2.1 Must-fix

#### M-01 (residual) — Não existe run de CI no HEAD entregue; a mitigação `continue-on-error` é uma hipótese não testada e o branch está vermelho
- **Onde:** `.github/workflows/test-build-release.yml:100-102`
  (`continue-on-error: ${{ matrix.os == 'macos-15' }}` + comentário "o job não bloqueia o PR"),
  `specs/bugs/BUG-006-runner-macos-nao-atribuido.md:22-26`,
  `specs/epics/e05-windows-ci/epic.yaml:4,12-13`, `specs/verifications/e05s01-verify.yaml:26-29`.
- **Cenário concreto (observado agora):**
  1. `gh api repos/danielvm-git/TVComum/commits/0329dcf/check-runs` → **`total_count: 0`**.
     `.../check-suites` → 3 suites `queued` de `cursor`, `sentry`, `claude` com
     `latest_check_runs_count: 0` — nenhum check do GitHub Actions. Motivo: `0329dcf` está no
     branch `fix/s2-s5-review`, **sem PR aberto**, e o gatilho do workflow é
     `push: branches: [main]` + `pull_request` (`:8-11`). Logo **nada** foi executado no SHA que
     estou revisando.
  2. O último estado real de CI da linha de trabalho são os runs `51333682782` (`72cea4d2`,
     `failure`, com `test` vermelho) e `51336683285` (`5526f767`, `failure`: `lint ✓ desktop ✓
     test ✓ package (windows-latest) ✓`, **`package (macos-15-intel, …) cancelled`** em 15 min com
     a anotação `The job was not acquired by Runner of type hosted even after multiple attempts`).
  3. A mitigação do HEAD supõe que `continue-on-error` torne o **run** verde quando o job do macOS
     termina **`cancelled`** (e não `failed`). A documentação do Actions e o issue
     `actions/runner#1161` descrevem `continue-on-error` para jobs que **falham**; para job
     **cancelado** o efeito não é garantido. Ou seja: o comentário do workflow ("não bloqueia o
     PR") e o `epic.yaml` ("job com continue-on-error enquanto o BUG estiver aberto") afirmam um
     comportamento que ninguém observou.
  4. `CONVENTIONS.md` P0 `[always-green]` / `AGENTS.md` Never: "Never proceed on red CI". O último
     run do branch está vermelho há 11 execuções e o HEAD não tem run nenhum.
  5. Agravante: o problema é de infraestrutura do GitHub (`actions/runner#4833`, aberto:
     "Hosted macOS jobs never acquire a runner and cancel after 15 minutes"), então **nenhuma
     mudança de rótulo resolve** (a rodada 2 do próprio autor já mostrou que `macos-15-intel`
     também é cancelado). As saídas possíveis são só duas: mascarar, ou não pedir runner macOS.
- **Correção (mínima, uma das duas):**
  (a) abrir o PR (ou pôr o SHA num PR) e anexar o run em que o `run` fica **verde** com o
  `continue-on-error`; trocar a promessa do comentário/epic pela saída real do run; ou
  (b) se o `continue-on-error` não der verde para job cancelado: **não pedir o runner macOS**
  enquanto o BUG-006 estiver aberto — perna macOS num job separado com
  `if: vars.MACOS_CI == '1'` (ou só em `workflow_dispatch`), mantendo a perna Windows/`package`
  incondicional. Aí o run diário fica verde de fato, o BUG-006 continua rastreando o `.dmg`
  ausente e a e05 continua `in_progress`. Registrar o run no `e05s01-verify.yaml`.

   Obs. (contexto, não é pedido de correção): o critério de aceite de e05 ("então há artefatos
   `.dmg` e `.msi`", `specs/epics/e05-windows-ci/e05s01-windows-ci.md:19`) **efetivamente não foi
   satisfeito**; o ledger agora trata isso com honestidade (`e05`/`e05s01` = `in_progress`,
   `e05s01-verify.yaml` com `gaps.closed: false, count: 1` e `note` explicando). Isso é a atitude
   certa — falta apenas o run verde para o gate P0.

### 2.2 Should-fix

#### S-01' — `e05s01-verify.yaml` marca `passed: true` num passo cujo `actual` diz "NÃO entregue"
- **Onde:** `specs/verifications/e05s01-verify.yaml:26-29`.
- **Cenário:** o passo "CI no macOS" tem `expected: "artefatos .dmg/.app"`,
  `actual: "NÃO entregue: runner macOS não é atribuído (BUG-006)…"` e **`passed: true`**. O
  `gaps.closed: false` e o `note:` da linha 39 salvam o conjunto para leitura humana, mas qualquer
  gate que olhe só `phases.*.passed` ou `manual.steps[].passed` (é o formato que os gates
  bigpowers costumam ler) conclui que a fase manual está 100% verde.
- **Correção:** `passed: false` nesse passo (mantendo `gaps.count: 1`).

#### S-02' — `verify:` da task 2 de e05 continua sendo um `grep` de presença
- **Onde:** `specs/epics/e05-windows-ci/e05s01-tasks.yaml:15`.
- **Cenário:** `cargo check … --features smoke-cdp && grep -q test_webview2.py
  .github/workflows/test-build-release.yml` — o `cargo check` (novo) é um bom sinal (compila o
  bloco `#[cfg(all(windows, feature = "smoke-cdp"))]`), mas o `grep` passa mesmo com o job do
  Windows quebrado (foi literalmente o que aconteceu entre `1894229` e `4fb452f`: 6 commits com o
  grep verde e o job vermelho).
- **Correção:** trocar o `grep` por `python3 tests/test_desktop_copy.py` (guarda real do alvo) e
  registrar no próprio `verify` que o gate é o run do CI (`ver
  specs/verifications/e05s01-verify.yaml`), ou apontar para
  `gh run view <id> --json jobs,artifacts`.

#### S-03' — Os dois commits de resposta apagaram os comentários de cabeçalho do ledger
- **Onde:** `specs/execution-status.yaml:1` (sumiram "Story done/todo source of truth — populated
  by plan-work / build-epic", "BCPs recontados pelo motor BCP 13 dimensões" e o ponteiro
  `specs/verifications/BCP-e01-2026-12-22.md`); `specs/release-plan.yaml:1` (sumiu o mapa
  `S1→e01 … S6` e as anotações de fatia).
- **Cenário:** quem procura a memória de cálculo dos BCPs ou o mapa fatia→epic não acha mais
  nesses arquivos (só em `epic.yaml` da e01). A reescrita também reformatou `stories: [a, b]` para
  lista em bloco — mudança puramente cosmética no meio de um commit de correção, sem ganho.
- **Correção:** restaurar os comentários de topo (são a documentação de como os dois arquivos são
  gerados).

#### S-04' — S-06 da rodada 1 continua aberto (`tests/test_webview2.py`)
- **Onde:** `tests/test_webview2.py:20` (`sys.argv[1]` → `IndexError` se faltar argumento),
  `:22` (`mkdtemp()` nunca removido), `:71` (caminho relativo ao CWD), `:74` (`pg.evaluate(...)`
  fora de `try`). O arquivo não foi tocado nos commits de resposta.
- **Correção:** como na rodada 1 (`len(sys.argv) < 2` → `sys.exit`, `shutil.rmtree` no `finally`,
  `ROOT`-relativo, `try/except` no diagnóstico).

#### S-05' — S-07 da rodada 1 continua aberto (AC × teste em e02 e e03)
- **Onde:** `specs/epics/e02-tv-ao-vivo/e02s01-tv-ao-vivo.md:20` ("PageUp/PageDown") ×
  `tests/test_desktop_play.py:123` (só `PageUp`); e o "ADDED" de e03
  (`specs/epics/e03-radio-busca-filtros/e03s01-radio-busca-filtros.md:16`, "busca e filtros
  combinados") × `tests/test_desktop_play.py:137` (só o filtro de país).
- **Cenário:** um AC afirma mais do que o teste comprova; quem auditar rastreabilidade vai supor
  cobertura de `PageDown`/filtro combinado que não existe.
- **Correção:** acrescentar `PageDown` ao teste de zap e um filtro combinado (país + categoria), ou
  ajustar o texto dos ACs.

#### S-06' — S-08 da rodada 1 continua aberto (specs em "formato compacto"; `epic.yaml` sem metadados)
- **Onde:** `specs/epics/e02-tv-ao-vivo/e02s01-tv-ao-vivo.md:3`, idem e03/e04/e05 ("Formato
  compacto", seções 1–16 ausentes, ACs em bullet, numeração começando em "### 17");
  `specs/epics/e02-tv-ao-vivo/epic.yaml` (sem `wsjf`/`sequence`/`note`/`bcp_method`, ao contrário
  de `specs/epics/e01-casca-desktop/epic.yaml:3-8`; a e05 ganhou só `note`).
- **Correção:** promover ao formato de e01 ou registrar a exceção em `specs/state.yaml`.

#### S-07' — `cors.rs` ficou sem newline no fim e o `cargo fmt --check` acusa diffs nos arquivos tocados
- **Onde:** `desktop/src-tauri/src/seam/cors.rs:57` (EOF sem `\n`), `cors.rs:21` (linha de 111
  colunas em `preflight`), e `cargo fmt --check` também acusa `fetch.rs:50+` (pré-existente).
- **Cenário:** não há gate de `cargo fmt` no CI, então não quebra nada; mas o commit que extraiu
  `cors::preflight` introduziu o "No newline at end of file" (aparece no diff) — regride o
  boy-scout em arquivo tocado.
- **Correção:** rodar `cargo fmt` nos arquivos tocados (ou ignorar conscientemente e não deixar o
  diff marcando `\ No newline at end of file`).

### 2.3 Consider

- **C-01' — `continue-on-error` mascara também falha real do macOS.** Quando o runner voltar, um
  erro de empacotamento (ex.: mudança no `bundle.targets`, falta do `.dmg`) deixa o run verde e o
  artefato ausente — o único rastreador é o BUG-006. Sugestão: ao fechar o BUG-006, remover o
  `continue-on-error`; enquanto isso, um passo `if: runner.os == 'macOS' && always()` que escreva
  `::warning` (ou o `note` do job) ajuda quem olha o run.
- **C-02' — `package` segue sem `needs:`** (`.github/workflows/test-build-release.yml:93-103`):
  com o mask, a perna macOS é enfileirada mesmo com `lint`/`test`/`desktop` vermelhos (15 min de
  fila desperdiçados por run). (No branch remoto isso já foi resolvido com `needs: [test,
  desktop]` + `fail-fast: true`, mas não está no HEAD revisado.)
- **C-03' — `sniff` HLS com prazo muda a semântica em playlist que goteja mais que o prazo**
  (`desktop/src-tauri/src/seam/servidor.rs:201-205,213-224`): antes, `ler_ate` (sem prazo) só
  desistia no `read_timeout` do reqwest (~30 s) e então **reescrevia** o que tinha; agora, se o
  prazo (60 s) estoura, a resposta sai **sem reescrita** (URLs do upstream cruas, que o WebView
  não consegue buscar por causa da rota/CORS). É o trade-off certo contra T-08 (a vaga volta), o
  caso é patológico (upstream mudo por 60 s) e está coberto por
  `tests/vagas.rs:79` no lado da vaga. Se quiserem preservar a reescrita: no caminho `None`,
  reescrever se `eh_playlist(&buf) && buf.len() <= MAX_PLAYLIST` e o buffer terminar em `\n`.
- **C-04' — `linha_reescrita` mudou o comportamento em linha vazia**
  (`desktop/src-tauri/src/seam/hls.rs:93-104`): antes, uma linha vazia preservava
  `proxima_eh_playlist` (não zerava); agora `return (linha.to_string(), false)` zera. Só afeta
  playlist malformada (linha vazia entre `#EXT-X-STREAM-INF` e a URI) e, mesmo lá, `embrulhar`
  marca `hls=1` por extensão `.m3u8` (`hls.rs:135`) — impacto nulo; nenhum teste cobre. Nota de
  fidelidade ao refactor, não defeito.
- **C-05' — `specs/security/REVIEW-e02-e05.md:3-4`** agora remete à revisão independente sem
  dizer o desfecho da rodada 1 (as duas foram FAIL). Quem lê só o doc de segurança pode achar que
  o diff já passou. Sugestão: citar rodada 2/veredito final quando houver.
- **C-06' — Itens C-01..C-07 da rodada 1 seguem válidos e abertos:** ações de terceiros por tag
  (`actions/upload-artifact@v4`, `pnpm/action-setup@v4`, `actions/setup-node@v4`,
  `Swatinem/rust-cache@v2`, `dtolnay/rust-toolchain@stable`) com aviso de Node 20 no run;
  `additional_browser_args` replicando defaults do wry; nome do passo "`.dmg`/`.app`" mas só
  `.dmg` no glob; `specs/TRACEABILITY_LATEST.md`/`traceability-matrix.json` defasados;
  `pelaPonte` gravando a URL reescrita em `src`.
- **C-07' — `specs/verifications/e01s01-verify.yaml:19` não é YAML válido** (`yaml.safe_load` →
  "mapping values are not allowed here", linha 19, coluna 34). Pré-existente (fora do diff), mas
  derruba qualquer varredura que parsee todos os `*-verify.yaml`.
- **C-08' — `tests/test_robustez.py:120` é flaky na rede do runner** ("com internet, a falha é
  anotada com data" / "sem internet: nada é anotado" falharam no run `51333682782` do Linux, com
  `{'https://stream.test/fail/caido.mp4': [...]}` anotado antes do tempo). Pré-existente e fora do
  diff (o próprio autor corrigiu depois em `57308178`); cito porque é o outro gerador de CI
  vermelho do repositório.
- **C-09' — C-03 da rodada 1 parcialmente resolvido:** os 2 commits novos são de `danielvm-git
  <danielvm@gmail.com>`; os 14 anteriores seguem com autor `Claude <noreply@anthropic.com>` (sem
  rodapé de IA no corpo, verificado). Se o merge for squash, escolher o autor.
- **C-10' — `lib.rs:19`** (`janela(app.handle(), script.clone())`): o `clone()` é desnecessário
  (o `setup` é `FnOnce`); cosmético.

---

## 3. Conferência dos achados da rodada 1

| # | Achado r1 | Status | Evidência |
|---|---|---|---|
| M-01 | CI vermelho / macOS / `.dmg` | **parcial** | BUG-006 reescrito com a tentativa refutada + `.dmg` ausente declarado + workaround local (`BUG-006:16-29`); e05 marcada `in_progress` (`epic.yaml:4,12-13`), `gaps.closed: false`; **mas** nenhum run no HEAD (`check-runs` = 0) e os runs do branch seguem `failure` (`51333682782`, `51336683285`) → **segue must-fix** (M-01 residual) |
| M-02 | Ledger defasado | **corrigido** | `e02/e03/e04 epic.yaml` = `done`; 8 tasks = `passing`; `release-plan.yaml` = `done` (e05 `in_progress`); `execution-status.yaml` lista e02s01..e05s01; `state.yaml:73` reflete |
| M-03 | `verify:` das tasks | **corrigido** (com ressalva S-02') | e02 tasks 1-2, e03 tasks 1-2, e04 task 2 → `tests/test_desktop_play.py`; e04 task 1 → `cargo test`; e05 ganhou `cargo check --features smoke-cdp` (rodei: ok em macOS) mas mantém o `grep` |
| M-04 | Evidência de verify-work | **corrigido** | `e02s01..e05s01-verify.yaml` criados no formato de e01 (fases smoke/build/typecheck/lint/tests/manual + `terminal_verdict`); números conferem (42 testes Rust, 10 checagens); ressalva S-01' (passo macOS com `passed: true`) |
| M-05 | Doc de segurança errado | **corrigido** | `REVIEW-e02-e05.md:7` agora descreve feature `smoke-cdp` + `#[cfg(all(windows, …))]` + `additional_browser_args` + instaladores enviados antes do rebuild + "binário de smoke não é publicado" (confere com o workflow) |
| S-01 | `servidor.rs` 316 linhas | **corrigido** | `servidor.rs` = **290** linhas; `fluxo.rs` novo = 64; `cors::preflight` extraído |
| S-02 | `combinar_fluxo` 28 linhas | **corrigido** | `fluxo.rs:33-46` (14 linhas) + `tarefa_de_envio` `:49-64` (16); nenhuma função > 20 linhas nos arquivos tocados (medi) |
| S-03 | `pelaPonte` 2× | **corrigido** | `desktop/app/js/desktop.js:75-76` (`var pela = pelaPonte(u)`) |
| S-04 | Harness duplicado | **corrigido** | `tests/desktop_harness.py` (126 linhas) importado por `test_desktop.py` e `test_desktop_play.py`; test_desktop subiu 20/20 e play 10/10 |
| S-05 | Flake do `vagas.rs` | **corrigido** | `tests/vagas.rs:49-60` (`espera_status` com polling: 3 s p/ 503, 15 s p/ 200), `Mutex` serializando os 2 testes, e teste novo `sniff_hls_gotejando_comeca_a_entregar_no_prazo` (`:79`) |
| S-06 | `test_webview2.py` | **aberto** | → S-04' |
| S-07 | AC × teste e02/e03 | **aberto** | → S-05' |
| S-08 | Specs compactas / epic.yaml sem metadados | **aberto** | → S-06' |

---

## 4. O que verifiquei

### 4.1 Comandos (todos em `/tmp/audit-s2s5`,
`PATH="/Users/danielvm/Developer/TVComum-fork/.venv/bin:/opt/homebrew/bin:$PATH"`,
`CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`)

| Comando | Resultado |
|---|---|
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | **limpo** (0 warnings) |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **42 ok / 0 falhas** (12 unit + 1 `proxy` + 18 `seam` + 9 `seam_servidor` + 2 `vagas`; `vagas` em 5,6 s). O split não perdeu teste: 18+9 = 27, igual ao `seam.rs` anterior |
| `cargo check --manifest-path desktop/src-tauri/Cargo.toml --features smoke-cdp` | **ok** — é o `verify:` novo da e05 e roda até no macOS (o `#[cfg(all(windows, …))]` exclui o bloco) |
| `python3 -m compileall -q tests` | ok (rc=0) |
| `python3 tests/test_desktop_copy.py` | **17/17** (inclui `desktop.js` ES5 e < 110 linhas — hoje 86) |
| `python3 tests/test_desktop.py` | **20/20 ok** |
| `python3 tests/test_desktop_play.py` | **10/10 ok** |
| `sh tests/rodar-todos.sh` | **`testes com falha: 0`** (rc=0, 4m00s; inclui "ok com internet, a falha é anotada com data") |
| `cargo fmt --check` | **diffs** em `cors.rs` (novos, meu S-07'), `fetch.rs`/`cors.rs` teste (pré-existentes); não é gate |
| medição de tamanho de função (script próprio) | nenhuma função > 20 linhas em `seam/*.rs`, `lib.rs`, `tests/desktop_harness.py`; só helpers de 3 linhas (`texto`/`range_de`/`pegar`/`literal`), do tipo que já existia |
| `wc -l` | `servidor.rs` 290, `fluxo.rs` 64, `hls.rs` 195, `fetch.rs` 261, `mod.rs` 244, `cors.rs` 57, `lib.rs` 35, `seam.rs` 262, `seam_servidor.rs` 143, `vagas.rs` 106, `common/mod.rs` 283, `desktop_harness.py` 126, `test_desktop.py` 250, `test_desktop_play.py` 168, `desktop.js` 86 |
| `git diff --name-only 1cc8c16..HEAD \| grep -E '^(tizen\|orsay)/'` | **nenhum** arquivo de `tizen/` ou `orsay/` |
| `git log --format='%h\|%an\|%s' 1cc8c16..HEAD` + grep de rodapé em `%b` | 16 commits, Conventional em pt-BR, **sem** `Co-authored-by`/rodapé de IA; os 2 novos de `danielvm-git <danielvm@gmail.com>` |
| `yaml.safe_load` em `specs/verifications/e0{2..5}s01-verify.yaml`, `specs/epics/e0*/*.yaml`, `execution-status.yaml`, `release-plan.yaml`, `state.yaml`, `bugs/registry.yaml` | **todos válidos**; só `e01s01-verify.yaml` (pré-existente) quebra |
| `gh run list --branch claude/project-thread-a1qcbr` | 11 runs, **todos `failure`**; os 2 últimos (`51333682782`, `51336683285`) já sem o `continue-on-error` |
| `gh run view 51330170310 --json jobs` + log do job Windows | `lint ✓ test ✓ desktop ✓ package (windows-latest) ✓`; `package (macos-15)` **`cancelled`** 15m01s; log do Windows: `ok o WebView2 aceitou a conexão de depuração` / `ok a janela do app apareceu` / `ok a Home mostra canais vindos da ponte` → **3 verificações, 0 falharam**; artefatos `tvcomum-Windows` (10,8 MB) e `tvcomum-webview2-tela` |
| `gh api …/actions/runs/51248606029/artifacts` | `tvcomum-Windows` (10 836 451 B) + `tvcomum-webview2-tela` (77 980 B) — confirma a evidência citada em `e05s01-verify.yaml:24` |
| `gh api …/commits/0329dcf/check-runs` e `/check-suites` | **0 check-runs**; 3 suites de apps (cursor/sentry/claude) com 0 runs → **nenhum run no HEAD revisado** |
| `gh api …/commits/0329dcf/branches-where-head` | `fix/s2-s5-review` (sem PR; `gh pr list` mostra PR #2 **CLOSED**, PR #3 `docs/audit-s1-s5`, PR #1 merged) |
| `gh api …/compare/0329dcf...eb4d6c6f` | `diverged`, 3 commits, 15 arquivos — o branch remoto foi reescrito/rebaseado e **não** contém o SHA revisado |
| `gh run view 51333682782 --log-failed` | o `test` do Linux falhou em `tests/test_robustez.py:120` (flaky pré-existente, C-08') |
| `git diff 4fb452f..HEAD -- <cada área>` | li o diff inteiro dos 2 commits de resposta (workflow, `desktop.js`, `lib.rs`, `seam/{cors,fetch,fluxo,hls,mod,servidor}.rs`, `tests/`, `specs/**`) |

### 4.2 O que li (arquivos inteiros ou nas partes relevantes)

`seam/servidor.rs` (inteiro, 290 linhas), `seam/fluxo.rs` (inteiro), `seam/hls.rs` (inteiro),
`seam/cors.rs`, `seam/fetch.rs` (`alvo_publico`/`literal`/`resolver_dns`/`conferir_enderecos`),
`seam/mod.rs` (`ipv6_publico`/`faixa_v6_reservada`), `lib.rs` (inteiro), `desktop/app/js/desktop.js`
(inteiro), `.github/workflows/test-build-release.yml` (inteiro), `tests/desktop_harness.py`,
`tests/test_desktop.py` e `tests/test_desktop_play.py` (diff + checagens),
`desktop/src-tauri/tests/{seam.rs,seam_servidor.rs,vagas.rs,common/mod.rs}` (diff),
`specs/bugs/BUG-006*`, `specs/epics/e02..e05/*`, `specs/execution-status.yaml`,
`specs/release-plan.yaml`, `specs/state.yaml`, `specs/verifications/e0{2..5}s01-verify.yaml`,
`specs/security/REVIEW-e02-e05.md`, `specs/security/epics/e01/THREAT_MODEL.md` (diff),
`CONVENTIONS.md` (§ File-Size Exceptions, P0/P1).

### 4.3 Análise do refactor (risco de regressão)

1. **`fluxo.rs` × `servidor.rs` (S-01/S-02) — equivalente, sem vazamento.**
   `Vaga::pegar` (`fluxo.rs:19-21`) é `try_acquire_owned` + `prazo`, idêntico ao antigo
   `pegar_vaga` (que ficou `servidor.rs:126-132` só logando). `corpo_de` (`fluxo.rs:25-30`)
   preserva o caminho HEAD (`Body::empty()` → `vaga` e `corpo` descartados na hora).
   `combinar_fluxo` (`:33-46`) mantém `mpsc::channel(4)`, o prefixo opcional
   (`(!prefixo.is_empty()).then(...)`) e o `unfold`; `tarefa_de_envio` (`:49-64`) mantém o
   `select!` com `envio.closed()` + `send_timeout(pedaco, vaga.prazo)`, e agora recebe a `Vaga`
   como argumento (não precisa mais do `let vaga = vaga;` para forçar a captura inteira — a
   assinatura já a move). Os 4 caminhos que analisei na rodada 1 continuam valendo: cliente fecha
   → `closed()` → `break` → `vaga` dropada; cliente para de ler → `send_timeout` estoura →
   `break`; upstream para → `read_timeout` do reqwest → `next()` devolve `Err`/`None` → `break`;
   erro no meio → `io::Error::other`, mesmo contrato. Futuros no `select!` seguem cancel-safe.
2. **`sniff` com prazo (novo, fecha T-08 também no *sniff*) — correto.** `hls::ler_ate_com_prazo`
   (`hls.rs:26-38`) é `timeout(prazo, ler_ate(..)).ok()`; `sniff` (`servidor.rs:213-224`) devolve
   `Some(terminou)` ou `None` no estouro; `entregar_ou_reescrever` (`:194-206`) só reescreve com
   `Some(true)` + `eh_playlist` + `len <= MAX_PLAYLIST`. Comparei com o código anterior nos 6
   casos (não-playlist terminado, playlist pequena, playlist > 64 KiB terminada, playlist >
   `MAX_PLAYLIST`, `!eh_playlist` com buffer cheio, erro de leitura): idêntico, com a única
   diferença de que o **estouro de prazo** cai em `repassar` (buf parcial + resto do fluxo, vaga
   na tarefa) em vez de segurar a vaga (C-03'). Sem perda de bytes: o que já foi lido vai em
   `buf`.
3. **`hls.rs` (refactor `linha_reescrita`/`cortar_uri`) — equivalente, exceto linha vazia
   (C-04').** `cortar_uri` mantém o comportamento de `URI="` sem aspas de fechamento (imprime o
   resto literal). `reescrever` e `embrulhar` não mudaram.
4. **`cors::preflight` (`cors.rs:21-31`)** — idêntico ao bloco inline antigo; o
   `is_some_and(|v| v.eq_ignore_ascii_case("true"))` é equivalente ao
   `map(...).unwrap_or(false)`.
5. **`fetch.rs` (`literal`/`resolver_dns`)** — só achatamento; `conferir_enderecos` segue
   recusando lista vazia (`fetch.rs:190-192`), então `enderecos[0]` é seguro.
6. **`lib.rs` (`fn janela`)** — a janela continua sendo construída uma vez no `setup`; o
   `WebviewWindow` devolvido por `build()` é descartado mas a janela vive no app (mesmo
   comportamento de antes). O `#[cfg(all(windows, feature = "smoke-cdp"))]` segue aplicado só ao
   `additional_browser_args`; `cargo check --features smoke-cdp` no macOS não compila o bloco.
7. **Split de testes** — `tests/seam.rs` (18) + `tests/seam_servidor.rs` (9) = 27, os mesmos
   nomes de antes; `common/mod.rs` ganhou a rota `/goteja.m3u8` usada pelo teste novo de `vagas`.
8. **`vagas.rs`** — `espera_status` (`:49-60`) elimina o `sleep` fixo de 300 ms; o `Mutex`
   (`:14-18`) serializa os 2 testes do binário (cada um satura o seu próprio stub com 24 fluxos) —
   desnecessário mas inofensivo. O teste novo (`:79-92`) **discrimina**: no código de `4fb452f` o
   `ler_ate` sem prazo ficaria pendurado em `stream::pending()` e `#EXTM3U` nunca chegaria ao
   cliente dentro de 3 s.

---

## 5. Riscos residuais / dúvidas

1. **CI do branch está vermelho há 11 runs** e o HEAD revisado não tem run nenhum. Mesmo com
   `continue-on-error` funcionando, cada run gastará ~15 min de fila macOS antes de a perna ser
   cancelada — e, quando o runner voltar, um `.dmg` quebrado ficaria invisível (C-01').
2. **O `.dmg`/`.app` continua não entregue pelo CI** e o critério de aceite de e05 não foi
   satisfeito; o ledger é honesto (`in_progress`, `gaps.count: 1`), mas a fatia S5 não está
   fechada, e não há como fechá-la enquanto o runner macOS deste repositório/conta não for
   atribuído. Não há evidência local de `pnpm --dir desktop build` neste worktree (não há
   `desktop/src-tauri/target/release/bundle/`), então a frase do BUG-006 sobre o `.app` gerado em
   2026-12-22 é alegação do autor, não algo que eu tenha conferido.
3. **Não consegui rodar o job do Windows** localmente; aceito como evidência o run
   `51330170310` (log de `test_webview2.py` com 3/3 ok + artefatos `tvcomum-Windows` e
   `tvcomum-webview2-tela`) e `51248606029`.
4. **`tests/test_webview2.py` continua dependendo de internet real e de janela real**
   (`test_webview2.py` não foi tocado) — é a maior fonte de vermelho intermitente do CI, mesmo
   depois de o BUG-005 estar fechado; um stub local das listas eliminaria isso.
5. **Duas gerações de spec** (formato compacto × contável) e **dois `epic.yaml` sem
   metadados** — dívida que cresce a cada fatia (S-06').
6. **`cargo fmt` não é gate**; o diff acumula formatação divergente. Se em algum momento virar
   gate, vai ser um commit grande de ruído.
7. **Dúvida sobre `continue-on-error` em job `cancelled`**: se o autor confirmar por run que dá
   verde, o M-01 fecha direto; se não der, a saída (b) do M-01 (não pedir runner macOS enquanto o
   BUG-006 estiver aberto) é a única que dá CI verde de forma reprodutível.
8. **Ordem sugerida:** M-01 (run verde / gate da perna macOS) → S-01' (evidência) → S-03' (comentários
   do ledger) → S-02' (verify da e05) → S-04'/S-05'/S-06' → S-07' → C-01'..C-10'.
