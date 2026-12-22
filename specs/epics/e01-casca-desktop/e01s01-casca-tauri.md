STORY KEY: e01s01
TITLE:     Casca Tauri v2 do desktop
TYPE:      Story
PARENT:    e01
STATUS:    Refined
AUTHOR:    danielvm           DATE: 2026-12-22
MATURITY:  5
SIZE:      M

### 1. Business narrative [reviewed]

O TVComum hoje só existe como app para TVs Samsung (Tizen e Orsay). Quem assiste
no computador depende de abrir o alvo Orsay num navegador, sem janela própria,
sem empacotamento e sem como passar cabeçalhos que muitos canais exigem.

O fork `danielvm-git/TVComum` decidiu um terceiro alvo, `desktop/`, com Tauri v2 e
uma ponte de rede embutida em Rust (ADR-0001). Antes de qualquer comportamento
(playback, rádio, empacotamento) é preciso uma casca que instale, compile e abra
uma janela com o app dentro. Sem ela, nenhuma fatia seguinte tem onde ser
verificada.

Esta história entrega exatamente essa casca: projeto pnpm + crate Rust + janela
criada em Rust, sem tocar em `tizen/` nem `orsay/`.

### 2. Value statement [reviewed]

Como dono do fork, quero um projeto Tauri v2 em `desktop/` que abra a janela do TVComum, para que as fatias S2–S6 tenham uma casca que já instala, compila e roda.

### 3. Actors and permissions [reviewed]

- Dono do fork (internal) — instala dependências, roda a CLI, compila e abre a janela.
- `@tauri-apps/cli` (system) — baixa o CLI e gera ícones (`tauri icon`).
- `cargo` / `rustc` (system) — compilam o crate `tvcomum-desktop`.

### 4. Trigger and preconditions [reviewed]

Trigger: `pnpm --dir desktop exec tauri dev` (ou `cargo check` para validação de build).
Preconditions: Node >= 22.12, pnpm >= 10, rustc >= 1.85 no PATH; clone do fork no branch `feat/desktop`.

### 5. Main flow and business logic [reviewed]

1. `pnpm --dir desktop install` instala `@tauri-apps/cli` 2.x a partir de `desktop/package.json`.
2. `cargo check --manifest-path desktop/src-tauri/Cargo.toml` compila o crate lendo `tauri.conf.json`, `build.rs` e `capabilities/default.json`.
3. `tauri.conf.json` já aponta `build.frontendDist` para `../app` (espaço reservado em `desktop/app/index.html`).
4. `src/main.rs` sobe o app Tauri e cria a janela "TVComum" via `WebviewWindowBuilder` com 1280x720 e `WebviewUrl::App("index.html")`.
5. O script de inicialização da janela fica vazio nesta história (a injeção do endereço da ponte entra em e01s02).
6. `cargo clippy -- -D warnings` passa sem avisos e `git diff --name-only HEAD -- tizen orsay` fica vazio.

Interruption point: N/A.

### 6. Alternative flows and exceptions [reviewed]

6a. Registry npm fora do ar — `pnpm install` falha com erro de rede; a tarefa não avança e o lockfile não é gravado pela metade.
6b. Primeira compilação sem cache — `cargo check` demora mais que 90 s na primeira vez; o critério de tempo de §14 vale só com cache quente.
6c. Ícones ausentes — `icons/` sem `icon.icns`, `icon.ico` ou `32x32.png` quebra `tauri build` em S5; a tarefa 3 regenera via `pnpm --dir desktop exec tauri icon logo.svg`.
6d. `cargo` embrulhado por `rtk` na máquina local — `~/.local/bin/cargo --version` entra em laço; a evidência local usa `/opt/homebrew/bin/cargo`, o comando do projeto continua `cargo`.
6e. Diretório `desktop/app/` ausente — `frontendDist` inválido faz o app abrir em branco; o espaço reservado `desktop/app/index.html` existe desde a tarefa 2.

