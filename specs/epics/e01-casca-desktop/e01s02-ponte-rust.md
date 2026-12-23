STORY KEY: e01s02
TITLE:     Seam Rust — Ponte loopback /p
TYPE:      Story
PARENT:    e01
STATUS:    Refined
AUTHOR:    danielvm           DATE: 2026-12-22
MATURITY:  5
SIZE:      L

### 1. Business narrative [reviewed]

No alvo Orsay a TV fala HTTP puro com um programa no computador (`orsay/ponte.py`)
que busca as listas e os streams na internet. No desktop não há esse programa
externo: o app precisa embutir a mesma função, senão as listas do iptv-org e do
Radio Browser esbarram em CORS, em certificados e em canais que exigem
`Referer`/`User-Agent`.

A decisão registrada em ADR-0001 é um servidor HTTP loopback dentro do app, em
Rust, com o mesmo contrato `/p?u=…`. Ela mantém a origem da página estável (o
`localStorage` de favoritos e recentes não se perde a cada execução) e permite
que `<video src>` e o HLS nativo recebam cabeçalhos, o que um comando `invoke`
não consegue.

Como o servidor aceita um endereço arbitrário vindo da página, ele é a fronteira
de segurança do app: só endereços públicos da internet, IP conferido e fixado a
cada salto, nenhuma origem de fora lendo as respostas e nenhum detalhe de rede
vazando em mensagem de erro.

### 2. Value statement [reviewed]

Como app desktop, quero um servidor HTTP loopback em Rust que busque endereços remotos com os cabeçalhos pedidos, para que a Home carregue as listas sem depender de CORS nem de `orsay/ponte.py`.

### 3. Actors and permissions [reviewed]

- Página do app (internal) — origem em `tauri://localhost`, `http://tauri.localhost` ou `https://tauri.localhost`; pode pedir `/p`.
- Ponte loopback (system) — resolve, confere e busca o endereço remoto; nunca é acessível fora de `127.0.0.1`.
- Qualquer outra origem web (external) — recebe 403 e não obtém resposta do alvo remoto.
- Rede local / roteador / câmeras (external) — nunca alcançáveis pela ponte.

### 4. Trigger and preconditions [reviewed]

Trigger: pedido HTTP a `127.0.0.1:<porta>/p?u=<url>[&ua=<ua>][&ref=<referer>][&hls=1]`.
Preconditions: o app subiu, o seam abriu uma porta efêmera em `127.0.0.1` e injetou `window.__TVCOMUM_PONTE__` na página.

### 5. Main flow and business logic [reviewed]

1. A página faz `GET /p?u=<url>&ua=<ua>&ref=<referer>` usando o endereço injetado em `window.__TVCOMUM_PONTE__`.
2. A ponte confere a origem: sem `Origin` ou com origem na lista do app, segue; qualquer outra origem recebe 403 "pedido recusado".
3. A ponte interpreta `u`; esquema fora de `http`/`https` ou sem host recebe 403 "a ponte só busca endereços da internet".
4. A ponte resolve o nome do host uma vez e exige que qualquer IP resolvido seja público (fora de 10/8, 172.16/12, 192.168/16, 127/8, 169.254/16, ::1, fc00::/7, fe80::/10, multicast e reservados).
5. A ponte conecta no IP conferido mantendo o nome original para SNI e certificado, e envia `User-Agent` (o de `ua` ou o padrão Chrome 120) e `Referer` (quando há `ref`).
6. Em 301/302/303/307/308 a ponte resolve o novo endereço, reconfere o IP, fixa o salto e repete; 303 troca para GET e descarta `Range`; o teto é 5 saltos.
7. A ponte repassa o status e apenas os cabeçalhos de `PASS_HEADERS`, acrescenta `Access-Control-Allow-Origin` com a origem do app e `Vary: Origin`, e copia o corpo em blocos de 64 KiB.
8. `GET /` responde 200 "Ponte do desktop no ar."; qualquer outro caminho responde 404 "caminho não permitido".

Interruption point: N/A — cada pedido é independente e termina em uma resposta.

### 6. Alternative flows and exceptions [reviewed]

