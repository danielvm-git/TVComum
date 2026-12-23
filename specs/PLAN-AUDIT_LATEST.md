# Plan Audit — TVComum desktop (Option B: own Tauri project)

**Date:** 2026-12-22 · **Verdict:** READY

Scope under audit: add a cross-platform desktop target (`desktop/`) to the fork
`danielvm-git/TVComum`, using Tauri v2 directly (not the Pake CLI), sharing the
existing Orsay front-end (HTML/CSS/JS) as a third copy, with a Rust network seam
replacing `orsay/ponte.py` for header/CORS/mixed-content handling. Target OS:
macOS + Windows first, Linux in scope and delivered last.

## Principles Alignment

| Check | Status | Note |
|---|---|---|
| Vertical slices | ✅ | S1–S6 accepted 2026-12-22 (§Scope), each ends in a runnable app (S1 macOS, S5 Windows, S6 Linux). |
| Scope bounded | ✅ | Written in §Scope (2026-12-22): Linux IN scope (delivered last); front-end as a third copy in `desktop/`; v1 out_of_scope: signing/notarization, auto-update, tray, closed caption UI/mode, Tizen/Orsay changes, shared-core extraction. |
| Success criteria | ✅ | Written in §Success Criteria (8 items, accepted by owner 2026-12-22). |
| HARD GATE candidates | ⚠️ | (1) Network seam: all traffic via Rust command vs direct fetch — security invariants from `orsay/ponte.py` (public-IP-only, redirect pinning, no `Access-Control-Allow-Origin` leak) must carry over. (2) Shared front-end strategy — DECIDED: third copy for the first PR; extraction to a shared core is a follow-up ADR. |
| Domain language | ✅ | `specs/tech-architecture/tech-stack.md`: 9 terms (Item, Canal, Rádio, Fonte, Lista, Ponte, Player, Favorito, Recente, Fora do ar), 16 invariants, state machine. ADR-0001 records the loopback Ponte. |

## Scope

**in_scope**
- New `desktop/` module: Tauri v2 project, Rust network seam, front-end copied from `orsay/TVComum` + overlay (`hls.min.js`, desktop key map, trimmed `index.html`).
- Targets: macOS, Windows, Linux (Linux last).
- Playback: HLS (hls.js and, where available, native WebKit HLS) and non-HLS streams, including `Referer`/`User-Agent`-gated sources and plain `http://` streams, through the Rust seam.
- TV and radio flows parity with Orsay: lists, filters, favourites, recents, failure window / fora do ar rules, diagnostics.
- CI on GitHub Actions for macOS + Windows, Linux added last.

**out_of_scope (v1 desktop)**
- Code signing / notarization (unsigned personal builds).
- Auto-update, system tray.
- Closed caption UI / "modo legendas" (hls.js ships, CC stays a follow-up).
- Changes to `tizen/` and `orsay/` targets.
- Shared-core extraction across targets (third copy for now; follow-up ADR).

**Proposed vertical slices** (each shippable) — accepted 2026-12-22
- **S1** — Desktop shell opens Home; lists fetched through the Rust seam; keyboard nav + diagnostics.
- **S2** — Live TV playback: hls.js + native HLS + non-HLS, header injection, http streams; zap, favourite, recent.
- **S3** — Radio playback + search/filters through the same seam.
- **S4** — Network seam hardening (port `ponte.py` invariants: public-IP-only, redirect pinning, no `Access-Control-Allow-Origin` leak, connection limit, HLS rewrite) + failure/fora do ar rules.
- **S5** — Windows build + CI matrix (macOS `.app`/`.dmg`, Windows `.msi`), manual smoke.
- **S6** — Linux build attempt (WebKitGTK; hls.js/MSE needs gstreamer plugins) — best effort, documented.

## Success Criteria (definition of done)

