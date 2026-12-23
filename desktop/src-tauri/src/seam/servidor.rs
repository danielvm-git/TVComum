//! Servidor HTTP loopback da ponte: rotas `/p`, `/`, OPTIONS, reescrita HLS e erros em texto puro.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderMap, HeaderName, HeaderValue, Method, StatusCode, Uri};
use axum::response::Response;
use axum::routing::get;
use axum::Router;
use futures_util::{stream, StreamExt};
use tokio::sync::{mpsc, OwnedSemaphorePermit, Semaphore};

use crate::seam::fetch::{self, Busca, Falha};
use crate::seam::hls::{self, Extras};
use crate::seam::{cors, host_local, log_json, MAX_CONEXOES, PRAZO_CLIENTE};

/// Cabeçalhos de CORS já validados pela allowlist do app.
type Cors = Vec<(&'static str, String)>;

/// Contexto já conferido na entrada: CORS da origem aceita e base loopback (`http://<Host>`).
struct Cliente {
    cors: Cors,
    base: String,
}

#[derive(Clone)]
struct Estado {
    vagas: Arc<Semaphore>,
    prazo: Duration,
}

/// Vaga ocupada por um pedido: volta ao semáforo quando o valor é descartado.
struct Vaga {
    _permissao: OwnedSemaphorePermit,
    prazo: Duration,
}

/// Roteador da ponte pronto para `axum::serve`.
pub fn aplicacao() -> Router {
    aplicacao_com_prazo(PRAZO_CLIENTE)
}

/// Como `aplicacao`, com o prazo do cliente parado escolhido (usado nos testes).
pub fn aplicacao_com_prazo(prazo: Duration) -> Router {
    Router::new()
        .route("/", get(raiz))
        .route("/p", get(ponte).options(preflight))
        .method_not_allowed_fallback(metodo_nao_permitido)
        .fallback(nao_encontrado)
        .with_state(Estado { vagas: Arc::new(Semaphore::new(MAX_CONEXOES)), prazo })
}

async fn raiz(cabecalhos: HeaderMap) -> Response {
    match conferir_cliente(&cabecalhos) {
        Some(cli) => texto_com(StatusCode::OK, "Ponte do desktop no ar.", cli.cors),
        None => texto(StatusCode::FORBIDDEN, "pedido recusado"),
    }
}

async fn nao_encontrado(uri: Uri) -> Response {
    log_json("warn", "nao_encontrado", uri.path(), Some(404), "caminho");
    texto(StatusCode::NOT_FOUND, "caminho não permitido")
}

async fn metodo_nao_permitido() -> Response {
    texto(StatusCode::METHOD_NOT_ALLOWED, "método não permitido")
}

/// Resposta de erro em texto puro (sem cabeçalhos de CORS: usada na recusa de origem).
fn texto(status: StatusCode, msg: &'static str) -> Response {
    texto_com(status, msg, Vec::new())
}

/// Resposta em texto puro com os cabeçalhos de CORS da origem já aceita (SF-5).
fn texto_com(status: StatusCode, msg: &'static str, cors: Cors) -> Response {
    let mut r = Response::new(Body::from(msg));
    *r.status_mut() = status;
    let h = r.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("text/plain; charset=utf-8"));
    aplicar_cors(h, cors);
    r
}

