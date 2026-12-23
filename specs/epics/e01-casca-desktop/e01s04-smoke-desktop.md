STORY KEY: e01s04
TITLE:     Smoke Playwright do desktop + docs
TYPE:      Story
PARENT:    e01
STATUS:    Refined
AUTHOR:    danielvm           DATE: 2026-12-22
MATURITY:  5
SIZE:      S

### 1. Business narrative [reviewed]

Uma casca que compila não prova que o alvo desktop funciona: é preciso abrir o
front-end copiado com a ponte Rust de verdade, ver a Home carregar as listas do
iptv-org pelo seam, navegar por teclado e abrir o diagnóstico. Sem essa prova, a
fatia S1 fecha no escuro e o critério 3 do `PLAN-AUDIT_LATEST.md` fica no papel.

Além disso, a suíte existente hoje está vermelha neste ambiente porque o módulo
Playwright do Python não está instalado: os oito arquivos param em
`ModuleNotFoundError`. Pela regra Always Green do `CONVENTIONS.md`, esse defeito
é corrigido antes de qualquer trabalho novo.

Esta história entrega o smoke do desktop, devolve o baseline verde e documenta os
comandos do desktop no `README.md` e no `AGENTS.md`.

### 2. Value statement [reviewed]

Como dono do fork, quero um teste Playwright que abra o front-end do desktop com a ponte Rust real e carregue a Home pelo teclado, para que a fatia S1 tenha prova executável do critério 3.

### 3. Actors and permissions [reviewed]

- Mantenedor do fork (internal) — roda o smoke e a suíte existente.
- `tests/test_desktop.py` (system) — sobe stub, binário da ponte e Chrome; registra pedidos do navegador.
- Stub iptv-org (system) — responde listas falsas em `127.0.0.2` (ou `127.0.0.1` quando a plataforma não aceita 127.0.0.2).
- Binário `tvcomum-ponte` (system) — serve a ponte loopback real usada pelo teste.

### 4. Trigger and preconditions [reviewed]

Trigger: `CHROME=<caminho> python3 tests/test_desktop.py`.
Preconditions: histórias e01s02 e e01s03 aplicadas; `playwright` importável no `python3`; Chrome instalado; `cargo` funcional.

### 5. Main flow and business logic [reviewed]

1. Se `playwright` não estiver instalado, a tarefa 1 instala (`python3 -m pip install playwright`) antes de qualquer código novo.
2. `tests/test_desktop.py` garante o binário: roda `cargo build --manifest-path desktop/src-tauri/Cargo.toml --bin tvcomum-ponte` quando ele não existe.
3. Sobe o stub iptv-org numa porta efêmera e lê a porta anunciada.
4. Sobe `tvcomum-ponte` com `TVCOMUM_PONTE_TEST_PUBLIC=<IP do stub>` e `TVCOMUM_PONTE_TEST_MAP=https://iptv-org.github.io=http://<IP>:<porta do stub>,https://logos.test=http://<IP>:<porta do stub>`, e lê a linha `http://127.0.0.1:<porta>` do stdout.
5. Abre o Chrome com `add_init_script("window.__TVCOMUM_PONTE__ = '<endereço do seam>'")`, roteia `http://tauri.localhost/**` para `desktop/app/` e carrega `http://tauri.localhost/index.html`.
6. Confere: fileiras da Home ("Em português", "Notícias", "Notícias EUA"), logotipos carregados, e que todo pedido do navegador foi para `tauri.localhost` ou para `127.0.0.1:<porta do seam>`.
7. Confere teclado e diagnóstico: setas movem `.focused`, Enter abre lista com `.list-title`, Escape volta à Home, `` ` `` abre `#diag` com o endereço da ponte, F chama `requestFullscreen` instrumentado sem quebrar as setas.
8. Confere ausência de `pageerror` e de console de erro; imprime `ok`/`FALHOU` por checagem e sai diferente de 0 se houver falha.
9. Roda `CHROME=<caminho> sh tests/rodar-todos.sh` e obtém "testes com falha: 0".
10. Atualiza `README.md` (seção "Desktop (macOS, Windows e Linux)") e `AGENTS.md` (comandos do desktop), em pt-BR.

