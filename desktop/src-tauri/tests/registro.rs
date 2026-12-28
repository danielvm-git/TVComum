//! `GET /log`: só o app escreve no log da ponte.

mod common;

use common::*;

const APP: (&str, &str) = ("Origin", "tauri://localhost");

#[test]
fn registro_aceita_o_app_e_recusa_o_resto() {
    let ctx = ctx();
    let caminho = "/log?nivel=warn&evento=erro_player&url=http%3A%2F%2Fa.test%2F1&motivo=Canal";
    let r = pedir("GET", &ctx.base, caminho, &[APP]);
    assert_eq!(r.status, 204, "{}", r.corpo);
    assert_eq!(
        r.cabecalho("access-control-allow-origin").as_deref(),
        Some("tauri://localhost")
    );
    assert_eq!(pedir("GET", &ctx.base, caminho, &[]).status, 403);
    let estranha = [("Origin", "https://atacante.example")];
    assert_eq!(pedir("GET", &ctx.base, caminho, &estranha).status, 403);
}
