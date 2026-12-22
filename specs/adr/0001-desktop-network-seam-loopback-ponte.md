# ADR-0001 — Desktop network seam is an embedded loopback HTTP Ponte

- **Status:** Accepted (2026-12-22)
- **Scope:** `desktop/` (Tauri v2 shell)

## Context

`desktop/` must fetch playlists, radio APIs, logos, and media streams that need:
custom `User-Agent`/`Referer` headers, no browser CORS dependency, HLS playlist
rewrite, and protection against SSRF into the local network. `orsay/ponte.py`
already solves this with a plain HTTP contract:

```
GET /p?u=<url>[&ua=<ua>][&ref=<referer>][&hls=1]
```

Constraints:
- `<video src>` / `<audio src>` and native (WKWebView/WebView2) HLS players cannot set headers.
- hls.js XHR needs readable responses.
- Front-end already routes every remote URL through `viaPonte()`/`streamUrl()` based on a `PONTE` base URL.
- Favourites/recents live in localStorage, bound to the page origin. A random port on the app origin would lose storage each launch.

## Decision

Embed a Rust HTTP server on `127.0.0.1:<random port>` inside the Tauri app.
It implements the same `/p?u=…` contract as `orsay/ponte.py`.

- Front-end keeps its asset origin (Tauri origin, stable localStorage).
- The Rust side injects `PONTE = 'http://127.0.0.1:<port>'` into the page at startup (config.js / webview init).
- `Access-Control-Allow-Origin` echoes ONLY the app's own origin; never `*`.
- Loopback is exempt from mixed-content blocking in WebKit and Chromium.
- The same 6 invariants as `ponte.py` apply (public IPs only, redirect IP pinning, connection limit, no network details in errors, HLS-only rewrite, apply `ua`/`ref`).

## Consequences

- `viaPonte`, `fromPonte`, `streamUrl`, `isLocalUrl` stay unchanged in `desktop/`.
- Native HLS (macOS WKWebView) and hls.js both work through one URL contract.
- Playlists, logos, and radio APIs go through the same seam; no direct cross-origin XHR in `desktop/`.
- Rejected alternative: Tauri `invoke` commands + hls.js custom loader. It breaks `<video src>` header injection and native HLS.
- Rejected alternative: serving the app itself from the loopback server. A random port changes the origin and resets localStorage; a fixed port risks collisions.
