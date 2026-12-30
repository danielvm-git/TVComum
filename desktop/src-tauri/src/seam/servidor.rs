//! Servidor HTTP loopback da ponte: rotas `/p`, `/`, OPTIONS, reescrita HLS e erros em texto puro.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode, Uri};
use axum::response::Response;
use axum::routing::get;
use axum::Router;
use tokio::sync::Semaphore;

use crate::seam::entrega::{self, aplicar_cors};
use crate::seam::fetch::{self, Busca, Falha};
use crate::seam::fluxo::Vaga;
use crate::seam::hls::{self, Extras};
use crate::seam::registro_http;
use crate::seam::web::Publico;
use crate::seam::{cors, host_local, log_json, MAX_CONEXOES, PRAZO_CLIENTE};

/// Cabeçalhos de CORS já validados pela allowlist do app.
pub(super) type Cors = Vec<(&'static str, String)>;

/// Contexto já conferido na entrada: CORS da origem aceita e base da ponte (loopback ou web).
pub(super) struct Cliente {
    pub(super) cors: Cors,
    pub(super) base: String,
}

#[derive(Clone)]
pub(super) struct Estado {
    vagas: Arc<Semaphore>,
    prazo: Duration,
    /// Endereço do modo web; `None` é a ponte loopback da janela desktop.
    pub(super) publico: Option<Arc<Publico>>,
}

impl Estado {
    pub(super) fn novo(prazo: Duration, publico: Option<Arc<Publico>>) -> Self {
        let vagas = Arc::new(Semaphore::new(MAX_CONEXOES));
        Self {
            vagas,
            prazo,
            publico,
        }
    }
}

/// Roteador da ponte pronto para `axum::serve`.
pub fn aplicacao() -> Router {
    aplicacao_com_prazo(PRAZO_CLIENTE)
}

/// Como `aplicacao`, com o prazo do cliente parado escolhido (usado nos testes).
pub fn aplicacao_com_prazo(prazo: Duration) -> Router {
    rotas()
        .route("/", get(raiz))
        .fallback(nao_encontrado)
        .with_state(Estado::novo(prazo, None))
}

/// Rotas comuns à janela desktop e ao modo web.
pub(super) fn rotas() -> Router<Estado> {
    Router::new()
        .route("/p", get(ponte).options(preflight))
        .route("/log", get(registro_http::registrar))
        .method_not_allowed_fallback(metodo_nao_permitido)
}

async fn raiz(cabecalhos: HeaderMap) -> Response {
    match conferir_cliente(&cabecalhos, None) {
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
pub(super) fn texto(status: StatusCode, msg: &'static str) -> Response {
    texto_com(status, msg, Vec::new())
}

/// Resposta em texto puro com os cabeçalhos de CORS da origem já aceita (SF-5).
pub(super) fn texto_com(status: StatusCode, msg: &'static str, cors: Cors) -> Response {
    let mut r = Response::new(Body::from(msg));
    *r.status_mut() = status;
    let h = r.headers_mut();
    h.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/plain; charset=utf-8"),
    );
    aplicar_cors(h, cors);
    r
}

/// `OPTIONS /p`: o preflight que o WebView manda quando o pedido leva `Range` (S2/S4).
async fn preflight(State(estado): State<Estado>, cabecalhos: HeaderMap) -> Response {
    let Some(cli) = conferir_cliente(&cabecalhos, estado.publico.as_deref()) else {
        return texto(StatusCode::FORBIDDEN, "pedido recusado");
    };
    let privado = cabecalhos
        .get("access-control-request-private-network")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.eq_ignore_ascii_case("true"));
    texto_com(
        StatusCode::NO_CONTENT,
        "",
        cors::preflight(cli.cors, privado),
    )
}

async fn ponte(
    State(estado): State<Estado>,
    metodo: Method,
    Query(q): Query<HashMap<String, String>>,
    cabecalhos: HeaderMap,
) -> Response {
    let Some(cli) = conferir_cliente(&cabecalhos, estado.publico.as_deref()) else {
        return texto(StatusCode::FORBIDDEN, "pedido recusado");
    };
    let Some(vaga) = pegar_vaga(&estado) else {
        return texto_com(StatusCode::SERVICE_UNAVAILABLE, "", cli.cors);
    };
    let verbo = if metodo == Method::HEAD {
        "HEAD"
    } else {
        "GET"
    };
    let busca = busca_de(&q);
    let dica = hls::dica_playlist(&busca.url, q.get("hls").map(String::as_str) == Some("1"));
    // playlists são sempre pedidas inteiras para poderem ser reescritas
    let range = if dica { None } else { range_de(&cabecalhos) };
    despachar(busca, verbo, range, dica, cli, vaga).await
}

/// Confere `Origin` e `Host`: loopback + origens do app, ou só o endereço do modo web.
pub(super) fn conferir_cliente(
    cabecalhos: &HeaderMap,
    publico: Option<&Publico>,
) -> Option<Cliente> {
    if let Some(p) = publico {
        return p.conferir(cabecalhos);
    }
    let origem = cabecalhos.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    let Some(cors) = cors::permitir(origem) else {
        log_json(
            "warn",
            "recusado",
            origem.unwrap_or(""),
            Some(403),
            "origem",
        );
        return None;
    };
    let host = host_unico(cabecalhos);
    if !host_local(host) {
        log_json("warn", "recusado", host, Some(403), "host");
        return None;
    }
    Some(Cliente {
        cors,
        base: format!("http://{}", host.trim()),
    })
}

/// O `Host` do pedido; vazio quando falta ou vem repetido.
pub(super) fn host_unico(cabecalhos: &HeaderMap) -> &str {
    let mut hosts = cabecalhos.get_all(header::HOST).iter();
    let host = hosts.next().and_then(|v| v.to_str().ok()).unwrap_or("");
    if hosts.next().is_some() {
        return "";
    }
    host
}

/// Pega uma das 24 vagas; sem vaga, loga e devolve `None` (o chamador responde 503).
fn pegar_vaga(estado: &Estado) -> Option<Vaga> {
    let vaga = Vaga::pegar(&estado.vagas, estado.prazo);
    if vaga.is_none() {
        log_json("warn", "limite", "", Some(503), "conexoes");
    }
    vaga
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
    cabecalhos
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string)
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
    let extras = Extras {
        ua: busca.ua.clone(),
        referencia: busca.referencia.clone(),
    };
    match fetch::buscar(busca, verbo, range).await {
        Ok(r) => {
            anotar_erro_do_upstream(r.status, &url_log);
            entrega::entregar(r, verbo == "HEAD", dica, &extras, cli, vaga).await
        }
        Err(falha) => resposta_de_falha(falha, &url_log, cli.cors),
    }
}

/// O upstream respondeu, mas com erro (canal removido, bloqueado): a resposta segue como veio.
fn anotar_erro_do_upstream(status: u16, url_log: &str) {
    if status >= 400 {
        log_json(
            "warn",
            "upstream",
            url_log,
            Some(status),
            "resposta de erro",
        );
    }
}

/// Texto de erro do contrato (`403` recusado, `502` falha de rede), sem detalhe de rede.
fn resposta_de_falha(falha: Falha, url_log: &str, cors: Cors) -> Response {
    let (status, msg, evento) = match falha {
        Falha::Recusado => (
            StatusCode::FORBIDDEN,
            "a ponte só busca endereços da internet",
            "recusado",
        ),
        Falha::Rede => (
            StatusCode::BAD_GATEWAY,
            "a ponte não conseguiu buscar este endereço",
            "falha_busca",
        ),
    };
    log_json("warn", evento, url_log, Some(status.as_u16()), evento);
    texto_com(status, msg, cors)
}
