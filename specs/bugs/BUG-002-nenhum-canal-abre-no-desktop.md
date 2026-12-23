---
bug_id: BUG-002
status: fixed
severity: high
priority: P1
scope: desktop
opened_at: "2026-12-22T23:25:00Z"
fixed_at: "2026-12-22T23:41:00Z"
security_impact: LOW
---

# BUG-002: canais HLS não abrem no app desktop (ponte sem reescrita HLS, hls.js desligado e fundo branco)

## Problem

Ao abrir canais de TV no app empacotado `/Applications/TVComum.app` (macOS), nenhum canal HLS
abre — o player cai na tela "Este canal não abriu agora." sobre fundo branco (print de
2026-12-22 23:21:30, `3/8 GloboNews · Busca: globo · 1080p`), e os logs da ponte ficam vazios
para os 404 das sub-playlists.

- **Esperado:** canais HLS (`.m3u8` / `/hls/`, 97,4% da lista `por.m3u`) abrem e reproduzem
  pelo seam Rust (`Ponte`) usando `hls.js` (com fallback nativo quando `!Hls.isSupported()`),
  sobre fundo preto quando o vídeo ainda carrega ou falha, e recusas/404 aparecem no log JSON
  em stderr.
- **Obtido:**
  1. Qualquer playlist HLS com URIs relativas (sub-playlists ou segmentos `.ts`) falha com `404`
     na ponte loopback.
  2. `Html5Player` ignora `hls.min.js` e faz apenas `v.src = url; v.load()`, quebrando HLS em
     WebViews sem HLS nativo e descumprindo a regra de motor do desktop (`hlsjs` primeiro).
  3. Ao abrir o player de TV, a regra herdada `html.playing { background: transparent }` expõe o
     fundo branco padrão da janela Tauri.
  4. `404` e recusas de `Origin`/`Host` não emitem linha no log JSON; além disso, o timeout
     total de 30 s por requisição HTTP derruba streams contínuos aos 30 s.
- **Nota sobre `GloboNews (1080p)` da busca `globo`:** na lista atual do `iptv-org`, os itens
  `GloboNews`, `Globoplay Novelas` e `TV Globo Brasilia` apontam para MPEG-TS cru
  (`http://79.127.238.228:...`, `Content-Type: video/mp2t`), não HLS. Nenhum `<video>` de
  navegador nem `hls.js` decodifica MPEG-TS cru sem remuxador; já os canais HLS ativos da mesma
  busca (`Globo TV (Honduras)`, `Globovision (720p)`) e 97,4% de `por.m3u` são HLS e devem abrir.

## Security impact

**Security impact: LOW** — no security exploit path identified.

A reescrita de playlists HLS na ponte preserva todas as invariantes de `orsay/ponte.py` e
`THREAT_MODEL.md`: só reescreve respostas 200 identificadas como `#EXTM3U` + `#EXT-X-` até
8 MiB, resolve URIs relativas contra a URL final (pós-redirecionamento), reembrulha apenas sob
o `Host` loopback já validado (`host_local`), preserva `Origin`/allowlist e fixação de IP
público em cada salto, e mantém o limite de 24 conexões.

## Root Cause Analysis (4 fases — diagnose-root)

1. **Reproduce:**
   - Ambiente: macOS, `/Applications/TVComum.app` (Tauri v2 / WKWebView) e `tvcomum-ponte` +
     Playwright/Chrome contra `iptv-org` real (`por.m3u` e `index.m3u` filtro `globo`).
   - Medição em `por.m3u`: 452/464 streams (97,4%) são HLS; 7/8 das playlists ativas testadas
     usam caminhos relativos (`Source.m3u8`, `chunklist.m3u8`, `play-9462.ts`, `main_stream.m3u8`).
   - Teste com `hls.js` contra o `tvcomum-ponte` atual em `Globovision (720p)`:
     `levelLoadError` em `http://127.0.0.1:<porta>/chunklist_w951636028.m3u8` (404), com stderr
     da ponte vazio.
   - Os mesmos 3 canais HLS (`Globo TV Honduras`, `Globovision 720p`, `AdessoTV`, inclusive com
     redirecionamento de host em `AdessoTV`) abriram e entregaram segmentos MPEG-TS válidos
     (`0x47`) quando passados pela reescrita HLS de referência (`orsay/ponte.py`).