Interruption point: N/A.

### 6. Alternative flows and exceptions [reviewed]

6a. `playwright` ausente no `python3` — o teste falha com mensagem pedindo `python3 -m pip install playwright`; a tarefa 1 corrige antes.
6b. `cargo` ausente ou embrulhado (`~/.local/bin/cargo` → `rtk`) — o teste usa `/opt/homebrew/bin/cargo` quando existe e `cargo` caso contrário.
6c. Binário `tvcomum-ponte` não compilado — o teste compila antes de subir.
6d. Porta ocupada — stub e seam usam porta efêmera (`0`) e o teste lê a porta anunciada, nunca uma porta fixa.
6e. O navegador tenta um host externo direto — o teste registra a URL, falha a checagem e mostra o host.
6f. Plataforma que não aceita `127.0.0.2` (Windows) — o teste cai para `127.0.0.1` e libera só aquela porta em `TVCOMUM_PONTE_TEST_PUBLIC`.
6g. Tela cheia indisponível no Chrome headless — o teste instrumenta `document.documentElement.requestFullscreen` com um gancho e confere a chamada.
6h. `CHROME` não definido — o teste procura o Chrome no caminho padrão do macOS e, se não achar, falha listando o que definir.
6i. Stub não responde uma lista — a checagem de fileira falha mostrando os títulos encontrados.
6j. `pageerror` ou erro de console — a checagem final falha e imprime a mensagem capturada.

### 7. Interface elements [reviewed]

Context: existing (Home do Orsay copiada).
Static elements: fileiras `.shelf`, títulos `.shelf-title`, miniaturas `.lthumb img`, painel `#diag`, tela de lista `.list-title`.
Dynamic elements: foco `.focused`, texto de `#diag`, gancho `window.__fsChamado`.

### 8. Domain model [reviewed]

Sem entidades novas; termos de `specs/tech-architecture/tech-stack.md`: Lista, Canal, Item, Ponte. Artefatos precisos para codegen:

- `tests/test_desktop.py` — reaproveita `tests/_check.py` (`check`, `finish`) e o gerador de listas falsas de `tests/test_tvcomum.py` (`exec` até `def app_files`), no mesmo padrão de `tests/test_orsay.py`.
- Stub HTTP do teste: `ThreadingHTTPServer` em `(IP, 0)` com rotas por sufixo `/languages/por.m3u`, `/categories/news.m3u`, `/countries/us.m3u`, `/api/countries.json`, `/iptv/index.m3u`, `/logos/<n>.png`; `Content-Type` de lista `audio/x-mpegurl`.
- Variáveis lidas pelo teste: `CHROME`, `CARGO` (opcional), `DESKTOP_STUB_IP` (opcional, padrão `127.0.0.2`).
- `tests/rodar-todos.sh` — inalterado (o smoke do desktop fica em comando próprio, sem exigir cargo na suíte existente).
- `README.md` — nova seção `## Desktop (macOS, Windows e Linux)` com: o que funciona em S1, comandos `pnpm --dir desktop dev`, `cargo test --manifest-path desktop/src-tauri/Cargo.toml`, `python3 tests/test_desktop_copy.py`, `CHROME=... python3 tests/test_desktop.py`, e a nota de build não assinado.
- `AGENTS.md` — tabela § Commands do bloco `project` com `python3 tests/test_desktop.py` e `python3 tests/test_desktop_copy.py` na linha de Test.

### 9. Integrations and boundaries [reviewed]

- Chrome via Playwright (perennial, direction: out) — navegador de teste controlado por `CHROME`.
- Binário `tvcomum-ponte` (perennial, direction: out) — processo filho do teste; porta efêmera lida do stdout.
- Stub iptv-org (ethereal, direction: in) — HTTP local em `127.0.0.2` (ou `127.0.0.1`); nenhum pedido à internet real.

### 10. Background processes [reviewed]