6a. Host remoto resolve para IP da rede local (privado, loopback, link-local, CGNAT, multicast ou reservado) — 403 "a ponte só busca endereços da internet"; nenhuma conexão é aberta.
6b. Redirecionamento aponta para IP da rede local — o salto é recusado com 403 e a conexão anterior é fechada.
6c. Mais de 5 redirecionamentos — 403 "a ponte só busca endereços da internet".
6d. `Origin` presente e fora da lista do app — 403 "pedido recusado"; a origem nunca é ecoada.
6e. DNS, TLS, tempo esgotado ou conexão recusada — 502 "a ponte não conseguiu buscar este endereço"; o motivo real só vai para o stderr.
6f. Mais de 24 conexões simultâneas — a 25ª recebe 503 com corpo vazio e a conexão é fechada.
6g. Esquema diferente de `http`/`https`, URL sem host, ou `u` ausente — 403 "a ponte só busca endereços da internet".
6h. Resposta 303 em redirecionamento — o verbo vira GET e o cabeçalho `Range` do cliente é descartado.
6i. Resposta sem `Content-Length` (rádio e TS ao vivo) — a ponte envia `Connection: close` e encerra quando o cliente fecha.
6j. Cliente fecha a conexão no meio da cópia — a ponte encerra o pedido em silêncio, sem log de erro e sem afetar os demais pedidos.
6k. `hls=1` presente — aceito e repassado sem alterar o corpo nesta história (a reescrita entra na fatia S4).
6l. `HEAD /p` — mesmos cabeçalhos do GET, sem corpo.

### 7. Interface elements [reviewed]

Context: new.
Static elements: rota `GET|HEAD /p`, rota `GET /`, respostas 200/403/404/502/503 em `text/plain; charset=utf-8`.
Dynamic elements: `window.__TVCOMUM_PONTE__` injetado na página; `TVCOMUM_CONFIG.ponte` (consumido em e01s03).

### 8. Domain model [reviewed]

Termo de domínio **Ponte** (`specs/tech-architecture/tech-stack.md`). Sem entidades persistidas; contratos de código:

- `seam/mod.rs` — `pub struct EnderecoPonte { pub porta: u16, pub base: String }`; `pub fn iniciar() -> std::io::Result<EnderecoPonte>`; `pub fn ip_publico(ip: IpAddr) -> bool`; `pub fn origem_do_app(origin: &str) -> bool`; `pub const ORIGENS_DO_APP: [&str; 3]` = `tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`.
- `seam/servidor.rs` — roteador `axum` com estado `Estado { vagas: Arc<Semaphore> }` (24 permissões); `GET|HEAD /p`, `GET /`, `fallback` 404.
- `seam/fetch.rs` — `pub struct Busca { pub url: String, pub ua: Option<String>, pub referencia: Option<String> }`; `pub struct RespostaRemota { pub status: u16, pub cabecalhos: Vec<(String, String)>, pub corpo: Corpo }`; `pub async fn buscar(busca: Busca, verbo: &str, range: Option<&str>) -> Result<RespostaRemota, Falha>`; `pub enum Falha { Recusado, Rede }`.
- `seam/cors.rs` — `pub fn cabecalhos_cors(origin: &str) -> Result<Vec<(&'static str, String)>, Falha>`.
- Constantes: `MAX_CONEXOES = 24`, `MAX_SALTOS = 5`, `TIMEOUT_UPSTREAM = 30s`, `TIMEOUT_CLIENTE = 60s`, `UA_PADRAO = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"`, `CABECALHOS_REPASSADOS = ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Last-Modified", "ETag", "icy-name", "icy-br", "icy-genre", "icy-metaint"]`.
- Ganchos de teste: `TVCOMUM_PONTE_TEST_PUBLIC` (lista de IPs separada por vírgula tratada como pública); `TVCOMUM_PONTE_TEST_MAP` (lista `origem=base` separada por vírgula que troca o prefixo do endereço antes de resolver).
- `src/bin/tvcomum-ponte.rs` — sobe o seam em `127.0.0.1:0`, imprime `http://127.0.0.1:<porta>` em stdout e segue servindo; com `--imprimir` imprime e sai 0.
- `tests/seam.rs` — testes de integração com stubs HTTP em `127.0.0.2` (internet falsa) e `127.0.0.3` (rede local falsa).

### 9. Integrations and boundaries [reviewed]

- Rede pública da internet (ethereal, direction: out) — qualquer host `http`/`https` cujo IP seja público; corpo copiado em blocos.
- Rede local do usuário (ethereal, direction: out) — proibida por construção; testada como negativa.
- Página do app no WebView (perennial, direction: in) — pedidos `/p` com `Origin` do app.
- `orsay/ponte.py` (perennial, direction: in) — contrato e invariantes de referência; não é executado nem importado.

### 10. Background processes [reviewed]

- Tarefa do servidor loopback (event) — aceita conexões em `127.0.0.1:<porta>` enquanto o app estiver aberto.
- Contador de conexões (event) — semáforo de 24 permissões por pedido.

### 11. Notifications [reviewed]

Not applicable — nenhum canal de notificação; recusas e falhas vão para o stderr.

### 12. Audit and logging [reviewed]