### 7. Interface elements [reviewed]

Context: new.
Static elements: janela nativa 1280x720 com título "TVComum", menu padrão do sistema.
Dynamic elements: conteúdo HTML de `desktop/app/index.html` (espaço reservado nesta história; Home real em e01s03).

### 8. Domain model [reviewed]

Nenhuma entidade de domínio. Artefatos de código exigidos, precisos para codegen:

- `desktop/package.json` — `"name": "tvcomum-desktop"`, `"private": true`, `devDependencies": { "@tauri-apps/cli": "^2" }`, scripts `"dev": "tauri dev"`, `"build": "tauri build"`, `"tauri": "tauri"`.
- `desktop/src-tauri/Cargo.toml` — pacote `tvcomum-desktop`, `edition = "2021"`, `[lib]` (`name = "tvcomum_desktop_lib"`, `crate-type = ["staticlib", "cdylib", "rlib"]`) e `[[bin]] name = "tvcomum-desktop"`, `path = "src/main.rs"`; `[build-dependencies] tauri-build = { version = "2", features = [] }`; `[dependencies] tauri = { version = "2", features = [] }`, `serde = { version = "1", features = ["derive"] }`, `serde_json = "1"`.
- `desktop/src-tauri/build.rs` — `fn main() { tauri_build::build() }`.
- `desktop/src-tauri/tauri.conf.json` — `productName: "TVComum"`, `version: "0.1.0"`, `identifier: "org.tvcomum.desktop"`, `build: { frontendDist: "../app", devUrl: null, beforeDevCommand: "", beforeBuildCommand: "" }`, `app: { windows: [] }`, `bundle: { active: true, targets: "all", icon: ["icons/32x32.png", "icons/128x128.png", "icons/128x128@2x.png", "icons/icon.icns", "icons/icon.ico"] }`.
- `desktop/src-tauri/capabilities/default.json` — `{ "identifier": "default", "windows": ["main"], "permissions": ["core:default"] }`.
- `desktop/src-tauri/src/main.rs` — `fn main()` chama `tvcomum_desktop_lib::executar()`; a lib cria a janela: `WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into())).title("TVComum").inner_size(1280.0, 720.0).initialization_script(...).build()`.
- `desktop/src-tauri/icons/` — `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.icns`, `icon.ico`, gerados de `logo.svg`.
- `desktop/app/index.html` — espaço reservado com `<div id="stage">` e nada mais.

### 9. Integrations and boundaries [reviewed]

- Registry npm (perennial, direction: out) — só na instalação de `@tauri-apps/cli`.
- crates.io (perennial, direction: out) — só na compilação do crate.
- Nenhuma chamada de rede em tempo de execução nesta história (a ponte é e01s02).

### 10. Background processes [reviewed]

Not applicable — nenhum processo em segundo plano nesta história.

### 11. Notifications [reviewed]

Not applicable — nenhum canal de notificação; falhas aparecem no terminal.

### 12. Audit and logging [reviewed]

Not applicable — nada auditado; a saída de compilação é a única evidência.

### 13. Solution variabilities [reviewed]

- `identifier` (config) — `org.tvcomum.desktop`; mudar exige regerar assinaturas e caminhos de dados do app.
- Tamanho da janela (config) — 1280x720 fixo nesta história; redimensionável a partir de e01s03.
- `frontendDist` (config) — `../app`, relativo a `desktop/src-tauri/`.

### 14. Quality attributes *NFR* [reviewed]

- `cargo check` com cache quente: menos de 90 s.
- Compilação a frio: menos de 10 min.
- Avisos de `cargo clippy -- -D warnings`: 0.
- `pnpm --dir desktop exec tauri --version`: resposta em menos de 10 s.

### 15. Security and compliance *NFR* [reviewed]

- Build v1 não assinado nem notarizado (fora de escopo por decisão registrada).
- Zero segredos, certificados ou tokens no repositório.
- Permissões de capability restritas a `core:default`; nenhuma permissão de fs, shell ou http nesta história.
- Zero requisição de rede em tempo de execução.

