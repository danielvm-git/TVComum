# Brief de revisão — fatias S2 a S5 do alvo desktop (e02–e05)

Você é um revisor independente, com contexto limpo. Não participou da implementação.
Repositório (worktree destacado): `/tmp/audit-s2s5`, branch `claude/project-thread-a1qcbr`
(`HEAD` = `4fb452f`). Alvo da revisão: **`git diff 1cc8c16..HEAD`** (as 14 commits das fatias
S2–S5 sobre a S1, que já passou por revisão dupla-cega separada).

**Regra de conduta:** revisão somente-leitura. Não edite código, testes, specs ou configs do
repositório. Escreva **apenas** o seu relatório no arquivo indicado pelo prompt que o chamou
(`specs/verifications/REVIEW-S2-S5-A.md` ou `...-B.md`).

## O que foi construído (fatos)

O alvo desktop do TVComum (Tauri v2 + front-end copiado do Orsay + ponte loopback em Rust) teve
a S1 entregue e mergeada no `main` (`14687e5`). Este diff são as fatias seguintes:

- **S2 (e02 — TV ao vivo)**: overlay `desktop/app/js/desktop.js` passa a mandar **mídia `http://`
  também pela ponte** (`pelaPonte(u)` → `PONTE/p?u=<url codificada>`), sem editar `app.js`;
  testes de canal http, zap (PageUp/PageDown), favorito e recente em `tests/test_desktop_play.py`.
- **S3 (e03 — rádio, busca, filtros)**: nenhum código novo de app (a UI vem da cópia Orsay);
  `tests/test_desktop_play.py` cobre rádio `http://` pela ponte, busca e filtro combinado.
- **S4 (e04 — ponte robusta)**: `seam/servidor.rs` + `seam/mod.rs` — `Vaga` (permissão +
  `PRAZO_CLIENTE = 60s`), `combinar_fluxo` passa a enviar o corpo por **tarefa própria** que
  segura a vaga (se o cliente parar de ler por 60 s, a tarefa termina e a vaga volta — T-08);
  `aplicacao_com_prazo()` para testes; `tests/vagas.rs`. (A reescrita HLS em `seam/hls.rs` veio
  junto no mesmo conjunto de commits, do BUG-002.)
- **S5 (e05 — Windows + CI)**: `.github/workflows/test-build-release.yml` ganha o job `package`
  (matriz `macos-15` + `windows-latest`): gera `.dmg/.app` e `.msi/.exe` (sem assinatura), roda
  `tests/test_webview2.py` na janela real do WebView2 no Windows; `Cargo.toml` ganha a feature
  `smoke-cdp` (só no binário de smoke: `--remote-debugging-port=9222` via
  `additional_browser_args` em `lib.rs`), `tests/test_webview2.py` (Playwright conecta no CDP).
- **Bugs registrados**: BUG-005 (smoke do WebView2 vermelho — corrigido com a feature + espera da
  janela), BUG-006 (fila do runner `macos-15` — aberto, infra).

A fatia **S6 (Linux/WebKitGTK) não existe** neste diff — se achar algo, diga; se confirmar a
ausência, registre como achado.

## Artefatos para ler

- `specs/epics/e02..e05/*/epic.yaml`, `e0Ns01-*.md`, `e0Ns01-tasks.yaml`.
- `specs/product/SCOPE_LATEST.yaml` (fatias S1–S6), `specs/release-plan.yaml`.
- `specs/security/REVIEW-e02-e05.md`, `specs/security/epics/e01/THREAT_MODEL.md` (T-01..T-15).
- `specs/bugs/BUG-005-smoke-webview2-vermelho.md`, `BUG-006-runner-macos-nao-atribuido.md`,
  `specs/bugs/registry.yaml`.
- `specs/verifications/AUDIT-S1-S5-2026-12-23.md` (autoavaliação do autor — pode estar enviesada;
  NÃO é revisão independente).
- `CONVENTIONS.md`, `AGENTS.md`, `README.md` (seção Desktop).

## O que `CONVENTIONS.md` exige (resumo)

ES5 puro no front-end; `tizen/` e `orsay/` intocados; `desktop/app/js/app.js` continua byte a byte
igual ao Orsay; todo tráfego de rede do desktop passa pela ponte; sem `Access-Control-Allow-Origin: *`;
funções 4–20 linhas; arquivos novos < 300 linhas (inclusive `desktop/src-tauri/src/`);
testes F.I.R.S.T com saída `ok`/`FALHOU`; commits Conventional em pt-BR sem rodapé de IA;
`specs/verifications/` guarda evidência.

## Comandos de verificação