- Log no stderr por pedido recusado ou falho: URL truncada em 120 caracteres e motivo (`recusado`, `falha ao buscar`).
- Nenhum dado do usuário, nenhum corpo de resposta e nenhum cabeçalho sensível em log.
- A resposta HTTP de erro nunca contém host, IP, DNS, TLS nem mensagem de sistema.

### 13. Solution variabilities [reviewed]

- Origens permitidas (config) — lista fixa de 3 origens do Tauri v2; `ORIGENS_DO_APP` é o único lugar a mudar.
- Porta (runtime) — efêmera (`0`), escolhida pelo sistema operacional a cada execução.
- Cabeçalhos de repasse (config) — `CABECALHOS_REPASSADOS`.
- `TVCOMUM_PONTE_TEST_PUBLIC` e `TVCOMUM_PONTE_TEST_MAP` (config de teste) — ausentes em produção; com eles o comportamento normal é o de sempre.
- `hls=1` (config de entrada) — aceito e sem efeito nesta história; efeito real na fatia S4.

### 14. Quality attributes *NFR* [reviewed]

- Latência acrescentada por salto: menos de 5 ms de CPU (cópia em blocos de 64 KiB).
- Conexões simultâneas: no máximo 24; a 25ª recebe 503 em menos de 50 ms.
- Tempo limite por salto: 30 s (cobre cabeçalho e corpo). Cliente local que para de ler segura a vaga até fechar: risco residual registrado em `THREAT_MODEL.md` T-08, adiado para S4.
- Saltos de redirecionamento: no máximo 5.
- Vazamento de memória: nenhum (corpo copiado em fluxo, nunca acumulado em memória nesta história).

### 15. Security and compliance *NFR* [reviewed]

- SSRF: qualquer IP resolvido precisa ser público; cada salto de redirecionamento é reconferido e fixado; nenhuma conexão é aberta para IP recusado.
- CORS: `Access-Control-Allow-Origin` só ecoa `tauri://localhost`, `http://tauri.localhost` ou `https://tauri.localhost`, sempre com `Vary: Origin`; nunca `*`.
- `Origin` fora da lista: 403 sem corpo de resposta remota.
- TLS: certificado conferido pelo nome do host original (SNI preservado pela fixação de IP).
- Higiene de erro: nenhum detalhe de rede em corpo de resposta; log truncado em 120 caracteres.
- Zero `unsafe` no crate.
- `Sec-Fetch-Site` não é usado como critério: no desktop o pedido legítimo é `cross-site`; a lista de `Origin` é o controle.

### 16. UX and accessibility *NFR* [reviewed]

- Mensagens de erro em pt-BR, iguais às de `orsay/ponte.py`: "pedido recusado", "a ponte só busca endereços da internet", "a ponte não conseguiu buscar este endereço", "caminho não permitido", "Ponte do desktop no ar.".
- Sem interface visual própria: a ponte é infraestrutura, diagnosticada pela tela de diagnóstico do app.
- Sem i18n: única locale `pt-BR`.

### 17. Acceptance criteria [reviewed]

Scenario: Endereço público é repassado com os cabeçalhos pedidos (fluxo principal, §5 passos 4–7)
  Given um stub "internet" em 127.0.0.2 e TVCOMUM_PONTE_TEST_PUBLIC=127.0.0.2
  When  peço /p?u=http://127.0.0.2:P/ok&ua=AgenteX&ref=http://exemplo.test/
  Then  recebo 200 com o corpo do stub
  And   o stub viu User-Agent "AgenteX" e Referer "http://exemplo.test/"

Scenario: Cabeçalho padrão quando não há ua (fluxo principal, §5 passo 5)
  Given um stub "internet" em 127.0.0.2
  When  peço /p?u=http://127.0.0.2:P/ok sem ua
  Then  o stub viu User-Agent igual a UA_PADRAO

Scenario: Saúde da ponte (fluxo principal, §5 passo 8)
  When  peço GET /
  Then  recebo 200 com corpo "Ponte do desktop no ar."

Scenario: Caminho desconhecido (fluxo principal, §5 passo 8)
  When  peço GET /outro
  Then  recebo 404 com corpo "caminho não permitido"

Scenario: IP da rede local é recusado (6a)
  Given um stub em 127.0.0.3
  When  peço /p?u=http://127.0.0.3:P/segredo
  Then  recebo 403 com corpo "a ponte só busca endereços da internet"
  And   o stub em 127.0.0.3 não registrou nenhum pedido

Scenario: Redirecionamento para a rede local é recusado (6b)
  Given um stub público em 127.0.0.2 que redireciona para 127.0.0.3
  When  peço /p?u=http://127.0.0.2:P/go?to=http://127.0.0.3:P/segredo
  Then  recebo 403 com corpo "a ponte só busca endereços da internet"