2. **Isolate:**
   - **Seam de rede (Ponte):** a rota `/p` aceita `hls=1` mas não faz detecção nem reescrita de
     playlists HLS, encaminha `Range` mesmo para playlists, não propaga a URL final após
     redirecionamentos, não registra 404/recusa de CORS no log JSON, e aplica timeout total
     (não por leitura) na resposta em fluxo.
   - **Front-end (Player):** a cópia do Orsay carrega `hls.min.js` no HTML mas seu `Html5Player`
     não instancia `Hls`, apenas atribui `v.src` e chama `v.load()`.
   - **Janela Tauri:** `html.playing` zera o fundo para transparente (herança do plano de vídeo
     de hardware da TV Orsay), e a janela Tauri abre com fundo branco padrão.
3. **Hypothesize:**
   - **H1 (principal):** sem reescrita HLS na Ponte, toda playlist com URIs relativas cai em 404
     no loopback. *Falsificação:* testar os mesmos streams via reescrita HLS → se entregarem
     sub-playlists e segmentos `0x47` com 200, H1 confirma.
   - **H2 (principal):** sem ligar `hls.js` no overlay desktop, WebViews sem HLS nativo (e o
     caminho preferencial `hlsjs` do desktop) não reproduzem `.m3u8` mesmo com reescrita.
     *Falsificação:* reproduzir playlist HLS real/stub no smoke Playwright/Chrome sem e com o
     gancho `hls.js` → sem gancho falha; com gancho `Hls` carrega o manifesto e reproduz.
   - **H3 (visual):** fundo branco vem da janela Tauri padrão sob `html.playing` transparente.
     *Falsificação:* configurar `background_color` preto na janela Tauri.
   - **H4 (observabilidade/stream contínuo):** ausência de log em 404/CORS oculta falhas no
     stderr; `.timeout(30s)` total corta streams contínuos.
4. **Verify:**
   - H1 confirmada: sem reescrita, `chunklist_w951636028.m3u8` pediu `/chunklist_w951636028.m3u8`
     (404); com reescrita (`orsay/ponte.py`), `Globo TV Honduras`, `Globovision 720p` e
     `AdessoTV` devolveram 200 em master, media playlist e segmento MPEG-TS (`sync=0x47`).
   - H2 confirmada: `app.js` não referencia `Hls` em nenhum ponto; `window.Hls.isSupported()` é
     `true` mas nunca é chamado.
   - H3 confirmada: `style.css` define `html.playing ... { background: transparent !important; }`
     e a janela Tauri não define `background_color`.
   - H4 confirmada: `nao_encontrado` e `cabecalhos_de_cors` retornam erro sem `log_json`, e o
     cliente HTTP usa `.timeout()` total.
   - Classificação: **lacuna funcional entre fatias (S1 publicada sem S2/S4 de playback/HLS) +
     defeito visual/observabilidade**.
   - Risk level: **Medium** (toca o seam de rede e o overlay do player; coberto por testes
     unitários, de integração e Playwright).

## TDD Fix Plan

1. **RED**: Adicionar testes de integração na ponte Rust exigindo: reescrita de master playlist
   (URIs relativas e absolutas → `/p?u=...&hls=1`), reescrita de media playlist (`URI="key.bin"`
   e segmentos `seg1.ts` → `/p?u=...`), resolução contra URL final após redirecionamento,
   preservação de `ua`/`ref`, preservação de lista `.m3u` comum (sem `#EXT-X-`), ausência de
   `Range` enviado ao upstream em playlists, e stream binário com `hls=1` passando inteiro sem
   corte.
   **GREEN**: Implementar módulo `seam/hls.rs` (sniff 64 KiB, teto 8 MiB, reescrita compatível
   com `orsay/ponte.py`), retornar `url_final` em `fetch::Resposta`, trocar `.timeout()` total
   por `connect_timeout` + `read_timeout`, e logar 404/recusa de origem em `servidor.rs`.
   **verify**: `/opt/homebrew/bin/cargo test --manifest-path desktop/src-tauri/Cargo.toml`

2. **RED**: Adicionar checagem no smoke do desktop (`tests/test_desktop.py`) abrindo um canal
   HLS servido pelo stub (master + media playlist + segmento via ponte) e verificando que o
   `hls.js` carrega o manifesto reescrito e dispara reprodução/carregamento sem 404 na ponte.
   **GREEN**: Conectar `hls.js` no overlay `desktop/app/js/desktop.js` (mantendo `app.js` e
   `style.css` idênticos ao Orsay, ES5, < 60 linhas) e definir fundo preto na janela Tauri em
   `desktop/src-tauri/src/lib.rs`.
   **verify**: `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" .venv/bin/python3 tests/test_desktop.py && .venv/bin/python3 tests/test_desktop_copy.py`

