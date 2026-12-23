# Tech Stack & Domain Language

Filled incrementally by `model-domain` (terms accepted 2026-12-22; Q1).
Cross-checked against `orsay/TVComum/js/app.js` and `tizen/js/app.js`.

## Stack Facts

- Front-end: vanilla ES5 HTML/CSS/JS, no framework, one IIFE per target.
- Targets: `tizen/` (Tizen 4+, hls.js vendor, AVPlay), `orsay/TVComum/` (Orsay 2012-2014, ES5), `desktop/` (Tauri v2, to be created).
- Desktop shell: Rust + Tauri v2 (WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux).
- Desktop network seam: Rust implementation replacing `orsay/ponte.py` (public-IP-only, redirect pinning, connection limit, HLS rewrite, header injection).
- Build tooling: Node >= 22.12 + pnpm, rustc >= 1.85.
- Tests: Python 3 + Playwright headless with `CHROME` set; Rust `cargo test`; checks print `ok`/`FALHOU`.
- External sources: iptv-org (`iptv-org.github.io` playlists + api), Radio Browser (`*.radio-browser.info`).
- Storage: browser localStorage per target, prefix `tvcomum.` (`fav:<kind>`, `rec:<kind>`, `fail2`, `settings`, `c:<key>` caches).

## Domain Terms

### Item
The umbrella concept for **Canal** and **Rádio**. Fields: `kind` (`tv` | `radio`), `id`, `name`, `logo`, `cc`, `country`.
- A Canal (`kind: tv`) carries `streams: Fonte[]` and a `group` from the playlist.
- A Rádio (`kind: radio`) carries a single `url` (a Fonte) plus `tags`, `codec`, `bitrate`, `hls`.
- **Invariant:** stored snapshots (Favorito, Recente) strip keys starting with `_` (`compact(item)`).

### Fonte
One stream address of an Item, with optional required headers: `{ url, ua, ref }`.
- **Invariant:** an Item with zero Fontes is NEVER Fora do ar (`Fail.isDead` returns false).
- **Invariant:** a Fonte URL pointing to a local/private address is discarded (`safeUrl` -> `''`).
- **Invariant:** a failed Fonte receives a failure mark only when an online check passes.

### Lista
A downloaded source of Items.
- iptv-org playlists (`.m3u`, parsed by `parseM3U`) and api metadata; TTL 12 h.
- Radio Browser queries (`/json/stations/search`, `/json/countrycodes`); country list TTL 7 days.
- **Invariant:** cache read is stale-while-revalidate (`cached(key, ttl, loader, cb)`): serve stale data immediately, refresh in background.

### Ponte
The network seam that fetches remote addresses on behalf of the app.
- Today: `orsay/ponte.py`, HTTP on port 8090 (`/p?u=<url>[&ua=][&ref=][&hls=1]`).
- Desktop: Rust embedded loopback HTTP server on `127.0.0.1:<random port>`, same `/p?u=…` contract as `ponte.py` (decided in ADR-0001). CORS echoes only the app origin. `PONTE` is injected at startup.
  - public internet addresses only (rejects local/private hosts);
  - each redirect re-resolved and pinned (defeats DNS rebinding);
  - applies `ua`/`ref` headers;
  - rewrites HLS playlists so segments also pass through the Ponte;
  - connection limit; never leaks network details in errors;
  - sends NO `Access-Control-Allow-Origin` that opens responses to other sites.
- **Invariant:** the Ponte is never applied twice to the same URL (`fromPonte` check).

### Player (motor)
A playback adapter behind one interface: `load(url, start)`, `play()`, `pause()`, `seek(t)`, `time()`, `duration()`, `paused()`, `applyRect()`, `destroy()`, with callbacks `onReady`, `onWaiting`, `onPlaying`, `onTime`, `onPause`, `onEnded`, `onError`.
- Engines: `hlsjs`, `html5` (desktop: only these two), `avplay`, `sef` (TV targets only).
- **Desktop engine rules (accepted 2026-12-22):**
  - HLS streams (`.m3u8`): try `hlsjs` first on every OS. Fall back to plain `html5` (native WebKit HLS) only when `Hls.isSupported()` is false.
  - Non-HLS streams (mp4/webm, radio mp3/aac): `html5` directly.
  - No engine-switching UI in desktop v1. The diagnostics screen lists available engines.
- **Desktop failure counting:** desktop counts failures for `ua`/`ref`-gated sources too, because the Ponte always sends headers. The Tizen "referer without bridge does not count" exception does NOT apply to `desktop/`.
- **Invariant:** behaviour MUST sit behind the seam; the interface is the test surface.
- **Invariant:** stale callbacks from a previous attempt are ignored (`guardCb`).

### Favorito
A stored Item snapshot per kind (`tvcomum.fav:<kind>`), toggled by Item id.
- **Invariant:** Favoritos are NEVER hidden by the Fora do ar filter.

### Recente
The last 30 played Items per kind (`tvcomum.rec:<kind>`), deduplicated by Item id.
- **Invariant:** Recentes are NEVER hidden by the Fora do ar filter.

### Fora do ar
An Item is **Fora do ar** when EVERY Fonte has 2 or more failure marks within the last 3 days (`FAIL_WINDOW`), and the hide-filter is on.
- **Invariant:** failures older than 3 days do not count (`Fail.recent`).
- **Invariant:** a failure marks only when the online check passes (`checkOnline`); offline failures show "sem internet" and mark nothing.
- **Invariant:** a successful playback clears that Fonte's record (`Fail.ok`).
- **Invariant:** Favoritos and Recentes are never hidden, even when Fora do ar.
- **Invariant:** list rows show dead items marked (`dead` class) instead of hiding them when `hideFailed` is off.
- **Invariant:** failure map is trimmed: max 600 entries (Orsay) / 800 (Tizen), oldest dropped first; entries with no failures inside the window are dropped.

### State machine — Fora do ar (derived, not stored)

```
clean --(failure mark on Fonte)--> failing
failing --(failure mark, count >= 2 on ALL Fontes, inside 3-day window)--> FORA DO AR
failing --(window expires: marks older than 3 days)--> clean
failing --(successful playback on that Fonte)--> clean
FORA DO AR --(successful playback on any Fonte)--> clean
FORA DO AR --(Fail.clear / "dar nova chance")--> clean
FORA DO AR --(window expires)--> clean
```

`hideFailed` (Setting, default true) toggles hiding of FORA DO AR items outside Favoritos/Recentes.