Scenario: Redirecionamento público é seguido (fluxo principal, §5 passo 6)
  Given um stub público em 127.0.0.2 que redireciona /go para /ok
  When  peço /p?u=http://127.0.0.2:P/go?to=/ok
  Then  recebo 200 com o corpo de /ok

Scenario: Teto de cinco redirecionamentos (6c)
  Given um stub público em 127.0.0.2 que redireciona /loop para /loop
  When  peço /p?u=http://127.0.0.2:P/loop
  Then  recebo 403 com corpo "a ponte só busca endereços da internet"

Scenario: Redirecionamento 303 vira GET sem Range (6h)
  Given um stub público que responde 303 em /ver e grava o verbo e o cabeçalho Range recebidos
  When  peço /p?u=http://127.0.0.2:P/ver com Range: bytes=0-9
  Then  o stub recebeu verbo GET e nenhum cabeçalho Range no salto final

Scenario: Origem do app é a única liberada no CORS (fluxo principal, §5 passo 2)
  Given a origem "tauri://localhost"
  When  peço /p com Origin "tauri://localhost"
  Then  a resposta traz Access-Control-Allow-Origin "tauri://localhost" e Vary "Origin"
  And   as origens "http://tauri.localhost" e "https://tauri.localhost" recebem o mesmo tratamento

Scenario: Origem estranha é recusada (6d)
  Given a origem "https://site-qualquer.test"
  When  peço /p com Origin "https://site-qualquer.test"
  Then  recebo 403 com corpo "pedido recusado"
  And   a resposta não traz Access-Control-Allow-Origin

Scenario: Falha de rede não vaza detalhe (6e)
  Given um endereço público inalcançável em 127.0.0.2 numa porta fechada
  When  peço /p?u=http://127.0.0.2:Pfechada/x
  Then  recebo 502 com corpo "a ponte não conseguiu buscar este endereço"
  And   o corpo não contém host, IP nem mensagem de sistema

Scenario: Limite de conexões simultâneas (6f)
  Given 24 pedidos /p pendurados em upstream lento
  When  chega o 25º pedido
  Then  o 25º recebe 503 com corpo vazio

Scenario: Esquema ou URL inválidos (6g)
  Given os valores "ftp://exemplo.test/x", "http://" e u ausente
  When  peço /p para cada um
  Then  os três recebem 403 com corpo "a ponte só busca endereços da internet"

Scenario: Resposta sem Content-Length fecha a conexão (6i)
  Given um stub público que responde 200 sem Content-Length
  When  peço /p?u=http://127.0.0.2:P/sem_tamanho
  Then  a resposta traz Connection: close e o corpo chega até o fim

Scenario: hls=1 é aceito sem alterar o corpo (6k)
  Given um stub público que devolve uma playlist HLS
  When  peço /p?u=http://127.0.0.2:P/live/master.m3u8&hls=1
  Then  recebo 200 com o corpo idêntico ao do stub

Scenario: HEAD devolve cabeçalhos sem corpo (6l)
  When  peço HEAD /p?u=http://127.0.0.2:P/ok
  Then  recebo 200, o Content-Length do stub e corpo vazio

Scenario: Cliente fecha a conexão no meio da cópia (6j)
  Given um stub público que envia um corpo grande em blocos
  When  o cliente fecha a conexão após os primeiros bytes
  Then  a ponte encerra o pedido sem log de erro
  And   o pedido seguinte /p?u=http://127.0.0.2:P/ok responde 200

Scenario: Binário headless anuncia a porta (fluxo principal, §5 passo 1)
  When  rodo "tvcomum-ponte --imprimir"
  Then  a saída é uma única linha http://127.0.0.1:<porta> e o processo sai com 0

### 18. Out of scope [reviewed]

- Reescrita de playlists HLS (fatia S4).
- Regras de fora do ar e contagem de falhas (fatia S4).
- Player e reprodução de TV e rádio (fatias S2 e S3).
- Rotas do AcervoTV (`/advancedsearch.php`, `/metadata/`, `/services/`, `/download/`).
- Autenticação de usuário: a ponte não tem senha, como em `orsay/ponte.py`.

### 19. Open questions [reviewed]

Not applicable — nenhuma questão aberta.

### 20. References [reviewed]

- `specs/adr/0001-desktop-network-seam-loopback-ponte.md`
- `specs/tech-architecture/SECURITY_PLAN_LATEST.md`
- `specs/tech-architecture/tech-stack.md` § Ponte
- `orsay/ponte.py` linhas 60–330 (referência de comportamento)
- `tests/test_ponte.py` (padrão de stubs 127.0.0.2 / 127.0.0.3)
- `specs/epics/e01-casca-desktop/e01s01-casca-tauri.md` (crate onde o seam vive)
