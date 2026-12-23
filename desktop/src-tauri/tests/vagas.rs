//! story: e04s01
//! Cliente que para de ler não pode segurar a vaga da ponte para sempre (T-08).

mod common;

use std::io::Write;
use std::net::TcpStream;
use std::time::Duration;

use tvcomum_desktop_lib::seam::{servidor, MAX_CONEXOES};

/// Sobe uma ponte própria, com prazo de cliente curto.
fn ponte_com_prazo(prazo: Duration) -> String {
    let ouvinte = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
    ouvinte.set_nonblocking(true).unwrap();
    let base = format!("http://{}", ouvinte.local_addr().unwrap());
    std::thread::spawn(move || {
        let rt = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
        rt.block_on(async move {
            let l = tokio::net::TcpListener::from_std(ouvinte).unwrap();
            let _ = axum::serve(l, servidor::aplicacao_com_prazo(prazo)).await;
        });
    });
    base
}

// scenario: SC-e04s01-P0-01
#[test]
fn cliente_parado_libera_a_vaga() {
    let ctx = common::ctx();
    let base = ponte_com_prazo(Duration::from_millis(500));
    let endereco = base.trim_start_matches("http://").to_string();
    let alvo = common::enc(&common::up(ctx, "/sem_fim"));
    let parados: Vec<TcpStream> = (0..MAX_CONEXOES)
        .map(|_| {
            let mut s = TcpStream::connect(&endereco).unwrap();
            write!(s, "GET /p?u={alvo} HTTP/1.1\r\nHost: {endereco}\r\n\r\n").unwrap();
            s
        })
        .collect();
    std::thread::sleep(Duration::from_millis(300));
    let novo = || common::pedir("GET", &base, &format!("/p?u={}", common::enc(&common::up(ctx, "/ok"))), &[]);
    let r = novo();
    assert_eq!(r.status, 503, "as vagas deveriam estar todas ocupadas: {} {}", r.cabecalhos, r.corpo.len());
    std::thread::sleep(Duration::from_secs(4));
    assert_eq!(novo().status, 200, "a vaga do cliente parado não foi liberada");
    drop(parados);
}
