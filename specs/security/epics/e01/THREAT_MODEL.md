# Threat Model — epic e01 (casca desktop, S1)

`security-review` Step 0 do `build-epic`, 2026-12-22. Escopo: `desktop/` (Tauri v2 + seam Rust
loopback) e as cópias/edições da capsule `specs/epics/e01-casca-desktop/`.

## Superfície de ataque

| # | Superfície | Quem alcança | O que passa por ela |
|---|---|---|---|
| S1 | Servidor HTTP loopback `127.0.0.1:<porta>` (`GET|HEAD /p`, `/`) | qualquer processo local; **qualquer página web aberta no navegador do usuário** (pedido cross-origin para `http://127.0.0.1:<porta>`) | URL remota arbitrária (`u`), `User-Agent` (`ua`), `Referer` (`ref`) |
| S2 | Página do app no WebView (origem `tauri://localhost` / `http://tauri.localhost`) | conteúdo remoto que o app carrega (listas `.m3u` do iptv-org, JSON do Radio Browser) | `EXTVLCOPT` de listas → `ua`/`ref`; URLs de stream e de logo |
| S3 | Script de inicialização da janela (`initialization_script`) | Rust → WebView | `window.__TVCOMUM_PONTE__` (string com porta) |
| S4 | Cópia do front-end (`desktop/app/`) | arquivos do repo | `hls.min.js` vendorizado, `app.js` copiado |
| S5 | Capabilities do Tauri (`capabilities/default.json`) | WebView → APIs nativas | só `core:default` |

Fora de escopo desta fatia: reprodução de mídia (S2), reescrita HLS (S4), empacotamento e
assinatura (S5), rotas do AcervoTV.

## Categorias e riscos

| ID | Categoria | Cenário | Risco | Mitigação (onde) |
|---|---|---|---|---|
| T-01 | **SSRF** | `GET /p?u=http://192.168.0.1/` ou `http://169.254.169.254/latest/meta-data/` (metadata de nuvem), `http://100.64.0.1/` (CGNAT) para alcançar roteador, câmera, serviços locais | **Alto** | só IP público (`ip_publico`, mesma tabela de faixas de `global_ip` do `ponte.py`); 403 sem abrir conexão; `.no_proxy()` no cliente (proxy de ambiente não desvia a fixação) — e01s02 tarefa 3, `tests/seam.rs` `publico_*`, `tests/proxy.rs` |
| T-02 | **DNS rebinding** | domínio resolve para IP público na checagem e privado na conexão (TOCTOU) | **Alto** | resolver uma vez, conferir **todos** os IPs retornados, conectar no IP conferido (`reqwest::ClientBuilder::resolve`), preservando o nome para SNI/certificado — e01s02 tarefa 3 |
| T-03 | **Redirecionamento para dentro** | `302 Location: http://127.0.0.1:8080/admin`, `file:///etc/passwd`, esquema `ftp:` | **Alto** | revalidar cada salto (esquema + IP público), teto de 5 saltos, 303→GET sem `Range` — e01s02 tarefa 3 |
| T-04 | **Uso cross-site do loopback** (CSRF/CORS) | site malicioso faz `fetch('http://127.0.0.1:PORT/p?u=…')` e lê a resposta | **Alto** | allowlist de `Origin` (3 origens do app) → 403 para qualquer outra; `Access-Control-Allow-Origin` só ecoa a origem do app com `Vary: Origin`; **nunca** `*`; `Sec-Fetch-Site` não é critério (o pedido legítimo do WebView é `cross-site`) — e01s02 tarefa 4 |
| T-05 | **DNS rebinding de navegador / Host forjado** | página em `atacante.example` resolve para 127.0.0.1 e chama a porta com `Host: atacante.example` | **Médio** | `Host` precisa ser `127.0.0.1:<porta>`, `localhost:<porta>` ou `[::1]:<porta>`; senão 403 — e01s02 tarefa 4 |
| T-06 | **Vazamento por erro/log** | 502 devolvendo "connection refused 10.0.0.5:80"; log com URL completa e token de query | **Médio** | corpo de erro fixo em texto puro ("a ponte não conseguiu buscar este endereço"); log só em stderr com URL truncada em 120 caracteres — e01s02 tarefa 5 |
| T-07 | **Injeção de cabeçalho** | `ua`/`ref` vindos de `#EXTVLCOPT` de lista com `\r\n` quebra a requisição upstream (request smuggling/header injection) | **Médio** | rejeitar `ua`/`ref` com CR, LF ou NUL antes de montar o pedido; nunca refletir `ua`/`ref` no HTML da página — e01s02 tarefa 2 |
| T-08 | **Exaustão de recursos** | 1000 conexões simultâneas a `/p` com upstream lento | **Médio** | semáforo de 24 permissões → 503 corpo vazio; prazo de 30 s por salto; corpo em fluxo (sem buffer) — e01s02 tarefa 5 |
| T-09 | **TLS fraco / bypass de certificado** | certificado inválido aceito porque o IP virou o nome do host | **Médio** | rustls com validação pelo nome original (SNI) via `resolve`; nunca `danger_accept_invalid_certs` |
| T-10 | **Injeção no script de inicialização** | `window.__TVCOMUM_PONTE__` interpolado em JS | **Baixo** | formato fixo `http://127.0.0.1:<u16>`; nenhum texto externo entra no script — e01s02 tarefa 7 |
| T-11 | **Cadeia de suprimentos do front-end** | `hls.min.js` de origem duvidosa; script remoto no `index.html` | **Baixo** | vendorizado de `tizen/js/vendor/` com `hls.LICENSE`; `index.html` sem script remoto; guarda de igualdade byte a byte — e01s03 |
| T-12 | **Front-end copiado divergir e reintroduzir tag Samsung** | `desktop/app/js/app.js` editado à mão; `$MANAGER_WIDGET` de volta | **Baixo** | `tests/test_desktop_copy.py` (igualdade byte a byte, proibição de tags Samsung) — e01s03 |
| T-13 | **Capability do Tauri larga** | WebView com permissão de fs/shell/http | **Médio** | `capabilities/default.json` só com `core:default` — e01s01 tarefa 2 |
| T-15 | **Local Network Access do Chromium/WebView2** | origem "local" (`http://tauri.localhost`) pedindo `http://127.0.0.1:<porta>` é bloqueada pelo Chrome 130+ ("Permission was denied for this request to access the `loopback` address space") | **Médio** | WKWebView (macOS) não aplica a regra; o **smoke** desliga a checagem (`--disable-features=LocalNetworkAccessChecks`) e imprime a nota. Rota `OPTIONS /p` responde preflight com `Access-Control-Allow-Private-Network: true` (ajuda o PNA antigo, não o LNA de permissão do Chrome ≥ 142 — medido: sem a flag o smoke falha 2 de 10). **Verificado na S5 (e05):** no WebView2 do Windows o smoke da janela real (`tests/test_webview2.py`, job `package (windows-latest)`) passa com o app mostrando canais — o WebView2 não aplica o LNA que o Chrome 130+ aplica, e nenhuma flag extra foi precisa no app. O `smoke-cdp` só existe no binário de smoke (feature de compilação) — e01s04/e05s01 |
| T-14 | **Build não assinado** | binário v1 sem assinatura/notarização | **Baixo (aceito)** | decisão registrada em `SCOPE_LATEST.yaml` out_of_scope; documentado no `README.md` — e01s04 |

