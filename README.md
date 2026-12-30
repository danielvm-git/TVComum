# TVComum

TV ao vivo e rádios abertas, na TV Samsung, com o controle remoto. Projeto irmão do [AcervoTV](https://github.com/rafaaevangelista/AcervoTV).

- **TV**: canais das listas comunitárias do [iptv-org](https://github.com/iptv-org/iptv), por país, idioma e categoria.
- **Rádio**: estações do [Radio Browser](https://www.radio-browser.info), por país, gênero e popularidade.
- **Filtros combinados**: em qualquer lista completa, duas fileiras de botões filtram ao mesmo tempo por categoria e por país (ou por gênero e país, no rádio). Por exemplo, Categorias > Comédia e depois Brasil, ou Países > Brasil e depois Comédia. Cada botão mostra quantos canais sobram com aquela combinação.
- **Listas sempre atuais**: o app baixa as listas por conta própria, guarda uma cópia na TV e a renova a cada 12 horas. Não é preciso atualizar o app quando os canais mudam.
- **Closed caption**: o app lê o closed caption (CEA-608/708) e as legendas que vêm dentro da transmissão, com o [hls.js](https://github.com/video-dev/hls.js).
- **Na própria TV**: favoritos, recentes e canais fora do ar ficam guardados no aparelho. Não há conta, servidor nem rastreamento.

## Controle remoto

| Onde | Tecla | Ação |
|---|---|---|
| Início | Voltar | sobe para as abas TV/Rádio; de lá, sai do app |
| Qualquer tela | verde | busca |
| Qualquer tela | vermelho | diagnóstico |
| TV | CH+ / CH− ou ▲ ▼ | troca de canal dentro da lista em que você está |
| TV | OK | controles: anterior, pausar, próximo, favoritar, legendas, sair |
| TV | amarelo | legendas |
| Rádio | CH+ / CH− ou ▲ ▼ | próxima / anterior |

## Closed caption

Muitos canais, sobretudo os gratuitos com anúncios (Pluto, Samsung TV Plus, Roku), mandam closed caption dentro do vídeo. O botão Legendas oferece duas formas de mostrar esse texto:

- As faixas de legenda que o player nativo da Samsung (AVPlay) já reconhece, quando existem.
- O **modo legendas**, que abre o canal pelo player do navegador com o hls.js, como faz a Famelack, e lê o closed caption do sinal.

Com o modo legendas ligado, os canais seguintes também abrem por ele. Se um canal não abrir assim, o app volta sozinho para o player da Samsung.

## Canais fora do ar

Muitos endereços das listas públicas caem ou são bloqueados por região. O app guarda a data de cada falha e esconde um canal ou rádio quando todas as fontes dele falharam duas vezes nos últimos três dias. As regras para não esconder à toa:

- uma falha só conta se a TV estiver com internet. Antes de anotar, o app confere a conexão; se a rede caiu, ele avisa "a TV parece estar sem internet" e não marca nada;
- falhas com mais de três dias deixam de contar, e uma fonte que volta a tocar fica limpa;
- Favoritos e Recentes nunca escondem nada;
- na TV com Tizen, fontes que exigem o cabeçalho *referer* (a TV não consegue enviá-lo) não contam como falha.

Em Ajustes dá para mostrar os escondidos de novo, dar nova chance a todos, trocar o país da tela inicial e forçar o download das listas. Endereços da rede de casa (roteador, câmeras, `localhost`, `.local`) que apareçam numa lista são ignorados.

## Instalar

A versão para Tizen precisa de uma TV com Tizen 4.0 ou mais nova (Samsung de 2018 em diante).

1. Na TV, ative o Modo Desenvolvedor: em *Aplicativos*, digite `1 2 3 4 5` no controle, ligue o *Developer Mode*, informe o IP do computador e reinicie a TV.
2. Rode `sh empacotar.sh` para gerar `dist/TVComum-<versão>.wgt`.
3. Instale o arquivo com o [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung), na opção de `.wgt` próprio.

## TVs antigas (Orsay, 2012-2014)

A pasta `orsay/` tem uma versão para as Smart TVs Samsung das séries E, F e H, que rodam o sistema Orsay em vez do Tizen. Ela tem as mesmas telas, listas, favoritos e troca de canal, mas não tem closed caption, porque o hls.js não roda no navegador antigo dessas TVs.

**Instalar pelo pendrive.** Formate um pendrive em FAT32 e rode `sh orsay/preparar-pendrive.sh /caminho/do/pendrive`. O script cria a pasta `TVComum` na raiz. O AcervoTV pode ficar no mesmo pendrive, numa pasta `AcervoTV` ao lado; passe a pasta dele como terceiro argumento para copiar os dois de uma vez. Com a TV desligada, espete o pendrive, ligue a TV e abra o app em *Smart Hub > Mais apps*. Ele só aparece com o pendrive espetado.

**Ponte.** Essas TVs costumam não abrir as conexões seguras (HTTPS) de hoje, e a maioria das listas, rádios e canais usa HTTPS. Para isso existe `orsay/ponte.py`, que roda no computador (`python3 orsay/ponte.py`) e repassa os pedidos da TV. A ponte reescreve as playlists HLS para que cada pedaço do vídeo também passe por ela, aplica o user-agent e o referer que alguns canais exigem, e atende também o AcervoTV. Ponha o endereço que ela mostra em `TVComum/js/config.js` no pendrive, ou passe-o como segundo argumento do `preparar-pendrive.sh`.

A ponte não pede senha nem cadastro, mas não vira porta de entrada para a sua rede: ela só busca endereços da internet, conferindo cada redirecionamento e conectando no mesmo IP que conferiu (o que fecha o truque de *DNS rebinding*); recusa pedidos feitos por páginas da web (com `Origin` ou `Sec-Fetch-Site` de outro site) e pedidos com nome de host estranho; não libera respostas para outros sites; limita as conexões simultâneas; e não revela detalhes da rede nas mensagens de erro. Ela só reescreve playlists HLS de verdade; listas `.m3u`, vídeo e áudio passam inteiros.

**Controle.** CH+/CH− ou ▲▼ trocam de canal ou de rádio. O amarelo troca o player (AVPlay ou o plugin antigo), o verde ajusta a área do vídeo se a imagem aparecer cortada, e o vermelho mostra o diagnóstico. Se um canal não abre, o app tenta as outras fontes e depois o outro player antes de desistir.

## Desktop (macOS, Windows e Linux)

Janela Tauri v2 com o mesmo front-end do Orsay e uma
**ponte embutida em Rust** que busca listas e streams por loopback (`127.0.0.1:<porta>`),
sem depender de CORS nem de `ponte.py`. A ponte do desktop recusa `Origin` fora das origens do
app (e `Host` fora do loopback); pedido sem `Origin` é tratado como cliente local, igual a `ponte.py`.
Funciona: Home, listas, busca, filtros, TV e rádio pela ponte (inclusive fontes `http://`), favoritos,
recentes, canais fora do ar, diagnóstico e teclado (setas, Enter, Esc, P, PageUp/PageDown,
`` ` ``/G/Y/B, F/F11 para tela cheia).

Limites: não há closed caption; MPEG-TS puro (fora de HLS) e rádios que respondem `ICY 200 OK`
não tocam; Linux ainda não foi tentado. Os instaladores saem do CI (job `package`), **sem
assinatura**: o macOS e o Windows avisam antes de abrir.

```sh
# ambiente de teste (uma vez): venv com Playwright; o navegador vem de CHROME=
python3 -m venv --system-site-packages .venv && .venv/bin/pip install -r requirements.txt
# os comandos python3 abaixo rodam com o venv na frente do PATH:
export PATH="$PWD/.venv/bin:$PATH"

pnpm --dir desktop install          # CLI do Tauri
pnpm --dir desktop dev              # abre a janela (dev)
pnpm --dir desktop build            # gera o instalador

# testes do desktop
python3 tests/test_desktop_copy.py                       # guarda estática das cópias/overlay
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" python3 tests/test_desktop.py
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" python3 tests/test_desktop_play.py
cargo test --manifest-path desktop/src-tauri/Cargo.toml  # seam Rust (unitários + integração)
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings

# suíte de sempre (Tizen/Orsay/ponte/etc.)
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" sh tests/rodar-todos.sh
```

> No macOS o `cargo` de `~/.local/bin` pode estar embrulhado por outra ferramenta; use
> `/opt/homebrew/bin/cargo` se `cargo --version` não responder.

Canais que entregam MPEG-TS cru, que o `<video>` do sistema não toca, abrem com o
[mpegts.js](https://github.com/xqq/mpegts.js) (Apache-2.0, em `desktop/app/js/vendor/`).

### Log do app

O app grava o que acontece com cada canal (abriu, tocou, falhou e por quê) e os erros da Ponte em
`tvcomum.log`, uma linha JSON por evento:

- macOS: `~/Library/Logs/org.tvcomum.desktop/tvcomum.log`
- Windows: `%LOCALAPPDATA%\org.tvcomum.desktop\logs\tvcomum.log`
- Linux: `~/.local/share/org.tvcomum.desktop/logs/tvcomum.log`

Ao passar de 2 MB o arquivo vira `tvcomum.log.1`. Os endereços vão sem o que vem depois do `?` (pode ser um token) e cortados em 120 caracteres.

## iPad e outros navegadores (rede de casa)

Um computador serve o app e a ponte; o iPad abre no Safari e usa **Compartilhar → Adicionar à Tela de Início**.

```bash
cargo run --release --manifest-path desktop/src-tauri/Cargo.toml --bin tvcomum-web -- http://<ip-do-computador>:8090
```

Arrastar move o foco, **‹ Voltar** substitui a tecla Esc. O vídeo passa pelo computador, que precisa ficar ligado.
**Não há senha:** quem alcança o endereço usa a ponte. Use só em rede de casa ou rede privada; não exponha na internet.

## Testes

Os testes rodam o app num Chrome sem janela, com o iptv-org e o Radio Browser simulados:

```sh
pip install playwright pillow && playwright install chromium
CHROME=/usr/bin/google-chrome sh tests/rodar-todos.sh   # roda tudo; sai com erro se algo falhar
```

- `test_ponte.py`: a ponte, com servidores falsos fazendo o papel da internet e de um aparelho da rede de casa (redirecionamento para a rede local, DNS rebinding, pedidos de outros sites, listas e HLS, Range, limite de conexões);
- `test_tvcomum.py`, `test_cc.py`, `test_orsay.py`, `test_filters.py`: telas, players, closed caption e filtros;
- `test_robustez.py`: troca de canal enquanto o anterior ainda falha, falhas sem internet, fontes com referer, janela de três dias, Favoritos e Recentes, endereços locais.

Cada verificação imprime `ok` ou `FALHOU`. Os arquivos de exemplo (vídeo, rádio, logos, HLS com legenda) são gerados por `tests/make_assets.py`, que precisa de ffmpeg.

## Riscos conhecidos

O TVComum é um app de uso pessoal, e a ponte da versão Orsay foi feita para rodar no computador de casa, ligada só enquanto a TV antiga está em uso. Nesse cenário, alguns riscos apontados numa revisão de código ([issue #1](https://github.com/rafaaevangelista/TVComum/issues/1)) ficaram de fora de propósito. Se você for usar a ponte em outro tipo de rede, leve isto em conta:

- **Qualquer aparelho da mesma rede pode usar a ponte.** Ela não confere o IP de quem pede. Na rede de casa isso não é problema, mas numa rede de visitantes, de escritório ou de condomínio, outra pessoa conectada poderia usá-la para acessar a internet a partir do seu computador. Use a ponte só na rede de casa e desligue-a (Ctrl+C) quando não estiver usando.
- **Endereços NAT64 (`64:ff9b::/96`) não são examinados por dentro.** Numa rede com NAT64, um site poderia usar um desses endereços para apontar para um aparelho IPv4 da rede local. A maioria das redes domésticas não usa NAT64.
- **Variáveis de ambiente de teste.** `PONTE_TEST_PUBLIC` desliga o filtro de rede local para alguns IPs, e `ACERVO_UPSTREAM` troca o endereço do archive.org. Elas existem para os testes automáticos e não devem ser usadas ao rodar a ponte de verdade. Só quem já controla o seu computador conseguiria defini-las.
- **CORS na TV antiga ainda não foi testado num aparelho de verdade.** A ponte não envia `Access-Control-Allow-Origin`. Se o navegador da TV exigir esse cabeçalho para apps abertos do pendrive, as listas não carregam pela ponte, e o diagnóstico (botão vermelho) mostra falhas de rede com status 0. Nesse caso, avise num issue.

Esses pontos podem ser corrigidos sem senha nem cadastro, se o app passar a ser usado por mais gente.

## Licença

[GNU AGPL-3.0](LICENSE). O hls.js, incluído em `tizen/js/vendor/`, é distribuído sob a licença Apache-2.0 (veja `hls.LICENSE`). Os canais e as rádios pertencem às suas emissoras. O TVComum só lê as listas públicas do iptv-org e do Radio Browser e não hospeda nenhuma transmissão.
