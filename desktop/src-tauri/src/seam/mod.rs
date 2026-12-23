//! story: e01s02
//! Seam de rede do desktop: a **Ponte** em loopback (ADR-0001).
//!
//! Mesmo contrato de `orsay/ponte.py`:
//! `GET|HEAD /p?u=<url>[&ua=<ua>][&ref=<referer>][&hls=1]`, `GET /` de saúde.
//! Só IPs públicos, IP resolvido e fixado em cada salto, CORS só para as origens do app.

pub mod cors;
mod entrega;
pub mod fetch;
pub mod fluxo;
pub mod hls;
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
/// Tempo sem o cliente ler nada até a ponte desistir e liberar a vaga (T-08).
pub const PRAZO_CLIENTE: std::time::Duration = std::time::Duration::from_secs(60);
/// Prazo para conectar e para cada leitura do upstream.
pub const TIMEOUT_UPSTREAM: u64 = 30;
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
    ORIGENS_DO_APP
        .iter()
        .any(|permitida| permitida.eq_ignore_ascii_case(o))
}

/// `Host` aceito: só o próprio loopback (bloqueia DNS rebinding de navegador, T-05).
pub fn host_local(valor: &str) -> bool {
    let h = valor.trim().to_ascii_lowercase();
    let nome = match h.rsplit_once(':') {
        Some((n, porta)) if !porta.is_empty() && porta.chars().all(|c| c.is_ascii_digit()) => {
            n.to_string()
        }
        _ => h.clone(),
    };
    matches!(nome.as_str(), "127.0.0.1" | "localhost" | "[::1]")
}

/// IPs tratados como internet pública nos testes (`TVCOMUM_PONTE_TEST_PUBLIC`).
/// Gancho só de build de depuração: em release a variável é ignorada (SEC-001).
fn testes_publicos() -> Vec<IpAddr> {
    if !cfg!(debug_assertions) {
        return Vec::new();
    }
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
    if a == 0
        || ip.is_private()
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
    !faixa_v6_reservada(ip.segments())
}

/// Faixas IPv6 que o `ipaddress.is_global` do `ponte.py` recusa.
fn faixa_v6_reservada(s: [u16; 8]) -> bool {
    let unica_local = (s[0] & 0xfe00) == 0xfc00; // fc00::/7
    let link_local = (s[0] & 0xffc0) == 0xfe80; // fe80::/10
    let documentacao = s[0] == 0x2001 && s[1] == 0x0db8; // 2001:db8::/32
    let descarte = s[0] == 0x0100 && s[1] == 0 && s[2] == 0 && s[3] == 0; // 100::/64
    let teredo = s[0] == 0x2001 && s[1] <= 0x01ff; // 2001::/23
    let seis_para_quatro = s[0] == 0x2002; // 2002::/16 (embute IPv4)
    let doc_nova = s[0] == 0x3fff && s[1] <= 0x0fff; // 3fff::/20 (RFC 9637)
    let nat64_local = s[0] == 0x0064 && s[1] == 0xff9b && s[2] == 0x0001; // 64:ff9b:1::/48
    unica_local
        || link_local
        || documentacao
        || descarte
        || teredo
        || seis_para_quatro
        || doc_nova
        || nat64_local
}

/// Linha de log em JSON (uma linha) — `level`, `timestamp`, `message`, `evento`, `url`, `status`, `motivo`.
/// A URL é truncada em 120 caracteres: nunca loga endereço inteiro nem segredo.
pub fn linha_json(
    nivel: &str,
    evento: &str,
    url: &str,
    status: Option<u16>,
    motivo: &str,
) -> String {
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let curta: String = url.chars().take(120).collect();
    format!(
        "{{\"level\":\"{}\",\"timestamp\":{},\"message\":\"{}\",\"evento\":\"{}\",\"url\":\"{}\",\"status\":{},\"motivo\":\"{}\"}}",
        escapar(nivel),
        ms,
        escapar(evento),
        escapar(evento),
        escapar(&curta),
        status.map(|s| s.to_string()).unwrap_or_else(|| "null".into()),
        escapar(motivo),
    )
}