- Stub HTTP do teste (event) — atende até o término do teste e é encerrado no `finally`.
- Processo `tvcomum-ponte` (event) — sobe e é encerrado no `finally`.

### 11. Notifications [reviewed]

Not applicable — nenhum canal de notificação; a saída `ok`/`FALHOU` é a evidência.

### 12. Audit and logging [reviewed]

- O teste imprime o endereço do seam, o título da fileira focada, o texto de `#diag` e a lista de hosts externos quando há falha.
- Nenhum dado do usuário é gravado; artefatos de captura ficam em `tests/shots/` (ignorado por `.gitignore`).

### 13. Solution variabilities [reviewed]

- `CHROME` (config) — caminho do navegador; padrão `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` no macOS.
- `CARGO` (config) — binário do cargo; padrão `/opt/homebrew/bin/cargo` se existir, senão `cargo`.
- `DESKTOP_STUB_IP` (config) — `127.0.0.2` por padrão, `127.0.0.1` quando a plataforma não aceita o segundo endereço de loopback.
- Origem da página (config) — `http://tauri.localhost`, uma das origens permitidas na ponte.

### 14. Quality attributes *NFR* [reviewed]

- `python3 tests/test_desktop.py`: menos de 90 s depois de compilado o binário.
- `sh tests/rodar-todos.sh`: termina com "testes com falha: 0".
- Zero dependência de rede externa durante os testes.
- Execuções repetidas em sequência: resultado idêntico (portas efêmeras, sem estado compartilhado).

### 15. Security and compliance *NFR* [reviewed]

- Nenhum pedido sai para a internet real: hosts externos são registrados e falham a checagem.
- O teste só usa os ganchos de teste da ponte (`TVCOMUM_PONTE_TEST_PUBLIC`, `TVCOMUM_PONTE_TEST_MAP`), nunca afrouxa a checagem de IP público em produção.
- Nenhum segredo nem credencial nos arquivos de teste e de documentação.
- Artefatos de captura em `tests/shots/`, já ignorados pelo `.gitignore`.

### 16. UX and accessibility *NFR* [reviewed]

- Mensagens do teste e da documentação em pt-BR.
- Saída do teste no formato `ok`/`FALHOU` de `tests/_check.py`, com o valor observado entre parênteses quando falha.
- `README.md` explica em três linhas o que é o alvo desktop e o que ainda não funciona em S1.
- Sem i18n: única locale `pt-BR`.

### 17. Acceptance criteria [reviewed]

Scenario: Playwright disponível (fluxo principal, §5 passo 1)
  When  rodo "python3 -c \"import playwright\""
  Then  o comando sai com código 0

Scenario: Suíte existente verde (fluxo principal, §5 passo 9)
  Given playwright instalado e CHROME apontando para um Chrome
  When  rodo "CHROME=... sh tests/rodar-todos.sh"
  Then  a última linha é "testes com falha: 0"

Scenario: Home carrega as listas pelo seam Rust (fluxo principal, §5 passos 3–6)
  Given o stub iptv-org em 127.0.0.2 e o binário tvcomum-ponte
  When  abro http://tauri.localhost/index.html com window.__TVCOMUM_PONTE__ apontando para o seam
  Then  as fileiras "Em português", "Notícias" e "Notícias EUA" aparecem
  And   há pelo menos um logotipo carregado em .lthumb img
  And   nenhum pedido do navegador saiu para host externo

Scenario: Teclado navega como no controle remoto (fluxo principal, §5 passo 7)
  Given a Home aberta pelo smoke
  When  pressiono ArrowDown, ArrowRight e Enter
  Then  uma lista abre com .list-title preenchido
  When  pressiono Escape
  Then  a tela volta a ser a Home