1. `desktop/` holds a Tauri v2 project whose front-end is built from a copy of `orsay/TVComum` + overlay (`hls.min.js`, desktop key map, Samsung tags removed).
2. The app opens on macOS (`.app`/`.dmg`) and Windows (`.msi`), built in CI; Linux build follows at the end.
3. Home loads iptv-org TV lists and radio-browser data through the Rust fetch seam (no direct CORS-dependent XHR left).
4. Live TV plays HLS and non-HLS streams, including sources that require `Referer`/`User-Agent`, and streams that are plain `http://`.
5. Keyboard nav works the same as TV remote: arrows, Enter, Esc/Backspace (back), P (play/pause), PageUp/PageDown (channel), `` ` ``/G/Y/B (red/green/yellow/blue), plus fullscreen.
6. Existing `tests/rodar-todos.sh` stays green; a desktop Playwright smoke reuses `tests/test_orsay.py` against `desktop/`'s built front-end; Rust has `cargo test`.
7. Zero changes to `tizen/` and `orsay/` targets (no regressions in those builds).
8. Linux build attempted last: WebKitGTK + hls.js, documented as best-effort if gstreamer MSE plugins are missing.

## Conventions Completeness

| Check | Status | Note |
|---|---|---|
| `CLAUDE.md` / `AGENTS.md` | ✅ | `AGENTS.md` seeded from bigpowers Reach Template (fenced blockers `project`, `context-routing`, `learned-preferences`); `CLAUDE.md` is a symlink. Agentic STE validator PASS. |
| `CONVENTIONS.md` | ✅ | Seeded with bigpowers doctrine (Always Green, Discovered Defects, Risk Tiers, F.I.R.S.T) + TVComum rules in pt-BR. Agentic STE validator PASS. |
| `specs/` layout | ✅ | Created per seed-conventions: `product/`, `tech-architecture/`, `adr/`, `verifications/`, `bugs/registry.yaml`, `epics/archive/`, YAML cockpits. |
| Commit conventions | ✅ | Conventional Commits 1.0.0 + SemVer 2.0.0, descriptions in pt-BR, documented in `CONVENTIONS.md`. Legacy `área: descrição` style is marked as historical only. |
| Git workflow mode | ✅ | `workflow_mode: solo-git` in `specs/state.yaml`; fork branch `danielvm-git/TVComum`, upstream PR to `rafaaevangelista/TVComum`. |

## Pre-flight Answers

| Question | Value |
|---|---|
| Test command | `CHROME=/path/to/chrome sh tests/rodar-todos.sh` (Python 3 + Playwright). Desktop (S1): `cargo test --manifest-path desktop/src-tauri/Cargo.toml` + desktop Playwright smoke. |
| Build command | Desktop (S1): `pnpm --dir desktop build`. |
| Lint command | Desktop (S1): `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings`. |
| Typecheck command | Desktop (S1): `cargo check --manifest-path desktop/src-tauri/Cargo.toml`. |
| Preflight | `cargo check && cargo clippy && cargo test && sh tests/rodar-todos.sh` (after S1). |
| CI platform | GitHub (remote is GitHub); no `.github/workflows/` yet → `wire-ci` matrix `macos-latest` + `windows-latest`, Linux last. |
| Solo or team | Solo (danielvm), PR upstream to owner for merge. |
| Language + framework | Front-end: vanilla HTML/CSS/ES5 JS (no framework); Shell: Rust + Tauri v2; Build tooling: Node ≥22.12 + pnpm (existing machine: Node 24.22, pnpm 11.5, rustc 1.95); Tests: Python 3 + Playwright. |
| Greenfield or existing | Existing codebase + new `desktop/` module. |

## Architecture friction observed (pre-`deepen-architecture`)

- `tizen/js/app.js` (1867 lines) and `orsay/TVComum/js/app.js` (1822 lines) differ by ~3246 diff lines; UI, store, filters, fail rules are duplicated; CSS duplicated (`tizen/css/` 473 lines vs `orsay/.../style.css` 210 lines). A third copy in `desktop/` would add drift — this is the main design decision to resolve in `model-domain` / `deepen-architecture`.
- Player abstraction exists inside the single IIFE (`Html5Player`, `AvPlayOrsay`, `SefPlayer`, `makePlayer`) — a real seam candidate (`interface is the test surface`), currently not extractable.
- `window.TVComum` exports only `{ parseM3U, streamUrl, Fail, Settings, isLocalUrl, viaPonte }`.
- `orsay/ponte.py` is the reference for the network seam's security invariants; no `specs/`, `scripts/`, `specs/import-boundaries.json` or `scripts/check-import-boundaries.sh` exist (deepen-architecture verify path currently absent).

## Open Gaps

- [x] ~~Decide front-end strategy~~ → third copy in `desktop/`; shared-core extraction deferred (follow-up ADR).
- [x] ~~Decide Linux scope~~ → in scope, delivered after macOS + Windows.
- [x] ~~Write scope: in_scope + out_of_scope~~ → see §Scope.
- [x] ~~Write success criteria~~ → see §Success Criteria.
- [x] ~~Confirm proposed vertical slices~~ → S1–S6 accepted in order.
- [x] ~~Seed conventions~~ → `AGENTS.md` + `CLAUDE.md` symlink + `CONVENTIONS.md` (Agentic STE PASS) + `specs/` layout (2026-12-22).
- [x] ~~Define build/test/lint/typecheck commands~~ → defined in `AGENTS.md`/`CONVENTIONS.md`; land with S1.
- [x] ~~Run `model-domain`~~ → domain terms, invariants, Fora do ar state machine in `specs/tech-architecture/tech-stack.md`; ADR-0001 (loopback Ponte) + player engine rules + failure parity recorded (2026-12-22).
- [ ] `deepen-architecture` deferred: needs `specs/import-boundaries.json` + `scripts/check-import-boundaries.sh` scaffold; not a blocker for S1.
- [ ] Set up CI (`wire-ci`): GitHub Actions matrix for macOS + Windows (+ Linux last) — lands with S5.

## Verdict

**READY for S1** — audit gaps closed: scope, slices, success criteria, conventions (Agentic STE PASS), commands defined, domain model + ADR-0001 recorded. Two items are scheduled, not blocking: CI (`wire-ci`) lands with S5; `deepen-architecture` waits for the import-boundaries scaffold. Proceed with `survey-context`, then `plan-work` for S1.
