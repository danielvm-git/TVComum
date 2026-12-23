//! Entrega da resposta da ponte: reescrita HLS quando for playlist, repasse do corpo em fluxo
//! (a vaga pertence à tarefa de envio, `fluxo.rs`) e montagem dos cabeçalhos.

use axum::body::Body;
use axum::http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode};
use axum::response::Response;

use crate::seam::fetch;
use std::time::Duration;

use crate::seam::fluxo::{self, Vaga};
use crate::seam::hls::{self, Extras};
use crate::seam::{log_json, servidor::Cliente};

use super::servidor::{texto_com, Cors};

pub(super) async fn entregar(
    r: fetch::Resposta,
    eh_head: bool,
    dica: bool,
    extras: &Extras,
    cli: Cliente,
    vaga: Vaga,
) -> Response {
    let talvez = r.status == 200 && !eh_head && (dica || hls::tipo_mpegurl(&r.cabecalhos));
    if !talvez {
        return montar(
            r.status,
            &r.cabecalhos,
            r.sem_tamanho,
            fluxo::corpo_de(Vec::new(), r.corpo, eh_head, vaga),
            cli.cors,
        );
    }
    entregar_ou_reescrever(r, extras, cli, vaga).await
}

async fn entregar_ou_reescrever(
    r: fetch::Resposta,
    extras: &Extras,
    cli: Cliente,
    vaga: Vaga,
) -> Response {
    let fetch::Resposta {
        status,
        cabecalhos,
        corpo,
        sem_tamanho,
        url_final,
    } = r;
    let (mut fluxo, mut buf) = (corpo.bytes_stream(), Vec::new());
    let terminou = sniff(&mut fluxo, &mut buf, vaga.prazo).await;
    if terminou == Some(true) && hls::eh_playlist(&buf) && buf.len() <= hls::MAX_PLAYLIST {
        let texto = String::from_utf8_lossy(&buf);
        let reescrita = hls::reescrever(&texto, &url_final, &cli.base, extras);
        return resposta_hls(reescrita, cli.cors);
    }
    // playlist reconhecida que não terminou (prazo estourado): não dá para reescrever nem
    // entregar crua (o hls.js buscaria os pedaços fora da ponte) — vira 502
    if terminou.is_none() && hls::eh_playlist(&buf) {
        log_json(
            "warn",
            "falha_busca",
            url_final.as_str(),
            Some(502),
            "playlist sem fim",
        );
        return texto_com(
            StatusCode::BAD_GATEWAY,
            "a ponte não conseguiu buscar este endereço",
            cli.cors,
        );
    }
    repassar(status, &cabecalhos, sem_tamanho, buf, fluxo, vaga, cli.cors)
}

/// Lê o começo do corpo com prazo (o *sniff* também não pode segurar a vaga — T-08):
/// devolve `Some(terminou)` ou `None` quando o prazo do cliente estourou.
async fn sniff<S, E>(fluxo: &mut S, buf: &mut Vec<u8>, prazo: Duration) -> Option<bool>
where
    S: futures_util::Stream<Item = Result<axum::body::Bytes, E>> + Unpin,
{
    let mut terminou = hls::ler_ate_com_prazo(fluxo, buf, hls::SNIFF, prazo).await?;
    if hls::eh_playlist(buf) && !terminou {
        terminou = hls::ler_ate_com_prazo(fluxo, buf, hls::MAX_PLAYLIST + 1, prazo).await?;
    }
    Some(terminou)
}

/// Repassa o que já foi lido seguido do resto do upstream, segurando a vaga na tarefa de envio.
fn repassar<S>(
    status: u16,
    cabecalhos: &[(String, String)],
    sem_tamanho: bool,
    buf: Vec<u8>,
    fluxo: S,
    vaga: Vaga,
    cors: Cors,
) -> Response
where
    S: futures_util::Stream<Item = Result<axum::body::Bytes, reqwest::Error>> + Send + 'static,
{
    let corpo = Body::from_stream(fluxo::combinar_fluxo(buf, fluxo, vaga));
    montar(status, cabecalhos, sem_tamanho, corpo, cors)
}

fn resposta_hls(corpo: String, cab_cors: Cors) -> Response {
    let bytes = corpo.into_bytes();
    let tam = bytes.len().to_string();
    let mut r = Response::new(Body::from(bytes));
    *r.status_mut() = StatusCode::OK;
    let h = r.headers_mut();
    h.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/vnd.apple.mpegurl"),
    );
    if let Ok(v) = HeaderValue::from_str(&tam) {
        h.insert(header::CONTENT_LENGTH, v);
    }
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    aplicar_cors(h, cab_cors);
    r
}

fn montar(
    status_u16: u16,
    cabecalhos: &[(String, String)],
    sem_tamanho: bool,
    corpo: Body,
    cab_cors: Cors,
) -> Response {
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
pub(super) fn aplicar_cors(h: &mut HeaderMap, cab_cors: Cors) {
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
