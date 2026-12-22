//! Binário headless da ponte: sobe o seam em 127.0.0.1:<porta efêmera> e imprime a base.
//! Usado pelo smoke (`tests/test_desktop.py`) e para depurar o contrato `/p` sem abrir a janela.

use std::io::Write;

fn main() {
    let ponte = match tvcomum_desktop_lib::seam::iniciar() {
        Ok(p) => p,
        Err(e) => {
            eprintln!("não consegui subir a ponte: {e}");
            std::process::exit(1);
        }
    };
    println!("{}", ponte.base);
    let _ = std::io::stdout().flush();
    if std::env::args().any(|a| a == "--imprimir") {
        return;
    }
    loop {
        std::thread::sleep(std::time::Duration::from_secs(3600));
    }
}