### 16. UX and accessibility *NFR* [reviewed]

- Textos e títulos em pt-BR (`"TVComum"`).
- Janela abre em 1280x720, centralizada no monitor principal.
- App operável só por teclado desde a abertura (sem exigir clique).
- Sem i18n: única locale `pt-BR`.

### 17. Acceptance criteria [reviewed]

Scenario: Projeto instala e a CLI responde (fluxo principal, §5 passos 1–2)
  Given o arquivo desktop/package.json com @tauri-apps/cli ^2
  When  rodo "pnpm --dir desktop install" e depois "pnpm --dir desktop exec tauri --version"
  Then  a CLI responde com uma versão 2.x

Scenario: Casca compila (fluxo principal, §5 passos 3–4)
  Given desktop/src-tauri com Cargo.toml, build.rs, tauri.conf.json e capabilities/default.json
  When  rodo "cargo check --manifest-path desktop/src-tauri/Cargo.toml"
  Then  a compilação termina com código 0

Scenario: Janela criada em Rust (fluxo principal, §5 passo 4)
  Given desktop/src-tauri/src/lib.rs
  When  leio o arquivo
  Then  existe WebviewWindowBuilder com título "TVComum", inner_size 1280x720 e WebviewUrl::App("index.html")

Scenario: Primeira compilação sem cache (6b)
  Given desktop/src-tauri/target ausente
  When  rodo "cargo check --manifest-path desktop/src-tauri/Cargo.toml"
  Then  a compilação termina com código 0 e o limite de 90 s de §14 vale só para a execução seguinte

Scenario: cargo embrulhado não muda o comando do projeto (6d)
  Given ~/.local/bin/cargo embrulhando rtk na máquina local
  When  rodo "cargo check --manifest-path desktop/src-tauri/Cargo.toml"
  Then  o comando documentado continua sendo cargo e a evidência local usa /opt/homebrew/bin/cargo

Scenario: Registry npm fora do ar (6a)
  Given que o registry npm está inacessível
  When  rodo "pnpm --dir desktop install"
  Then  o comando sai com código diferente de 0 e nenhum lockfile parcial é deixado em desktop/

Scenario: Ícones ausentes são regeneráveis (6c)
  Given desktop/src-tauri/icons/ vazio
  When  rodo "pnpm --dir desktop exec tauri icon logo.svg"
  Then  existem 32x32.png, 128x128.png, 128x128@2x.png, icon.icns e icon.ico

Scenario: Espaço reservado satisfaz o frontendDist (6e)
  Given desktop/app/index.html existente
  When  inspeciono build.frontendDist em desktop/src-tauri/tauri.conf.json
  Then  o caminho resolvido aponta para desktop/app e contém index.html

Scenario: Nada fora de desktop/ é tocado (fluxo principal, §5 passo 6)
  Given o branch feat/desktop com a história aplicada
  When  rodo "git diff --name-only HEAD -- tizen orsay"
  Then  a saída é vazia

### 18. Out of scope [reviewed]

- Conteúdo real do front-end (história e01s03).
- Ponte loopback e injeção do endereço da ponte (história e01s02).
- Empacotamento `.dmg` e `.msi`, assinatura e notarização (fatia S5).
- CI no GitHub Actions (fatia S5).

### 19. Open questions [reviewed]

Not applicable — nenhuma questão aberta.

### 20. References [reviewed]

- `specs/PLAN-AUDIT_LATEST.md` § Scope (S1) e § Success Criteria 1–2.
- `specs/adr/0001-desktop-network-seam-loopback-ponte.md`
- `specs/product/SCOPE_LATEST.yaml` (fatia S1).
- `specs/tech-architecture/tech-stack.md` § Stack Facts.
- `CONVENTIONS.md` § TVComum Rules, § File-Size Exceptions.
- `logo.svg`
