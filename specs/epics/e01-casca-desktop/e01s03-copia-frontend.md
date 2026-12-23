STORY KEY: e01s03
TITLE:     Cópia desktop do front-end Orsay + overlay
TYPE:      Story
PARENT:    e01
STATUS:    Refined
AUTHOR:    danielvm           DATE: 2026-12-22
MATURITY:  5
SIZE:      M

### 1. Business narrative [reviewed]

A interface do TVComum (Home com fileiras, listas, filtros, favoritos, recentes
e diagnóstico) já existe em JavaScript ES5 dentro de `orsay/TVComum/`. Reescrever
essa interface para o desktop seria trabalho duplicado e divergência garantida.

A decisão registrada em `specs/product/SCOPE_LATEST.yaml` é copiar o front-end
Orsay para `desktop/app/` e acrescentar só o que o desktop exige: um `index.html`
sem as tags proprietárias da Samsung, o `hls.min.js` que já vem do alvo Tizen, a
leitura do endereço da ponte injetado pelo Rust e a tecla de tela cheia. Nada
mais muda.

Para que a cópia não apodreça em silêncio, `app.js` e `style.css` ficam byte a
byte iguais aos do Orsay e um teste estático quebra no primeiro desvio.

### 2. Value statement [reviewed]

Como app desktop, quero o front-end do Orsay em `desktop/app/` com um overlay mínimo, para que a Home e as listas apareçam no WebView sem depender de `orsay/TVComum`.

### 3. Actors and permissions [reviewed]

- App desktop (internal) — carrega `desktop/app/index.html` no WebView e lê `window.__TVCOMUM_PONTE__`.
- Mantenedor do fork (internal) — roda `python3 tests/test_desktop_copy.py`.
- Navegador (system) — executa `config.js`, `desktop.js` e `app.js` em ES5.

### 4. Trigger and preconditions [reviewed]

Trigger: `python3 tests/test_desktop_copy.py` (desenvolvimento) ou abertura do `index.html` pelo WebView.
Preconditions: `desktop/app/` existe (e01s01) e `orsay/TVComum/` e `tizen/js/vendor/hls.min.js` estão presentes no clone.

### 5. Main flow and business logic [reviewed]

1. `desktop/app/js/app.js` e `desktop/app/css/style.css` são copiados de `orsay/TVComum/` sem nenhuma edição.
2. `desktop/app/index.html` mantém `#anchor`, `#stage` e `#toast`, descarta os scripts `$MANAGER_WIDGET/...` e os `object` `pluginPlayer`/`pluginNNavi`, e carrega `js/vendor/hls.min.js`, `js/config.js`, `js/desktop.js`, `js/app.js` nesta ordem.
3. `desktop/app/js/vendor/hls.min.js` e `hls.LICENSE` são copiados de `tizen/js/vendor/`.
4. `desktop/app/js/config.js` define `TVCOMUM_CONFIG` com `ponte` igual a `window.__TVCOMUM_PONTE__` quando este é string, e `''` caso contrário.
5. `desktop/app/js/desktop.js` alterna tela cheia em F11 e em F, usando `requestFullscreen`/`exitFullscreen` (ou `webkitRequestFullscreen`/`webkitExitFullscreen`), com `preventDefault()` só nessas duas teclas.
6. `python3 tests/test_desktop_copy.py` confere cada item acima e imprime `ok`/`FALHOU` por checagem.

Interruption point: N/A.

### 6. Alternative flows and exceptions [reviewed]

6a. `window.__TVCOMUM_PONTE__` ausente, vazio ou não-string — `TVCOMUM_CONFIG.ponte` vale `''` e o app segue sem ponte (comportamento de `orsay`).
6b. `desktop/app/js/app.js` ou `desktop/app/css/style.css` diverge do Orsay — `tests/test_desktop_copy.py` falha apontando o arquivo divergente.
6c. `tizen/js/vendor/hls.min.js` ausente no clone — a tarefa 4 falha; o teste estático acusa o vendor ausente.
6d. `requestFullscreen` indisponível mas `webkitRequestFullscreen` presente (WKWebView antigo) — `desktop.js` usa o prefixo.
6e. Tela cheia já ativa ao pressionar F/F11 — `desktop.js` sai da tela cheia.
6f. WebView entrega teclas ao documento sem foco no `anchor` — `app.js` já usa `document.onkeydown` quando `ON_TV` é falso; `desktop.js` não interfere em nenhuma tecla além de F11 e F.
6g. Ordem de scripts errada no `index.html` — teste estático falha apontando a ordem esperada.
6h. `docShell` sem suporte a tela cheia (headless) — `desktop.js` não lança exceção e as demais teclas continuam funcionando.

### 7. Interface elements [reviewed]

