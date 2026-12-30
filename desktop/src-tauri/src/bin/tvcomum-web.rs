//! Serve o app para o navegador de outro aparelho (iPad) na rede de casa.
//! Uso: `tvcomum-web <endereço que o aparelho abre> [<ip:porta onde escutar>]`.

fn main() {
    let mut argumentos = std::env::args().skip(1);
    let Some(endereco) = argumentos.next() else {
        eprintln!("uso: tvcomum-web http://<ip-deste-computador>:8090 [0.0.0.0:8090]");
        std::process::exit(2);
    };
    let escutar = argumentos.next().unwrap_or_else(|| "0.0.0.0:8090".into());
    if let Err(e) = tvcomum_desktop_lib::seam::web::iniciar(&endereco, &escutar) {
        eprintln!("não consegui subir o modo web: {e}");
        std::process::exit(1);
    }
    println!("TVComum em {endereco} (escutando em {escutar})");
    loop {
        std::thread::park();
    }
}
