//! story: e01s01
//! TVComum desktop — casca Tauri v2 + ponte loopback (fatia S1).
pub mod seam;

use tauri::window::Color;
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// Sobe a ponte em 127.0.0.1:<porta efêmera> e abre a janela principal injetando o endereço.
pub fn executar() {
    let ponte = seam::iniciar().expect("não consegui subir a ponte loopback");
    let script = format!("window.__TVCOMUM_PONTE__ = '{}';", ponte.base);
    tauri::Builder::default()
        .setup(move |app| {
            janela(app.handle(), script.clone())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao abrir a janela do TVComum");
}

/// Cria a janela principal (1280x720) com o script que injeta o endereço da ponte.
fn janela(app: &tauri::AppHandle, script: String) -> tauri::Result<()> {
    let janela = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("TVComum")
        .inner_size(1280.0, 720.0)
        .background_color(Color(0, 0, 0, 255))
        .initialization_script(script);
    // os dois primeiros argumentos repetem o padrão do wry, que esta chamada substitui
    #[cfg(all(windows, feature = "smoke-cdp"))]
    let janela = janela.additional_browser_args(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
         --autoplay-policy=no-user-gesture-required --remote-debugging-port=9222",
    );
    janela.build().map(|_| ())
}
