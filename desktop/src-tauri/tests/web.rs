//! Modo web: a ponte servindo o app para o iPad/navegador da rede de casa.

mod common;

use common::*;

const ENDERECO: &str = "http://tv.test:8090";
const DONO: (&str, &str) = ("Host", "tv.test:8090");

fn web() -> String {
    ctx(); // libera o stub como "internet"
    tvcomum_desktop_lib::seam::web::iniciar(ENDERECO, "127.0.0.1:0")
        .expect("subir o modo web")
        .base
}

fn pagina(caminho: &str, extras: &[(&str, &str)]) -> Resposta {
    let mut cabecalhos = vec![DONO];
    cabecalhos.extend_from_slice(extras);
    pedir("GET", &web(), caminho, &cabecalhos)
}

fn pelo_p(extras: &[(&str, &str)]) -> Resposta {
    let url = up(ctx(), "/master.m3u8");
    pagina(&format!("/p?u={}", enc(&url)), extras)
}

#[test]
fn web_raiz_entrega_o_app_apontando_para_o_proprio_endereco() {
    let r = pagina("/", &[]);
    assert_eq!(r.status, 200);
    assert!(r
        .corpo
        .contains("window.__TVCOMUM_PONTE__ = 'http://tv.test:8090'"));
    assert!(r.corpo.contains("js/toque.js"));
    assert!(r.corpo.contains("apple-mobile-web-app-capable"));
    // sem isto o Safari alarga a página para os 1920 px do palco e os botões somem
    assert!(r.corpo.contains("minimum-scale=1"));
}

#[test]
fn web_entrega_os_arquivos_do_app_com_o_tipo_certo() {
    for (caminho, tipo) in [
        ("/js/app.js", "javascript"),
        ("/js/toque.js", "javascript"),
        ("/css/style.css", "text/css"),
        ("/icone.png", "image/png"),
    ] {
        // HEAD: o cliente de teste só lê texto, e o ícone é binário
        let r = pedir("HEAD", &web(), caminho, &[DONO]);
        assert_eq!(r.status, 200, "{caminho}");
        assert!(
            r.cabecalho("content-type").unwrap().contains(tipo),
            "{caminho}"
        );
    }
    assert_eq!(pagina("/../Cargo.toml", &[]).status, 404);
}

#[test]
fn web_recusa_outro_host() {
    let base = web();
    for caminho in ["/", "/js/app.js", "/p?u=http%3A%2F%2Fexample.com%2F"] {
        let r = pedir("GET", &base, caminho, &[("Host", "atacante.example:8090")]);
        assert_eq!(r.status, 403, "{caminho}");
    }
}

#[test]
fn web_reescreve_playlist_com_o_endereco_publico() {
    let r = pelo_p(&[]);
    assert_eq!(r.status, 200, "{}", r.corpo);
    assert!(r.corpo.contains("http://tv.test:8090/p?u="), "{}", r.corpo);
}

#[test]
fn web_so_o_proprio_app_le_a_ponte() {
    let r = pelo_p(&[("Origin", ENDERECO)]);
    assert_eq!(
        r.cabecalho("access-control-allow-origin").as_deref(),
        Some(ENDERECO)
    );
    assert_eq!(pelo_p(&[("Origin", "http://atacante.example")]).status, 403);
    assert_eq!(pelo_p(&[("Sec-Fetch-Site", "cross-site")]).status, 403);
}

#[test]
fn web_log_aceita_so_quem_veio_do_app() {
    let caminho = "/log?nivel=info&evento=abrindo";
    let referer = [("Referer", "http://tv.test:8090/")];
    assert_eq!(pagina(caminho, &referer).status, 204);
    assert_eq!(pagina(caminho, &[]).status, 403);
}
