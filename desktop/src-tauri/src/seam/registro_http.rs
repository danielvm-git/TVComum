//! `GET /log`: o front-end anota o que aconteceu no player (abriu, tocou, falhou).

use std::collections::HashMap;

use axum::extract::{Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;

use crate::seam::log_json;
use crate::seam::servidor::{conferir_cliente, texto, texto_com, Estado};

const MAXIMO_DO_CAMPO: usize = 200;

/// Só o app escreve no log: sem `Origin` (outro programa ou uma `<img>`) o pedido é recusado.
pub(super) async fn registrar(
    State(estado): State<Estado>,
    Query(q): Query<HashMap<String, String>>,
    cabecalhos: HeaderMap,
) -> Response {
    let Some(cli) =
        conferir_cliente(&cabecalhos, estado.publico.as_deref()).filter(|c| !c.cors.is_empty())
    else {
        return texto(StatusCode::FORBIDDEN, "pedido recusado");
    };
    let nivel = match campo(&q, "nivel").as_str() {
        "info" => "info",
        "error" => "error",
        _ => "warn",
    };
    let status = q.get("status").and_then(|s| s.parse().ok());
    log_json(
        nivel,
        &campo(&q, "evento"),
        &campo(&q, "url"),
        status,
        &campo(&q, "motivo"),
    );
    texto_com(StatusCode::NO_CONTENT, "", cli.cors)
}

/// Campo da query, cortado para uma linha não crescer sem limite.
fn campo(q: &HashMap<String, String>, nome: &str) -> String {
    let valor = q.get(nome).map(String::as_str).unwrap_or("");
    valor.chars().take(MAXIMO_DO_CAMPO).collect()
}