**REFACTOR**: Revisar tamanho de funções (4–20 linhas) e arquivos (< 300 linhas nos módulos
Rust, < 60 linhas em `desktop.js`), rodar `cargo clippy -- -D warnings` e a suíte completa
(`tests/rodar-todos.sh`), e regerar `/Applications/TVComum.app`.

## Acceptance Criteria

- [x] Ponte Rust reescreve playlists HLS (`#EXTM3U` + `#EXT-X-`) com URLs relativas, absolutas,
      `URI="..."`, pós-redirecionamento, preservando `ua`/`ref` e cabeçalhos `Content-Type` /
      `Cache-Control: no-cache` / CORS.
- [x] Listas `.m3u` comuns e streams binários com `hls=1` passam intactos; `Range` não vai para
      playlists mas continua indo para mídia.
- [x] `desktop.js` reproduz streams HLS via `hls.js` (fallback para `<video>` nativo se
      `!Hls.isSupported()`), preservando `app.js` e `style.css` byte-a-byte idênticos ao Orsay.
- [x] Janela Tauri usa fundo preto (sem tela branca em `html.playing`).
- [x] 404 e recusas de origem/host são logados em JSON no stderr; timeout upstream não corta
      streams contínuos aos 30 s.
- [x] Todos os testes novos e existentes passam (`cargo clippy`, `cargo test`,
      `test_desktop_copy.py`, `test_desktop.py`, `tests/rodar-todos.sh`).

## Resolution

**Fixed:** 2026-12-22
**Root cause confirmed:** A ponte Rust (`desktop/src-tauri/src/seam/`) aceitava `hls=1` sem reescrever playlists HLS (levando 97,4% dos canais de `por.m3u` com URIs relativas a 404 silencioso), `Html5Player` não conectava `hls.js`, a janela Tauri ficava branca sob `html.playing` transparente, e o cliente HTTP usava `.timeout()` total de 30 s.
**Fix applied:**
- Novo módulo `desktop/src-tauri/src/seam/hls.rs` (183 linhas) com sniff de 64 KiB, teto de 8 MiB e reescrita compatível com `orsay/ponte.py` (URIs relativas/absolutas, `URI="..."`, `#EXT-X-STREAM-INF`/`#EXT-X-MEDIA`/`#EXT-X-I-FRAME-STREAM-INF`, preservação de `ua`/`ref`, `Content-Type: application/vnd.apple.mpegurl`, `Cache-Control: no-cache`).
- `desktop/src-tauri/src/seam/fetch.rs`: propaga `url_final` pós-redirecionamento e troca `.timeout()` total por `connect_timeout` + `read_timeout`.
- `desktop/src-tauri/src/seam/servidor.rs`: integra reescrita HLS, omite `Range` em playlists e loga 404 e recusas de `Origin`/`Host` em JSON no stderr.
- `desktop/app/js/desktop.js` (56 linhas, ES5): conecta `hls.js` em streams HLS (`[?&]hls=1` ou `.m3u8`) com recuperação de erro de rede/mídia e fallback nativo quando `!Hls.isSupported()`, mantendo `app.js` e `style.css` byte-a-byte idênticos ao Orsay.
- `desktop/src-tauri/src/lib.rs`: define `.background_color(Color(0, 0, 0, 255))` na janela principal (complementando o estilo preto de `desktop/app/index.html`).
**Hardening added:** testes de integração em `desktop/src-tauri/tests/seam.rs` (`servidor_hls_reescreve_master_e_media_playlists`, `servidor_hls_usa_url_final_apos_redirecionamento`, `servidor_lista_m3u_e_binario_com_hls_passam_intactos`), unitários em `seam::hls::testes`, checagens HLS + `hls.js` em `tests/test_desktop.py`, e sweep `specs/verifications/generalize-sweep-BUG-002-hls-ponte.json`.
**Behavioral proof (streams reais `iptv-org`):** `Globovision 720p` (`1280x720`, `readyState: 4`, `blob:` via `hls.js`) e `AdessoTV` com redirecionamento de host (`1280x720`, `readyState: 4`, `blob:` via `hls.js`), `0` erros 404 na ponte.
**Evidence:** `cargo clippy --all-targets -- -D warnings` limpo, 40 testes Rust ok, `test_desktop_copy.py` 17/17 ok, `test_desktop.py` 19/19 ok, `tests/rodar-todos.sh` 0 falhas.
