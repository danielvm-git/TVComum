//! story: e01s02
//! Testes de integração do seam (`/p` e `/`): servidor, fetch, CORS e repasse.
//! O stub "internet" e o cliente HTTP cru vivem em `tests/common/mod.rs`.

mod common;

use common::*;
use std::time::Duration;

// ---------- servidor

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
    let r = pedir("HEAD", &ctx.base, &format!("/p?u={}", url.replace(':', "%3A").replace('/', "%2F")), &[]);
    assert_eq!(r.status, 200);
    assert!(r.corpo.is_empty(), "HEAD não devolve corpo: {:?}", r.corpo);
    assert!(r.cabecalho("content-type").is_some());
}

// ---------- fetch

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
    assert!(r.corpo.contains("Mozilla/5.0 (X11; Linux x86_64)"), "{}", r.corpo);
}

// scenario: SC-e01s02-P0-08
#[test]
fn fetch_cabecalho_com_quebra_recusado() {
    let ctx = ctx();
    let url = up(ctx, "/ok");
    let caminho = format!("/p?u={}&ua=Agente%0d%0aX-Injetado%3A%201", url.replace(':', "%3A").replace('/', "%2F"));
    let r = pedir("GET", &ctx.base, &caminho, &[]);
    assert_eq!(r.status, 403, "{}", r.corpo);
}

// scenario: SC-e01s02-P0-07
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

// scenario: SC-e01s02-P0-01
#[test]
fn publico_lan_recusado() {
    let ctx = ctx();
    for url in [
        "http://192.168.0.1/", "http://10.0.0.1/x", "http://169.254.169.254/latest",
        "http://100.64.0.1/", "http://0.0.0.1/", "http://0.1.2.3/", "http://[::1]/",
        // forma mapeada de IPv4 privado (não usar ::ffff:127.0.0.1 aqui: neste processo de teste o
        // 127.0.0.1 é a "internet" liberada por TVCOMUM_PONTE_TEST_PUBLIC)
        "http://[::ffff:10.0.0.1]/", "http://[::ffff:192.168.0.1]/", "http://[fe80::1]/",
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
    assert!(!r.corpo.contains(SEGREDO), "vazou o segredo do stub de rede local");
    let depois = ctx.lan_pedidos.load(std::sync::atomic::Ordering::SeqCst);
    assert_eq!(depois, antes, "o stub de rede local recebeu {} pedido(s)", depois - antes);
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
    assert_eq!(ctx.lan_pedidos.load(std::sync::atomic::Ordering::SeqCst), antes);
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
    assert!(r.corpo.contains("range=\n"), "Range não deveria passar: {}", r.corpo);
}

// ---------- CORS e Host

// scenario: SC-e01s02-P0-05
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
    let r = pedir("GET", &ctx.base, &caminho, &[("Host", &host), ("Host", "atacante.example")]);
    assert_eq!(r.status, 403, "Host duplicado deveria ser recusado");
    // sem Host nenhum (TCP cru, como um cliente HTTP/1.0): fail-closed
    use std::io::{Read, Write};
    let mut s = std::net::TcpStream::connect(&host).unwrap();
    let req = format!("GET {caminho} HTTP/1.0\r\n\r\n");
    s.write_all(req.as_bytes()).unwrap();
    let mut resposta = String::new();
    let _ = s.read_to_string(&mut resposta);
    assert!(resposta.starts_with("HTTP/1.1 403") || resposta.starts_with("HTTP/1.0 403"), "{resposta}");
}

// scenario: SC-e01s02-P0-05
#[test]
fn cors_raiz_e_erros_seguem_a_allowlist() {
    let ctx = ctx();
    let r = pedir("GET", &ctx.base, "/", &[("Origin", "https://atacante.example")]);
    assert_eq!(r.status, 403);
    let r = pedir("GET", &ctx.base, "/", &[("Origin", "http://tauri.localhost")]);
    assert_eq!(r.status, 200);
    assert_eq!(r.cabecalho("access-control-allow-origin").as_deref(), Some("http://tauri.localhost"));
    // 502 de origem aceita leva CORS (o XHR do app precisa ler o corpo do erro)
    let fechada = std::net::TcpListener::bind((ctx.publico, 0)).unwrap().local_addr().unwrap().port();
    let url = format!("http://{}:{}/x", ctx.publico, fechada);
    let r = pedir("GET", &ctx.base, &format!("/p?u={}", enc(&url)), &[("Origin", "http://tauri.localhost")]);
    assert_eq!(r.status, 502, "{}", r.corpo);
    assert_eq!(r.cabecalho("access-control-allow-origin").as_deref(), Some("http://tauri.localhost"));
    // e 403 de IP recusado também
    let r = pedir("GET", &ctx.base, &format!("/p?u={}", enc("http://10.0.0.1/")), &[("Origin", "tauri://localhost")]);
    assert_eq!(r.status, 403);
    assert_eq!(r.cabecalho("access-control-allow-origin").as_deref(), Some("tauri://localhost"));
}

