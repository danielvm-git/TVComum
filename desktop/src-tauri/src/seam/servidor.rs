//! Servidor HTTP loopback da ponte: rotas `/p` e `/`, erros em texto puro.

use std::collections::HashMap;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderMap, HeaderName, HeaderValue, Method, StatusCode};
use axum::response::Response;
use axum::routing::get;
use axum::Router;
use futures_util::StreamExt;
use tokio::sync::Semaphore;

use crate::seam::fetch::{self, Busca, Falha};
use crate::seam::{cors, host_local, log_json, MAX_CONEXOES};

#[derive(Clone)]
struct Estado {
    vagas: Arc<Semaphore>,
}

/// Roteador da ponte pronto para `axum::serve`.
pub fn aplicacao() -> Router {
    Router::new()
        .route("/", get(raiz))
        .route("/p", get(ponte))
        .fallback(nao_encontrado)
        .with_state(Estado { vagas: Arc::new(Semaphore::new(MAX_CONEXOES)) })
}

async fn raiz() -> Response {
    texto(StatusCode::OK, "Ponte do desktop no ar.")
}

async fn nao_encontrado() -> Response {
    texto(StatusCode::NOT_FOUND, "caminho não permitido")
}

fn texto(status: StatusCode, msg: &'static str) -> Response {
    let mut r = Response::new(Body::from(msg));
    *r.status_mut() = status;
    r.headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static("text/plain; charset=utf-8"));
    r
}

async fn ponte(
    State(estado): State<Estado>,
    metodo: Method,
    Query(q): Query<HashMap<String, String>>,
    cabecalhos: HeaderMap,
) -> Response {
    let origem = cabecalhos.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    let cab_cors = match cors::permitir(origem) {
        Some(c) => c,
        None => return texto(StatusCode::FORBIDDEN, "pedido recusado"),
    };
    if let Some(host) = cabecalhos.get(header::HOST).and_then(|v| v.to_str().ok()) {
        if !host_local(host) {
            return texto(StatusCode::FORBIDDEN, "pedido recusado");
        }
    }
    let vaga = match estado.vagas.clone().try_acquire_owned() {
        Ok(v) => v,
        Err(_) => {
            log_json("warn", "limite", "", Some(503), "conexoes");
            return texto(StatusCode::SERVICE_UNAVAILABLE, "");
        }
    };

    let busca = Busca {
        url: q.get("u").cloned().unwrap_or_default(),
        ua: q.get("ua").cloned(),
        referencia: q.get("ref").cloned(),
    };
    let verbo = if metodo == Method::HEAD { "HEAD" } else { "GET" };
    let range = cabecalhos.get(header::RANGE).and_then(|v| v.to_str().ok()).map(str::to_string);
    let url_log = busca.url.clone();

    match fetch::buscar(busca, verbo, range).await {
        Err(Falha::Recusado) => {
            log_json("warn", "recusado", &url_log, Some(403), "endereco ou esquema");
            texto(StatusCode::FORBIDDEN, "a ponte só busca endereços da internet")
        }
        Err(Falha::Rede) => {
            log_json("warn", "falha_busca", &url_log, Some(502), "rede");
            texto(StatusCode::BAD_GATEWAY, "a ponte não conseguiu buscar este endereço")
        }
        Ok(r) => montar(r, verbo == "HEAD", cab_cors, vaga),
    }
}

fn montar(
    r: fetch::Resposta,
    eh_head: bool,
    cab_cors: Vec<(&'static str, String)>,
    vaga: tokio::sync::OwnedSemaphorePermit,
) -> Response {
    let corpo = if eh_head {
        Body::empty()
    } else {
        // a vaga fica presa enquanto o corpo é copiado
        Body::from_stream(r.corpo.bytes_stream().map(move |pedaco| {
            let _ = &vaga;
            pedaco.map_err(std::io::Error::other)
        }))
    };
    let mut resposta = Response::new(corpo);
    *resposta.status_mut() = StatusCode::from_u16(r.status).unwrap_or(StatusCode::BAD_GATEWAY);
    {
        let h = resposta.headers_mut();
        for (nome, valor) in &r.cabecalhos {
            if let (Ok(n), Ok(v)) = (
                HeaderName::from_bytes(nome.as_bytes()),
                HeaderValue::from_str(valor),
            ) {
                h.insert(n, v);
            }
        }
        for (nome, valor) in cab_cors {
            if let Ok(v) = HeaderValue::from_str(&valor) {
                h.insert(HeaderName::from_static(nome), v);
            }
        }
        if r.sem_tamanho {
            h.insert(header::CONNECTION, HeaderValue::from_static("close"));
        }
    }
    resposta
}
