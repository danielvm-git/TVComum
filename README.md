# TVComum

TV ao vivo e rádios abertas, na TV Samsung, com o controle remoto. Projeto irmão do [AcervoTV](https://github.com/rafaaevangelista/AcervoTV).

- **TV**: canais das listas comunitárias do [iptv-org](https://github.com/iptv-org/iptv), por país, idioma e categoria.
- **Rádio**: estações do [Radio Browser](https://www.radio-browser.info), por país, gênero e popularidade.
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

Muitos endereços das listas públicas caem ou são bloqueados por região. Se todas as fontes de um canal ou rádio falham duas vezes em três dias, o item é escondido. Em Ajustes dá para mostrar os escondidos de novo, trocar o país da tela inicial e forçar o download das listas.

## Instalar

1. Na TV, ative o Modo Desenvolvedor: em *Aplicativos*, digite `1 2 3 4 5` no controle, ligue o *Developer Mode*, informe o IP do computador e reinicie a TV.
2. Rode `sh empacotar.sh` para gerar `dist/TVComum.wgt`.
3. Instale o arquivo com o [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung), na opção de `.wgt` próprio.

## Testes

Os testes rodam o app num Chrome sem janela, com o iptv-org e o Radio Browser simulados:

```sh
pip install playwright pillow && playwright install chromium
python3 tests/make_assets.py         # vídeo, rádio, logos e HLS com legenda falsos (precisa de ffmpeg)
CHROME=/usr/bin/google-chrome python3 tests/test_tvcomum.py
CHROME=/usr/bin/google-chrome python3 tests/test_cc.py
```

## Licença

[GNU AGPL-3.0](LICENSE). O hls.js, incluído em `tizen/js/vendor/`, é distribuído sob a licença Apache-2.0 (veja `hls.LICENSE`). Os canais e as rádios pertencem às suas emissoras. O TVComum só lê as listas públicas do iptv-org e do Radio Browser e não hospeda nenhuma transmissão.
