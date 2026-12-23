# Revisão independente A — fatias S2 a S5 (epics e02–e05, alvo desktop)

Revisor **A** (dupla-cega, contexto limpo, sem participação na implementação).
Worktree `/tmp/audit-s2s5`, branch `claude/project-thread-a1qcbr`, `HEAD` = `4fb452f`.
Alvo: `git diff 1cc8c16..HEAD` (14 commits, 29 arquivos, +795/−34).
Revisão somente-leitura: nenhum arquivo do repositório foi alterado além deste relatório;
o único artefato escrito foi `specs/verifications/REVIEW-S2-S5-A.md`.

---

## 1. Veredito

**PASS — nota 94 / 100.**

**Zero must-fix.** Os gates estão verdes e reproduzi todos eles nesta máquina (§3): clippy
limpo, **41 testes Rust** (12 unitários + 27 `seam` + 1 `proxy` + 1 `vagas`), 17 + 20 + 10
checagens Python, `rodar-todos.sh` com `testes com falha: 0`, `actionlint` limpo.

Nada que quebre invariante de segurança, contrato da ponte ou critério de aceitação das
S2–S5 foi encontrado: o `pelaPonte` não cria laço, não injeta query e não tem rota de fuga
para fora da ponte; a tarefa própria de `combinar_fluxo` realmente devolve a vaga (e o
`let vaga = vaga;` é *load-bearing* — sem ele a permissão seria dropada no retorno de
`combinar_fluxo` e o próprio teste `vagas.rs` falharia na asserção de 503); a feature
`smoke-cdp` não alcança instalador; o job `package` não vaza credencial nem porta.

A nota fica no piso da faixa (`94`) por **cinco should-fix** que sustentam a nota e devem ser
fechados antes de arquivar as capsules:

1. o ledger das S2–S5 não foi escrito (status `todo`/`failing`, sem `verify.yaml`, sem BCP,
   `execution-status.yaml` só tem e01, e a auditoria do autor citada no brief **não existe**
   no worktree);
2. os `verify:` das tarefas de e02/e03/e04 apontam para **o teste errado**;
3. dois documentos de segurança afirmam o contrário do que foi implementado (`REVIEW-e02-e05.md`
   diz "variável de ambiente"; a realidade é feature de Cargo);
4. resto de T-08: o *sniff* HLS (`hls::ler_ate`) não tem prazo nenhum e segura a vaga — com
   upstream público que goteja, as 24 vagas ficam presas e o `PRAZO_CLIENTE` nunca é votado;
5. `seam/servidor.rs` passou de 291 → **316 linhas** (teto de 300, P2) e `combinar_fluxo` tem
   28 linhas (teto de 20).

Distribuição: **0 must-fix, 5 should-fix, 8 consider**.

---

## 2. Findings

### Respostas diretas às 6 incertezas do autor (resumo, com o finding correspondente)

| # | Pergunta | Resposta curta |
|---|---|---|
| 1 | A tarefa própria garante que a vaga volta (cliente fecha / para de ler / upstream para / erro no meio)? | **Sim para os quatro casos** — `envio.closed()` cobre o fechamento, `send_timeout(prazo)` cobre o cliente parado, `read_timeout` de 30 s do reqwest cobre upstream parado, `select!`/`send_timeout` devolvem `Err` e viram `break`. Sem vazamento de task (a tarefa sempre termina por um dos ramos) e sem corrida: a permissão vive dentro do `async move` da task e só cai no `break`. **Mas** ver **S-4**: no caminho de *sniff* HLS a vaga é segurada sem prazo algum e o `PRAZO_CLIENTE` nunca é votado. |
| 2 | `pelaPonte` cobre todos os casos de mídia? Cria laço/injeção? | Cobre: `<video>` **e** `<audio>` (a rádio usa `Html5Player`, que é `createElement('video')`, e os dois passam por `HTMLMediaElement.prototype.load`); `hls.js` usa outro caminho mas o `src` que chega nele já é a URL da ponte vinda de `streamUrl`. Sem laço (idempotente por `indexOf(base + '/') === 0`, e mesmo num duplo embrulho acidental para na segunda volta) e sem injeção (`encodeURIComponent` codifica `&=?#+`; o `base` é `http://127.0.0.1:<u16>` fixo). **Ressalvas** em C-1, C-2, C-3, C-4. |
| 3 | `tests/vagas.rs` prova o que diz? | **Sim, e prova mais do que o comentário diz**: as 24 conexões cruas que nunca leem mantêm as 24 vagas (a asserção de 503 é o que valida a precondição e, de quebra, falharia se `_permissao` fosse dropada cedo), e 4 s depois um 25º pedido recebe 200 com `prazo = 500 ms`. Não é decorativo. |
| 4 | `smoke-cdp` + `additional_browser_args` no `lib.rs`? | **Correto e seguro.** Conferi o fonte do wry 0.58.2 (`webview2/mod.rs:344-370`): o padrão é exatamente `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection` + ` --autoplay-policy=no-user-gesture-required` quando `autoplay`, e `additional_browser_args` **substitui** (`unwrap_or_else`), não concatena — o comentário do `lib.rs:19` está certo e nada de útil se perde (não há `proxy_config`). A linha está sob `#[cfg(all(windows, feature = "smoke-cdp"))]` num `let`, então o literal sai do binário em qualquer outro caso; `smoke-cdp = []` não é default. |
| 5 | O job `package` do CI quebra ou vaza algo? | Não quebra e não vaza: `permissions: contents: read` no topo do workflow; `--no-bundle`, `--features` e `tauri build` existem de fato no CLI v2 (conferi `crates/tauri-cli/src/build.rs:41-49`); `pnpm-lock.yaml` v9.0 casa com pnpm 11; os três globs de bundle batem com `"targets": "all"`; `if-no-files-found: error` só dispara com zero arquivos; os instaladores são enviados **antes** do rebuild com `smoke-cdp`, e esse rebuild não é publicado. Riscos só de manutenção (C-7). |
| 6 | O que falta no ledger e na evidência de verify-work? | **Falta quase tudo** — ver **S-1** e **S-2**. |

