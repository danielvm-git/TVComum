# Brief de revisão — epic e01, fatia S1 (alvo desktop)

Você é um revisor independente, com contexto limpo. Não participou da implementação.
Repositório: `/Users/danielvm/Developer/TVComum-fork`, branch `feat/desktop`.
Alvo da revisão: `git diff main..HEAD` (commits `76cd178` até `683f6ce`).

**Regra de conduta:** revisão somente-leitura. Não edite código, testes, specs ou configs.
Escreva **apenas** o seu relatório no arquivo indicado pelo prompt que o chamou
(`specs/verifications/REVIEW-e01-s1-A.md` ou `...-B.md`).

## O que foi construído (fatos, não implementação)

Fatia S1 do alvo desktop do TVComum (Tauri v2 + front-end copiado do Orsay + ponte de rede
loopback em Rust). Histórias em `specs/epics/e01-casca-desktop/`:

- **e01s01** — casca Tauri v2 (`desktop/package.json`, `desktop/src-tauri/`), janela 1280x720
  criada em Rust, capability só `core:default`, ícones de `logo.svg`.
- **e01s02** — seam Rust em `desktop/src-tauri/src/seam/` (`mod.rs`, `servidor.rs`, `fetch.rs`,
  `cors.rs`), binário headless `tvcomum-ponte`; contrato `GET|HEAD /p?u=<url>[&ua=][&ref=][&hls=1]`
  igual ao de `orsay/ponte.py`; só IP público, IP fixado por salto (máx. 5), CORS só para as 3
  origens do Tauri, 24 conexões simultâneas, erros em texto puro.
- **e01s03** — `desktop/app/` com `app.js` e `style.css` copiados byte a byte do Orsay, `index.html`
  sem tags Samsung, `hls.min.js` vendorizado do Tizen, `config.js` lendo `window.__TVCOMUM_PONTE__`,
  `desktop.js` só com tela cheia (F/F11). Guarda estática em `tests/test_desktop_copy.py`.
- **e01s04** — smoke `tests/test_desktop.py` (stub iptv-org, binário da ponte, Chrome em
  `http://tauri.localhost`), README desktop, AGENTS.md (comandos + Observability).
- Ambiente/gates (fora das histórias, pedido do dono): `tests/test_ponte.py` portátil para macOS,
  `pyproject.toml`, `requirements.txt`, `scripts/` (ferramentas do bigpowers copiadas),
  `.github/workflows/test-build-release.yml`, specs de planejamento (`specs/`).

## Artefatos que valem ler

- `specs/epics/e01-casca-desktop/*.md` e `*-tasks.yaml` (critérios de aceite Gherkin e verifies).
- `specs/adr/0001-desktop-network-seam-loopback-ponte.md` (decisão do loopback).
- `specs/security/epics/e01/THREAT_MODEL.md` (T-01..T-15) e `specs/security/REVIEW.md`.
- `specs/tech-architecture/e01-TEST_PLAN_LATEST.md` (cenários SC-*).
- `specs/verifications/AUDIT-e01-s1.md` (autoavaliação do autor — pode estar enviesada).
- `CONVENTIONS.md`, `AGENTS.md`.

## O que `CONVENTIONS.md` exige (resumo)

ES5 puro no front-end; commits Conventional em pt-BR; `tizen/` e `orsay/` intocados; todo tráfego
de rede do desktop passa pelo seam; sem `Access-Control-Allow-Origin: *`; funções 4–20 linhas;
arquivos novos < 300 linhas; testes F.I.R.S.T com saída `ok`/`FALHOU`; seam com os invariantes de
`orsay/ponte.py`.

## Comandos de verificação (rode se precisar de evidência)

```sh
export PATH="$PWD/.venv/bin:/opt/homebrew/bin:$PATH"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings
cargo test --manifest-path desktop/src-tauri/Cargo.toml      # 28 testes
python3 tests/test_desktop_copy.py                            # 17 checagens
python3 tests/test_desktop.py                                 # 10 checagens
sh tests/rodar-todos.sh                                       # suíte existente
```
Obs.: `~/.local/bin/cargo` é um invólucro quebrado (chama `rtk`); prefixe `/opt/homebrew/bin`.

## Foco de segurança (security-sensitive: true, risco médio)

`specs/security/epics/e01/THREAT_MODEL.md` — categorias a atacar:
SSRF por IP privado/loopback/link-local/CGNAT/metadata de nuvem; DNS rebinding (resolver uma vez e
fixar IP, todos os endereços precisam ser públicos); redirecionamento para rede local ou esquema
estranho; uso cross-site do loopback (Origin/Host); injeção de CR/LF em `ua`/`ref`; vazamento de
detalhe de rede em erro/log; exaustão de conexões; ganchos de teste (`TVCOMUM_PONTE_TEST_PUBLIC`,
`TVCOMUM_PONTE_TEST_MAP`) em build de release.

**Exclusões de falso-positivo (não reportar):**
- `Sec-Fetch-Site` não ser exigido: no WebView o pedido legítimo é `cross-site`; o controle é `Origin`.
- ausência de token/autenticação no loopback: decisão registrada (ADR-0001 + risco residual aceito),
  mitigada por `Host` local e allowlist de `Origin`.
- build sem assinatura/notarização: fora de escopo v1 por decisão registrada.
- `desktop/app/js/app.js` ter 1822 linhas: exceção documentada em `CONVENTIONS.md` (cópia legada).
- `hls.min.js` não ser usado ainda: entra na fatia S2.
- `tests/seam.rs` usar HTTP cru em vez de biblioteca: escolha para exercitar o contrato real.

## Onde quero olhos frescos (incertezas do autor)

1. A fixação de IP por salto realmente impede DNS rebinding com `reqwest::ClientBuilder::resolve`?
   Existe caminho em que o reqwest resolva de novo (proxy do sistema, redirect interno, HTTP/2
   connection coalescing, IPv6)?
2. `host_local()` e `cabecalhos_de_cors()` cobrem todos os formatos de `Host` (IPv6 com colchetes,
   porta, maiúsculas, múltiplos cabeçalhos `Host`)?
3. O limite de 24 conexões (semáforo por pedido, liberado quando o corpo termina) pode ser
   contornado com respostas sem fim ou streaming lento?
4. O smoke `tests/test_desktop.py` desliga `LocalNetworkAccessChecks` no Chrome. Isso esconde um
   problema real no WebView2 (Windows)? O risco está registrado de forma suficiente?
5. O overlay `desktop.js` convive bem com `document.onkeydown` do `app.js` (ordem de listeners,
   preventDefault, tela cheia em headless)?
6. Algum invariante de `orsay/ponte.py` ficou de fora sem estar declarado como adiado (S4)?

## Formato do relatório (obrigatório)

Escreva em pt-BR, no arquivo indicado, com estas seções:

1. **Veredito**: `PASS` ou `FAIL` + nota de 0 a 100 (PASS exige nota ≥ 94 e zero must-fix).
2. **Findings**: cada um com `severidade` (must-fix | should-fix | consider), `arquivo:linha`,
   cenário concreto, e correção sugerida. Se não houver must-fix, diga explicitamente.
3. **O que verifiquei** (comandos rodados e o que leu).
4. **Riscos residuais / dúvidas** (o que continua incerto).
