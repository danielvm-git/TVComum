//! Testes de integração do seam (`/p` e `/`): protocolo do servidor e reescrita HLS.
//! O harness (stub "internet", cliente HTTP cru) vive em `tests/common/mod.rs`.

mod common;

use common::*;
use std::time::Duration;

// scenario: SC-e01s02-P1-10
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

// scenario: SC-e01s02-P1-06
#[test]
fn servidor_head_sem_corpo() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let r = pedir(
        "HEAD",
        &ctx.base,
        &format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F")),
        &[],
    );
    assert_eq!(r.status, 200);
    assert!(r.corpo.is_empty(), "HEAD não devolve corpo: {:?}", r.corpo);
    assert!(r.cabecalho("content-type").is_some());
}

// ---------- fetch

// scenario: SC-e01s02-P1-06
#[test]
fn servidor_options_preflight() {
    let ctx = ctx();
    let r = pedir(
        "OPTIONS",
        &ctx.base,
        "/p?u=http%3A%2F%2F10.0.0.1%2F",
        &[
            ("Origin", "http://tauri.localhost"),
            ("Access-Control-Request-Method", "GET"),
            ("Access-Control-Request-Headers", "range"),
            ("Access-Control-Request-Private-Network", "true"),
        ],
    );
    assert_eq!(r.status, 204, "{}", r.corpo);
    assert_eq!(
        r.cabecalho("access-control-allow-origin").as_deref(),
        Some("http://tauri.localhost")
    );
    assert_eq!(
        r.cabecalho("access-control-allow-headers").as_deref(),
        Some("range")
    );
    assert_eq!(
        r.cabecalho("access-control-allow-private-network")
            .as_deref(),
        Some("true")
    );
    let r = pedir(
        "OPTIONS",
        &ctx.base,
        "/p",
        &[("Origin", "https://atacante.example")],
    );
    assert_eq!(r.status, 403);
    assert!(r.cabecalho("access-control-allow-origin").is_none());
}

// ---------- repasse de corpo/cabeçalhos

// scenario: SC-e01s02-P1-08 (atualizado em BUG-002: reescrita HLS ativa na ponte)
#[test]
fn servidor_hls_reescreve_master_e_media_playlists() {
    let ctx = ctx();
    let master = up(ctx, "/live/master.m3u8");
    let caminho = format!(
        "/p?u={}&ua=AgenteX&ref={}&hls=1",
        enc(&master),
        enc("https://ref.test/")
    );
    let r = pedir(
        "GET",
        &ctx.base,
        &caminho,
        &[("Origin", "tauri://localhost"), ("Range", "bytes=0-10")],
    );
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert_eq!(
        r.cabecalho("content-type").as_deref(),
        Some("application/vnd.apple.mpegurl")
    );
    assert_eq!(r.cabecalho("cache-control").as_deref(), Some("no-cache"));
    assert_eq!(
        r.cabecalho("access-control-allow-origin").as_deref(),
        Some("tauri://localhost")
    );
    assert!(
        !r.corpo.contains("#EXT-X-TEST-RANGE"),
        "Range não deve ir para playlist HLS: {}",
        r.corpo
    );
    assert!(
        r.corpo.contains(&format!("URI=\"{}/p?", ctx.base)),
        "URI de EXT-X-MEDIA não reescrita: {}",
        r.corpo
    );
    let entradas: Vec<&str> = r
        .corpo
        .lines()
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect();
    assert_eq!(entradas.len(), 2, "{}", r.corpo);
    for e in &entradas {
        assert!(e.starts_with(&format!("{}/p?", ctx.base)), "{e}");
        assert!(e.contains("hls=1"), "{e}");
        assert!(e.contains("ua=AgenteX"), "{e}");
        assert!(e.contains("ref=https%3A%2F%2Fref.test%2F"), "{e}");
    }
    let baixa = entradas[0].strip_prefix(&ctx.base).expect("mesma base");
    let rm = pedir("GET", &ctx.base, baixa, &[("Origin", "tauri://localhost")]);
    assert_eq!(rm.status, 200, "{}", rm.corpo);
    assert!(
        rm.corpo.contains(&format!("URI=\"{}/p?", ctx.base)),
        "URI de chave não reescrita: {}",
        rm.corpo
    );
    let seg = rm
        .corpo
        .lines()
        .find(|l| !l.is_empty() && !l.starts_with('#'))
        .expect("segmento");
    assert!(seg.starts_with(&format!("{}/p?", ctx.base)), "{seg}");
    assert!(seg.contains(&enc(&up(ctx, "/live/low/seg1.ts"))), "{seg}");
    assert!(
        !seg.contains("hls=1"),
        "segmento .ts não deve levar hls=1: {seg}"
    );
}

