# Linguagem ubíqua — TVComum

Fonte de verdade dos termos de domínio (skill `define-language`). Onde este arquivo e
`specs/tech-architecture/tech-stack.md` divergirem, o `tech-stack.md` § Domain Terms manda e
este arquivo é corrigido. Código, testes e specs usam os nomes da coluna **Termo** (em pt-BR,
como os identificadores do front-end).

## Termos

| Termo | Definição | Não confundir com | Invariantes | Onde vive |
|---|---|---|---|---|
| **Item** | Conceito guarda-chuva de **Canal** e **Rádio**. Campos: `kind` (`tv`\|`radio`), `id`, `name`, `logo`, `cc`, `country`. | Não é o stream nem o player. | Snapshot guardado (Favorito/Recente) remove chaves com `_` (`compact(item)`). | `js/app.js` (`toItem`, `compact`) |
| **Canal** | Item com `kind: tv`. Tem `streams: Fonte[]` e `group` vindo da Lista. | Não é "rádio" nem "fonte". | Um Canal sem nenhuma Fonte nunca é Fora do ar. | `parseM3U`, telas de lista e player |
| **Rádio** | Item com `kind: radio`. Tem uma única `url` (uma Fonte) mais `tags`, `codec`, `bitrate`, `hls`. | — | — | Radio Browser, `RadioPlayer` |
| **Fonte** | Um endereço de stream de um Item, com cabeçalhos opcionais `{ url, ua, ref }`. | Não é a Lista nem o Item. | URL local/privada é descartada (`safeUrl` → `''`); falha só é anotada quando `checkOnline` passa. | `streamUrl`, `Fail` |
| **Lista** | Fonte de Itens baixada (playlists `.m3u` do iptv-org, metadados da API, buscas do Radio Browser). | Não é um arquivo local obrigatório. | Cache `stale-while-revalidate` (`cached(key, ttl, loader, cb)`); TTL 12 h; países 7 dias. | `playlist`, `countries`, `search`, `cached` |
| **Ponte** | Costura de rede que busca endereços remotos pelo app: hoje `orsay/ponte.py` em `http://<pc>:8090`, no desktop um servidor loopback em Rust em `127.0.0.1:<porta>`. | Não é o Player; não é "proxy" genérico. | Contrato `/p?u=<url>[&ua=][&ref=][&hls=1]`; nunca aplicada duas vezes (`fromPonte`); só IPs públicos; IP fixado por salto; sem `Access-Control-Allow-Origin: *`; erro sem detalhe de rede. | `orsay/ponte.py`, `desktop/src-tauri/src/seam/` |
| **Player (motor)** | Adaptador de reprodução atrás de uma interface (`load`, `play`, `pause`, `seek`, `time`, `duration`, `paused`, `applyRect`, `destroy`). | Não é o Item; não é o `<video>` cru. | Motores: `hlsjs`, `html5`, `avplay`, `sef`; desktop só usa `hlsjs` e `html5`; callbacks antigos ignorados (`guardCb`). | `makePlayer`, `Html5Player`, `AvPlayOrsay`, `SefPlayer` |
| **Favorito** | Snapshot de Item guardado por tipo (`tvcomum.fav:<kind>`), alternado pelo `id`. | Não é Recente. | Nunca é escondido pelo filtro Fora do ar. | `favs`, `toggleFav`, `isFav` |
| **Recente** | Últimos 30 Itens tocados por tipo (`tvcomum.rec:<kind>`), sem duplicata por `id`. | Não é Favorito. | Nunca é escondido pelo filtro Fora do ar. | `recents`, `addRecent` |
| **Fora do ar** | Estado derivado (não guardado) de um Item: **todas** as Fontes têm 2 ou mais marcas de falha dentro de 3 dias. | Não é "erro de rede agora"; não é estado persistido. | Marca só conta com `checkOnline`; sucesso limpa (`Fail.ok`); janela de 3 dias (`FAIL_WINDOW`); mapa limitado (600 Orsay / 800 Tizen). | `Fail` (`isDead`, `recent`, `ok`, `clear`) |
| **Alvo** | Um dos produtos do repositório: `tizen/`, `orsay/`, `desktop/`. | Não é "branch" nem "plataforma". | Cada alvo tem a sua cópia do front-end; `tizen/` e `orsay/` não são tocados pelo trabalho do `desktop/`. | raiz do repositório |
| **Diagnóstico** | Tela/painel de estado aberto pela tecla vermelha (`` ` `` no computador): versão, alvo, ponte, janela, últimas teclas. | Não é log de terminal. | Nunca mostra segredo; `Diag` só acumula as 10 últimas teclas. | `toggleDiag`, `#diag` |

## Regras de escrita

- Identificadores de código ficam em inglês quando já existem (`streams`, `hideFailed`,
  `viaPonte`); **conversa, specs e UI ficam em pt-BR**.
- "Canal" é TV, "Rádio" é rádio, "Item" é os dois. Nunca dizer "canal" para rádio.
- "Ponte" é o componente; "buscar pela ponte" é a ação. Não usar "proxy", "bridge" ou "gateway".
- "Fora do ar" é o estado derivado; a mensagem na tela é "Esta rádio não abriu agora" /
  "sem imagem" — o rótulo de estado é sempre "Fora do ar".

## Ambiguidades resolvidas nesta sessão

| Dúvida | Decisão |
|---|---|
| "ponte" x "seam" | **Ponte** é o termo de domínio; `seam` é o nome da pasta/módulo Rust que a implementa (`desktop/src-tauri/src/seam/`). |
| "lista" x "playlist" | **Lista** é o termo de domínio; `.m3u`/`.m3u8` são formatos de arquivo (`parseM3U`, reescrita HLS). |
| "player trocado" x "motor" | **Player** é o componente com interface; **motor** é a implementação (`hlsjs`, `html5`, `avplay`, `sef`). |
| "falha" x "fora do ar" | **Falha** é a marca por Fonte (`Fail`); **Fora do ar** é o estado derivado do Item. |
