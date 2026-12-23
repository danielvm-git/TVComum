//! story: e01s02
//! Harness dos testes de integração do seam: stub "internet" em loopback (127.0.0.2 quando
//! dá, senão 127.0.0.1 liberado por TVCOMUM_PONTE_TEST_PUBLIC) e cliente HTTP cru.
#![allow(dead_code)]

use std::io::{Read, Write};

pub mod stub;
use std::net::IpAddr;
use std::sync::atomic::AtomicUsize;
use std::sync::{Arc, OnceLock};
use std::time::Duration;
#[allow(unused_imports)]
pub use stub::{subir_stub, subir_stub_lan, SEGREDO};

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
        Ctx {
            base: ponte.base,
            stub,
            publico,
            lan,
            lan_porta,
            lan_pedidos,
        }
    })
}

fn pode_escutar(ip: &str) -> bool {
    std::net::TcpListener::bind((ip, 0)).is_ok()
}

/// URL do stub de rede local, com colchetes quando é IPv6.
pub fn url_lan(ctx: &Ctx, caminho: &str) -> String {
    let host = if ctx.lan.is_ipv6() {
        format!("[{}]", ctx.lan)
    } else {
        ctx.lan.to_string()
    };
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
    Resposta {
        status,
        cabecalhos: cab.to_lowercase(),
        corpo: corpo.to_string(),
    }
}

pub fn up(ctx: &Ctx, caminho: &str) -> String {
    format!("http://{}:{}{}", ctx.publico, ctx.stub, caminho)
}

/// Codifica a URL inteira para caber no parâmetro `u` de `/p`.
pub fn enc(url: &str) -> String {
    url.replace('%', "%25")
        .replace(':', "%3A")
        .replace('/', "%2F")
        .replace('?', "%3F")
        .replace('&', "%26")
        .replace('=', "%3D")
}

pub fn p(ctx: &Ctx, url: &str) -> Resposta {
    pedir("GET", &ctx.base, &format!("/p?u={}", enc(url)), &[])
}
