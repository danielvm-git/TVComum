//! story: e01s02
//! Harness dos testes de integração do seam: stub "internet" em loopback (127.0.0.2 quando
//! dá, senão 127.0.0.1 liberado por TVCOMUM_PONTE_TEST_PUBLIC) e cliente HTTP cru.
#![allow(dead_code)]

use std::io::{Read, Write};
use std::net::{IpAddr, SocketAddr};
use std::sync::OnceLock;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;
use axum::routing::get;
use axum::Router;

pub struct Ctx {
    pub base: String,
    pub stub: u16,
    pub publico: IpAddr,
}

pub fn ctx() -> &'static Ctx {
    static CTX: OnceLock<Ctx> = OnceLock::new();
    CTX.get_or_init(|| {
        let publico = if pode_escutar("127.0.0.2") {
            IpAddr::from([127, 0, 0, 2])
        } else {
            IpAddr::from([127, 0, 0, 1])
        };
        std::env::set_var("TVCOMUM_PONTE_TEST_PUBLIC", publico.to_string());
        std::env::remove_var("TVCOMUM_PONTE_TEST_MAP");
        let stub = subir_stub(publico);
        let ponte = tvcomum_desktop_lib::seam::iniciar().expect("subir a ponte");
        Ctx { base: ponte.base, stub, publico }
    })
}

fn pode_escutar(ip: &str) -> bool {
    std::net::TcpListener::bind((ip, 0)).is_ok()
}

#[derive(Clone)]
struct Eco;

async fn ok(State(eco): State<Eco>, metodo: Method, Query(q): Query<std::collections::HashMap<String, String>>, h: HeaderMap) -> Response {
    let _ = eco;
    let ua = h.get("user-agent").and_then(|v| v.to_str().ok()).unwrap_or("");
    let rf = h.get("referer").and_then(|v| v.to_str().ok()).unwrap_or("");
    let rg = h.get("range").and_then(|v| v.to_str().ok()).unwrap_or("");
    let corpo = format!("metodo={metodo}\nua={ua}\nref={rf}\nrange={rg}\nto={}\n", q.get("x").map(String::as_str).unwrap_or(""));
    resposta(StatusCode::OK, corpo, "text/plain")
}

fn resposta(status: StatusCode, corpo: String, tipo: &'static str) -> Response {
    let mut r = Response::new(Body::from(corpo));
    *r.status_mut() = status;
    r.headers_mut().insert("content-type", tipo.parse().unwrap());
    r
}

async fn desviar(Query(q): Query<std::collections::HashMap<String, String>>) -> Response {
    let destino = q.get("to").cloned().unwrap_or_default();
    let mut r = Response::new(Body::empty());
    *r.status_mut() = StatusCode::FOUND;
    r.headers_mut().insert("location", destino.parse().unwrap());
    r
}

async fn ver() -> Response {
    let mut r = Response::new(Body::empty());
    *r.status_mut() = StatusCode::SEE_OTHER;
    r.headers_mut().insert("location", "/ok".parse().unwrap());
    r
}

async fn sem_tamanho() -> Response {
    let fluxo = futures_util::stream::iter(vec![Ok::<_, std::io::Error>("a".repeat(1024)), Ok("b".repeat(1024))]);
    let mut r = Response::new(Body::from_stream(fluxo));
    *r.status_mut() = StatusCode::OK;
    r
}

async fn lento() -> Response {
    tokio::time::sleep(Duration::from_millis(900)).await;
    resposta(StatusCode::OK, "devagar".into(), "text/plain")
}

async fn media(h: HeaderMap) -> Response {
    match h.get("range").and_then(|v| v.to_str().ok()) {
        Some("bytes=0-9") => {
            let mut r = resposta(StatusCode::PARTIAL_CONTENT, "0123456789".into(), "video/mp2t");
            r.headers_mut().insert("content-range", "bytes 0-9/100".parse().unwrap());
            r
        }
        _ => resposta(StatusCode::OK, "0123456789".into(), "video/mp2t"),
    }
}

async fn playlist() -> Response {
    resposta(StatusCode::OK, "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nlow.m3u8\n".into(), "application/vnd.apple.mpegurl")
}

fn subir_stub(ip: IpAddr) -> u16 {
    let ouvinte = std::net::TcpListener::bind(SocketAddr::new(ip, 0)).expect("stub");
    ouvinte.set_nonblocking(true).expect("nonblocking");
    let porta = ouvinte.local_addr().unwrap().port();
    std::thread::spawn(move || {
        let rt = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
        rt.block_on(async move {
            let app = Router::new()
                .route("/ok", get(ok))
                .route("/go", get(desviar))
                .route("/ver", get(ver))
                .route("/loop", get(|q: Query<std::collections::HashMap<String, String>>| async move {
                    let _ = q;
                    let mut r = Response::new(Body::empty());
                    *r.status_mut() = StatusCode::FOUND;
                    r.headers_mut().insert("location", "/loop".parse().unwrap());
                    r
                }))
                .route("/sem_tamanho", get(sem_tamanho))
                .route("/lento", get(lento))
                .route("/media.ts", get(media))
                .route("/master.m3u8", get(playlist))
                .with_state(Eco);
            let l = tokio::net::TcpListener::from_std(ouvinte).unwrap();
            let _ = axum::serve(l, app).await;
        });
    });
    porta
}

pub struct Resposta {
    pub status: u16,
    pub cabecalhos: String,
    pub corpo: String,
}

impl Resposta {
    pub fn cabecalho(&self, nome: &str) -> Option<String> {
        self.cabecalhos
            .lines()
            .find_map(|l| l.strip_prefix(&format!("{nome}:")))
            .map(|v| v.trim().to_string())
    }
}

pub fn pedir(verbo: &str, base: &str, caminho: &str, extras: &[(&str, &str)]) -> Resposta {
    let endereco = base.trim_start_matches("http://").to_string();
    let mut s = std::net::TcpStream::connect(&endereco).unwrap();
    s.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
    let mut req = format!("{verbo} {caminho} HTTP/1.1\r\n");
    if !extras.iter().any(|(k, _)| k.eq_ignore_ascii_case("host")) {
        req.push_str(&format!("Host: {endereco}\r\n"));
    }
    req.push_str("Connection: close\r\n");
    for (k, v) in extras {
        req.push_str(&format!("{k}: {v}\r\n"));
    }
    req.push_str("\r\n");
    s.write_all(req.as_bytes()).unwrap();
    let mut tudo = String::new();
    let _ = s.read_to_string(&mut tudo);
    let (cab, corpo) = tudo.split_once("\r\n\r\n").unwrap_or((&tudo, ""));
    let status = cab
        .lines()
        .next()
        .and_then(|l| l.split(' ').nth(1))
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    Resposta { status, cabecalhos: cab.to_lowercase(), corpo: corpo.to_string() }
}

pub fn up(ctx: &Ctx, caminho: &str) -> String {
    format!("http://{}:{}{}", ctx.publico, ctx.stub, caminho)
}

/// Codifica a URL inteira para caber no parâmetro `u` de `/p`.
pub fn enc(url: &str) -> String {
    url.replace('%', "%25").replace(':', "%3A").replace('/', "%2F").replace('?', "%3F").replace('&', "%26").replace('=', "%3D")
}

pub fn p(ctx: &Ctx, url: &str) -> Resposta {
    pedir("GET", &ctx.base, &format!("/p?u={}", enc(url)), &[])
}

