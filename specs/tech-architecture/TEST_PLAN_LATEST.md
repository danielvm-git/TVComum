# Test Plan — desktop target

Pending `plan-tests`. Existing baseline:

- `tests/rodar-todos.sh` runs Python + Playwright suites (tizen, orsay, filters, ponte, cc, robustez) against headless Chrome.
- Desktop plan: Playwright smoke reusing `tests/test_orsay.py` against `desktop/` built front-end; `cargo test` for the Rust seam; `cargo clippy -D warnings`; CI matrix macOS + Windows (+ Linux last).