#[test]
fn servidor_hls_usa_url_final_apos_redirecionamento() {
    let ctx = ctx();
    let destino = up(ctx, "/live/master.m3u8");
    let url = format!("{}?to={}", up(ctx, "/go"), enc(&destino));
    let r = pedir("GET", &ctx.base, &format!("/p?u={}&hls=1", enc(&url)), &[]);
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert!(
        r.corpo.contains(&enc(&up(ctx, "/live/low/index.m3u8"))),
        "deveria resolver contra url final: {}",
        r.corpo
    );
}

#[test]
fn servidor_lista_m3u_e_binario_com_hls_passam_intactos() {
    let ctx = ctx();
    let rl = p(ctx, &up(ctx, "/list.m3u"));
    assert_eq!(rl.status, 200);
    assert!(
        rl.corpo.contains("https://cdn.example/c1/index.m3u8"),
        "lista .m3u não pode ser reescrita: {}",
        rl.corpo
    );
    assert!(
        !rl.corpo.contains(&format!("{}/p?", ctx.base)),
        "{}",
        rl.corpo
    );
    let rb = pedir(
        "GET",
        &ctx.base,
        &format!("/p?u={}&hls=1", enc(&up(ctx, "/hls/stream.ts"))),
        &[],
    );
    assert_eq!(rb.status, 200);
    assert_eq!(
        rb.corpo.len(),
        80 * 1024,
        "stream binário com hls=1 foi cortado"
    );
}

// scenario: SC-e01s02-P1-07
#[test]
fn servidor_sem_tamanho_fecha_conexao() {
    let ctx = ctx();
    let r = p(ctx, &up(ctx, "/sem_tamanho"));
    assert_eq!(r.status, 200);
    assert_eq!(r.cabecalho("connection").as_deref(), Some("close"));
    // corpo sem Content-Length chega em chunks: 2048 bytes de conteúdo + o enquadramento
    assert!(
        r.corpo.matches('a').count() >= 1024 && r.corpo.matches('b').count() >= 1024,
        "{}",
        r.corpo.len()
    );
}

// ---------- limite de conexões (por último: ocupa todas as vagas)

// scenario: SC-e01s02-P1-09
#[test]
fn servidor_cliente_fecha_no_meio() {
    let ctx = ctx();
    let url = up(ctx, "/sem_tamanho");
    let caminho = format!("/p?u={}", enc(&url));
    let alvo = ctx.base.trim_start_matches("http://").to_string();
    let mut s = std::net::TcpStream::connect(&alvo).unwrap();
    use std::io::{Read, Write};
    let req = format!("GET {caminho} HTTP/1.1\r\nHost: {alvo}\r\nConnection: close\r\n\r\n");
    s.write_all(req.as_bytes()).unwrap();
    let mut primeiros = [0u8; 64];
    let _ = s.read(&mut primeiros);
    drop(s);
    std::thread::sleep(Duration::from_millis(150));
    let depois = p(ctx, &up(ctx, "/ok"));
    assert_eq!(
        depois.status, 200,
        "pedido seguinte deveria responder 200: {}",
        depois.corpo
    );
}