// scenario: SC-e01s02-P1-06
#[test]
fn servidor_options_preflight() {
    let ctx = ctx();
    let r = pedir("OPTIONS", &ctx.base, "/p?u=http%3A%2F%2F10.0.0.1%2F", &[
        ("Origin", "http://tauri.localhost"),
        ("Access-Control-Request-Method", "GET"),
        ("Access-Control-Request-Headers", "range"),
        ("Access-Control-Request-Private-Network", "true"),
    ]);
    assert_eq!(r.status, 204, "{}", r.corpo);
    assert_eq!(r.cabecalho("access-control-allow-origin").as_deref(), Some("http://tauri.localhost"));
    assert_eq!(r.cabecalho("access-control-allow-headers").as_deref(), Some("range"));
    assert_eq!(r.cabecalho("access-control-allow-private-network").as_deref(), Some("true"));
    let r = pedir("OPTIONS", &ctx.base, "/p", &[("Origin", "https://atacante.example")]);
    assert_eq!(r.status, 403);
    assert!(r.cabecalho("access-control-allow-origin").is_none());
}

// ---------- repasse de corpo/cabeçalhos

// scenario: SC-e01s02-P1-04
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

// scenario: SC-e01s02-P1-08 (atualizado em BUG-002: reescrita HLS ativa na ponte)
#[test]
fn servidor_hls_reescreve_master_e_media_playlists() {
    let ctx = ctx();
    let master = up(ctx, "/live/master.m3u8");
    let caminho = format!("/p?u={}&ua=AgenteX&ref={}&hls=1", enc(&master), enc("https://ref.test/"));
    let r = pedir("GET", &ctx.base, &caminho, &[("Origin", "tauri://localhost"), ("Range", "bytes=0-10")]);
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert_eq!(r.cabecalho("content-type").as_deref(), Some("application/vnd.apple.mpegurl"));
    assert_eq!(r.cabecalho("cache-control").as_deref(), Some("no-cache"));
    assert_eq!(r.cabecalho("access-control-allow-origin").as_deref(), Some("tauri://localhost"));
    assert!(!r.corpo.contains("#EXT-X-TEST-RANGE"), "Range não deve ir para playlist HLS: {}", r.corpo);
    assert!(r.corpo.contains(&format!("URI=\"{}/p?", ctx.base)), "URI de EXT-X-MEDIA não reescrita: {}", r.corpo);
    let entradas: Vec<&str> = r.corpo.lines().filter(|l| !l.is_empty() && !l.starts_with('#')).collect();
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
    assert!(rm.corpo.contains(&format!("URI=\"{}/p?", ctx.base)), "URI de chave não reescrita: {}", rm.corpo);
    let seg = rm.corpo.lines().find(|l| !l.is_empty() && !l.starts_with('#')).expect("segmento");
    assert!(seg.starts_with(&format!("{}/p?", ctx.base)), "{seg}");
    assert!(seg.contains(&enc(&up(ctx, "/live/low/seg1.ts"))), "{seg}");
    assert!(!seg.contains("hls=1"), "segmento .ts não deve levar hls=1: {seg}");
}

#[test]
fn servidor_hls_usa_url_final_apos_redirecionamento() {
    let ctx = ctx();
    let destino = up(ctx, "/live/master.m3u8");
    let url = format!("{}?to={}", up(ctx, "/go"), enc(&destino));
    let r = pedir("GET", &ctx.base, &format!("/p?u={}&hls=1", enc(&url)), &[]);
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert!(r.corpo.contains(&enc(&up(ctx, "/live/low/index.m3u8"))), "deveria resolver contra url final: {}", r.corpo);
}

#[test]
fn servidor_lista_m3u_e_binario_com_hls_passam_intactos() {
    let ctx = ctx();
    let rl = p(ctx, &up(ctx, "/list.m3u"));
    assert_eq!(rl.status, 200);
    assert!(rl.corpo.contains("https://cdn.example/c1/index.m3u8"), "lista .m3u não pode ser reescrita: {}", rl.corpo);
    assert!(!rl.corpo.contains(&format!("{}/p?", ctx.base)), "{}", rl.corpo);
    let rb = pedir("GET", &ctx.base, &format!("/p?u={}&hls=1", enc(&up(ctx, "/hls/stream.ts"))), &[]);
    assert_eq!(rb.status, 200);
    assert_eq!(rb.corpo.len(), 80 * 1024, "stream binário com hls=1 foi cortado");
}

// scenario: SC-e01s02-P1-07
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

// scenario: SC-e01s02-P0-09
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
    assert_eq!(depois.status, 200, "pedido seguinte deveria responder 200: {}", depois.corpo);
}
