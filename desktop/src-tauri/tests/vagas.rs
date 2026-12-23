//! story: e04s01
//! Cliente que para de ler (ou servidor que goteja no *sniff* HLS) não pode segurar a vaga.

mod common;

use std::io::{Read, Write};
use std::net::TcpStream;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use tvcomum_desktop_lib::seam::{servidor, MAX_CONEXOES};

/// Os dois testes saturam o stub com 24 fluxos infinitos cada: rodam um de cada vez.
static UMA_VEZ: Mutex<()> = Mutex::new(());

fn vez() -> MutexGuard<'static, ()> {
    UMA_VEZ.lock().unwrap_or_else(|e| e.into_inner())
}

/// Sobe uma ponte própria, com prazo de cliente curto.
fn ponte_com_prazo(prazo: Duration) -> String {
    let ouvinte = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
    ouvinte.set_nonblocking(true).unwrap();
    let base = format!("http://{}", ouvinte.local_addr().unwrap());
    std::thread::spawn(move || {
        let rt = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
            .unwrap();
        rt.block_on(async move {
            let l = tokio::net::TcpListener::from_std(ouvinte).unwrap();
            let _ = axum::serve(l, servidor::aplicacao_com_prazo(prazo)).await;
        });
    });
    base
}

/// Lê uma linha do socket (a linha de status HTTP) dentro do prazo.
fn ler_linha(s: &mut TcpStream, prazo: Duration) -> String {
    s.set_read_timeout(Some(prazo)).unwrap();
    let mut linha = Vec::new();
    let mut b = [0u8; 1];
    while s.read(&mut b).unwrap_or(0) == 1 {
        linha.push(b[0]);
        if b[0] == b'\n' || linha.len() > 200 {
            break;
        }
    }
    String::from_utf8_lossy(&linha).trim().to_string()
}

/// Abre `MAX_CONEXOES` pedidos crus que nunca leem o corpo; espera a linha de status de cada
/// um — quando as 24 respostas começaram, as 24 vagas estão comprovadamente ocupadas.
fn ocupar_vagas(base: &str, caminho: &str) -> Vec<TcpStream> {
    let endereco = base.trim_start_matches("http://").to_string();
    (0..MAX_CONEXOES)
        .map(|_| {
            let mut s = TcpStream::connect(&endereco).unwrap();
            write!(s, "GET {caminho} HTTP/1.1\r\nHost: {endereco}\r\n\r\n").unwrap();
            let linha = ler_linha(&mut s, Duration::from_secs(5));
            assert!(
                linha.starts_with("HTTP/1.1 200"),
                "pedido cru não abriu: {linha:?}"
            );
            s
        })
        .collect()
}

/// Espera o status desejado aparecer (o servidor pode levar um instante para liberar a vaga).
fn espera_status(base: &str, caminho: &str, alvo: u16, limite: Duration) -> bool {
    let fim = Instant::now() + limite;
    loop {
        if common::pedir("GET", base, caminho, &[]).status == alvo {
            return true;
        }
        if Instant::now() >= fim {
            return false;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

// scenario: SC-e04s01-P0-01
#[test]
fn cliente_parado_libera_a_vaga() {
    let _guard = vez();
    let ctx = common::ctx();
    // o prazo precisa cobrir a abertura dos 24 pedidos: senão a primeira vaga volta antes do 503
    let base = ponte_com_prazo(Duration::from_secs(3));
    let alvo = common::enc(&common::up(ctx, "/sem_fim"));
    let parados = ocupar_vagas(&base, &format!("/p?u={alvo}"));
    let novo = format!("/p?u={}", common::enc(&common::up(ctx, "/ok")));
    assert_eq!(
        common::pedir("GET", &base, &novo, &[]).status,
        503,
        "as 24 vagas deveriam estar ocupadas"
    );
    std::thread::sleep(Duration::from_secs(2));
    assert!(
        espera_status(&base, &novo, 200, Duration::from_secs(8)),
        "a vaga do cliente parado não foi liberada"
    );
    drop(parados);
}

// scenario: SC-e04s01-P0-02
#[test]
fn sniff_hls_gotejando_vira_502_no_prazo() {
    let _guard = vez();
    let ctx = common::ctx();
    let base = ponte_com_prazo(Duration::from_millis(500));
    let endereco = base.trim_start_matches("http://").to_string();
    let mut s = TcpStream::connect(&endereco).unwrap();
    // .m3u8 no caminho liga a dica de playlist; o stub manda o começo e para de mandar
    let alvo = common::enc(&common::up(ctx, "/goteja.m3u8"));
    let inicio = Instant::now();
    write!(s, "GET /p?u={alvo} HTTP/1.1\r\nHost: {endereco}\r\n\r\n").unwrap();
    let linha = ler_linha(&mut s, Duration::from_secs(5));
    assert!(
        linha.starts_with("HTTP/1.1 502"),
        "playlist que não termina deveria virar 502: {linha:?}"
    );
    assert!(
        inicio.elapsed() < Duration::from_secs(4),
        "demorou {:?}",
        inicio.elapsed()
    );
}
