//! story: e01s02
//! Testes de integração do seam (`/p` e `/`).
//! Sobe um stub "internet" em loopback (127.0.0.2 quando dá, senão 127.0.0.1 liberado por
//! TVCOMUM_PONTE_TEST_PUBLIC) e fala HTTP de verdade com a ponte.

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

struct Ctx {
    base: String,
    stub: u16,
    publico: IpAddr,
}

fn ctx() -> &'static Ctx {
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

struct Resposta {
    status: u16,
    cabecalhos: String,
    corpo: String,
}

impl Resposta {
    fn cabecalho(&self, nome: &str) -> Option<String> {
        self.cabecalhos
            .lines()
            .find_map(|l| l.strip_prefix(&format!("{nome}:")))
            .map(|v| v.trim().to_string())
    }
}

fn pedir(verbo: &str, base: &str, caminho: &str, extras: &[(&str, &str)]) -> Resposta {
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

fn up(ctx: &Ctx, caminho: &str) -> String {
    format!("http://{}:{}{}", ctx.publico, ctx.stub, caminho)
}

/// Codifica a URL inteira para caber no parâmetro `u` de `/p`.
fn enc(url: &str) -> String {
    url.replace('%', "%25").replace(':', "%3A").replace('/', "%2F").replace('?', "%3F").replace('&', "%26").replace('=', "%3D")
}

fn p(ctx: &Ctx, url: &str) -> Resposta {
    pedir("GET", &ctx.base, &format!("/p?u={}", enc(url)), &[])
}

// ---------- servidor

#[test]
fn servidor_raiz_e_saude() {
    let ctx = ctx();
    let r = pedir("GET", &ctx.base, "/", &[]);
    assert_eq!(r.status, 200);
    assert_eq!(r.corpo, "Ponte do desktop no ar.");
}

#[test]
fn servidor_rota_desconhecida_404() {
    let ctx = ctx();
    let r = pedir("GET", &ctx.base, "/outro", &[]);
    assert_eq!(r.status, 404);
    assert_eq!(r.corpo, "caminho não permitido");
}

#[test]
fn servidor_head_sem_corpo() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let r = pedir("HEAD", &ctx.base, &format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F")), &[]);
    assert_eq!(r.status, 200);
    assert!(r.corpo.is_empty(), "HEAD não devolve corpo: {:?}", r.corpo);
    assert!(r.cabecalho("content-type").is_some());
}

// ---------- fetch

#[test]
fn fetch_repassa_ua_e_referer() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!(
        "/p?u={}&ua=AgenteX&ref=http%3A%2F%2Fexemplo.test%2F",
        url.replace(':', "%3A").replace('/', "%2F")
    );
    let r = pedir("GET", &ctx.base, &caminho, &[]);
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert!(r.corpo.contains("ua=AgenteX"), "{}", r.corpo);
    assert!(r.corpo.contains("ref=http://exemplo.test/"), "{}", r.corpo);
}

#[test]
fn fetch_ua_padrao_quando_ausente() {
    let ctx = ctx();
    let r = p(ctx, &up(ctx, "/ok"));
    assert_eq!(r.status, 200);
    assert!(r.corpo.contains("Mozilla/5.0 (X11; Linux x86_64)"), "{}", r.corpo);
}

#[test]
fn fetch_cabecalho_com_quebra_recusado() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}&ua=Agente%0d%0aX-Injetado%3A%201", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &caminho, &[]);
    assert_eq!(r.status, 403, "{}", r.corpo);
}

#[test]
fn fetch_erro_502_generico_sem_vazar_rede() {
    let ctx = ctx();
    let fechada = std::net::TcpListener::bind((ctx.publico, 0)).unwrap().local_addr().unwrap().port();
    let url = format!("http://{}:{}/x", ctx.publico, fechada);
    let r = p(ctx, &url);
    assert_eq!(r.status, 502);
    assert_eq!(r.corpo, "a ponte não conseguiu buscar este endereço");
    for vaza in ["refused", "Errno", &ctx.publico.to_string()] {
        assert!(!r.corpo.contains(vaza), "vazou {vaza}");
    }
}

// ---------- IP público e redirecionamento

#[test]
fn publico_lan_recusado() {
    let ctx = ctx();
    for url in ["http://192.168.0.1/", "http://10.0.0.1/x", "http://169.254.169.254/latest", "http://100.64.0.1/"] {
        let r = p(ctx, url);
        assert_eq!(r.status, 403, "{url}");
        assert_eq!(r.corpo, "a ponte só busca endereços da internet");
    }
}

#[test]
fn publico_redirecionamento_lan_recusado() {
    let ctx = ctx();
    let url = format!("{}?to={}", up(ctx, "/go"), enc("http://192.168.0.1/segredo"));
    let r = p(ctx, &url);
    assert_eq!(r.status, 403, "{}", r.corpo);
}

