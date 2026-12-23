# Revisão B (dupla-cega) — rodada 3 — fatias S2 a S5 do alvo desktop (e02–e05)

Revisor: **B** (contexto limpo; não participou da implementação; **não li**
`specs/verifications/REVIEW-S2-S5-A.md` nem `...-A-r2.md` para manter a independência).
Worktree: `/tmp/audit-s2s5`, branch `fix/s2-s5-review`, **`HEAD` = `d4d8260`**.
Alvo: `git diff 1cc8c16..HEAD` (31 commits, 54 arquivos, **+4223/−865**). O delta desde a minha
rodada 2 (`0329dcf` → `d4d8260`, 9 commits, 31 arquivos, +1948/−642) foi lido inteiro.
Revisão somente-leitura: só este relatório foi escrito.

---

## 1. Veredito

# PASS — nota **96/100**

**Zero must-fix.** O meu M-01 (único bloqueio da rodada 2) está **fechado com evidência real no
SHA entregue**: `d4d8260` tem o run **`51364474684` = `success`** (PR #4), com `lint` ✓ 6s,
`desktop` ✓ 3m18s, `test` ✓ 5m7s, `package` (Windows) ✓ 4m37s e `package-macos` **`skipped`**;
os 5 `check-runs` do commit estão `completed` (4 `success` + 1 `skipped`), e o job do Windows
publicou os 2 instaladores (`tvcomum-Windows` 10 849 938 B) e passou o smoke da janela real
(`3 verificações, 0 falharam`). A mitigação deixou de ser hipótese: a saída **(b)** que eu
recomendei (não pedir runner macOS enquanto o BUG-006 estiver aberto, com o job atrás de
`vars.MACOS_CI == '1'`) foi adotada e **exercitada** — o `continue-on-error` saiu do workflow.

Os 7 should-fix da rodada 2 estão corrigidos (5 integralmente, 2 com ressalva cosmetológica) e o
refactor grande que veio junto (`seam/entrega.rs` novo, `tests/common/stub.rs` novo,
`tests/seam_publico.rs` novo, `cargo fmt` em tudo) **não introduziu regressão**: clippy
`--all-targets` limpo, `cargo fmt --check` limpo, **42 testes Rust** e **49 checagens Chrome**
verdes localmente, `rodar-todos.sh` com `testes com falha: 0`.

O que segura a nota em 96 (e não 99) são só 2 should-fix de baixo impacto (uma frase defasada no
`epic.yaml` da e05 e duas funções acima do limite de 20 linhas da CONVENTIONS) e os consider de
sempre (S6 ausente, autoria mista dos commits, ações por tag).

---

## 2. Findings

### 2.1 Must-fix

**Nenhum.**

### 2.2 Should-fix

#### S-01'' — `epic.yaml` da e05 ainda afirma `continue-on-error`, que não existe mais no workflow
- **Onde:** `specs/epics/e05-windows-ci/epic.yaml:7` — `note: … ; job com continue-on-error
  enquanto o BUG estiver aberto`.
- **Cenário:** o workflow atual (`.github/workflows/test-build-release.yml`, sem `continue-on-error` em lugar nenhum) **não** tem
  `continue-on-error`: o job macOS virou `package-macos` com `if: vars.MACOS_CI == '1'`
  (`:153-156`). Quem ler o `epic.yaml` (é o arquivo que os gates de fase leem) vai procurar uma
  chave que não existe; o `e05s01-verify.yaml` já está correto ("job package-macos atrás de
  vars.MACOS_CI"), então os dois arquivos do mesmo ledger se contradizem. Mesmo resíduo de texto
  no comentário `:107` ("O macOS não entra nesta **matriz**" — não há mais matriz).
- **Correção:** trocar a frase do `note` por "job `package-macos` desligado (`vars.MACOS_CI`,
  ver BUG-006)" e o comentário da linha 107 por "não entra neste job".

#### S-05'' — Funções acima do limite de 20 linhas em dois arquivos tocados (regressão nova)
- **Onde:** `desktop/src-tauri/src/seam/entrega.rs:38` (`entregar_ou_reescrever`, **38 linhas**);
  `desktop/src-tauri/tests/common/stub.rs:155` (`subir_stub`, **43 linhas**) e `:209`
  (`subir_stub_lan`, **28 linhas**).
- **Cenário:** na rodada 2 eu medi **nenhuma** função > 20 linhas em `seam/*.rs`; o ramo do 502
  (commit `123d8f5`) cresceu `entregar_ou_reescrever` de ~20 para 38 linhas, e o harness novo de
  stub concentra a tabela de rotas numa função de 43. `CONVENTIONS.md:90` diz "Functions: 4–20
  lines" (o resto do diff, medido por script, só tem 24–25 linhas em `fetch.rs`/`hls.rs`, prévio).
- **Correção:** extrair `recusa_playlist_sem_fim(url_final, cli)` (as 12 linhas do 502 + log) de
  `entregar_ou_reescrever`, e a montagem do `Router` de `subir_stub` para `fn rotas() -> Router`
  (com os handlers fora). 5 minutos, sem mudança de comportamento.

### 2.3 Consider

- **C-01'' — A evidência da e05 cita o run do commit anterior, não o do SHA entregue.**
  `specs/verifications/e05s01-verify.yaml:39` registra `…/runs/51361761529` (commit `10d4b55`);
  o run do `d4d8260` é **`51364474684`** (também `success`, 0,6 s mais novo). Trocar (ou citar os
  dois) deixa a evidência apontando para o SHA exato. O `BUG-006:37-38` tem o mesmo texto.
- **C-02'' — `verify:` da task 2 da e05 trocou um `grep` por um tautológico.**
  `specs/epics/e05-windows-ci/e05s01-tasks.yaml:15` agora é `cargo check … --features smoke-cdp &&
  python3 -m py_compile tests/test_webview2.py && test -f specs/verifications/e05s01-verify.yaml`
  — o `test -f` verifica a existência de um arquivo de spec que o próprio autor cria (não é gate).
  Melhor que o `grep`, mas o gate real é o run do CI (que agora está citado no verify yaml).
  Sugestão: `gh run view <id> --json conclusion,artifacts` quando houver `gh` no runner, ou só
  remover o `test -f` e apontar para o `ci_run`.
- **C-03'' — `concurrency: cancel-in-progress: true`** (workflow `:19-22`): em push rápido no
  mesmo branch, o run anterior fica `cancelled` (foi o que houve em `51358919672`, 4m20s). Sem
  branch protection (`gh api …/branches/main/protection` → 404) isso não bloqueia nada hoje; vira
  um detalhe no dia em que `main` exigir checks obrigatórios (GitHub trata `cancelled` como não
  verde e o run precisa ser re-executado).
- **C-04'' — O `apt` do job `test` não recebeu o mesmo tratamento do `desktop`.**
  `.github/workflows/test-build-release.yml:54-55` ainda faz `sudo apt-get update` cru; o
  `timeout-minutes: 15` do job (l. 42) é a única mitigação. O `desktop` (que foi o que travou
  42 min no run `51348409348`) ganhou `-o Acquire::*::Timeout=15` + `timeout-minutes: 10` no
  passo. Simetria: copiar o `SUDO_APT` para o `test` (custo zero).
- **C-05'' — Prazos do teste `cliente_parado_libera_a_vaga`:** `tests/vagas.rs:74-93` usa
  `ponte_com_prazo(3s)` e abre 24 conexões cruas em sequência antes de conferir o 503. No CI
  (Linux, 2 vCPU) o binário inteiro levou 3,63 s (local 3,52 s) e passou nas duas execuções
  verdes; a margem (~2 s entre a 24ª vaga e o `assert 503`) é suficiente mas sensível a runner
  lento. Se aparecer flake, subir o prazo para 5 s (o teste já espera 8 s depois).
- **C-06'' — S6 (Linux/WebKitGTK) continua ausente do diff** (`git diff --name-only … | grep -i
  linux` → nada) e segue como must-fix na auditoria do autor. Registro aqui porque o brief pediu
  confirmação: confirmado.
- **C-07'' — Ações de terceiros por tag** (`actions/checkout@v6`, `upload-artifact@v4`,
  `setup-python@v5`, `setup-node@v4`, `pnpm/action-setup@v4`, `Swatinem/rust-cache@v2`,
  `dtolnay/rust-toolchain@stable`) — inalterado; o log do run novo ainda mostra os avisos de
  `DEP0040` (punycode) e `DEP0169` (url.parse) vindo do `upload-artifact@v4` (Node 20).
- **C-08'' — `specs/verifications/e01s01-verify.yaml:19` continua YAML inválido** (pré-existente,
  fora do diff): `yaml.safe_load` → "mapping values are not allowed here". Todos os outros
  `*-verify.yaml` (e02–e05), `epic.yaml`, `*-tasks.yaml`, `execution-status.yaml`,
  `release-plan.yaml`, `state.yaml`, `bugs/registry.yaml` fazem parse.
- **C-09'' — Autoria mista:** 5 dos 9 commits novos (`e46ee5e`, `868de90`, `29b26bb`, `4717eb8`
  e os antigos) são de `Claude <noreply@anthropic.com>`; **sem** `Co-authored-by`/rodapé de IA no
  corpo (conferido em todos os 31 commits). Se o merge for squash, escolher o autor.
- **C-10'' — `test_webview2.py` continua dependendo de internet real e de janela real**
  (exclusão de falso-positivo do brief); agora com `len(sys.argv)`, `PERFIL` removido no
  `finally`, `ROOT`-relativo e `try/except` no diagnóstico — o S-04' fechou.

---

## 3. Conferência dos achados da rodada 2

| # | Achado r2 | Status | Evidência (rodada 3) |
|---|---|---|---|
| **M-01** | CI vermelho no branch / nenhum run no HEAD / `continue-on-error` não exercitado | **corrigido** | Saída (b): `package-macos` fora da matriz, `if: vars.MACOS_CI == '1'` (`.github/workflows/test-build-release.yml:153-156`), `package` incondicional no Windows com `needs: [test, desktop]` (`:111`). **Run `51364474684` = `success`** com `headSha = d4d8260…` (o HEAD): `lint` ✓, `desktop` ✓ 3m18s, `test` ✓ 5m7s, `package` ✓ 4m37s, `package-macos` `skipped`; artefatos `tvcomum-Windows` 10 849 938 B (2 arquivos: `.msi` + `.exe`) e `tvcomum-webview2-tela` 77 980 B; smoke no Windows: `ok o WebView2 aceitou a conexão de depuração` / `ok a janela do app apareceu` / `ok a Home mostra canais vindos da ponte` / `3 verificações, 0 falharam`. BUG-006 atualizado (`:23-27`), e05 segue `in_progress` com `gaps.count: 1` (honesto) |
| S-01' | `passed: true` num passo "NÃO entregue" | **corrigido** | `specs/verifications/e05s01-verify.yaml:26-29` → `passed: false`, `actual` agora cita `package-macos`/`vars.MACOS_CI` |
| S-02' | `verify:` da task 2 da e05 era um `grep` | **corrigido com ressalva** | `e05s01-tasks.yaml:15` → `cargo check --features smoke-cdp && py_compile tests/test_webview2.py && test -f …/e05s01-verify.yaml`; o `grep` saiu, mas o `test -f` é tautológico → **C-02''** |
| S-03' | Comentários de topo do ledger apagados | **corrigido** | `specs/execution-status.yaml:1-3` (voltaram "Story done/todo source of truth…", "BCPs recontados pelo motor BCP 13 dimensões", ponteiro `BCP-e01-2026-12-22.md`) e `specs/release-plan.yaml:1-8` (mapa `S1→e01 … S6`) |
| S-04' | `tests/test_webview2.py` 4 defeitos | **corrigido** | `:20-21` `len(sys.argv) < 2` → `sys.exit`; `:22-24` `PERFIL` + `shutil.rmtree` no `finally` (`:95`); `:77-78` `ROOT`-relativo; `:81-84` `try/except` no `pg.evaluate` |
| S-05' | AC × teste em e02/e03 | **corrigido** | `tests/test_desktop_play.py:125-131` ganhou `PageDown` (volta pra 'Canal Claro' e toca) e o favorito passou a ser conferido em 'Canal Claro'; `:143-145` filtro combinado `f:cc:pt` + `f:cat:news` → `1 canal … Notícias`. Rodei: **12 checagens, 0 falharam** |
| S-06' | Specs compactas / `epic.yaml` sem metadados | **corrigido** | `e02/e03/e04/e05 epic.yaml` ganharam `wsjf`, `sequence`, `bcp_method`, `spec_format`; exceção registrada em `specs/state.yaml:75-76` (`notes.spec_format_e02_e05`). Ressalva: o `note` da e05 ficou defasado → **S-01''** |
| S-07' | `cors.rs` sem `\n` no fim + `cargo fmt --check` sujo | **corrigido** | `cargo fmt --check` → **rc=0, sem diffs** (cors.rs, fetch.rs, hls.rs, mod.rs, fluxo.rs, servidor.rs, entrega.rs todos formatados; `cors.rs:68` termina com newline) |
| C-01' | `continue-on-error` mascara falha real do macOS | **obsolescido** | o `continue-on-error` não existe mais; o job macOS é opt-in |
| C-02' | `package` sem `needs:` | **corrigido** | `.github/workflows/test-build-release.yml:111` `needs: [test, desktop]` (idem `:156`) |
| C-03' | `sniff` sem prazo → playlist crua | **corrigido** | `entrega.rs:60-73`: prazo estourado + `eh_playlist` → **502** em texto puro com CORS + log `falha_busca`/`playlist sem fim` (e a vaga é dropada no `return`); não-playlist segue para `repassar` (`:74`) como antes. Teste discrimina: `tests/vagas.rs:95-115` (`sniff_hls_gotejando_vira_502_no_prazo`, prazo 500 ms) |
| C-04' | `linha_reescrita` zerava `proxima` em linha vazia | **corrigido** | `seam/hls.rs:104-106` `return (linha.to_string(), proxima)` |
| C-05' | Doc de segurança sem desfecho | **parcial** | `specs/security/REVIEW-e02-e05.md:9-13` ganhou o parágrafo do 502 no sniff (correto vs. código); segue sem dizer o veredito das rodadas (menor) |
| C-06' | Ações por tag / `additional_browser_args` / `TRACEABILITY` defasados | **aberto** | → C-07'' |
| C-07' | `e01s01-verify.yaml` inválido | **aberto** | → C-08'' |
| C-08' | `test_robustez.py` flaky | **corrigido** | `tests/test_robustez.py:117-121` e `:131-135`: espera em laço (até 20 s) pela anotação/ação em vez de tempo fixo. `rodar-todos.sh` verde local; `test` verde nos 3 runs seguidos (`51358455201`, `51361761529`, `51364474684`) |
| C-09' | Autoria mista | **aberto** | → C-09'' |
| C-10' | `lib.rs:19` `.clone()` desnecessário | **aberto** | cosmético, arquivo fora do delta desta rodada |

---

## 4. O que verifiquei

### 4.1 Comandos (todos em `/tmp/audit-s2s5`)
`PATH="/Users/danielvm/Developer/TVComum-fork/.venv/bin:/opt/homebrew/bin:$PATH"`,
`CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`.

| Comando | Resultado |
|---|---|
| `git rev-parse HEAD` / `git status --short` | `d4d8260de698d92b9dd61b02675e40baebb2664f`, branch `fix/s2-s5-review`, árvore limpa |
| `git diff --shortstat 1cc8c16..HEAD` | 54 arquivos, +4223/−865 (31 commits) |
| `git diff --shortstat 0329dcf..HEAD` | 31 arquivos, +1948/−642 (9 commits: `123d8f5`, `a2b3811`, `e46ee5e`, `868de90`, `29b26bb`, `9a140ca`, `4717eb8`, `10d4b55`, `d4d8260`) |
| `git diff --name-only 1cc8c16..HEAD \| grep -E '^(tizen\|orsay)/'` | **nenhum** |
| `md5 desktop/app/js/app.js desktop/app/css/style.css` × `orsay/TVComum/...` | **idênticos** (28515840…, e27c6a68…) e fora do diff |
| `cargo fmt --check` | **rc=0**, sem diffs (era S-07') |
| `cargo clippy --all-targets -- -D warnings` | **limpo** |
| `cargo clippy -- -D warnings` (comando do AGENTS.md) | **limpo** |
| `cargo test` | **42 ok / 0 falhas**: 12 unit, 1 `proxy`, 6 `seam`, 12 `seam_publico`, 9 `seam_servidor`, 2 `vagas` (3,52 s) |
| `python3 tests/test_desktop_copy.py` | **17/17** |
| `python3 tests/test_desktop.py` | **20/20** |
| `python3 tests/test_desktop_play.py` | **12/12** (inclui PageDown e filtro combinado novos) |
| `sh tests/rodar-todos.sh` | **`testes com falha: 0`**, rc=0 (rodou inteiro, inclui `test_robustez.py`) |
| `actionlint .github/workflows/test-build-release.yml` | **rc=0**, sem avisos |
| `yaml.safe_load` em `e0{2..5}s01-verify.yaml`, `epics/*/*.yaml`, `execution-status.yaml`, `release-plan.yaml`, `state.yaml`, `bugs/*.yaml` | **todos válidos**; só `e01s01-verify.yaml` quebra (C-08'') |
| script próprio de tamanho de função (`src/seam/*.rs`, `lib.rs`, `tests/common/*`) | 3 achados novos > 20 linhas → **S-05''**; os demais (21–25) são prévios |
| `grep -nE 'unwrap\(\)\|expect\(\|panic!\|unsafe' src/seam/*.rs src/lib.rs` | só em `mod testes` e no `expect("erro ao abrir a janela")` de `lib.rs:18` (S1) |
| `git log --format='%h\|%an\|%s' 1cc8c16..HEAD` + `%b` grep | 31 commits, Conventional em pt-BR, **sem** rodapé de IA; 5 com autor `Claude <noreply@anthropic.com>` |
| `gh run list --repo danielvm-git/TVComum --limit 8` | `51364474684` (branch, PR) `queued`→**success**; `51361761529` success; `51358455201` success; `51348409348` success; os antigos `51333682782`/`51336683285` `failure` (pré-M-01) |
| `gh pr view 4 --repo danielvm-git/TVComum` | OPEN, `headRefName: fix/s2-s5-review`, `headRefOid: d4d8260…`, `mergeable: MERGEABLE` |
| `gh pr checks 4` (depois do run terminar) | `lint pass 6s` · `desktop pass 3m18s` · `test pass 5m7s` · `package pass 4m37s` · `package-macos skipping` |
| `gh run view 51364474684 --json …` | `headSha = d4d8260…`, `conclusion = success`, `event = pull_request` |
| `gh api …/commits/d4d8260…/check-runs` | 5 checks `completed`: `package-macos skipped`, `package`/`test`/`desktop`/`lint` `success` |
| `gh api …/actions/runs/51364474684/artifacts` | `tvcomum-Windows` 10 849 938 B · `tvcomum-webview2-tela` 77 980 B |
| log do job `package` (run do HEAD) | `With the provided path, there will be 2 files uploaded` (`.msi` + `.exe`); smoke: `ok o WebView2 aceitou a conexão de depuração`, `ok a janela do app apareceu`, `ok a Home mostra canais vindos da ponte`, `3 verificações, 0 falharam`; screenshot `77980` B enviado |
| `gh api …/actions/runs/51361761529/jobs` | `lint success`, `desktop success` (3m06s), `test success` (4m40s), `package success` (4m35s), `package-macos skipped` |
| log `cargo test` do run do HEAD | `12/1/6/12/9/2` = 42, `vagas` 3,63 s (local 3,52 s) — sem flake |
| `gh api …/actions/runs/51348409348/jobs` | `desktop` 13:50:55→14:36:01 (**45 min**, o apt preso) — confirma que a mitigação do apt está no job certo |
| `gh api …/branches/main/protection` | 404 "Branch not protected" |
| `gh variable` / `if: vars.MACOS_CI` | `package-macos` aparece como `skipping` nos 4 runs do PR → a variável está desligada, como documentado |

### 4.2 O que li (inteiro ou no diff relevante)

`seam/entrega.rs` (novo, 163 linhas, inteiro), `seam/servidor.rs` (diff: o que saiu para
`entrega.rs`, visibilidades `pub(super)`, `Cors`/`Cliente`), `seam/cors.rs`, `seam/fluxo.rs`,
`seam/hls.rs` (`ler_ate_com_prazo`, `linha_reescrita`), `seam/fetch.rs` (só fmt),
`seam/mod.rs` (`mod entrega;` privado + fmt), `tests/common/stub.rs` (novo, 236 linhas, inteiro),
`tests/common/mod.rs` (126), `tests/seam_publico.rs` (novo, 247, inteiro), `tests/seam_servidor.rs`
(inteiro), `tests/seam.rs`, `tests/proxy.rs`, `tests/vagas.rs` (inteiro),
`.github/workflows/test-build-release.yml` (inteiro), `tests/test_webview2.py` (inteiro),
`tests/test_desktop_play.py` (diff), `tests/test_robustez.py` (diff), e os diffs de
`specs/bugs/BUG-006*`, `specs/epics/e02..e05/*`, `specs/execution-status.yaml`,
`specs/release-plan.yaml`, `specs/state.yaml`, `specs/verifications/e05s01-verify.yaml`,
`specs/security/REVIEW-e02-e05.md`.

### 4.3 Análise do refactor novo (risco de regressão)

1. **`servidor.rs` → `entrega.rs`** — corte mecânico: as funções (`entregar`,
   `entregar_ou_reescrever`, `sniff`, `repassar`, `resposta_hls`, `montar`, `aplicar_cors`,
   `aplicar_cabecalhos`) estão idênticas byte a byte; só ganharam `pub(super)` (`texto_com`,
   `Cliente`, `Cors`) e `mod entrega;` é privado em `mod.rs`. `servidor.rs` caiu de 290 para ~120
   linhas; a única mudança de comportamento no arquivo é a que já foi revisada no C-03'.
2. **O ramo 502 do sniff (`entrega.rs:60-73`)** — equivalente à minha sugestão de C-03': quando
   `terminou` é `None` (prazo de 60 s estourado) **e** o buffer já começa com `#EXTM3U`, a
   resposta é `502` texto puro com CORS + log `falha_busca` (url truncada em 120 por `log_json`).
   Conferi os 3 caminhos: (a) `Some(true)` + playlist + `<= MAX_PLAYLIST` → reescrita normal;
   (b) `Some(true)` + não-playlist / playlist grande → `repassar` (igual ao anterior); (c) `None` +
   não-playlist (segmento `.ts` que não enche 64 KiB em 60 s) → `repassar`, sem 502. A `Vaga` é
   consumida por valor: no `return` do 502 ela é dropada na hora (sem vazamento de vaga, sem
   tarefa órfã). Nada de novo em CORS/Host.
3. **`tests/common/stub.rs` + `seam_publico.rs` + `common/mod.rs`** — a separação preserva os
   testes: 6 + 12 + 9 + 2 + 12 unit + 1 proxy = 42 (a rodada 2 tinha 42 pelos mesmos nomes; o
   `CHECK` de 27 do `seam` agora é 6+12+9=27). `subir_stub_lan` sobe em `127.0.0.3` (Linux) ou
   `::1` (macOS) e **conta** pedidos; os 3 testes de IP privado/redirecionamento conferem
   `lan_pedidos == antes` e `!corpo.contains(SEGREDO)` — bom discriminante, e o `publico_lan_recusado`
   evita `::ffff:127.0.0.1` com o comentário certo (é o IP do próprio stub "internet").
   `pedir` continua com `Host` inyectável e `enc()` inalterado.
4. **`vagas.rs`** — `espera_status` (polling 100 ms) substituiu `sleep` fixo; `Mutex` serializa os
   2 testes; o teste novo do 502 usa `ler_linha` cru e exige `HTTP/1.1 502` **e** `< 4 s`.
   Medi: 3,52 s local / 3,63 s CI.
5. **Meu falso alarme anterior, corrigido agora:** `desktop/app/js/app.js` "diferente" era só o
   caminho errado do `orsay` — está idêntico a `orsay/TVComum/js/app.js` e intocado no diff.
6. **`cargo fmt` em massa** — tocou 6 arquivos de `src/seam/` e os testes; não mudou lógica (os
   diffs são só quebras de linha), `clippy --all-targets -D warnings` limpo e 42/42 verdes.
7. **Merge do branch do PR #5 (`10d4b55`)** — trouxe `needs: [test, desktop]`, `Item` do teste de
   vaga e o `test_robustez.py` com espera; o arquivo final (lido inteiro) tem 5 jobs coerentes
   (`lint`, `test`, `desktop`, `package`, `package-macos`) e `actionlint` limpo.

---

## 5. Riscos residuais / dúvidas

1. **O `.dmg`/`.app` continua não entregue** e o critério de aceite de e05 não foi satisfeito; o
   ledger é honesto (`e05`/`e05s01` = `in_progress`, `gaps.closed: false, count: 1`,
   `manual.steps[1].passed: false`). Enquanto o BUG-006 estiver aberto, `package-macos` fica
   desligado e a e05 não fecha — o run diário fica verde sem provar o lado macOS.
2. **Ninguém observou `package-macos` rodando verde**: a única evidência é ele `skipped`. Quando
   o runner macOS desta conta voltar, o primeiro `MACOS_CI=1` vai ser o primeiro teste real do
   job (que hoje tem `pnpm build` + `upload-artifact` com `if-no-files-found: error` — se o
   pacote macOS não gerar `dmg/*.dmg`, o job fica vermelho, o que é o comportamento certo).
3. **Não consigo verificar localmente o `.msi`/`.exe` gerado** (não há `target/release/bundle` no
   worktree); aceito como evidência o run `51364474684` (2 arquivos enviados, `tvcomum-Windows`
   10,8 MB) e o smoke de 3 verificações na janela real.
4. **`vagas.rs` com 3 s de prazo** (C-05''): passou em 2 execuções de CI e 1 local; margem de ~2 s.
5. **S6 (Linux/WebKitGTK) não existe** — confirmei a ausência no diff; é o must-fix conhecido da
   auditoria do autor, fora do escopo desta rodada.
6. **`cargo fmt` agora é gate de fato?** Não: continua sem passo no CI, mas está limpo no HEAD.
   Se um commit futuro reintroduzir sujeira, ninguém acusa — sugestão de baixo custo: `cargo fmt
   --check` como passo do `lint` ou do `desktop`.
7. **Ordem sugerida:** S-01'' (uma linha no `epic.yaml` da e05) → C-01'' (citar o run do HEAD) →
   S-05'' (extrair as 2 funções) → C-02''/C-03''/C-04'' → fechar o BUG-006 com um run
   `MACOS_CI=1` verde e virar a e05 para `done`.
