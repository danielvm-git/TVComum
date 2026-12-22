//! TVComum desktop — casca Tauri v2 (fatia S1, história e01s01).
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// Abre a janela principal do TVComum (1280x720, título "TVComum").
pub fn executar() {
    tauri::Builder::default()
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("TVComum")
                .inner_size(1280.0, 720.0)
                .initialization_script("")
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao abrir a janela do TVComum");
}