---

### Should-fix

#### S-1 — should-fix — ledger e evidência de verify-work das S2–S5 não existem ou estão falsos

- **Onde:**
  - `specs/epics/e02-tv-ao-vivo/epic.yaml:5` (`status: todo`), `e02s01-tasks.yaml:4,11,16`
    (`status: failing` nas duas tarefas);
  - o mesmo em `specs/epics/e03-radio-busca-filtros/epic.yaml:5` + `e03s01-tasks.yaml:4,11,16`,
    `e04-ponte-robusta/epic.yaml:5` + `e04s01-tasks.yaml:4,11,16`,
    `e05-windows-ci/epic.yaml:5` + `e05s01-tasks.yaml:4,11,16`;
  - `specs/release-plan.yaml:19-54` (e02–e05 todos `status: todo`);
  - `specs/execution-status.yaml:4-22` (só `e01*`; nenhuma menção a e02–e05);
  - `specs/state.yaml:73` ("fatias S2-S6 ainda sem capsule" — já têm capsule desde `40839a8`);
  - `specs/verifications/`: **nenhum** `e02s01-verify.yaml`, `e03s01-verify.yaml`,
    `e04s01-verify.yaml`, `e05s01-verify.yaml` e nenhum `BCP-e02..e05` (só existem
    `e01s0{1..4}-verify.yaml` e `BCP-e01-2026-12-22.md`);
  - `specs/verifications/AUDIT-S1-S5-2026-12-23.md` — **citado no brief (`:45`) como artefato
    a ler, e não existe** neste worktree (`find specs -type f` e `git log` não o acham; não
    está nem como arquivo não rastreado). Consequência prática: o must-fix de "ausência da S6"
    que o brief (`:98`) diz estar registrado **não está registrado em lugar nenhum de `specs/`**
    — `grep -rn "S6" specs/` só devolve a linha do escopo e notas de S1.
- **Cenário concreto:** quem entrar no repositório amanhã (ou o próprio `build-epic`) lê
  `e04s01-tasks.yaml` e conclui que a S4 está em vermelho; ou o contrário, confia em
  `release-plan.yaml` e vê quatro epics `todo` que já estão prontos. E a decisão "S6 fora,
  como must-fix" não fica documentada em lugar auditável — inclusive para uma eventual
  release-branch, que gateia em `execution-status.yaml`/`verify.yaml`.
- **Correção:** um commit `docs(specs): atualiza o ledger das fatias S2 a S5` que:
  1. marca `status: done` em `epic.yaml`, `e0Ns01-tasks.yaml` (as duas tarefas) e
     `release-plan.yaml` para e02–e05, e acrescenta e02–e05 em `execution-status.yaml`;
  2. escreve `specs/verifications/e0{2,3,4,5}s01-verify.yaml` com o que foi de fato rodado
     (comandos do §3 + saídas: 41 testes, 10 checagens de `test_desktop_play.py`, etc.);
  3. registra o `AUDIT-S1-S5` (ou o apaga do brief) e, em algum lugar de `specs/`
     (`SCOPE_LATEST.yaml` ou um BUG/epic), o must-fix de S6;
  4. corrige `state.yaml:73`.
- **Bloqueia o PASS?** Não, porque é processo e o brief pede explicitamente que eu diga o que
  falta; mas é o item que mais puxou a nota para baixo (de ~96 para 94) e deve entrar antes
  de arquivar as capsules / abrir a PR.

#### S-2 — should-fix — os `verify:` das tarefas de e02, e03 e e04 apontam para o teste errado

- **Onde:** `specs/epics/e02-tv-ao-vivo/e02s01-tasks.yaml:10` e `:15`,
  `e03-radio-busca-filtros/e03s01-tasks.yaml:10` e `:15`,
  `e04-ponte-robusta/e04s01-tasks.yaml:15` — todos com
  `verify: '... python3 tests/test_desktop.py'`.
  `e05-windows-ci/e05s01-tasks.yaml:15` usa `verify: 'grep -q test_webview2.py .github/...'`.