Scenario: Diagnóstico mostra a ponte (fluxo principal, §5 passo 7)
  Given a Home aberta pelo smoke
  When  pressiono a tecla `
  Then  #diag aparece visível e contém o endereço http://127.0.0.1:<porta do seam>

Scenario: Tela cheia pelo teclado (fluxo principal, §5 passo 7)
  Given a Home aberta e requestFullscreen instrumentado em window.__fsChamado
  When  pressiono F
  Then  window.__fsChamado é verdadeiro e as setas continuam movendo o foco

Scenario: Playwright ausente dá mensagem clara (6a)
  Given um python3 sem o módulo playwright
  When  rodo "python3 tests/test_desktop.py"
  Then  o teste sai diferente de 0 e a saída cita "python3 -m pip install playwright"

Scenario: Binário ausente é compilado pelo teste (6c)
  Given desktop/src-tauri/target sem o binário tvcomum-ponte
  When  rodo "python3 tests/test_desktop.py"
  Then  o teste compila o binário antes de subir o seam e termina sem FALHOU

Scenario: Host externo direto reprova (6e)
  Given que a página pede https://iptv-org.github.io/ diretamente
  When  rodo "python3 tests/test_desktop.py"
  Then  a checagem de hosts externos falha e mostra o host na saída

Scenario: CHROME ausente explica o que fazer (6h)
  Given CHROME vazio e nenhum Chrome no caminho padrão
  When  rodo "python3 tests/test_desktop.py"
  Then  o teste sai diferente de 0 citando a variável CHROME

Scenario: cargo embrulhado é usado pelo caminho certo (6b)
  Given CARGO apontando para /opt/homebrew/bin/cargo
  When  rodo "python3 tests/test_desktop.py"
  Then  o binário tvcomum-ponte é compilado com esse cargo e o teste termina sem FALHOU

Scenario: Porta ocupada não quebra o teste (6d)
  Given outra porta qualquer ocupada por um processo do sistema
  When  o stub e o seam sobem com porta 0
  Then  o teste lê as portas anunciadas e termina sem FALHOU

Scenario: Plataforma sem 127.0.0.2 usa 127.0.0.1 (6f)
  Given DESKTOP_STUB_IP=127.0.0.1
  When  rodo "python3 tests/test_desktop.py"
  Then  o stub sobe em 127.0.0.1 e TVCOMUM_PONTE_TEST_PUBLIC lista só essa porta

Scenario: Chrome headless sem tela cheia real (6g)
  Given que o Chrome headless não muda o estado de tela cheia
  When  o teste instrumenta document.documentElement.requestFullscreen
  Then  a checagem de tela cheia confere o gancho window.__fsChamado e não o estado do navegador

Scenario: Lista ausente no stub mostra os títulos encontrados (6i)
  Given o stub respondendo 404 para /languages/por.m3u
  When  rodo "python3 tests/test_desktop.py"
  Then  a checagem da fileira "Em português" falha e imprime os títulos encontrados

Scenario: Erro de script na página reprova o smoke (6j)
  Given que a página lança um erro de script
  When  rodo "python3 tests/test_desktop.py"
  Then  a checagem final falha e imprime a mensagem capturada

Scenario: Documentação do desktop publicada (fluxo principal, §5 passo 10)
  When  leio README.md e AGENTS.md
  Then  README.md tem a seção "Desktop (macOS, Windows e Linux)" com os comandos do alvo
  And   AGENTS.md cita "tests/test_desktop.py" e "tests/test_desktop_copy.py"

### 18. Out of scope [reviewed]

- Reprodução de vídeo e de rádio no smoke (fatias S2 e S3).
- CI no GitHub Actions (fatia S5).
- Alterar `tests/rodar-todos.sh` para exigir cargo.
- Baixar navegador pelo Playwright (`playwright install`).
- Testes de build empacotado (`.dmg`/`.msi`).

### 19. Open questions [reviewed]

Not applicable — nenhuma questão aberta.

### 20. References [reviewed]

- `specs/PLAN-AUDIT_LATEST.md` § Success Criteria 3, 5 e 6.
- `tests/test_tvcomum.py`, `tests/test_orsay.py`, `tests/test_ponte.py`, `tests/_check.py`.
- `specs/tech-architecture/TEST_PLAN_LATEST.md`.
- `CONVENTIONS.md` § Always Green, § Tests (F.I.R.S.T).
- `specs/epics/e01-casca-desktop/e01s02-ponte-rust.md`, `e01s03-copia-frontend.md`.
