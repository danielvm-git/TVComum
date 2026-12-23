# Conventions

This file is the shared rulebook for every AI agent and human working on TVComum.
The repository has three targets: `tizen/`, `orsay/`, and `desktop/`.

## Conventional Commits & Semantic Versioning

All changes MUST follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) and [Semantic Versioning 2.0.0](https://semver.org/).

- Format: `<type>(<scope>): <description>` with a space after the colon.
- Write commit descriptions in pt-BR, e.g. `feat(desktop): janela Tauri com Home`.
- Types: `feat` (minor), `fix`/`perf` (patch), `docs`/`chore`/`style`/`refactor`/`test` (no bump).
- `BREAKING CHANGE:` or `!` triggers a major bump.
- Legacy history uses `área: descrição`. DO NOT imitate that format for new commits.

## GitHub & Git Operations

- No direct work on `main` or `master`. Start every task with a feature branch or worktree via `kickoff-branch`.
- Fork workflow: branch on `danielvm-git/TVComum`, then open a PR to `rafaaevangelista/TVComum`.
- Use `gh` for GitHub operations instead of raw curl and fetch.
- **Git Attribution:** NEVER include `Co-authored-by`, `Co-Authored-By`, or any AI attribution footer in git commits.
- Keep `tizen/` and `orsay/` packaging (`sh empacotar.sh`) working. Never break it for desktop work.

## Agent Workflow Mandates

**AGENTS MUST NEVER BYPASS THE BIGPOWERS WORKFLOW.**
- **No Direct Coding:** Route feature work through bigpowers skills (`survey-context`, `plan-work`, `develop-tdd`).
- **Verification Mandate:** Every story MUST include runnable `verify:` commands. Provide step-by-step UAT to the user.
- **Traceability Mandate:** Every story MUST carry a `story: eNNsNN` tag in code or tests when specs define one.
- **Stream Continuity:** Output continuously in chunks of ~200 lines. Never pause or go silent.

## Always Green & Discovered Defects

- **Always Green (Shift Left):** Preflight and CI MUST be green before forward work.
- **Preflight:** `cargo check && cargo clippy && cargo test && sh tests/rodar-todos.sh` after S1 lands. Before S1, run `CHROME=/path/to/chrome sh tests/rodar-todos.sh`.
- **CI:** `gh pr checks` MUST be green.
- **Discovered Defects (fix-or-log):** Any reproducible gate failure requires `quick-fix` or `fix-bug` in a separate commit.
- **Banned dismissive phrases:** "pre-existing", "unrelated to this session", "not introduced by my changes", "out of scope".

## Risk Tiers (Effective Rule Matrix)

### P0 — Critical (never violate)

- **[always-green]**: Preflight and CI MUST be green before forward work.
- **[no-direct-coding]**: Route feature work through bigpowers skills.
- **[traceability]**: Every story carries a `story: eNNsNN` tag when specs define stories.

### P1 — High (fix before merge)

- **[conventional-commits]**: All commits follow Conventional Commits with pt-BR descriptions.
- **[verify-per-story]**: Every story and task has runnable `verify:` commands.
- **[test-on-change]**: New functions and bug fixes include tests. Regressions get regression tests.
- **[branch-protection]**: No direct work on `main` or `master`.

### P2 — Medium

- **[file-size-cap]**: New source files stay under 300 lines. Legacy front-ends are listed in § File-Size Exceptions.
- **[delta-requirements]**: Behavior changes require `ADDED`/`MODIFIED`/`REMOVED`/`RENAMED` tags in requirement specs.

### P3 — Low

- **[boy-scout]**: Leave touched files at least as clean as found.
- **[skill-naming]**: Verb-noun kebab-case under `skills/`.

## specs/ — All Planning Output Goes Here

Every skill writes written output under `specs/` at the repository root.

- **Scope:** `specs/product/SCOPE_LATEST.yaml` holds in_scope and out_of_scope.
- **State:** `specs/state.yaml` holds session handoff and `workflow_mode`.
- **Epics:** `specs/epics/` holds story capsules. Archive finished epics in `specs/epics/archive/`.
- **Architecture:** `specs/tech-architecture/tech-stack.md` holds domain language and stack facts.
- **ADRs:** `specs/adr/` holds architecture decision records.

## TVComum Rules

- Front-end code in `desktop/`, `orsay/`, and `tizen/` MUST stay ES5-compatible vanilla JS.
- Desktop front-end is a third copy under `desktop/`. Shared-core extraction stays a follow-up ADR.
- Route all `desktop/` network traffic through the Rust network seam.
- The Rust network seam MUST keep the `orsay/ponte.py` invariants: public IPs only, redirect pinning, connection limit, HLS rewrite.
- The Rust network seam MUST NOT add `Access-Control-Allow-Origin` headers that open responses to other sites.
- Keyboard mapping MUST match the Orsay desktop mapping. Keys: arrows, Enter, Esc, P, PageUp/PageDown, colored keys.
- Closed caption stays out of scope for desktop v1.
- Desktop v1 builds stay unsigned. Code signing and notarization stay out of scope.
- Write docs, comments, and UI strings in pt-BR, matching the existing targets.
- Player logic MUST stay behind the existing player seam (`makePlayer`, `Html5Player`).

## Code Style & Clean Architecture

- **Size limits:** Functions: 4–20 lines. New source files: under 300 lines.
- **Quality heuristics:** One responsibility per function and module (SRP). Stepdown Rule (G34). Demeter's Law.
- **Names:** Specific and unique (<5 hits in repo). DO NOT use `data`, `handler`, `Manager`, `Service`. Names describe side-effects (N7).
- **Errors & remediation:** Throw typed errors with the offending value, expected shape, and remediation hint.
- **Boy Scout Rule:** Leave every touched file at least as clean as found. Remove dead code. NEVER leave commented-out code.
- **Portability:** NEVER use `\d` or `\D` in `grep -E`. Use `[0-9]` instead.
- **Comments:** Write WHY, not WHAT. NEVER strip comments on refactor.
- **Runtime seam:** Put side effects (network, filesystem, process) behind a seam. The interface is the test surface.

## Tests (F.I.R.S.T)

- Fast, Independent, Repeatable, Self-Validating, Timely. Headless single-command runs.
- Python tests run under Playwright with `CHROME` set. Each check prints `ok` or `FALHOU`.
- Rust tests run with `cargo test --manifest-path desktop/src-tauri/Cargo.toml`.
- Boundary conditions (T5): test exact edges (empty, min, max, off-by-one).
- Public interfaces only (T8): test observable behavior, never private state.
- No ignored tests without an explicit ambiguity note (T4).

## § File-Size Exceptions

- `tizen/js/app.js` — legacy single-file target, 1867 lines.
- `orsay/TVComum/js/app.js` — legacy single-file target, 1822 lines.
- `desktop/` front-end copy — inherits the legacy size until a follow-up ADR extracts shared core.
- `desktop/src-tauri/src/` — new Rust modules MUST stay under 300 lines; split by seam.