- **Cenário concreto:** quem rodar o `verify` da tarefa 1 da e02 ("Teste (RED) e desvio de
  mídia http pela Ponte") roda `tests/test_desktop.py`, que **não** tem nenhum canal `http://`
  comum e passa mesmo com o `pelaPonte` removido. O teste que realmente cobre a e02/e03/e04 é
  `tests/test_desktop_play.py` (10 checagens), criado em `88ddecf` justamente para isso. A
  tarefa 2 da e05 "prova" o smoke com um `grep` no YAML, não com o smoke.
- **Regra violada:** `CONVENTIONS.md` §Risk Tiers P1 `[verify-per-story]` — "Every story and
  task has runnable verify: commands" (aqui os comandos rodam, mas verificam outra coisa).
- **Correção:** trocar por `python3 tests/test_desktop_play.py` nas cinco linhas e, na e05,
  usar `cargo check --manifest-path desktop/src-tauri/Cargo.toml --features smoke-cdp`
  (que é o máximo verificável fora do Windows) em vez do `grep`.

#### S-3 — should-fix — a revisão de segurança descreve um controle que não é o implementado

- **Onde:** `specs/security/REVIEW-e02-e05.md:7` — "A porta de depuração do WebView2 só é
  ligada **pela variável de ambiente** no smoke, não pelo app."
- **Realidade (pós-`0f4624c`):** a variável de ambiente **não funciona** — é o próprio
  `BUG-005` (`specs/bugs/BUG-005-smoke-webview2-vermelho.md:17`, "o wry passa os argumentos do
  WebView2 por código, então `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` e a política do registro
  não abriam a porta"). A porta é ligada por **feature de Cargo** `smoke-cdp`
  (`desktop/src-tauri/Cargo.toml:17-19`, `lib.rs:20-24`) compilada no binário.
- **Cenário concreto:** um revisor de segurança ou de release lê só `REVIEW-e02-e05.md`,
  conclui que nenhum build carrega a porta e não verifica o `Cargo.toml`/`lib.rs` — ou, pior,
  tenta reproduzir a mitigação exportando a variável de ambiente, não vê efeito e conclui que
  a feature está quebrada. (A conclusão final — "não vai no instalador" — continua verdadeira,
  mas por outro mecanismo, e o mecanismo é que precisa estar escrito.)
- **Correção:** reescrever o bullet: "porta 9222 ligada apenas por `--features smoke-cdp`
  sob `#[cfg(all(windows, feature = "smoke-cdp"))]`; `smoke-cdp = []` não é default; o job
  `package` envia os instaladores antes de recompilar com a feature e não publica esse
  binário". Aproveitar e fechar o T-15 no `THREAT_MODEL.md:36`: ele ainda pede "No WebView2
  (Windows) verificar na S5" — a S5 verificou (o smoke está verde segundo o BUG-005) e o
  veredito medido (WebView2 **não** aplica o LNA; nenhuma flag extra foi precisa) não está
  registrado em lugar nenhum.

#### S-4 — should-fix (residual de T-08) — o *sniff* HLS segura a vaga sem prazo e anula o `PRAZO_CLIENTE`

- **Onde:** `desktop/src-tauri/src/seam/servidor.rs:207-222`
  (`entregar_ou_reescrever` → `hls::ler_ate(&mut fluxo, ..., SNIFF)` em `:216` e
  `ler_ate(..., MAX_PLAYLIST + 1)` em `:219`), com `desktop/src-tauri/src/seam/hls.rs:15-26`.
- **Cenário concreto:** atacante local (que já pode forjar `Origin: http://tauri.localhost`;
  sem token por ADR-0001) aponta 24 pedidos para um servidor público sob seu controle que
  responde `200`, `Content-Type: application/vnd.apple.mpegurl` (ou simplesmente um caminho
  `.m3u8`, que liga `dica`), começa com `#EXTM3U\n#EXT-X-TARGETDURATION:6\n` e **goteja 1 byte
  a cada 25 s**. `ler_ate` só volta em 64 KiB (`SNIFF`) ou EOF; `read_timeout` do reqwest é de
  30 s **por leitura**, então o gotejo nunca dispara timeout. Como nada é enviado ao cliente
  durante o *sniff*, `envio.send_timeout(pedaco, vaga.prazo)` **nunca é votado** — a vaga
  presa em `entregar_ou_reescrever` não tem prazo nenhum e as 24 vagas ficam ocupadas por
  ~19 dias (64 KiB ÷ 1 byte/25 s). O `PRAZO_CLIENTE = 60s` só existe no caminho de streaming.
- **Por que não é regressão:** o buraco já existia na S1 (`ler_ate` nasceu sem prazo em
  `cd44656`); o que a S4 fez foi fechar o outro caminho. Mas o `e04s01` afirma "sem leitura do
  cliente por 60 s, a Ponte encerra o envio e libera a vaga" e isso não vale para este
  caminho, então o registro de T-08 precisa ser preciso (ou o buraco fechado).
- **Correção (barata, 3 linhas):** dar prazo ao *sniff* usando o mesmo `vaga.prazo`:
  `let sniff = tokio::time::timeout(vaga.prazo, hls::ler_ate(&mut fluxo, &mut buf, hls::SNIFF)).await;`
  e, no timeout (ou no segundo `ler_ate`), cair no repasse do que já foi lido
  (`combinar_fluxo(buf, fluxo, vaga)`) em vez de continuar lendo. Alternativa mínima: usar
  `tokio::time::timeout` também no segundo `ler_ate` (o teto de 8 MiB é inútil contra gotejo).
  Cobertura: um teste em `tests/vagas.rs` com `prazo = 500 ms` apontando para um stub que
  goteja (dá para fazer com `common::lento`-like ou um `sem_fim` que dorme entre pedaços).

#### S-5 — should-fix — `seam/servidor.rs` passou do teto de 300 linhas e `combinar_fluxo` do de 20

- **Onde:** `desktop/src-tauri/src/seam/servidor.rs` com **316 linhas** (era 291 em `1cc8c16`;
  `wc -l` = 316); `combinar_fluxo` em `:255-282` = **28 linhas**.
- **Regra violada:** `CONVENTIONS.md` §Code Style ("Functions: 4–20 lines") e §File-Size
  Exceptions — a exceção de tamanho cobre `tizen/js/app.js`, `orsay/.../app.js` e a cópia do
  front-end **do desktop**, e diz explicitamente que
  "`desktop/src-tauri/src/` — new Rust modules MUST stay under 300 lines; split by seam"
  (P2).
- **Cenário concreto:** não há defeito de comportamento; é dívida que quebra o trinco que o
  próprio repositório usa para manter o seam navegável (o teste `desktop.js tem menos de 110
  linhas` mostra que o time leva esse trinco a sério). Hoje `servidor.rs` já é o maior arquivo
  de `src/` e só cresce.
- **Correção:** mover o par `Vaga` + `combinar_fluxo` + `corpo_de` para um módulo novo
  `seam/fluxo.rs` (~55 linhas, com os testes unitários do contrato), o que derruba
  `servidor.rs` para ~255 linhas e resolve os dois limites de uma vez; ou, no mínimo, extrair
  o corpo do `loop` de `combinar_fluxo` para um `async fn empurrar(...)` de ~10 linhas.

---

### Consider

#### C-1 — consider — `pelaPonte` é calculado duas vezes em cada `load()`

- **Onde:** `desktop/app/js/desktop.js:75` —
  `if (pelaPonte(u) !== u) { this.setAttribute('src', pelaPonte(u)); }`.
- **Cenário:** toda carga de mídia monta a URL codificada duas vezes (e cada `setAttribute`
  numa `<video>` reinicia o seletor de recursos do browser, então a leitura do atributo para
  os dois lados fica sem propósito). Sem efeito funcional; é lixo no caminho quente.
- **Correção:** `var p = pelaPonte(u); if (p !== u) { this.setAttribute('src', p); }`.

#### C-2 — consider — `pelaPonte` não normaliza barra final do `base`, ao contrário de `app.js`

- **Onde:** `desktop/app/js/desktop.js:65-67` vs `desktop/app/js/app.js:13`
  (`String(CFG.ponte || '').replace(/\/+$/, '')`).
- **Cenário:** hoje `lib.rs:11` injeta `http://127.0.0.1:<porta>` sem barra, então está tudo
  bem. Se um dia o formato mudar para `http://127.0.0.1:<porta>/`, `u.indexOf(base + '/')`
  vira `...//` e nunca casa: toda mídia já embrulhada pelo `app.js` seria embrulhada de novo
  (`...//p?u=http%3A%2F%2F127.0.0.1%3A<porta>%2Fp%3Fu...`) → IP privado → **403 em todo canal
  https/HLS**. Não faz laço (para na volta seguinte), mas quebra a reprodução inteira por um
  detalhe de formatação.
- **Correção:** `var base = String(window.__TVCOMUM_PONTE__ || '').replace(/\/+$/, '');` e,
  de preferência, ler o mesmo `window.TVCOMUM_CONFIG.ponte` que o `app.js` usa (duas fontes
  para o mesmo valor é o que permite essa divergência).

#### C-3 — consider — `pelaPonte` só cobre `HTMLMediaElement`; `<img>` com `http://` continua indo direto do WebView

- **Onde:** `desktop/app/js/desktop.js:69-78` (patch só em `HTMLMediaElement.prototype.load`)
  vs `desktop/app/js/app.js:614` e `:1651` (`img.src = viaPonte(u)`), com `viaPonte` em
  `app.js:33` — que só embrulha `/^https:/i`.
- **Cenário:** logo de rádio `http://radio.test/logo.png` (comum no radio-browser) é buscado
  pelo próprio WebView, fora da ponte, sem IP fixado e sem a política de redirecionamento —
  exatamente o que a e02 quis eliminar para mídia. Não viola o critério de aceitação escrito
  ("todo `src` http(s) externo **de mídia**"), mas contraria `CONVENTIONS.md` §TVComum Rules
  ("Route all `desktop/` network traffic through the Rust network seam") e passa batido pelos
  testes (o `RADIOS` do `test_desktop_play.py:39` não tem campo `logo`).
- **Correção:** estender o overlay a `HTMLImageElement` (ou interceptar `Element.prototype.setAttribute`
  para `src`) ou, mínimo, registrar como aceito no `THREAT_MODEL`. Se estender, adicionar um
  `logo: 'http://radio.test/l0.png'` ao stub e checar `not externos`.

#### C-4 — consider — o ramo HLS do `load()` roda antes do `pelaPonte` e não tem teste no desktop

- **Onde:** `desktop/app/js/desktop.js:74` (`ehHls(u)` antes do `:75`).
- **Cenário:** se `CFG.ponte` estiver vazio e `window.__TVCOMUM_PONTE__` não (divergência
  possível hoje só por bug de carregamento), um `http://host/x.m3u8` cru vai direto para o
  `hls.js` e o `hls.js` faz XHR para a origem externa, sem ponte. E `test_desktop_play.py` não
  tem canal HLS (o HLS só é exercitado em `test_desktop.py`, com URL `https://` e caminho já
  embrulhado) — então essa ordem nunca é posta à prova.
- **Correção:** aplicar `pelaPonte` a `u` **antes** do teste de HLS
  (`u = pelaPonte(u); if (window.Hls && ... && ehHls(u)) ...`) e acrescentar um canal `.m3u8`
  `http://` ao `CANAIS` do `test_desktop_play.py`.

#### C-5 — consider — `test_desktop_play.py` não falha alto se a ponte não subir; passa a falar com a internet real

- **Onde:** `tests/test_desktop_play.py:96-97`
  (`base = ponte.stdout.readline().strip()`) e `:114` (`if url.startswith(base): return route.continue_()`).
- **Cenário:** se o binário morrer antes de anunciar a porta, `base` fica `''` e
  `url.startswith('')` é `True` para **toda** URL — o `rotear` manda tudo para a rede real em
  vez de abortar, e o teste passa a depender da internet (e a `check` de "não houve pedido
  externo" perde o sentido). Hoje `binario()` já explode antes se o cargo falhar, então o
  caminho é estreito, mas é o tipo de falha silenciosa que dá um verde falso.
- **Correção:** `assert base.startswith('http://127.0.0.1:')` logo após o `readline()`, e
  (Boy Scout) o mesmo no `test_desktop.py` se ele tem o padrão.

#### C-6 — consider — `test_webview2.py`: entradas e tempos

- **Onde:** `tests/test_webview2.py:21` (`exe = os.path.abspath(sys.argv[1])` sem checagem),
  `:37-51` (laço de até 90 × (5 s de timeout + 1 s) + 60 s de espera de página + 90 s de
  `wait_for_selector` → até ~13 min antes de desistir), `:66` (`os.makedirs('tests/shots')`
  relativo ao CWD), `:10`/`:76` (`finish([])` — erros de console e `pageerror` nunca contam),
  `:22` (`tempfile.mkdtemp()` nunca removido).
- **Cenário:** `python tests/test_webview2.py` sem argumento dá `IndexError` em vez de "uso:";
  num runner lento o passo pode estourar o timeout do job antes de imprimir o diagnóstico do
  `processos()` (que é justamente o que se quer no log do CI); e uma exceção de página no app
  no Windows não reprova o smoke.
- **Correção:** validar `argv[1]` com `if len(sys.argv) < 2 or not os.path.isfile(...)`,
  encurtar a espera (90 s total já é folga para o WebView2 subir) imprimindo `processos()` a
  cada ~15 tentativas, `shutil.rmtree` no `finally`, `os.path.dirname(os.path.abspath(__file__))`
  para o `shots/`, e coletar `pageerror`/`console` em `finish(erros)`.

#### C-7 — consider — CI: falta o trinco que garante que o instalador não leva a porta de depuração

- **Onde:** `.github/workflows/test-build-release.yml:112-123` (upload dos instaladores) e
  `:128-136` (rebuild com `--features smoke-cdp`).
- **Cenário:** a ordem atual está certa, mas nada impede a regressão: se alguém mover o passo
  do smoke para antes do upload, ou trocar `pnpm build` por `pnpm build --features smoke-cdp`,
  os `.dmg`/`.msi`/`.exe` publicados passam a abrir a porta 9222 (em `127.0.0.1`, mas ainda
  assim depuração de um app que carrega a ponte). O próprio workflow já usa esse tipo de trinco
  para o SEC-001 (`strings ... | grep -c TVCOMUM_PONTE_TEST`).
- **Correção:** um passo depois do `pnpm --dir desktop build` que falhe se a porta aparecer:
  `! grep -rqa 'remote-debugging-port' desktop/src-tauri/target/release/tvcomum-desktop*`
  (no Windows via `findstr`). Menor, no mesmo saco: `name: tvcomum-${{ runner.os }}` colide se
  a matriz ganhar um segundo runner Windows (upload-artifact@v4 reprova nome duplicado) — usar
  `${{ matrix.os }}`; e as ações de terceiros (`Swatinem/rust-cache@v2`, `pnpm/action-setup@v4`)
  continuam presas por tag, não por SHA (já registrado na revisão de segurança, mas o job novo
  amplia a superfície para dois runners com `GITHUB_TOKEN`).

#### C-8 — consider — T-08: cliente que lê *devagar* continua segurando a vaga (e é legítimo)

- **Onde:** `desktop/src-tauri/src/seam/servidor.rs:276`
  (`envio.send_timeout(pedaco, vaga.prazo)` dentro do `loop`).
- **Cenário:** o `send_timeout` é por envio, então reinicia a cada pedaço entregue. Um cliente
  local que leia um pedaço a cada 59 s mantém a vaga indefinidamente. Diferente do caso
  "parado", aqui o cliente **está** lendo a 1 pedaço/minuto — que é indistinguível de uma TV
  ao vivo legítima em rede ruim, então fechar isso exige uma janela de taxa mínima
  (ex.: `taxa_min = 8 KiB/s` medida em janelas de 30 s) e não um prazo por envio, sob pena de
  derrubar canal ao vivo de verdade.
- **Correção:** nenhuma obrigatória; registrar como risco residual aceito no
  `THREAT_MODEL` (ao lado do S-4) em vez de deixar implícito. Se um dia derrubar: medir bytes
  acumulados por janela e encerrar quando a taxa ficar abaixo de um piso.

---

## 3. O que verifiquei

### 3.1 Comandos (todos com `PATH=/Users/danielvm/Developer/TVComum-fork/.venv/bin:/opt/homebrew/bin:$PATH` e `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`)

| Comando | Resultado |
|---|---|
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | **OK** — `Finished dev profile in 22.00s`, zero warning. |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **OK** — 12 (lib unit) + 27 (`seam`) + 1 (`proxy`) + 1 (`vagas`) = **41 passaram, 0 falharam**; `vendor`/`vagas` sem ignorados. `cliente_parado_libera_a_vaga` levou 4.43 s (esperado: 4 s de sleep). |
| `python3 tests/test_desktop_copy.py` | **OK** — 17 verificações, 0 falharam (inclui "desktop.js tem menos de 110 linhas" e "desktop.js é ES5"). |
| `python3 tests/test_desktop.py` | **OK** — 20 verificações, 0 falharam. |
| `python3 tests/test_desktop_play.py` | **OK** — 10 verificações, 0 falharam (canal http:// + ponte, PageUp, favorito, recentes, filtro por país, rádio http:// + ponte, busca, canal escondido após duas falhas). |
| `sh tests/rodar-todos.sh` | **OK** — **`testes com falha: 0`**; última suíte "25 verificações, 0 falharam" e `erros de página: []`. |
| `actionlint .github/workflows/test-build-release.yml` | **OK** — exit 0, sem avisos. |
| `git log --format='%h %s%n%b---' 1cc8c16..HEAD \| grep -iE 'co-authored\|generated\|claude\|🤖'` | **vazio** — nenhum rodapé de IA; 14 commits todos em Conventional Commits pt-BR (`docs(specs)`, `test(desktop)`, `fix(desktop)`, `fix(ci)`, `docs(desktop)`). |

### 3.2 Leitura de código (o que ataquei e a conclusão)

- **`desktop/src-tauri/src/seam/servidor.rs` (316 l., diff completo):**
  - `Vaga` embrulha `OwnedSemaphorePermit` + `prazo`; `pegar_vaga` devolve `Vaga`;
    `aplicacao_com_prazo` é só um parâmetro de teste (não é gancho de build — `aplicacao()` o
    consome, então não é código morto em release).
  - `combinar_fluxo`: `mpsc::channel(4)` + `tokio::spawn`; `select!` entre `fluxo.next()` e
    `envio.closed()`; `send_timeout(pedaco, vaga.prazo)`. Conferi que **não há vazamento**:
    qualquer saída do `loop` (`None`, `closed()`, `send_timeout` errado) termina a task e
    dropa a `Vaga` (é o drop que devolve a permissão); a task é *abortada* no shutdown do
    runtime. Conferi que `let vaga = vaga;` (`:267`) é **necessário**: em edição 2021 um
    `async move` captura campos disjuntos, então `vaga.prazo` sozinho deixaria a permissão
    cair no retorno de `combinar_fluxo` e o teste `vagas.rs` falharia no 503. Cancel-safety do
    `select!` é irrelevante aqui: com o cliente vivo, só o ramo `fluxo.next()` pode vencer.
  - `despachar`/`entregar`: nos ramos de erro (`Recusado`/`Rede`) a `Vaga` é dropada no fim do
    `match`; no caminho HEAD, em `corpo_de:247-249`; no caminho HLS, no fim de
    `entregar_ou_reescrever` (o corpo já é `Vec<u8>` montado). Todos devolvem a permissão.
  - `hls::ler_ate` sem prazo → **S-4**.
- **`desktop/src-tauri/src/seam/mod.rs`** (só `PRAZO_CLIENTE` entrou no diff): `host_local`,
  `ip_publico`, `origem_do_app`, `log_json` (URL truncada em 120, escape de `\`/`"`/quebra) —
  nada alterado; a constante nova é `Duration::from_secs(60)` e é documentada como "tempo sem
  o cliente ler nada" (o que só é verdade no caminho de streaming — daí S-4).
- **`desktop/src-tauri/tests/vagas.rs` + `tests/common/mod.rs`:** o stub `sem_fim` é
  `stream::repeat_with` de 64 KiB (canal ao vivo infinito); a ponte do teste é uma segunda
  instância em `127.0.0.1:0` com `prazo = 500 ms`; 24 `TcpStream::connect` cruas com
  `GET /p?u=... HTTP/1.1` + `Host` e **nunca** um `read()`. As duas asserções (503 em 300 ms e
  200 em 4 s) são significativas: a primeira falharia se a permissão fosse dropada cedo ou se
  o stub estivesse respondendo erro; a segunda só passa se a task morrer por prazo. Não há
  corrida: o socket já está em `listen` (backlog) antes da thread devolver `base`.
- **`desktop/app/js/desktop.js` (85 l., diff de 7 linhas):** `pelaPonte` idempotente,
  `encodeURIComponent` (sem injeção de `&`/`=`/`#`), guarda de esquema `^https?:` (não toca
  `data:`/`blob:`/`file:`/relativo), `base` vem de script de inicialização de formato fixo
  (`lib.rs:11`), ES5 puro, instalado **antes** do `app.js` (ordem conferida em
  `index.html` e em `test_desktop_copy.py:45`). Cobertura dos caminhos: `Html5Player.load`
  (`app.js:1354`) é o único ponto que define `src` de mídia (`v.src = url; v.load();`) e serve
  TV **e** rádio. `pelaPonte` não embrulha duas vezes (`Canal Dois`, https, e o HLS do
  `test_desktop.py` provam isso de forma indireta: um duplo embrulho daria 403).
- **`desktop/src-tauri/src/lib.rs`:** conferi no fonte do **wry 0.58.2**
  (`~/.cargo/registry/.../wry-0.58.2/src/webview2/mod.rs:344-370`) que
  `additional_browser_args` **substitui** o padrão (`unwrap_or_else`) e que o padrão é
  exatamente `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection` + `--autoplay-policy=no-user-gesture-required`
  (só se `autoplay`), sem `proxy_config` configurado — logo os dois primeiros argumentos do
  `:22-23` preservam tudo o que existia. A continuação de linha do literal Rust elimina a
  indentação, então a string final está correta. `cfg(all(windows, feature = "smoke-cdp"))`
  num `let` remove o literal do binário em qualquer build sem a feature (não só a chamada).
- **`Cargo.toml`:** `smoke-cdp = []`, sem `default`; `edition = "2021"` (o que torna o
  `let vaga = vaga;` de fato necessário); deps inalteradas.
- **HLS (`seam/hls.rs`):** **não está neste diff.** `git diff 1cc8c16..HEAD -- .../hls.rs` é
  vazio e `cd44656` (BUG-002) é **ancestral** de `1cc8c16` — ou seja, a reescrita HLS entrou na
  S1 e já foi revisada lá. O brief (`:22-23`) afirma o contrário; registro a discrepância (não
  é defeito de código). Ainda assim li o arquivo inteiro e ataquei: `reescrever` só reescreve
  linhas de URI e `URI="..."` em tags, `embrulhar` usa `query_pairs_mut()` (codificação
  correta, sem injeção), `MAX_PLAYLIST` = 8 MiB com teto de leitura, URIs relativas resolvidas
  contra `url_final` (a URL **depois** dos saltos), `#EXT-X-STREAM-INF` marca `hls=1` e
  segmentos/chaves não. Único ponto frouxo: `url_final.join(bruta)` que falha devolve a URI
  **crua** (`hls.rs:126-128`) — mas como o `hls.js` a resolve contra a URL da ponte, o pior
  caso é um 404 na própria ponte, não um salto para IP privado. Não abri finding por estar
  fora do diff.
- **CI (`.github/workflows/test-build-release.yml`, 141 l.):** `permissions: contents: read`
  no topo; `PYTHON_VERSION: '3.12'` em `env` (usado nos dois `setup-python`);
  `pnpm/action-setup@v4` + `version: 11` casa com `state.yaml` (`pnpm: 11.5.0`) e com
  `desktop/pnpm-lock.yaml` (`lockfileVersion: '9.0'`); não há `pnpm-workspace.yaml` na raiz
  (logo `--dir desktop` é isolado); `desktop/package.json` tem `"build": "tauri build"` e o
  pnpm repassa flags; conferi em `crates/tauri-cli/src/build.rs` (branch `dev`) que
  `--features: Vec<String>` (l. 41-43) e `--no-bundle` (l. 49) existem; `tauri.conf.json` com
  `"targets": "all"` produz dmg (macOS) e msi+nsis (Windows), casando com os três globs;
  `if-no-files-found: error` só dispara com zero arquivos (globs que não casam são ignorados);
  `tests/shots/` está no `.gitignore`; o passo novo do `desktop` job roda
  `tests/test_desktop_play.py` no Ubuntu (com `ffmpeg` e `pip` já instalados no job).
- **`tests/test_desktop_play.py` (218 l.):** stub em `127.0.0.2` (fallback `127.0.0.1`) com
  `TVCOMUM_PONTE_TEST_MAP` para as 7 origens; `route.abort()` para tudo que não é
  `tauri.localhost` nem a ponte, e `externos` entra no `finish()` — ou seja, "passa pela ponte"
  é provado por ausência de pedido externo **e** presença do caminho no stub. `binario()` usa
  `--message-format=json` (não depende de caminho fixo).
- **Specs:** li `SCOPE_LATEST.yaml`, `release-plan.yaml`, `execution-status.yaml`,
  `state.yaml`, os 4 `epic.yaml` + 4 `spec` + 4 `tasks.yaml` novos, `REVIEW-e02-e05.md`,
  `THREAT_MODEL.md` (T-01..T-15 + riscos residuais), `BUG-005`, `BUG-006`,
  `bugs/registry.yaml`, `AGENTS.md`, `README.md`, `CONVENTIONS.md`, e as duas rodadas da
  revisão da S1 (`REVIEW-e01-s1-A/B*.md`) só para calibrar severidade e critério de nota.
- **`app.js` × Orsay:** `tests/test_desktop_copy.py` passa (igualdade byte a byte), então
  "sem editar o `app.js`" está comprovado. `tizen/` e `orsay/` não aparecem no diff
  (`git diff --stat` = 29 arquivos, todos em `desktop/`, `tests/`, `specs/`, `.github/`,
  `AGENTS.md`, `README.md`).
- **S6 (Linux/WebKitGTK):** **confirmo a ausência** — nenhum arquivo novo em `desktop/` para
  Linux, nenhum `specs/epics/e06-*`, nenhuma menção a WebKitGTK/Flatpak/AppImage no diff; o
  `README.md` diz apenas "Linux ainda não foi tentado". Fora isso, nada.

### 3.3 O que **não** consegui verificar

- **Execução real do job `package`** (macOS 15 e Windows): não há runner aqui. Validei o YAML
  por `actionlint`, as flags do CLI do Tauri pelo fonte oficial e os caminhos de artefato por
  leitura; o estado "verde" do Windows vem do `BUG-005:20` ("verde em b11c523, duas
  execuções"), que é afirmação do autor, não medida minha.
- **`pnpm --dir desktop install --frozen-lockfile` + `pnpm --dir desktop build`**: o
  `desktop/node_modules` não existe neste worktree e não rodei instalação (seria escrita em
  disco do repositório e rede). O lockfile v9.0 e o `package.json` (só `@tauri-apps/cli@^2`)
  são coerentes com pnpm 11.
- **`git diff` contra o `main`** (base do PR): revi exatamente o intervalo pedido,
  `1cc8c16..HEAD`.
- **O relatório do Revisor B** (arquivo criado no diretório durante a minha revisão): não li,
  para preservar o duplo-cego.

---

## 4. Riscos residuais / dúvidas

1. **T-08 não está fechado, só estreitado.** Fechados: cliente que fecha (via `closed()`) e
   cliente que para de ler com upstream produzindo (via `send_timeout`). Abertos: *sniff* HLS
   sem prazo (**S-4**) e cliente que lê devagar (**C-8**). Os dois exigem um atacante **local**
   (que já alcança a porta) e, no caso do S-4, também um servidor público que goteje. Impacto:
   negação de serviço contra o próprio usuário (o app para de tocar até reabrir). Mantenho o
   risco como **Médio**, como já estava no `THREAT_MODEL:30`, mas o texto de "Riscos residuais
   aceitos" (`THREAT_MODEL:64-67`) precisa deixar de dizer que o assunto "fica para a S4" — a
   S4 chegou e resolveu parte.
2. **T-15 depende de uma medição que não está registrada em lugar nenhum.** O smoke do Windows
   só passa se o WebView2 aceitar `http://tauri.localhost` → `127.0.0.1:<porta>` **sem** a flag
   `--disable-features=LocalNetworkAccessChecks` (que o smoke de Chrome precisa, e que o
   binário `smoke-cdp` **não** passa). O `BUG-005` diz que passou, então empiricamente o
   WebView2 não aplica o LNA hoje. Se uma atualização do Edge WebView2 aplicar (é uma mudança
   do Chromium, não do app), o app **publicado** no Windows para de carregar canais — e a
   mitigação exigiria `additional_browser_args` em release, não só no smoke. Hoje ninguém
   saberia disso por `specs/`. Vale um linha de veredito em `THREAT_MODEL` T-15 e um teste que
   falhe explicitamente (não por timeout) se o LNA aparecer.
3. **`csp: null` no `tauri.conf.json:14`** (herdado da S1, `C-03` da rodada 2) continua em
   aberto e **não** foi tratado na S4 como o próprio `REVIEW-e01-s1-A-r2.md` previa. O overlay
   novo (`desktop.js`) não introduz sink de injeção (`encodeURIComponent`, `base` de formato
   fixo), e a página não carrega nada remoto — mas com `csp: null` um `window.__TVCOMUM_PONTE__`
   escrito por qualquer XSS redirecionaria toda mídia para um host arbitrário. Fica como dívida
   registrada.
4. **`desktop.js` é o único lugar onde o valor da ponte é lido fora de `config.js`** (duas
   fontes para o mesmo dado: `window.__TVCOMUM_PONTE__` e `TVCOMUM_CONFIG.ponte`). Funciona
   hoje porque `config.js` deriva de `window.__TVCOMUM_PONTE__`; se alguém mudar `config.js`
   (por exemplo para ler de um arquivo), o `pelaPonte` continua apontando para o valor bruto e
   as duas metades do app divergem silenciosamente (C-2 é o caso concreto de barra final).
5. **Evidência de verify-work das S2–S5 é zero.** Não existe `e0Ns01-verify.yaml` para nenhuma
   das quatro stories, e o `AUDIT-S1-S5-2026-12-23.md` que o brief manda ler não está no
   worktree. Se a política do repositório é "a evidência vive em `specs/verifications/`"
   (`CONVENTIONS.md` §specs), o que existe hoje para S2–S5 é este parecer e a saída dos
   comandos do §3 reproduzida aqui — não a do autor. Recomendo que o fechamento de **S-1**
   inclua esses arquivos, com os números medidos (41 / 17 / 20 / 10 / 0 falhas).
6. **Bug ledger com status discutível:** `BUG-006` está `status: open` mas sua seção
   "Verificação" afirma "`package (macos-15)` verde e o artefato `tvcomum-macOS` publicado" — ou
   seja, ou já está fechado, ou o "verde" não foi medido. E `BUG-005` está `fixed` com a
   verificação apontando para `b11c523`, que **não** é o HEAD (`4fb452f` mexeu no runner do
   macOS e no workflow inteiro, o que pode ter afetado o job do Windows). Vale reconfirmar os
   dois no próximo run de CI e deixar o status coerente.
7. **Dúvida sobre o `dead_code` do `Vaga`:** `_permissao` nunca é lido e o campo só existe pelo
   `Drop` — funciona e o clippy passa, mas é uma construção que qualquer refactor futuro de
   `combinar_fluxo` (por exemplo trocar `mpsc::channel(4)` por `unbounded_channel` ou mover o
   `send_timeout` para fora do `loop`) quebra em silêncio, porque o teste só percebe se o
   `prazo` for curto e o stub infinito. Um comentário no struct ("o campo existe pelo Drop;
   não remova") e/ou um teste unitário de `Vaga` (pegar e dropar → segunda aquisição falha)
   tornariam a armadilha explícita.