Context: existing (cópia do Orsay).
Static elements: `#anchor`, `#stage`, `#toast`; folha de estilo `css/style.css` inalterada.
Dynamic elements: `window.TVCOMUM_CONFIG`, `window.__TVCOMUM_PONTE__` (injetado pelo Rust), alternância de tela cheia.

### 8. Domain model [reviewed]

Sem entidades novas. Termos de `specs/tech-architecture/tech-stack.md`: Item, Canal, Lista, Ponte. Artefatos precisos para codegen:

- `desktop/app/js/app.js` — cópia byte a byte de `orsay/TVComum/js/app.js` (1822 linhas, exceção de tamanho documentada em `CONVENTIONS.md`).
- `desktop/app/css/style.css` — cópia byte a byte de `orsay/TVComum/css/style.css` (210 linhas).
- `desktop/app/js/vendor/hls.min.js` e `desktop/app/js/vendor/hls.LICENSE` — cópias byte a byte de `tizen/js/vendor/`.
- `desktop/app/js/config.js` — `var TVCOMUM_CONFIG = { ponte: (typeof window.__TVCOMUM_PONTE__ === 'string') ? window.__TVCOMUM_PONTE__ : '' };`
- `desktop/app/js/desktop.js` — IIFE em ES5 com `var TECLAS_CHEIA = { 70: 1, 122: 1, 121: 1, 13: 0 };` tratando `keydown` para `keyCode` 70 (`F`), 122 (`F11`) e checando `document.fullscreenElement || document.webkitFullscreenElement`; define `window.TVComumDesktop = { telaCheia: telaCheia }`.
- `desktop/app/index.html` — `<!DOCTYPE html>`, `<html lang="pt-BR">`, `<meta charset="UTF-8">`, `<title>TVComum</title>`, `<link rel="stylesheet" href="css/style.css">`, `<body>` com `<a href="javascript:void(0);" id="anchor"></a>`, `<div id="stage"></div>`, `<div id="toast"></div>`, e os quatro `<script>` na ordem `js/vendor/hls.min.js`, `js/config.js`, `js/desktop.js`, `js/app.js`. Sem `MANAGER_WIDGET`, sem `pluginPlayer`, sem `pluginNNavi`.
- `tests/test_desktop_copy.py` — checagens estáticas sem rede, saída `ok`/`FALHOU` via `tests/_check.py`.

### 9. Integrations and boundaries [reviewed]

- Sistema de arquivos do repositório (perennial, direction: in) — origem das cópias (`orsay/TVComum`, `tizen/js/vendor`).
- WebView do Tauri (perennial, direction: out) — destino dos arquivos em `desktop/app/`.
- Nenhuma integração de rede nesta história.

### 10. Background processes [reviewed]

Not applicable — nenhum processo em segundo plano; `desktop.js` só reage a `keydown`.

### 11. Notifications [reviewed]

Not applicable — nenhum canal de notificação.

### 12. Audit and logging [reviewed]

Not applicable — nada auditado; a saída de `tests/test_desktop_copy.py` é a evidência.

### 13. Solution variabilities [reviewed]

- Teclas de tela cheia (config) — `F` (70) e `F11` (122); constante `TECLAS_CHEIA` em `desktop.js`.
- Origem do endereço da ponte (runtime) — `window.__TVCOMUM_PONTE__`, injetado pelo Rust (e01s02).
- `hls.min.js` (config) — carregado nesta história, usado a partir da fatia S2.

### 14. Quality attributes *NFR* [reviewed]

- `python3 tests/test_desktop_copy.py`: menos de 2 s, zero rede.
- Zero alteração em `orsay/` e `tizen/` (`git diff --name-only HEAD -- orsay tizen` vazio).
- `desktop/app/js/desktop.js`: menos de 60 linhas.
- `index.html`: menos de 24 linhas.

### 15. Security and compliance *NFR* [reviewed]

- Nenhum script remoto no `index.html`: só arquivos locais de `desktop/app/`.
- Sem tags ou objetos proprietários da Samsung (`$MANAGER_WIDGET`, `SAMSUNG-INFOLINK-*`).
- Nenhum segredo, token ou credencial nos arquivos copiados.
- `hls.min.js` mantém o arquivo de licença ao lado (`hls.LICENSE`).

### 16. UX and accessibility *NFR* [reviewed]

