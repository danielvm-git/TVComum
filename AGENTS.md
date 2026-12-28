# TVComum — AI Agents

> **Multi-agent context** — This file is the canonical project context for **Cline**, **Aider**, **OpenCode**, and other AGENTS.md-native tools. Claude Code and Cursor read it via the `CLAUDE.md` symlink.

Read CONVENTIONS.md before any GitHub or git operation.

<!-- BEGIN bigpowers:context-routing -->
## Context Routing

| Glob | Sub-context |
|------|-------------|
| `tizen/**` | root `AGENTS.md` (no sub-context yet) |
| `orsay/**` | root `AGENTS.md` (no sub-context yet) |
| `tests/**` | root `AGENTS.md` (no sub-context yet) |
| `desktop/**` | root `AGENTS.md` (no sub-context yet) |
<!-- END bigpowers:context-routing -->

<!-- BEGIN bigpowers:learned-preferences -->
## Learned User Preferences

- (none yet — updated via `session-state`)

## Workspace Facts

- (none yet — durable facts discovered across sessions)
<!-- END bigpowers:learned-preferences -->

<!-- BEGIN bigpowers:project -->
## Project

TVComum streams live TV channels and open radio stations on Samsung TVs and desktop apps.
Stack: vanilla ES5 HTML/CSS/JS front-end. Rust + Tauri v2 desktop shell. Python 3 + Playwright tests. Node 22+ and pnpm for desktop builds.

## Commands

| Action | Command |
|--------|---------|
| Run | `pnpm --dir desktop tauri dev` (S1) |
| Test | `CHROME=/path/to/chrome sh tests/rodar-todos.sh` · `python3 tests/test_desktop_copy.py` · `CHROME=/path/to/chrome python3 tests/test_desktop.py` · `CHROME=/path/to/chrome python3 tests/test_desktop_play.py` · `cargo test --manifest-path desktop/src-tauri/Cargo.toml` |
| Build | `pnpm --dir desktop build` (S1) |
| Lint | `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` (S1) |
| Typecheck | `cargo check --manifest-path desktop/src-tauri/Cargo.toml` (S1) |
| Preflight | `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings && cargo test --manifest-path desktop/src-tauri/Cargo.toml && python3 tests/test_desktop_copy.py && CHROME=/path/to/chrome python3 tests/test_desktop.py && CHROME=/path/to/chrome python3 tests/test_desktop_play.py && CHROME=/path/to/chrome sh tests/rodar-todos.sh` |
| CI | `gh pr checks` (when a PR is open) |

## Observability

| What | Command |
|------|---------|
| Saúde da ponte | `curl -s http://127.0.0.1:<porta>/` → "Ponte do desktop no ar." |
| Porta da ponte (headless) | `cargo run -q --manifest-path desktop/src-tauri/Cargo.toml --bin tvcomum-ponte -- --imprimir` |
| Log do app | `tvcomum.log` na pasta de logs do sistema (macOS: `~/Library/Logs/org.tvcomum.desktop/`), e também stderr; linhas JSON (`level`, `timestamp`, `evento`, `url` sem parâmetros e truncada em 120, `status`, `motivo`) |
| Diagnóstico no app | tecla `` ` `` (vermelha) abre o painel `#diag` com versão, ponte, janela e últimas teclas |
| Testes | `sh tests/rodar-todos.sh` · `python3 tests/test_desktop_copy.py` · `CHROME=… python3 tests/test_desktop.py` |

## Test

> Use `export PATH="$PWD/.venv/bin:$PATH"` antes dos comandos `python3` (Playwright e Pillow vivem no `.venv`).

Run `CHROME=/path/to/chrome sh tests/rodar-todos.sh` for existing targets.
Desktop commands land in S1 of `specs/PLAN-AUDIT_LATEST.md`.

## Lint

Run `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` after S1 lands.

## Build

Run `pnpm --dir desktop build` after S1 lands.

## Architecture

Three targets share one design: `tizen/`, `orsay/`, and `desktop/`.
The desktop target uses a Tauri v2 shell with a Rust network seam replacing `orsay/ponte.py`.
Each target owns its own copy of the front-end for now.

## Conventions

- Write docs, comments, and commit descriptions in pt-BR.
- Follow Conventional Commits with pt-BR descriptions, e.g. `feat(desktop): …`.
- Route desktop network traffic through the Rust seam. DO NOT add direct cross-origin XHR.
- Keep `tizen/` and `orsay/` targets untouched while building `desktop/`.
- Read `specs/PLAN-AUDIT_LATEST.md` and `specs/product/SCOPE_LATEST.yaml` before desktop work.

## Never

- Never dismiss reproducible gate failures as pre-existing or out of scope.
- Never proceed on red Preflight or red CI — invoke quick-fix or fix-bug first.
- Never edit `tizen/` or `orsay/` for desktop work.
- Never include `Co-authored-by` or AI attribution footers in commits.
- Never commit signing secrets or certificates; v1 builds stay unsigned.

## Agent Rules

- **Workflow Mandate:** Use bigpowers skills (e.g. `plan-work`, `develop-tdd`) for structured work.
- **Always Green:** Preflight and CI must be green before forward work.
- Read `specs/` and `CONVENTIONS.md` before writing code.
- Write the minimum code that solves the stated problem.
- Run tests after every change. Show evidence before declaring done.
- Write all planning output in `specs/`.

## Token Economy — Minimal Footprint

> Production-safe subset of the 8-rule AGENTS.md pattern (Vercel engineer, ~60B tokens).
> Rule 1 ("no backward compatibility") is excluded deliberately: it risks data loss in production.

1. **Check existing dependencies first.** DO inspect what your current dependencies already do before adding a package or writing your own code.
2. **Prefer mature, maintained libraries.** DO NOT rewrite a capability a maintained library provides without a documented reason.
3. **Copy validated patterns.** DO study how established products solve the same problem before inventing a new approach.
4. **Keep the simplest working implementation.** DO write the least code that satisfies the stated requirement. NEVER add preventive abstraction or unused config layers.
<!-- END bigpowers:project -->