#[test]
fn publico_redirecionamento_publico_funciona() {
    let ctx = ctx();
    let destino = format!("http://{}:{}/ok", ctx.publico, ctx.stub);
    let url = format!("{}?to={}", up(ctx, "/go"), enc(&destino));
    let r = p(ctx, &url);
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert!(r.corpo.contains("metodo=GET"));
}

#[test]
fn publico_teto_de_saltos() {
    let ctx = ctx();
    let r = p(ctx, &up(ctx, "/loop"));
    assert_eq!(r.status, 403, "{}", r.corpo);
}

#[test]
fn publico_esquema_recusado() {
    let ctx = ctx();
    for url in ["ftp://exemplo.test/x", "file:///etc/passwd", "http://"] {
        let r = p(ctx, url);
        assert_eq!(r.status, 403, "{url}: {}", r.corpo);
    }
    let r = pedir("GET", &ctx.base, "/p", &[]);
    assert_eq!(r.status, 403);
}

#[test]
fn publico_303_vira_get_sem_range() {
    let ctx = ctx();
    let url = up(ctx, "/ver");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &caminho, &[("Range", "bytes=0-9")]);
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert!(r.corpo.contains("metodo=GET"), "{}", r.corpo);
    assert!(r.corpo.contains("range=\n"), "Range não deveria passar: {}", r.corpo);
}

// ---------- CORS e Host

#[test]
fn cors_origem_do_app_ecoada() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    for origem in ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"] {
        let r = pedir("GET", &ctx.base, &caminho, &[("Origin", origem)]);
        assert_eq!(r.status, 200, "{origem}");
        assert_eq!(r.cabecalho("access-control-allow-origin").as_deref(), Some(origem));
        assert_eq!(r.cabecalho("vary").as_deref(), Some("origin"));
    }
}

#[test]
fn cors_origem_estranha_recusada() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &caminho, &[("Origin", "https://atacante.example")]);
    assert_eq!(r.status, 403);
    assert_eq!(r.corpo, "pedido recusado");
    assert!(r.cabecalho("access-control-allow-origin").is_none());
}

#[test]
fn cors_host_estranho_recusado() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &caminho, &[("Host", "atacante.example")]);
    assert_eq!(r.status, 403);
    assert_eq!(r.corpo, "pedido recusado");
}

// ---------- repasse de corpo/cabeçalhos

#[test]
fn range_vai_para_midia() {
    let ctx = ctx();
    let url = up(ctx, "/media.ts");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &caminho, &[("Range", "bytes=0-9")]);
    assert_eq!(r.status, 206);
    assert_eq!(r.cabecalho("content-range").as_deref(), Some("bytes 0-9/100"));
    assert_eq!(r.corpo.len(), 10);
}

#[test]
fn servidor_hls_passa_intacto() {
    let ctx = ctx();
    let url = format!("{}&hls=1", up(ctx, "/master.m3u8").replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &format!("/p?u={url}"), &[]);
    assert_eq!(r.status, 200);
    assert!(r.corpo.starts_with("#EXTM3U"), "{}", r.corpo);
    assert!(r.corpo.contains("low.m3u8"), "{}", r.corpo);
}

#[test]
fn servidor_sem_tamanho_fecha_conexao() {
    let ctx = ctx();
    let r = p(ctx, &up(ctx, "/sem_tamanho"));
    assert_eq!(r.status, 200);
    assert_eq!(r.cabecalho("connection").as_deref(), Some("close"));
    // corpo sem Content-Length chega em chunks: 2048 bytes de conteúdo + o enquadramento
    assert!(r.corpo.matches('a').count() >= 1024 && r.corpo.matches('b').count() >= 1024, "{}", r.corpo.len());
}

// ---------- limite de conexões (por último: ocupa todas as vagas)

#[test]
fn limite_conexoes() {
    let ctx = ctx();
    let url = up(ctx, "/lento");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    // ponte só deste teste: as 24 vagas ocupadas não podem afetar os testes paralelos
    let base = tvcomum_desktop_lib::seam::iniciar().expect("ponte do teste de limite").base;
    let mut fios = Vec::new();
    for _ in 0..24 {
        let (b, c) = (base.clone(), caminho.clone());
        fios.push(std::thread::spawn(move || pedir("GET", &b, &c, &[]).status));
    }
    std::thread::sleep(Duration::from_millis(250));
    let extra = pedir("GET", &base, &caminho, &[]);
    assert_eq!(extra.status, 503);
    assert!(extra.corpo.is_empty(), "{:?}", extra.corpo);
    for f in fios {
        assert_eq!(f.join().unwrap(), 200);
    }
    let depois = pedir("GET", &base, &caminho, &[]);
    assert_eq!(depois.status, 200);
}