```sh
cd /tmp/audit-s2s5
export PATH="/Users/danielvm/Developer/TVComum-fork/.venv/bin:/opt/homebrew/bin:$PATH"
export CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings
cargo test --manifest-path desktop/src-tauri/Cargo.toml          # 41 testes (12 unit, 27 seam, 1 proxy, 1 vagas)
python3 tests/test_desktop_copy.py                               # 17 checagens
python3 tests/test_desktop.py                                    # 20 checagens
python3 tests/test_desktop_play.py                               # 10 checagens (TV/rádio/busca/filtros/fora do ar)
sh tests/rodar-todos.sh                                          # suíte Tizen/Orsay/ponte/cc/filtros/robustez
```
Obs.: `~/.local/bin/cargo` é um invólucro quebrado nesta máquina; use `/opt/homebrew/bin` na frente
do PATH (já está no export acima).

## Foco de segurança (security-sensitive: true, risco médio/alto em T-08/T-15)

Categorias a atacar (do `THREAT_MODEL.md` e da mudança):
- **T-08 / vaga presa**: cliente local que abre `/p` e não lê — a correção pela tarefa própria com
  `PRAZO_CLIENTE` libera mesmo com backpressure? A tarefa pode vazar (vaga, task, memória)? E se o
  cliente sumir no meio, ou se o upstream parar de mandar dados?
- **Mídia http:// pela ponte (pelaPonte)**: a reescrita de `src` pode ser burlada (URL já na ponte,
  `data:`, `blob:`, `file:`, outra origem, `src` relativo, `window.__TVCOMUM_PONTE__` ausente ou
  manipulado)? Pode causar loop de reescrita ou mandar algo sensível à ponte?
- **`smoke-cdp` no Windows**: a feature só afeta o binário de smoke? Poderia ir parar nos
  instaladores (`.msi`/`.exe`)? Os argumentos do WebView2 (`additional_browser_args`) substituem os
  padrões do wry — o que se perde? A porta 9222 fica aberta em produção por algum caminho?
- **CI/artefatos**: `permissions: contents: read`; ações de terceiros; artefatos com nomes fixos;
  script `test_webview2.py` aceita caminho de executável de `sys.argv[1]` — risco de rodar algo
  errado em runner?
- **Reescrita HLS** (veio no mesmo diff): segue o contrato `/p` e as invariantes (só reescreve
  `#EXTM3U` + `#EXT-X-`, tamanho máximo, URIs relativas resolvidas contra a URL final)?

**Exclusões de falso-positivo (não reportar):**
- build sem assinatura/notarização (decisão v1);
- `Sec-Fetch-Site` não ser exigido na ponte (decisão registrada; o controle é `Origin`);
- ausência de token no loopback (decisão ADR-0001, mitigada por `Host` + allowlist de `Origin`);
- `desktop/app/js/app.js` e `css/style.css` com 1822/210 linhas (cópia legada com exceção);
- `test_webview2.py` depender da internet real: já conhecido (apontado na auditoria) — comente se
  acha que bloqueia, mas não é novidade;
- ausência da S6: conhecida (já está como must-fix na auditoria do autor) — confirme e siga.

## Onde queremos olhos frescos (incertezas do autor)

1. A tarefa própria de `combinar_fluxo` realmente garante que a vaga volta (cliente fecha, cliente
   para de ler, upstream para, erro no meio)? Há condição de corrida ou vazamento de task?
2. `pelaPonte` em `desktop.js` cobre todos os casos de mídia (hls.js usa outro caminho? `video.src`
   direto? `audio.src`?) e não cria laço/injeção?
3. `slots`/`Vaga` × `aplicacao_com_prazo`: o teste `tests/vagas.rs` prova o que diz (24 clientes
   parados, 4 s depois a vaga volta)?
4. A feature `smoke-cdp` e o `additional_browser_args` no `lib.rs` (com os dois primeiros
   argumentos replicando os padrões do wry) — correto e seguro?
5. O job `package` do CI: instalação/`pnpm build`, artefatos (`.dmg`/`.msi`/`.exe`), smoke do
   WebView2 — algo que quebre ou que vaze credencial/porta?
6. O ledger de specs (epics/tasks/release-plan/execution-status) e a evidência de verify-work das
   S2–S5: o que falta?

## Formato do relatório (obrigatório)

Escreva em pt-BR, no arquivo indicado, com estas seções:

1. **Veredito**: `PASS` ou `FAIL` + nota de 0 a 100 (PASS exige nota ≥ 94 e zero must-fix).
2. **Findings**: cada um com `severidade` (must-fix | should-fix | consider), `arquivo:linha`,
   cenário concreto e correção sugerida.
3. **O que verifiquei** (comandos rodados, resultado de cada um, o que leu).
4. **Riscos residuais / dúvidas**.
