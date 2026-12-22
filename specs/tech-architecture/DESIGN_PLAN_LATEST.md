# Design Plan — alvo desktop

Decisões de desenho do `desktop/` (Tauri v2, terceira cópia do front-end, ponte loopback em Rust).
Fatia S1 detalhada em `specs/epics/e01-casca-desktop/`.

## Layout

- `desktop/package.json` — pnpm, `@tauri-apps/cli` v2, scripts `dev` / `build` / `tauri`.
- `desktop/app/` — `frontendDist`: cópia do front-end Orsay + overlay.
  - `js/app.js` e `css/style.css`: cópias byte a byte de `orsay/TVComum/` (guarda em `tests/test_desktop_copy.py`).
  - `index.html`: sem scripts/objects Samsung; ordem `vendor/hls.min.js`, `config.js`, `desktop.js`, `app.js`.
  - `js/config.js`: `TVCOMUM_CONFIG.ponte` lido de `window.__TVCOMUM_PONTE__`.
  - `js/desktop.js`: só tela cheia (F e F11), sem consumir as teclas do app.
  - `js/vendor/hls.min.js` + `hls.LICENSE`: cópia de `tizen/js/vendor/` (usado a partir de S2).
- `desktop/src-tauri/` — crate `tvcomum-desktop` (lib + bin `tvcomum-desktop`).
  - `seam/mod.rs`: tipos e constantes (`EnderecoPonte`, `ip_publico`, `origem_do_app`, `ORIGENS_DO_APP`).
  - `seam/servidor.rs`: `axum` 0.8 em `127.0.0.1:0` (`axum::serve`), rotas `GET|HEAD /p` (em axum `get()` também atende HEAD, com o corpo removido — confirmar o `Content-Length` repassado), `GET /`, 404 em texto puro, semáforo de 24 conexões.
  - `seam/fetch.rs`: `reqwest` 0.13 (`default-features = false`, feature `rustls` — em 0.13 o nome não é `rustls-tls`; ver `specs/product/SCOPE_LATEST.yaml` § prior_art), `redirect(Policy::none())` + laço manual de até 5 saltos, `ClientBuilder::resolve(host, ip)` fixando o IP do salto, injeção de `User-Agent`/`Referer`, repasse de `CABECALHOS_REPASSADOS`.
  - `seam/cors.rs`: `Access-Control-Allow-Origin` só para `tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`, com `Vary: Origin`.
  - `src/bin/tvcomum-ponte.rs`: binário headless que sobe o seam e anuncia `http://127.0.0.1:<porta>` (usado pelo smoke).
  - `src/lib.rs` / `src/main.rs`: sobe o seam na porta efêmera e cria a janela com `initialization_script` injetando `window.__TVCOMUM_PONTE__`.

## Contrato `/p`

`GET|HEAD /p?u=<url>[&ua=<ua>][&ref=<referer>][&hls=1]` — o mesmo de `orsay/ponte.py`.

- 200 com corpo repassado; 403 `pedido recusado` (origem estranha) ou `a ponte só busca endereços da internet` (IP local, esquema inválido, saltos demais); 404 `caminho não permitido`; 502 `a ponte não conseguiu buscar este endereço`; 503 corpo vazio (limite de conexões).
- `hls=1` aceito e sem efeito em S1; a reescrita de playlist fica para S4.
- `Sec-Fetch-Site` NÃO é critério: do WebView o pedido legítimo é `cross-site`; a lista de `Origin` é o controle.

## Ganchos de teste (só em teste)

- `TVCOMUM_PONTE_TEST_PUBLIC` — IPs (separados por vírgula) tratados como internet pública.
- `TVCOMUM_PONTE_TEST_MAP` — pares `origem=base` separados por vírgula; troca o prefixo do endereço antes de resolver (permite ao smoke apontar `https://iptv-org.github.io` para um stub local).

## Fora de escopo nesta fatia

Extração de núcleo compartilhado entre alvos (ADR futuro), reescrita HLS (S4), player (S2), empacotamento e CI (S5).

## Risco aberto para S5 — Local Network Access (Chromium/WebView2)

O smoke (`tests/test_desktop.py`) roda no Chrome, cuja origem `http://tauri.localhost` é tratada
como espaço "local": pedidos para `127.0.0.1` são bloqueados por Local Network Access a menos que
se desligue a checagem (`--disable-features=LocalNetworkAccessChecks`). O WKWebView do macOS não
aplica essa regra (o app funciona). No **WebView2 (Windows)** a mesma engine do Chrome está
presente: verificar na S5 e, se bloquear, usar `app.windows[].additionalBrowserArgs` na janela.
Ver `specs/security/epics/e01/THREAT_MODEL.md` T-15.

## Correções da revisão dupla-cega (respond-review, 2026-12-22)

- **M-01/MF-1**: `.no_proxy()` no cliente da ponte — sem isso `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`
  desviavam o pedido e quem resolvia o DNS era o proxy (fixação de IP anulada). Regressão em
  `desktop/src-tauri/tests/proxy.rs`.
- **S-01/SF-1**: `alvo_publico` usa `url.host()` (enum `Host`) — IPv6 literal com colchetes deixa de
  cair no caminho de DNS; `[::1]`, `[::ffff:10.0.0.1]`, `[fe80::1]` dão 403 e `[2606:4700:4700::1111]` é aceito.
- **S-02/S-03/SF-2**: `ip_publico` cobre `0.0.0.0/8`, `100::/64`, `2001::/23` e `2002::/16`.
- **S-04/SF-8**: stub de "rede local" com contador (127.0.0.3 ou ::1) prova "nenhum pedido recebido";
  teste do cliente que fecha a conexão no meio (AC 6j).
- **SF-3**: rota `OPTIONS /p` (preflight com `Access-Control-Allow-Private-Network`); o LNA de
  permissão do Chrome ≥ 142 continua exigindo a flag no smoke — medido e registrado em T-15.
- **SF-4**: `TIMEOUT_CLIENTE` removido; o prazo de 30 s por salto é o limite efetivo.
- **SF-5**: respostas de erro (403/502/503) levam os cabeçalhos de CORS da origem aceita; a recusa
  de origem continua sem ACAO.
- **C-01**: `Host` obrigatório e único (fail-closed), inclusive em `GET /` (C-2).
- **C-3**: `Location` não-UTF-8 → 403 em vez de repassar 302 sem destino.
- **SF-6/C-7**: CI ganhou o job `desktop` (clippy, cargo test, binário release sem ganchos de
  teste, smoke Playwright); `lint` roda a guarda estática.
- **SF-7**: o smoke sempre compila o binário (incremental) e usa o caminho informado pelo cargo.
