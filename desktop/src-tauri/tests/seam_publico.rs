//! story: e01s02
//! Testes de IP público/redirecionamento e de CORS/Host do seam.

mod common;

use common::*;

// scenario: SC-e01s02-P0-01
#[test]
fn publico_lan_recusado() {
    let ctx = ctx();
    for url in [
        "http://192.168.0.1/",
        "http://10.0.0.1/x",
        "http://169.254.169.254/latest",
        "http://100.64.0.1/",
        "http://0.0.0.1/",
        "http://0.1.2.3/",
        "http://[::1]/",
        // forma mapeada de IPv4 privado (não usar ::ffff:127.0.0.1 aqui: neste processo de teste o
        // 127.0.0.1 é a "internet" liberada por TVCOMUM_PONTE_TEST_PUBLIC)
        "http://[::ffff:10.0.0.1]/",
        "http://[::ffff:192.168.0.1]/",
        "http://[fe80::1]/",
        "http://[2002:7f00:1::]/",
    ] {
        let r = p(ctx, url);
        assert_eq!(r.status, 403, "{url}");
        assert_eq!(r.corpo, "a ponte só busca endereços da internet");
    }
}

// scenario: SC-e01s02-P0-01
#[test]
fn publico_lan_stub_nao_recebe_pedido() {
    let ctx = ctx();
    let url = url_lan(ctx, "/segredo");
    let antes = ctx.lan_pedidos.load(std::sync::atomic::Ordering::SeqCst);
    let r = p(ctx, &url);
    assert_eq!(r.status, 403, "{url}: {}", r.corpo);
    assert!(
        !r.corpo.contains(SEGREDO),
        "vazou o segredo do stub de rede local"
    );
    let depois = ctx.lan_pedidos.load(std::sync::atomic::Ordering::SeqCst);
    assert_eq!(
        depois,
        antes,
        "o stub de rede local recebeu {} pedido(s)",
        depois - antes
    );
}

// scenario: SC-e01s02-P0-02
#[test]
fn publico_redirecionamento_lan_recusado() {
    let ctx = ctx();
    let destino = url_lan(ctx, "/segredo");
    let antes = ctx.lan_pedidos.load(std::sync::atomic::Ordering::SeqCst);
    let url = format!("{}?to={}", up(ctx, "/go"), enc(&destino));
    let r = p(ctx, &url);
    assert_eq!(r.status, 403, "{}", r.corpo);
    assert!(!r.corpo.contains(SEGREDO));
    assert_eq!(
        ctx.lan_pedidos.load(std::sync::atomic::Ordering::SeqCst),
        antes
    );
    // e o mesmo destino da rede local direto também é recusado
    assert_eq!(p(ctx, &destino).status, 403);
}

// scenario: SC-e01s02-P1-05
#[test]
fn publico_redirecionamento_publico_funciona() {
    let ctx = ctx();
    let destino = format!("http://{}:{}/ok", ctx.publico, ctx.stub);
    let url = format!("{}?to={}", up(ctx, "/go"), enc(&destino));
    let r = p(ctx, &url);
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert!(r.corpo.contains("metodo=GET"));
}

// scenario: SC-e01s02-P0-03
#[test]
fn publico_teto_de_saltos() {
    let ctx = ctx();
    let r = p(ctx, &up(ctx, "/loop"));
    assert_eq!(r.status, 403, "{}", r.corpo);
}

// scenario: SC-e01s02-P0-04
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
    assert!(
        r.corpo.contains("range=\n"),
        "Range não deveria passar: {}",
        r.corpo
    );
}

// ---------- CORS e Host

// scenario: SC-e01s02-P0-05
#[test]
fn cors_origem_do_app_ecoada() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    for origem in [
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
    ] {
        let r = pedir("GET", &ctx.base, &caminho, &[("Origin", origem)]);
        assert_eq!(r.status, 200, "{origem}");
        assert_eq!(
            r.cabecalho("access-control-allow-origin").as_deref(),
            Some(origem)
        );
        assert_eq!(r.cabecalho("vary").as_deref(), Some("origin"));
    }
}

#[test]
fn cors_origem_estranha_recusada() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir(
        "GET",
        &ctx.base,
        &caminho,
        &[("Origin", "https://atacante.example")],
    );
    assert_eq!(r.status, 403);
    assert_eq!(r.corpo, "pedido recusado");
    assert!(r.cabecalho("access-control-allow-origin").is_none());
}

// scenario: SC-e01s02-P0-06
#[test]
fn cors_host_estranho_recusado() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &caminho, &[("Host", "atacante.example")]);
    assert_eq!(r.status, 403);
    assert_eq!(r.corpo, "pedido recusado");
}

// scenario: SC-e01s02-P0-06
#[test]
fn cors_host_ausente_ou_duplicado_recusado() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}", enc(&url));
    let host = ctx.base.trim_start_matches("http://").to_string();
    let r = pedir(
        "GET",
        &ctx.base,
        &caminho,
        &[("Host", &host), ("Host", "atacante.example")],
    );
    assert_eq!(r.status, 403, "Host duplicado deveria ser recusado");
    // sem Host nenhum (TCP cru, como um cliente HTTP/1.0): fail-closed
    use std::io::{Read, Write};
    let mut s = std::net::TcpStream::connect(&host).unwrap();
    let req = format!("GET {caminho} HTTP/1.0\r\n\r\n");
    s.write_all(req.as_bytes()).unwrap();
    let mut resposta = String::new();
    let _ = s.read_to_string(&mut resposta);
    assert!(
        resposta.starts_with("HTTP/1.1 403") || resposta.starts_with("HTTP/1.0 403"),
        "{resposta}"
    );
}

// scenario: SC-e01s02-P0-05
#[test]
fn cors_raiz_e_erros_seguem_a_allowlist() {
    let ctx = ctx();
    let r = pedir(
        "GET",
        &ctx.base,
        "/",
        &[("Origin", "https://atacante.example")],
    );
    assert_eq!(r.status, 403);
    let r = pedir(
        "GET",
        &ctx.base,
        "/",
        &[("Origin", "http://tauri.localhost")],
    );
    assert_eq!(r.status, 200);
    assert_eq!(
        r.cabecalho("access-control-allow-origin").as_deref(),
        Some("http://tauri.localhost")
    );
    // 502 de origem aceita leva CORS (o XHR do app precisa ler o corpo do erro)
    let fechada = std::net::TcpListener::bind((ctx.publico, 0))
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    let url = format!("http://{}:{}/x", ctx.publico, fechada);
    let r = pedir(
        "GET",
        &ctx.base,
        &format!("/p?u={}", enc(&url)),
        &[("Origin", "http://tauri.localhost")],
    );
    assert_eq!(r.status, 502, "{}", r.corpo);
    assert_eq!(
        r.cabecalho("access-control-allow-origin").as_deref(),
        Some("http://tauri.localhost")
    );
    // e 403 de IP recusado também
    let r = pedir(
        "GET",
        &ctx.base,
        &format!("/p?u={}", enc("http://10.0.0.1/")),
        &[("Origin", "tauri://localhost")],
    );
    assert_eq!(r.status, 403);
    assert_eq!(
        r.cabecalho("access-control-allow-origin").as_deref(),
        Some("tauri://localhost")
    );
}
