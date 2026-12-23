//! story: e01s02
//! Regressão de M-01/MF-1 (revisão dupla-cega): `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY` do
//! ambiente NÃO podem desviar a ponte. Roda em processo próprio porque mexe em variável de
//! ambiente global do processo de teste.

mod common;

use std::io::{Read, Write};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use common::*;

// scenario: SC-e01s02-P0-01
#[test]
fn proxy_do_ambiente_nao_desvia_a_ponte() {
    let ctx = ctx();

    // Proxy falso em loopback: conta conexões e responde "proxy-ok" (o que um proxy real faria).
    let ouvinte = std::net::TcpListener::bind(("127.0.0.1", 0)).expect("proxy falso");
    let porta_proxy = ouvinte.local_addr().unwrap().port();
    ouvinte.set_nonblocking(true).unwrap();
    let conexoes = Arc::new(AtomicUsize::new(0));
    let contador = conexoes.clone();
    std::thread::spawn(move || loop {
        match ouvinte.accept() {
            Ok((mut s, _)) => {
                contador.fetch_add(1, Ordering::SeqCst);
                let mut buf = [0u8; 512];
                let _ = s.set_read_timeout(Some(Duration::from_millis(200)));
                let _ = s.read(&mut buf);
                let _ = s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 8\r\n\r\nproxy-ok");
            }
            Err(_) => std::thread::sleep(Duration::from_millis(10)),
        }
    });

    let proxy = format!("http://127.0.0.1:{porta_proxy}");
    for var in [
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "ALL_PROXY",
        "http_proxy",
        "https_proxy",
        "all_proxy",
    ] {
        std::env::set_var(var, &proxy);
    }

    let r = p(ctx, &up(ctx, "/ok"));
    assert_eq!(r.status, 200, "corpo: {}", r.corpo);
    assert!(
        r.corpo.contains("metodo=GET"),
        "resposta não veio do stub: {}",
        r.corpo
    );
    assert!(
        !r.corpo.contains("proxy-ok"),
        "a ponte respondeu com o corpo do proxy: {}",
        r.corpo
    );
    assert_eq!(
        conexoes.load(Ordering::SeqCst),
        0,
        "o proxy do ambiente recebeu conexão"
    );
}
