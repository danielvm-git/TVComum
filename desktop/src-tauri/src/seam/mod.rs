//! story: e01s02
//! Seam de rede do desktop: a **Ponte** em loopback (ADR-0001).
//!
//! Mesmo contrato de `orsay/ponte.py`:
//! `GET|HEAD /p?u=<url>[&ua=<ua>][&ref=<referer>][&hls=1]`, `GET /` de saúde.
//! Só IPs públicos, IP resolvido e fixado em cada salto, CORS só para as origens do app.

pub mod cors;
pub mod fetch;
pub mod servidor;

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

/// Origens que o WebView do Tauri v2 usa (macOS/Linux e Windows).
pub const ORIGENS_DO_APP: [&str; 3] = [
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
];

pub const MAX_CONEXOES: usize = 24;
pub const MAX_SALTOS: usize = 5;
pub const TIMEOUT_UPSTREAM: u64 = 30;
pub const TIMEOUT_CLIENTE: u64 = 60;
pub const UA_PADRAO: &str = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

/// Cabeçalhos que a ponte repassa do upstream (como `PASS_HEADERS` do `ponte.py`).
pub const CABECALHOS_REPASSADOS: [&str; 10] = [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "last-modified",
    "etag",
    "icy-name",
    "icy-br",
    "icy-genre",
    "icy-metaint",
];

/// Endereço da ponte depois de subir (porta efêmera em 127.0.0.1).
#[derive(Clone, Debug)]
pub struct EnderecoPonte {
    pub porta: u16,
    pub base: String,
}

/// A origem é uma das origens do app?
pub fn origem_do_app(origem: &str) -> bool {
    let o = origem.trim();
    ORIGENS_DO_APP.iter().any(|permitida| permitida.eq_ignore_ascii_case(o))
}

/// `Host` aceito: só o próprio loopback (bloqueia DNS rebinding de navegador, T-05).
pub fn host_local(valor: &str) -> bool {
    let h = valor.trim().to_ascii_lowercase();
    let nome = match h.rsplit_once(':') {
        Some((n, porta)) if !porta.is_empty() && porta.chars().all(|c| c.is_ascii_digit()) => n.to_string(),
        _ => h.clone(),
    };
    matches!(nome.as_str(), "127.0.0.1" | "localhost" | "[::1]")
}

/// IPs tratados como internet pública nos testes (`TVCOMUM_PONTE_TEST_PUBLIC`).
fn testes_publicos() -> Vec<IpAddr> {
    std::env::var("TVCOMUM_PONTE_TEST_PUBLIC")
        .unwrap_or_default()
        .split(',')
        .filter_map(|t| t.trim().parse::<IpAddr>().ok())
        .collect()
}

/// Um IP da internet pública? (mesma regra de `global_ip` do `ponte.py`).
pub fn ip_publico(ip: IpAddr) -> bool {
    let ip = match ip {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map_or(ip, IpAddr::V4),
        v4 => v4,
    };
    if testes_publicos().contains(&ip) {
        return true;
    }
    match ip {
        IpAddr::V4(v4) => ipv4_publico(v4),
        IpAddr::V6(v6) => ipv6_publico(v6),
    }
}

fn ipv4_publico(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    if ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_unspecified()
        || ip.is_documentation()
    {
        return false;
    }
    // 100.64.0.0/10 (CGNAT), 198.18.0.0/15 (benchmark), 240.0.0.0/4 (reservado), 192.0.0.0/24
    let cgnat = a == 100 && (64..128).contains(&b);
    let benchmark = a == 198 && (b == 18 || b == 19);
    let reservado = a >= 240;
    let ietf = a == 192 && b == 0 && c == 0;
    !(cgnat || benchmark || reservado || ietf)
}

fn ipv6_publico(ip: Ipv6Addr) -> bool {
    if ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() {
        return false;
    }
    let seg = ip.segments();
    let unica_local = (seg[0] & 0xfe00) == 0xfc00; // fc00::/7
    let link_local = (seg[0] & 0xffc0) == 0xfe80; // fe80::/10
    let documentacao = seg[0] == 0x2001 && seg[1] == 0x0db8;
    !(unica_local || link_local || documentacao)
}

/// Linha de log em JSON (stderr). Nunca loga a URL inteira nem segredo.
pub fn log_json(nivel: &str, evento: &str, url: &str, status: Option<u16>, motivo: &str) {
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let curta: String = url.chars().take(120).collect();
    eprintln!(
        "{{\"level\":\"{}\",\"timestamp\":{},\"evento\":\"{}\",\"url\":\"{}\",\"status\":{},\"motivo\":\"{}\"}}",
        escapar(nivel),
        ms,
        escapar(evento),
        escapar(&curta),
        status.map(|s| s.to_string()).unwrap_or_else(|| "null".into()),
        escapar(motivo),
    );
}

fn escapar(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"").replace(['\r', '\n'], " ")
}

/// Sobe a ponte em `127.0.0.1:<porta efêmera>` e devolve o endereço.
pub fn iniciar() -> std::io::Result<EnderecoPonte> {
    let ouvinte = std::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0)))?;
    ouvinte.set_nonblocking(true)?;
    let porta = ouvinte.local_addr()?.port();
    std::thread::Builder::new()
        .name("tvcomum-ponte".into())
        .spawn(move || {
            let rt = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
                Ok(rt) => rt,
                Err(e) => {
                    log_json("error", "runtime", "", None, &e.to_string());
                    return;
                }
            };
            rt.block_on(async move {
                match tokio::net::TcpListener::from_std(ouvinte) {
                    Ok(l) => {
                        let _ = axum::serve(l, servidor::aplicacao()).await;
                    }
                    Err(e) => log_json("error", "listener", "", None, &e.to_string()),
                }
            });
        })?;
    Ok(EnderecoPonte { porta, base: format!("http://127.0.0.1:{porta}") })
}