## Risco do épico: **Médio** (T-01..T-04 são Alto, porém todos mitigados por desenho já na
e01s02; o que sobra é Ausência de autenticação no loopback, compensada por Origin+Host).

## Requisitos que viram gate de verificação

1. Nenhuma conexão para IP não público (`publico_*` em `tests/seam.rs`; `test_lan_*` já existe
   para `orsay/ponte.py`).
2. `Access-Control-Allow-Origin` só ecoa origem do app; nunca `*` (`cors_*`; grep no crate).
3. Erro nunca contém host, IP, DNS, TLS ou mensagem de sistema (`erro_*`).
4. `ua`/`ref` com CR/LF/NUL não chegam ao upstream (`fetch_*`).
5. Limite de 24 conexões → 503 (`limite_*`).
6. Capability do Tauri restrita a `core:default` (revisão de arquivo em e01s01).
7. Nenhum pedido do navegador sai direto para host externo (`tests/test_desktop.py`, e01s04).
8. Smoke da suíte existente verde (`sh tests/rodar-todos.sh` → `testes com falha: 0`).

## Riscos residuais aceitos

- Qualquer processo local pode chamar a porta (não há segredo/token no loopback); mitigado por
  Origin/Host e por só buscar IP público.
- **Pedido sem `Origin`** (cliente local, `<img>`, `fetch(..., {mode:'no-cors'})` de página web):
  passa pelo portão porque a paridade com `orsay/ponte.py` trata ausência de `Origin` como cliente
  local. A página não lê a resposta (não há `Access-Control-Allow-Origin`), o filtro de IP continua
  valendo, mas pode consumir vagas do semáforo (até o prazo de 30 s do upstream) e usar a ponte
  como retransmissor de URL pública a partir do IP do usuário. Explorabilidade baixa: a porta é
  efêmera e não é anunciada fora do processo (revisão B, C-04).
- **Cliente local lento (T-08)**: fechado na S4 (`e04s01`): a vaga pertence à tarefa de envio
  (`seam/fluxo.rs`) e volta quando o cliente fecha ou fica `PRAZO_CLIENTE` (60 s) sem ler; o
  *sniff* HLS também tem prazo (`hls::ler_ate_com_prazo`) — testes em `tests/vagas.rs`.
  Resíduo: um upstream que goteja bytes a cada < 30 s mantém a conexão (e a vaga) enquanto o
  cliente estiver lendo normalmente, como qualquer stream ao vivo.
- **Proxy do ambiente**: `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY` eram usados pelo `reqwest` e
  anulavam a fixação de IP (revisões A/B, must-fix M-01/MF-1). Corrigido com `.no_proxy()` em
  `cliente_fixado` e coberto por `desktop/src-tauri/tests/proxy.rs`.
- A porta é anunciada em stdout do binário headless (uso de teste).
- v1 distribuído sem assinatura (decisão de escopo).