/// `OPTIONS /p`: o preflight que o WebView manda quando o pedido leva `Range` (S2/S4).
async fn preflight(cabecalhos: HeaderMap) -> Response {
    let Some(cli) = conferir_cliente(&cabecalhos) else {
        return texto(StatusCode::FORBIDDEN, "pedido recusado");
    };
    let privado = cabecalhos
        .get("access-control-request-private-network")
        .and_then(|v| v.to_str().ok())
        .map(|v| v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    let mut extras = cli.cors;
    extras.push(("access-control-allow-methods", "GET, HEAD, OPTIONS".to_string()));
    extras.push(("access-control-allow-headers", "Range".to_string()));
    if privado {
        extras.push(("access-control-allow-private-network", "true".to_string()));
    }
    texto_com(StatusCode::NO_CONTENT, "", extras)
}

async fn ponte(
    State(estado): State<Estado>,
    metodo: Method,
    Query(q): Query<HashMap<String, String>>,
    cabecalhos: HeaderMap,
) -> Response {
    let Some(cli) = conferir_cliente(&cabecalhos) else {
        return texto(StatusCode::FORBIDDEN, "pedido recusado");
    };
    let Some(vaga) = pegar_vaga(&estado) else {
        return texto_com(StatusCode::SERVICE_UNAVAILABLE, "", cli.cors);
    };
    let verbo = if metodo == Method::HEAD { "HEAD" } else { "GET" };
    let busca = busca_de(&q);
    let dica = hls::dica_playlist(&busca.url, q.get("hls").map(String::as_str) == Some("1"));
    // playlists são sempre pedidas inteiras para poderem ser reescritas
    let range = if dica { None } else { range_de(&cabecalhos) };
    despachar(busca, verbo, range, dica, cli, vaga).await
}

/// Confere `Origin` (allowlist do app) e `Host` (só loopback, obrigatório e único).
fn conferir_cliente(cabecalhos: &HeaderMap) -> Option<Cliente> {
    let origem = cabecalhos.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    let Some(cors) = cors::permitir(origem) else {
        log_json("warn", "recusado", origem.unwrap_or(""), Some(403), "origem");
        return None;
    };
    let mut hosts = cabecalhos.get_all(header::HOST).iter();
    let host = hosts.next().and_then(|v| v.to_str().ok()).unwrap_or("");
    if host.is_empty() || hosts.next().is_some() || !host_local(host) {
        log_json("warn", "recusado", host, Some(403), "host");
        return None;
    }
    Some(Cliente { cors, base: format!("http://{}", host.trim()) })
}

/// Pega uma das 24 vagas; sem vaga, loga e devolve `None` (o chamador responde 503).
fn pegar_vaga(estado: &Estado) -> Option<Vaga> {
    match estado.vagas.clone().try_acquire_owned() {
        Ok(v) => Some(Vaga { _permissao: v, prazo: estado.prazo }),
        Err(_) => {
            log_json("warn", "limite", "", Some(503), "conexoes");
            None
        }
    }
}

/// Monta a `Busca` a partir da query (`u`, `ua`, `ref`).
fn busca_de(q: &HashMap<String, String>) -> Busca {
    Busca {
        url: q.get("u").cloned().unwrap_or_default(),
        ua: q.get("ua").cloned(),
        referencia: q.get("ref").cloned(),
    }
}

/// Faixa de bytes pedida pelo cliente, se houver.
fn range_de(cabecalhos: &HeaderMap) -> Option<String> {
    cabecalhos.get(header::RANGE).and_then(|v| v.to_str().ok()).map(str::to_string)
}

/// Faz a busca, reescreve se for playlist HLS e traduz falhas para texto puro (com CORS).
async fn despachar(
    busca: Busca,
    verbo: &str,
    range: Option<String>,
    dica: bool,
    cli: Cliente,
    vaga: Vaga,
) -> Response {
    let url_log = busca.url.clone();
    let extras = Extras { ua: busca.ua.clone(), referencia: busca.referencia.clone() };
    match fetch::buscar(busca, verbo, range).await {
        Err(Falha::Recusado) => {
            log_json("warn", "recusado", &url_log, Some(403), "endereco ou esquema");
            texto_com(StatusCode::FORBIDDEN, "a ponte só busca endereços da internet", cli.cors)
        }
        Err(Falha::Rede) => {
            log_json("warn", "falha_busca", &url_log, Some(502), "rede");
            texto_com(StatusCode::BAD_GATEWAY, "a ponte não conseguiu buscar este endereço", cli.cors)
        }
        Ok(r) => entregar(r, verbo == "HEAD", dica, &extras, cli, vaga).await,
    }
}

/// Decide entre reescrever playlist HLS (sniff 64 KiB, teto 8 MiB) ou repassar o fluxo intacto.
async fn entregar(
    r: fetch::Resposta,
    eh_head: bool,
    dica: bool,
    extras: &Extras,
    cli: Cliente,
    vaga: Vaga,
) -> Response {
    let talvez = r.status == 200 && !eh_head && (dica || hls::tipo_mpegurl(&r.cabecalhos));
    if !talvez {
        return montar(r.status, &r.cabecalhos, r.sem_tamanho, corpo_de(Vec::new(), r.corpo, eh_head, vaga), cli.cors);
    }
    entregar_ou_reescrever(r, extras, cli, vaga).await
}

async fn entregar_ou_reescrever(
    r: fetch::Resposta,
    extras: &Extras,
    cli: Cliente,
    vaga: Vaga,
) -> Response {
    let fetch::Resposta { status, cabecalhos, corpo, sem_tamanho, url_final } = r;
    let mut fluxo = corpo.bytes_stream();
    let mut buf = Vec::new();
    let mut terminou = hls::ler_ate(&mut fluxo, &mut buf, hls::SNIFF).await;
    if hls::eh_playlist(&buf) {
        if !terminou {
            terminou = hls::ler_ate(&mut fluxo, &mut buf, hls::MAX_PLAYLIST + 1).await;
        }
        if terminou && buf.len() <= hls::MAX_PLAYLIST {
            let reescrita = hls::reescrever(&String::from_utf8_lossy(&buf), &url_final, &cli.base, extras);
            return resposta_hls(reescrita, cli.cors);
        }
    }
    let corpo_final = Body::from_stream(combinar_fluxo(buf, fluxo, vaga));
    montar(status, &cabecalhos, sem_tamanho, corpo_final, cli.cors)
}

fn resposta_hls(corpo: String, cab_cors: Cors) -> Response {
    let bytes = corpo.into_bytes();
    let tam = bytes.len().to_string();
    let mut r = Response::new(Body::from(bytes));
    *r.status_mut() = StatusCode::OK;
    let h = r.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/vnd.apple.mpegurl"));
    if let Ok(v) = HeaderValue::from_str(&tam) {
        h.insert(header::CONTENT_LENGTH, v);
    }
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    aplicar_cors(h, cab_cors);
    r
}

/// Corpo da resposta: vazio no HEAD, senão o prefixo já lido seguido do resto do upstream.
fn corpo_de(prefixo: Vec<u8>, corpo: reqwest::Response, eh_head: bool, vaga: Vaga) -> Body {
    if eh_head {
        return Body::empty();
    }
    Body::from_stream(combinar_fluxo(prefixo, corpo.bytes_stream(), vaga))
}

/// Passa o fluxo adiante por uma tarefa própria, que segura a vaga. Se o cliente fechar, ou ficar
/// `prazo` sem ler, a tarefa termina e a vaga volta (T-08).
fn combinar_fluxo<S>(
    prefixo: Vec<u8>,
    fluxo: S,
    vaga: Vaga,
) -> impl futures_util::Stream<Item = Result<axum::body::Bytes, std::io::Error>>
where
    S: futures_util::Stream<Item = Result<axum::body::Bytes, reqwest::Error>> + Send + 'static,
{
    let (envio, recebe) = mpsc::channel(4);
    let inicio = (!prefixo.is_empty()).then(|| Ok(axum::body::Bytes::from(prefixo)));
    tokio::spawn(async move {
        // move a vaga inteira para a tarefa (a captura por campo levaria só o prazo)
        let vaga = vaga;
        let fluxo = stream::iter(inicio).chain(fluxo.map(|r| r.map_err(std::io::Error::other)));
        let mut fluxo = std::pin::pin!(fluxo);
        loop {
            let pedaco = tokio::select! {
                p = fluxo.next() => p,
                _ = envio.closed() => None,
            };
            let Some(pedaco) = pedaco else { break };
            if envio.send_timeout(pedaco, vaga.prazo).await.is_err() {
                break;
            }
        }
    });
    stream::unfold(recebe, |mut r| async move { r.recv().await.map(|p| (p, r)) })
}

fn montar(status_u16: u16, cabecalhos: &[(String, String)], sem_tamanho: bool, corpo: Body, cab_cors: Cors) -> Response {
    let status = StatusCode::from_u16(status_u16).unwrap_or(StatusCode::BAD_GATEWAY);
    let mut resposta = Response::new(corpo);
    *resposta.status_mut() = status;
    let h = resposta.headers_mut();
    aplicar_cabecalhos(h, cabecalhos);
    aplicar_cors(h, cab_cors);
    if sem_tamanho {
        h.insert(header::CONNECTION, HeaderValue::from_static("close"));
    }
    resposta
}

/// Insere os cabeçalhos de CORS já validados pela allowlist.
fn aplicar_cors(h: &mut HeaderMap, cab_cors: Cors) {
    for (nome, valor) in cab_cors {
        if let Ok(v) = HeaderValue::from_str(&valor) {
            h.insert(HeaderName::from_static(nome), v);
        }
    }
}

/// Insere só os cabeçalhos que o contrato repassa (nomes e valores válidos).
fn aplicar_cabecalhos(h: &mut HeaderMap, cabecalhos: &[(String, String)]) {
    for (nome, valor) in cabecalhos {
        if let (Ok(n), Ok(v)) = (
            HeaderName::from_bytes(nome.as_bytes()),
            HeaderValue::from_str(valor),
        ) {
            h.insert(n, v);
        }
    }
}
