//! story: e01s02
//! Testes de integração do seam (`/p` e `/`): servidor, fetch, CORS e repasse.
//! O stub "internet" e o cliente HTTP cru vivem em `tests/common/mod.rs`.

mod common;

use common::*;
use std::time::Duration;

// ---------- servidor

// scenario: SC-e01s02-P1-03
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
    assert!(
        r.corpo.contains("Mozilla/5.0 (X11; Linux x86_64)"),
        "{}",
        r.corpo
    );
}

// scenario: SC-e01s02-P0-08
#[test]
fn fetch_cabecalho_com_quebra_recusado() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!(
        "/p?u={}&ua=Agente%0d%0aX-Injetado%3A%201",
        url.replace(':', "%3A").replace('/', "%2F")
    );
    let r = pedir("GET", &ctx.base, &caminho, &[]);
    assert_eq!(r.status, 403, "{}", r.corpo);
}

// scenario: SC-e01s02-P0-07
#[test]
fn fetch_erro_502_generico_sem_vazar_rede() {
    let ctx = ctx();
    let fechada = std::net::TcpListener::bind((ctx.publico, 0))
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    let url = format!("http://{}:{}/x", ctx.publico, fechada);
    let r = p(ctx, &url);
    assert_eq!(r.status, 502);
    assert_eq!(r.corpo, "a ponte não conseguiu buscar este endereço");
    for vaza in ["refused", "Errno", &ctx.publico.to_string()] {
        assert!(!r.corpo.contains(vaza), "vazou {vaza}");
    }
}

// ---------- IP público e redirecionamento

// scenario: SC-e01s02-P1-04
#[test]
fn range_vai_para_midia() {
    let ctx = ctx();
    let url = up(ctx, "/media.ts");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &caminho, &[("Range", "bytes=0-9")]);
    assert_eq!(r.status, 206);
    assert_eq!(
        r.cabecalho("content-range").as_deref(),
        Some("bytes 0-9/100")
    );
    assert_eq!(r.corpo.len(), 10);
}

// scenario: SC-e01s02-P0-09
#[test]
fn limite_conexoes() {
    let ctx = ctx();
    let url = up(ctx, "/lento");
    let caminho = format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F"));
    // ponte só deste teste: as 24 vagas ocupadas não podem afetar os testes paralelos
    let base = tvcomum_desktop_lib::seam::iniciar()
        .expect("ponte do teste de limite")
        .base;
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