/// Escreve a linha JSON no stderr.
pub fn log_json(nivel: &str, evento: &str, url: &str, status: Option<u16>, motivo: &str) {
    eprintln!("{}", linha_json(nivel, evento, url, status, motivo));
}

fn escapar(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(['\r', '\n'], " ")
}

/// Sobe a ponte em `127.0.0.1:<porta efêmera>` e devolve o endereço.
pub fn iniciar() -> std::io::Result<EnderecoPonte> {
    let ouvinte = std::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0)))?;
    ouvinte.set_nonblocking(true)?;
    let porta = ouvinte.local_addr()?.port();
    std::thread::Builder::new()
        .name("tvcomum-ponte".into())
        .spawn(move || servir(ouvinte))?;
    Ok(EnderecoPonte {
        porta,
        base: format!("http://127.0.0.1:{porta}"),
    })
}

/// Roda o servidor até o processo terminar (thread própria, runtime próprio).
fn servir(ouvinte: std::net::TcpListener) {
    let rt = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(rt) => rt,
        Err(e) => return log_json("error", "runtime", "", None, &e.to_string()),
    };
    rt.block_on(async move {
        match tokio::net::TcpListener::from_std(ouvinte) {
            Ok(l) => {
                let _ = axum::serve(l, servidor::aplicacao()).await;
            }
            Err(e) => log_json("error", "listener", "", None, &e.to_string()),
        }
    });
}

#[cfg(test)]
mod testes {
    use super::*;

    // scenario: SC-e01s02-P1-08
    #[test]
    fn linha_json_tem_os_campos_obrigatorios() {
        let l = linha_json(
            "warn",
            "recusado",
            "http://exemplo.test/1",
            Some(403),
            "endereco",
        );
        for campo in [
            "\"level\":\"warn\"",
            "\"timestamp\":",
            "\"message\":\"recusado\"",
            "\"evento\":\"recusado\"",
            "\"status\":403",
            "\"motivo\":\"endereco\"",
        ] {
            assert!(l.contains(campo), "faltou {campo} em {l}");
        }
        assert!(linha_json("warn", "x", "", None, "").contains("\"status\":null"));
        assert!(linha_json("warn", "x", "http://a/\"b\"", None, "").contains("\\\"b\\\""));
        let longa = "a".repeat(200);
        let truncada = linha_json("warn", "x", &longa, None, "");
        let url_campo = truncada
            .split("\"url\":\"")
            .nth(1)
            .and_then(|r| r.split('"').next())
            .unwrap_or("");
        assert_eq!(url_campo.len(), 120, "{truncada}");
    }

    #[test]
    fn ip_publico_recusa_faixas_locais() {
        for ip in [
            "192.168.0.1",
            "10.0.0.1",
            "127.0.0.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "0.0.0.1",
            "0.1.2.3",
            "0.255.255.255",
        ] {
            assert!(!ip_publico(ip.parse().unwrap()), "{ip}");
        }
        for ip in [
            "::1",
            "fc00::1",
            "fe80::1",
            "2001:db8::1",
            "100::1",
            "2001::1",
            "2001:2::1",
            "2002:7f00:1::",
            "2002:c0a8:101::1",
            "3fff::1",
            "64:ff9b:1::1",
        ] {
            assert!(!ip_publico(ip.parse().unwrap()), "{ip}");
        }
        assert!(ip_publico("8.8.8.8".parse().unwrap()));
        assert!(ip_publico("2606:4700:4700::1111".parse().unwrap()));
    }

    #[test]
    fn host_local_aceita_so_loopback() {
        assert!(host_local("127.0.0.1:51234"));
        assert!(host_local("localhost:51234"));
        assert!(host_local("[::1]:51234"));
        assert!(!host_local("atacante.example"));
        assert!(!host_local("127.0.0.1.atacante.example:51234"));
    }
}
