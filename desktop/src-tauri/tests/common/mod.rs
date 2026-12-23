//! story: e01s02
//! Harness dos testes de integração do seam: stub "internet" em loopback (127.0.0.2 quando
//! dá, senão 127.0.0.1 liberado por TVCOMUM_PONTE_TEST_PUBLIC) e cliente HTTP cru.
#![allow(dead_code)]

use std::io::{Read, Write};
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::Response;
use axum::routing::get;
use axum::Router;
use futures_util::StreamExt;

pub struct Ctx {
    pub base: String,
    pub stub: u16,
    pub publico: IpAddr,
    /// Endereço e porta do stub de "rede local" (127.0.0.3, ou ::1 quando 127.0.0.3 não existe).
    pub lan: IpAddr,
    pub lan_porta: u16,
    /// Quantos pedidos o stub de rede local recebeu (o esperado é sempre 0).
    pub lan_pedidos: Arc<AtomicUsize>,
}

/// Segredo que só existe no stub de rede local: se aparecer numa resposta, a ponte vazou.
pub const SEGREDO: &str = "SEGREDO-DO-ROTEADOR";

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
        let (lan, lan_porta, lan_pedidos) = subir_stub_lan();
        let ponte = tvcomum_desktop_lib::seam::iniciar().expect("subir a ponte");
        Ctx { base: ponte.base, stub, publico, lan, lan_porta, lan_pedidos }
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

/// Fluxo que nunca termina, como um canal ao vivo.
async fn sem_fim() -> Response {
    let fluxo = futures_util::stream::repeat_with(|| Ok::<_, std::io::Error>("x".repeat(64 * 1024)));
    Response::new(Body::from_stream(fluxo))
}

/// Playlist HLS que goteja: manda o começo e depois para de mandar (segura o *sniff*).
async fn goteja() -> Response {
    let inicio = futures_util::stream::iter(vec![Ok::<_, std::io::Error>(
        "#EXTM3U\n#EXT-X-TARGETDURATION:6\n".to_string(),
    )]);
    let resto = futures_util::stream::pending::<Result<String, std::io::Error>>();
    let mut r = Response::new(Body::from_stream(inicio.chain(resto)));
    *r.status_mut() = StatusCode::OK;
    r.headers_mut()
        .insert("content-type", "application/vnd.apple.mpegurl".parse().unwrap());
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

async fn live_master(h: HeaderMap) -> Response {
    let tem_range = h.contains_key("range");
    let cab = if tem_range { "#EXT-X-TEST-RANGE:1\n" } else { "" };
    let corpo = format!(
        "#EXTM3U\n{cab}#EXT-X-MEDIA:TYPE=AUDIO,URI=\"audio/pt.m3u8\"\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nhttps://cdn.example/hi.m3u8\n"
    );
    resposta(StatusCode::OK, corpo, "application/vnd.apple.mpegurl")
}

async fn live_media() -> Response {
    let corpo = "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"\n#EXTINF:6,\nseg1.ts\n";
    resposta(StatusCode::OK, corpo.into(), "application/vnd.apple.mpegurl")
}

async fn lista_m3u() -> Response {
    let corpo = "#EXTM3U\n#EXTINF:-1 tvg-id=\"C1.br\",Canal 1\nhttps://cdn.example/c1/index.m3u8\n";
    resposta(StatusCode::OK, corpo.into(), "audio/x-mpegurl")
}

async fn hls_binario() -> Response {
    resposta(StatusCode::OK, "G".repeat(80 * 1024), "video/mp2t")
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
                .route("/sem_fim", get(sem_fim))
                .route("/goteja.m3u8", get(goteja))
                .route("/media.ts", get(media))
                .route("/master.m3u8", get(playlist))
                .route("/live/master.m3u8", get(live_master))
                .route("/live/low/index.m3u8", get(live_media))
                .route("/list.m3u", get(lista_m3u))
                .route("/hls/stream.ts", get(hls_binario))
                .with_state(Eco);
            let l = tokio::net::TcpListener::from_std(ouvinte).unwrap();
            let _ = axum::serve(l, app).await;
        });
    });
    porta
}

pub async fn lan(contador: axum::extract::State<Arc<AtomicUsize>>) -> Response {
    contador.0.fetch_add(1, Ordering::SeqCst);
    resposta(StatusCode::OK, SEGREDO.to_string(), "text/plain")
}

/// Sobe o stub de "rede local" no primeiro endereço privado que aceitar bind: 127.0.0.3
/// (Linux) ou ::1 (macOS, onde 127.x além de 127.0.0.1 não existe sem alias).
fn subir_stub_lan() -> (IpAddr, u16, Arc<AtomicUsize>) {
    let contador = Arc::new(AtomicUsize::new(0));
    let candidatos: [IpAddr; 2] = [IpAddr::from([127, 0, 0, 3]), IpAddr::from([0, 0, 0, 0, 0, 0, 0, 1])];
    for ip in candidatos {
        let Ok(ouvinte) = std::net::TcpListener::bind(SocketAddr::new(ip, 0)) else {
            continue;
        };
        ouvinte.set_nonblocking(true).expect("nonblocking");
        let porta = ouvinte.local_addr().unwrap().port();
        let estado = contador.clone();
        std::thread::spawn(move || {
            let rt = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
            rt.block_on(async move {
                let app = Router::new().route("/segredo", get(lan)).with_state(estado);
                let l = tokio::net::TcpListener::from_std(ouvinte).unwrap();
                let _ = axum::serve(l, app).await;
            });
        });
        return (ip, porta, contador);
    }
    panic!("nenhum endereço de rede local disponível para o stub");
}

/// URL do stub de rede local, com colchetes quando é IPv6.
pub fn url_lan(ctx: &Ctx, caminho: &str) -> String {
    let host = if ctx.lan.is_ipv6() { format!("[{}]", ctx.lan) } else { ctx.lan.to_string() };
    format!("http://{host}:{}{caminho}", ctx.lan_porta)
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