- Strings do app em pt-BR, herdadas da cópia do Orsay.
- Mesma navegação de teclado do Orsay fora da TV: setas, Enter, Esc/Backspace, P, PageUp/PageDown, `` ` ``, G, Y, B; acrescida de F e F11 para tela cheia.
- Layout escala por `fitStage()` (`zoom` de 1920x1080) como no Orsay.
- Sem i18n: única locale `pt-BR`.

### 17. Acceptance criteria [reviewed]

Scenario: Cópia sem deriva (fluxo principal, §5 passo 1)
  Given orsay/TVComum/js/app.js e desktop/app/js/app.js
  When  comparo os dois arquivos byte a byte
  Then  são idênticos
  And   desktop/app/css/style.css é idêntico a orsay/TVComum/css/style.css

Scenario: index.html sem Samsung e na ordem certa (fluxo principal, §5 passo 2)
  When  leio desktop/app/index.html
  Then  não contém MANAGER_WIDGET, pluginPlayer nem pluginNNavi
  And   os scripts aparecem na ordem js/vendor/hls.min.js, js/config.js, js/desktop.js, js/app.js
  And   existe o elemento #anchor e o elemento #stage

Scenario: Vendor hls copiado do Tizen (fluxo principal, §5 passo 3)
  When  comparo desktop/app/js/vendor/hls.min.js com tizen/js/vendor/hls.min.js
  Then  são idênticos e existe desktop/app/js/vendor/hls.LICENSE

Scenario: Ponte vem da injeção do Rust (fluxo principal, §5 passo 4)
  Given window.__TVCOMUM_PONTE__ = "http://127.0.0.1:4567"
  When  desktop/app/js/config.js roda
  Then  TVCOMUM_CONFIG.ponte vale "http://127.0.0.1:4567"

Scenario: Injeção ausente cai em vazio (6a)
  Given window.__TVCOMUM_PONTE__ ausente ou um número
  When  desktop/app/js/config.js roda
  Then  TVCOMUM_CONFIG.ponte vale ""

Scenario: Deriva da cópia é detectada (6b)
  Given desktop/app/js/app.js com uma linha alterada
  When  rodo "python3 tests/test_desktop_copy.py"
  Then  o teste sai diferente de 0 e aponta desktop/app/js/app.js

Scenario: Vendor ausente é detectado (6c)
  Given desktop/app/js/vendor/hls.min.js ausente
  When  rodo "python3 tests/test_desktop_copy.py"
  Then  o teste sai diferente de 0 e aponta o vendor ausente

Scenario: Ordem errada de scripts é detectada (6g)
  Given desktop/app/index.html com js/app.js antes de js/config.js
  When  rodo "python3 tests/test_desktop_copy.py"
  Then  o teste sai diferente de 0 e mostra a ordem esperada

Scenario: F11 alterna tela cheia (fluxo principal, §5 passo 5)
  Given a Home aberta e document.documentElement.requestFullscreen instrumentado
  When  pressiono F11
  Then  requestFullscreen foi chamado uma vez
  When  pressiono F11 de novo
  Then  exitFullscreen foi chamado

Scenario: Tela cheia já ativa sai da tela cheia (6e)
  Given document.fullscreenElement não nulo e document.exitFullscreen instrumentado
  When  pressiono F
  Then  exitFullscreen foi chamado uma vez

Scenario: Tela cheia com prefixo webkit (6d)
  Given document.documentElement sem requestFullscreen mas com webkitRequestFullscreen instrumentado
  When  pressiono F
  Then  webkitRequestFullscreen foi chamado

Scenario: Sem suporte a tela cheia não quebra (6h)
  Given document.documentElement sem requestFullscreen nem webkitRequestFullscreen
  When  pressiono F
  Then  nenhuma exceção é lançada e a navegação por setas continua funcionando

Scenario: Teclas do app não são consumidas (6f)
  Given a Home aberta
  When  pressiono ArrowDown, ArrowRight, Enter, Escape e P
  Then  o foco em `.focused` muda como no Orsay e as telas abrem e fecham
  And   desktop.js não chamou preventDefault para nenhuma dessas teclas

Scenario: Nada fora de desktop/ é tocado (fluxo principal, §5 passo 6)
  When  rodo "git diff --name-only HEAD -- orsay tizen"
  Then  a saída é vazia

### 18. Out of scope [reviewed]

- Extração de núcleo compartilhado entre `tizen/`, `orsay/` e `desktop/` (ADR futuro).
- Qualquer edição em `orsay/` ou `tizen/`.
- Reprodução de vídeo, hls.js em uso e legenda (fatias S2 e seguintes).
- Atalhos de teclado novos além de tela cheia.

### 19. Open questions [reviewed]

Not applicable — nenhuma questão aberta.

### 20. References [reviewed]

- `specs/product/SCOPE_LATEST.yaml` (overlay do desktop).
- `specs/PLAN-AUDIT_LATEST.md` § Success Criteria 1 e 5.
- `orsay/TVComum/index.html`, `orsay/TVComum/js/config.js`, `orsay/TVComum/js/app.js` linhas 62–92 e 1755–1822.
- `tizen/js/vendor/hls.min.js`
- `CONVENTIONS.md` § File-Size Exceptions, § TVComum Rules.
