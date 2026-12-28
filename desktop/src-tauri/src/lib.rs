//! story: e01s01
//! TVComum desktop — casca Tauri v2 + ponte loopback (fatia S1).
pub mod seam;

use tauri::window::Color;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

/// Sobe a ponte em 127.0.0.1:<porta efêmera> e abre a janela principal injetando o endereço.
pub fn executar() {
    let ponte = seam::iniciar().expect("não consegui subir a ponte loopback");
    let script = format!("window.__TVCOMUM_PONTE__ = '{}';", ponte.base);
    tauri::Builder::default()
        .setup(move |app| {
            abrir_registro(app.handle());
            janela(app.handle(), script.clone())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao abrir a janela do TVComum");
}

/// Liga o log em arquivo na pasta de logs do sistema; sem ela o app abre assim mesmo.
fn abrir_registro(app: &tauri::AppHandle) {
    let aberto = app
        .path()
        .app_log_dir()
        .map_err(|e| e.to_string())
        .and_then(|pasta| seam::registro::abrir(&pasta).map_err(|e| e.to_string()));
    match aberto {
        Ok(_) => seam::log_json("info", "app_aberto", "", None, env!("CARGO_PKG_VERSION")),
        Err(e) => seam::log_json("error", "registro", "", None, &e),
    }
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
