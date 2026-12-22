# Audit Code — epic e01, fatia S1

`audit-code` (autoavaliação antes do revisor independente), 2026-12-22, branch `feat/desktop`.
Alvo: `desktop/` (Rust + Tauri + cópia do front-end), `tests/test_desktop*.py`, `tests/test_ponte.py`,
`scripts/`, `.github/workflows/`, `pyproject.toml`, `requirements.txt`.

## Supply Chain & Security

- [x] slopcheck das dependências novas: `tauri` 2.13, `axum` 0.8, `reqwest` 0.13 (`rustls`, `stream`,
      `charset`), `futures-util` 0.3 (acompanha o stream do reqwest), `tokio` 1, `@tauri-apps/cli` 2.13 —
      todas `[OK]` em `specs/product/SCOPE_LATEST.yaml#prior_art` (futures-util é a caixa de ferramentas
      do próprio tokio/hyper; sem alternativa razoável para `Body::from_stream`).
- [x] Nenhum pacote `[SLOP]`.
- [x] Nenhum segredo no diff (sem `sk-`, `ghp_`, `AKIA`, `.env`; `.venv` e `target` no `.gitignore`).
- [x] OWASP Top 10: SSRF (T-01..T-03), injeção de cabeçalho (T-07), CORS (T-04), exaustão (T-08),
      exposição em erro (T-06) — cobertos em `specs/security/REVIEW.md` e `specs/security/epics/e01/THREAT_MODEL.md`.
- [x] Nenhum achado ALTO sem tratamento (SEC-001, médio, corrigido nesta rodada; SEC-002/003 aceitos
      com justificativa em `specs/security/REVIEW.md`).

## Provenance & Metadata

- [x] Specs da capsule têm `TYPE`, `STATUS`, `MATURITY`, `SIZE` e `§20 References`.
- [x] Decisões de desenho apoiadas em ADR-0001 e no `prior_art` com `arquivo:linha`.

## Law of Demeter

- [x] Sem cadeias de chamadas através de objetos alheios; `servidor` fala com `fetch`, `cors` e
      `seam` (vizinhos diretos).

## CONVENTIONS.md Compliance

- [x] Saída de planejamento/evidência em `specs/` (nada escrito na raiz além de `pyproject.toml` e
      `requirements.txt`, que são manifests do projeto, não documentos).
- [x] Nenhum `gh issue create` nem chamada direta à API REST do GitHub.

## Scope

- [x] Mudanças limitadas à S1 + gates de pré-código pedidos pelo dono (Fase 0–2: venv, manifest,
      `scripts/`, workflow de CI).
- [x] Sem features especulativas (S2–S6 não foram antecipadas).
- [x] Nada em `tizen/` ou `orsay/` (exceto o fix de portabilidade em `tests/test_ponte.py`).
- [x] Defeito descoberto tratado na hora: `test_ponte.py` em macOS → corrigido em commit próprio
      (`76cd178 fix(tests): ...`) em vez de declarado "pré-existente".

## Boy Scout Rule

- [x] `test_ponte.py` ficou mais robusto (sonda de endereço + IPv6 fallback).
- [x] Sem código morto, sem bloco comentado; comentários explicam o porquê (ex.: `let _ = &vaga;`,
      ganchos de teste em `cfg!(debug_assertions)`).

## Types and Safety

- [x] Rust tipado; `unwrap()` evitado no caminho de requisição (só em testes); `expect` apenas na
      inicialização da janela (`executar`) e no binário headless, com mensagem.
- [x] Sem `typescript`/`any`; `desktop.js` em ES5 sem `let/const/arrow` (coberto por teste estático).
- [x] Sem `#[allow(...)]` novo no código de produção.

## Test Coverage

- [x] Cada função nova tem cobertura: `ip_publico`, `host_local`, `origem_do_app`, `linha_json`,
      `cabecalho_seguro`, `conferir_enderecos`, `seguinte`/`pedido_do_salto`/`destino` (via integração
      e unitários), `montar`/`corpo_de`/`despachar` (integração `tests/seam.rs` 25 casos + `tests/proxy.rs` 1).
- [x] Regressão do bug de macOS coberta pelo próprio `tests/test_ponte.py`.
- [x] Testes de comportamento por interface pública (`iniciar()`, HTTP cru, `python3 tests/test_desktop*.py`).
- [x] F.I.R.S.T: sem rede externa (stubs em loopback), independentes entre si (o teste de limite usa
      ponte própria), saída `ok`/`FALHOU` self-validating, executados por comando único.

## SOLID and Heuristics

- [x] Responsabilidade única por módulo: `seam/mod.rs` (regras e ciclo de vida), `fetch.rs` (busca),
      `servidor.rs` (HTTP), `cors.rs` (allowlist), `bin/tvcomum-ponte.rs` (harness).
- [x] Extensão sem alterar o núcleo: o overlay desktop entra em `desktop.js`/`config.js`, não em `app.js`.
- [x] Dependências passadas por parâmetro/estado (`Estado`, `Busca`, `Pedido`), não importadas como globais
      mutáveis.

## Refactoring Smells

- Nenhum Mysterious Name, Duplicated Code, Feature Envy, Data Clump, Primitive Obsession, Message Chain
  ou Middle Man detectado na revisão. `servidor::ponte` delega em `cabecalhos_de_cors`, `pegar_vaga`,
  `busca_de`, `range_de`, `despachar`, `montar`.

## Code Style (CONVENTIONS.md)

- [x] Funções: 4–20 linhas (verificado por script; 0 funções > 20 linhas em `desktop/src-tauri/src`).
- [x] Passo a passo: cada função num nível de abstração, orquestração separada das folhas.
- [x] Arquivos: todos abaixo de 300 linhas (maior: `tests/seam.rs` 251, `fetch.rs` 226, `mod.rs` 224).
- [x] Nomes específicos e únicos (`pegar_vaga`, `cabecalhos_de_cors`, `mapear_teste`, `corpo_de`).
- [x] Sem duplicação: `aplicar_cabecalhos`/`aplicar_cors`, `enviar`/`montar` compartilhados.
- [x] Early returns, no máximo 2 níveis de indentação no código de produção.
- [x] Condicionais positivas e comentários explicando por quê.

## Red flags (racionalizações que peguei em mim mesmo)

1. **"O `tests/seam.rs` é arquivo de teste, não precisa caber em 300 linhas."** — era racionalização:
   separei o harness em `tests/common/mod.rs` (188 linhas) e o arquivo de casos ficou com 251.
2. **"Comandos `verify:` com `grep` errado são detalhe."** — o passo 1a do `verify-work` pegou três
   (grep em `main.rs` em vez de `lib.rs`; `grep '"level"'` com JSON escapado). Corrigi os comandos e,
   no caso do log, criei `linha_json` testável em vez de afrouxar o grep.
3. **"Ganchos de teste em release não têm problema."** — virou SEC-001 (médio) e foi corrigido com
   `cfg!(debug_assertions)`.

## Resultado

**PASS** — 0 itens ✗. Rodapé: `cargo clippy -D warnings` limpo; 35 testes Rust (9 unitários + 25 de integração + 1 de
proxy); 17 checagens estáticas; 10 do smoke Playwright; `sh tests/rodar-todos.sh` com 0 falhas.

Próximo passo: `request-review` (segunda opinião independente).
