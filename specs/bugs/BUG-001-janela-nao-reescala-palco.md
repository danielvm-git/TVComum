---
bug_id: BUG-001
status: fixed
severity: medium
priority: P2
scope: desktop
opened_at: "2026-12-22T23:19:45Z"
fixed_at: "2026-12-22T23:40:00Z"
security_impact: NONE
---

# BUG-001: janela do desktop não reescala o palco quando muda de tamanho

## Problem

Depois de trocar a resolução/zoom da tela (ou maximizar a janela), o app redimensiona a
janela mas o conteúdo fica no tamanho antigo, no canto superior esquerdo, com o resto da
janela preto.

- **Esperado:** o palco de 1920x1080 (`#stage`, escalado por `zoom`) acompanha o tamanho da
  janela, como acontece ao abrir.
- **Obtido:** print de 2026-12-22 23:19:45 — janela grande, conteúdo ocupando menos da metade
  da largura e ~2/3 da altura; resto preto.

Reportado pelo dono durante o UAT da S1 (verify-work), no app empacotado `/Applications/TVComum.app`.

## Security impact

NONE — nenhum caminho de exploração identificado; é um defeito de layout (só visual).

## Root cause (4 fases — diagnose-root)

1. **Reproduzir:** no smoke (`tests/test_desktop.py`), redimensionar o viewport para 960x540 e
   ler `#stage.style.zoom`: continuava `0.666667` em vez de `0.5`.
   (`FALHOU o palco reescala quando a janela muda de tamanho -> ('0.666667', '0.666667', 0.5)`.)
2. **Isolar:** `orsay/TVComum/js/app.js:1757` define `fitStage()` (calcula
   `Math.min(innerWidth/1920, innerHeight/1080)` e aplica em `App.stage.style.zoom`) mas
   **só a chama em `start()`** (linha 1790) — não há `resize` listener. O `tizen/js/app.js:1815`
   tem `window.addEventListener('resize', fitStage)`; o Orsay não tem porque na TV o tamanho
   da tela nunca muda.
3. **Hipótese:** o alvo desktop copia o `app.js` do Orsay byte a byte (guarda em
   `tests/test_desktop_copy.py`), então herda a ausência do listener de `resize`.
4. **Verificar:** `grep -n "resize" orsay/TVComum/js/app.js desktop/app/js/app.js` → nenhuma
   ocorrência; `grep -n "resize" tizen/js/app.js` → linha 1815. Causa confirmada.

Classificação: **lacuna herdada da cópia** (não é regressão de código novo; é um comportamento
que só aparece quando a janela muda de tamanho, o que não existe na TV).

## Fix

Como `desktop/app/js/app.js` precisa continuar idêntico ao Orsay (guarda de deriva), a
correção vive no overlay `desktop/app/js/desktop.js`:

```js
function ajustarPalco() {
  var palco = document.getElementById('stage');
  if (!palco) { return; }
  var w = window.innerWidth || 1280, h = window.innerHeight || 720;
  palco.style.zoom = String(Math.min(w / 1920, h / 1080));
}
window.addEventListener('resize', ajustarPalco);
```

Mesma fórmula do `fitStage()` do `app.js` (sem centralizar, como o Orsay faz ao abrir).
`window.TVComumDesktop` passa a expor `ajustarPalco`.

Arquivos tocados: `desktop/app/js/desktop.js` (44 linhas), `tests/test_desktop.py` (+1 checagem).
Risco: **baixo** (uma função nova, só mexe em `#stage.style.zoom` no evento `resize`).

## TDD (RED → GREEN)

- **RED:** `tests/test_desktop.py` — checagem "o palco reescala quando a janela muda de tamanho":
  redimensiona o viewport para 960x540 e exige `zoom ≈ 0.5` e diferente do anterior.
  Rodou vermelho: `('0.666667', '0.666667', 0.5)`.
- **GREEN:** `ajustarPalco` + listener `resize` em `desktop.js`; mesma checagem passa
  (`11 verificações, 0 falharam`).

## Verify (validate-fix)

| comando | resultado |
|---|---|
| `python3 tests/test_desktop.py` | 11 verificações, 0 falharam |
| `python3 tests/test_desktop_copy.py` | 17 verificações, 0 falharam (app.js segue idêntico ao Orsay) |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | 35 verdes (6 blocos `test result: ok`) |
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings` | limpo |
| `sh tests/rodar-todos.sh` | testes com falha: 0 |

## Notas

- Não mexer em `orsay/` nem `tizen/`: o Orsay roda em TV (tela fixa) e o Tizen já tem o
  `resize`. A correção é do alvo desktop.
- O `.app` em `/Applications/TVComum.app` foi regerado com o fix.
