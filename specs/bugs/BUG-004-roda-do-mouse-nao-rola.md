---
bug_id: BUG-004
status: fixed
severity: medium
priority: P2
scope: desktop
opened_at: "2026-12-23T00:02:00Z"
fixed_at: "2026-12-23T00:15:00Z"
security_impact: NONE
---

# BUG-004: roda do mouse/trackpad não rolava a tela principal

## Problem

Reportado pelo dono: "também não tem scroll na tela principal e não dá pra rodar pra baixo nem pra cima".

- **Esperado:** roda do mouse/trackpad rola a Home (e as listas) na vertical, como nas setas.
- **Obtido:** a única rolagem era a do foco das setas (`Focus.reveal` → `setT(sc, 0, -y)` sobre o
  `.scroller`); o evento `wheel` não era tratado (`grep -n wheel desktop/app/js/app.js` → nada).

## Root cause

O app foi feito para TV (controle remoto): a rolagem é derivada do foco (`reveal`), com o
`.scroller` interno deslocado por `transform: translate(...)` e `data-y`. No desktop não há
handler de `wheel`, então o evento morre no `overflow: hidden` do `.screen`.

## Fix

`desktop/app/js/desktop.js`:

```js
function rolar(ev) {
  var tela = document.querySelector('.screen:not([hidden])'), sc = tela && tela.querySelector('.scroller');
  if (!sc) { return; }
  var z = parseFloat(document.getElementById('stage').style.zoom) || 1;
  var max = Math.max(0, sc.offsetHeight - 1080);
  var y = +(sc.getAttribute('data-y') || 0) + (ev.deltaY || 0) / z;
  y = Math.max(0, Math.min(max, Math.round(y)));
  sc.setAttribute('data-y', String(y));
  sc.style.webkitTransform = sc.style.transform = 'translate(0px,' + (-y) + 'px)';
  if (ev.preventDefault) { ev.preventDefault(); }
}
window.addEventListener('wheel', rolar, { passive: false });
```

O `deltaY` é dividido pelo `zoom` do palco (para 1 traço de roda equivaler ao mesmo deslocamento em
qualquer tamanho de janela) e limitado a `[0, altura do .scroller − 1080]`, o mesmo limite do `reveal`.

## TDD (RED → GREEN)

- **RED:** `tests/test_desktop.py` — `pg.mouse.wheel(0, 400)` na Home e exige `data-y > 0` e
  `transform` com `translate(0px, -y px)`.
- **GREEN:** handler acima; checagem passa (`20 verificações, 0 falharam`).

## Verify (app real, macOS)

`orca computer scroll --direction down` na janela → a Home rolou (screenshot: "Em português",
"Notícias", "Notícias EUA" no lugar de "Assistidos recentemente"/"Brasil").

## Notas

- A rolagem horizontal das fileiras (trilhos) continua sendo só a do foco das setas; a roda rola a
  tela na vertical. Se quiser roda horizontal abaixo do cursor depois, é outro incremento.
