//! Servidor HTTP loopback da ponte: rotas `/p`, `/`, OPTIONS e erros em texto puro.

use std::collections::HashMap;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderMap, HeaderName, HeaderValue, Method, StatusCode};
use axum::response::Response;
use axum::routing::get;
use axum::Router;
use futures_util::StreamExt;
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::seam::fetch::{self, Busca, Falha};
use crate::seam::{cors, host_local, log_json, MAX_CONEXOES};

/// Cabeçalhos de CORS já validados pela allowlist do app.
type Cors = Vec<(&'static str, String)>;

#[derive(Clone)]
struct Estado {
    vagas: Arc<Semaphore>,
}

/// Roteador da ponte pronto para `axum::serve`.
pub fn aplicacao() -> Router {
    Router::new()
        .route("/", get(raiz))
        .route("/p", get(ponte).options(preflight))
        .method_not_allowed_fallback(metodo_nao_permitido)
        .fallback(nao_encontrado)
        .with_state(Estado { vagas: Arc::new(Semaphore::new(MAX_CONEXOES)) })
}

async fn raiz(cabecalhos: HeaderMap) -> Response {
    match cabecalhos_de_cors(&cabecalhos) {
        Some(cors) => texto_com(StatusCode::OK, "Ponte do desktop no ar.", cors),
        None => texto(StatusCode::FORBIDDEN, "pedido recusado"),
    }
}

async fn nao_encontrado() -> Response {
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
    let Some(cors) = cabecalhos_de_cors(&cabecalhos) else {
        return texto(StatusCode::FORBIDDEN, "pedido recusado");
    };
    let privado = cabecalhos
        .get("access-control-request-private-network")
        .and_then(|v| v.to_str().ok())
        .map(|v| v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    let mut extras = cors;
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
    let Some(cab_cors) = cabecalhos_de_cors(&cabecalhos) else {
        return texto(StatusCode::FORBIDDEN, "pedido recusado");
    };
    let Some(vaga) = pegar_vaga(&estado) else {
        return texto_com(StatusCode::SERVICE_UNAVAILABLE, "", cab_cors);
    };
    let verbo = if metodo == Method::HEAD { "HEAD" } else { "GET" };
    despachar(busca_de(&q), verbo, range_de(&cabecalhos), cab_cors, vaga).await
}

/// Confere `Origin` (allowlist do app) e `Host` (só loopback, obrigatório e único).
fn cabecalhos_de_cors(cabecalhos: &HeaderMap) -> Option<Cors> {
    let origem = cabecalhos.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    let cors = cors::permitir(origem)?;
    let mut hosts = cabecalhos.get_all(header::HOST).iter();
    let host = hosts.next()?.to_str().ok()?;
    if hosts.next().is_some() || !host_local(host) {
        return None;
    }
    Some(cors)
}

/// Pega uma das 24 vagas; sem vaga, loga e devolve `None` (o chamador responde 503).
fn pegar_vaga(estado: &Estado) -> Option<OwnedSemaphorePermit> {
    match estado.vagas.clone().try_acquire_owned() {
        Ok(v) => Some(v),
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

/// Faz a busca e traduz a falha para o texto de erro do contrato (com CORS da origem aceita).
async fn despachar(
    busca: Busca,
    verbo: &str,
    range: Option<String>,
    cab_cors: Cors,
    vaga: OwnedSemaphorePermit,
) -> Response {
    let url_log = busca.url.clone();
    match fetch::buscar(busca, verbo, range).await {
        Err(Falha::Recusado) => {
            log_json("warn", "recusado", &url_log, Some(403), "endereco ou esquema");
            texto_com(StatusCode::FORBIDDEN, "a ponte só busca endereços da internet", cab_cors)
        }
        Err(Falha::Rede) => {
            log_json("warn", "falha_busca", &url_log, Some(502), "rede");
            texto_com(StatusCode::BAD_GATEWAY, "a ponte não conseguiu buscar este endereço", cab_cors)
        }
        Ok(r) => montar(r, verbo == "HEAD", cab_cors, vaga),
    }
}

/// Corpo da resposta: vazio no HEAD, senão o fluxo do upstream segurando a vaga.
fn corpo_de(r: fetch::Resposta, eh_head: bool, vaga: OwnedSemaphorePermit) -> Body {
    if eh_head {
        return Body::empty();
    }
    Body::from_stream(r.corpo.bytes_stream().map(move |pedaco| {
        let _ = &vaga;
        pedaco.map_err(std::io::Error::other)
    }))
}

fn montar(r: fetch::Resposta, eh_head: bool, cab_cors: Cors, vaga: OwnedSemaphorePermit) -> Response {
    let status = StatusCode::from_u16(r.status).unwrap_or(StatusCode::BAD_GATEWAY);
    let sem_tamanho = r.sem_tamanho;
    let cabecalhos = r.cabecalhos.clone();
    let mut resposta = Response::new(corpo_de(r, eh_head, vaga));
    *resposta.status_mut() = status;
    let h = resposta.headers_mut();
    aplicar_cabecalhos(h, &cabecalhos);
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
