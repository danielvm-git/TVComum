//! Modo web: serve o app e a ponte no mesmo endereço, para abrir no iPad pela rede de casa.
//!
//! Sem senha: quem alcança o endereço usa a ponte. Só para rede de casa ou rede privada.

use std::net::TcpListener;
use std::sync::Arc;

use axum::extract::State;
use axum::http::{header, HeaderMap, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::Router;
use reqwest::Url;

use crate::seam::servidor::{self, host_unico, Cliente, Estado};
use crate::seam::{log_json, EnderecoPonte, PRAZO_CLIENTE};

/// O endereço que o navegador abre, como `http://192.168.0.10:8090`.
pub(super) struct Publico {
    base: String,
    autoridade: String,
}

impl Publico {
    fn de(endereco: &str) -> Option<Self> {
        let url = Url::parse(endereco).ok()?;
        if !matches!(url.scheme(), "http" | "https") {
            return None;
        }
        let host = url.host_str()?;
        let autoridade = match url.port() {
            Some(porta) => format!("{host}:{porta}"),
            None => host.to_string(),
        };
        let base = format!("{}://{autoridade}", url.scheme());
        Some(Self { base, autoridade })
    }

    /// Só o próprio endereço: outro `Host` (DNS rebinding) ou outra origem é recusado.
    pub(super) fn conferir(&self, cabecalhos: &HeaderMap) -> Option<Cliente> {
        let valor = |nome: &str| cabecalhos.get(nome).and_then(|v| v.to_str().ok());
        let origem = valor("origin");
        let de_outro_site = origem.is_some_and(|o| !o.eq_ignore_ascii_case(&self.base))
            || valor("sec-fetch-site").is_some_and(|s| s != "same-origin" && s != "none");
        let host = host_unico(cabecalhos);
        if de_outro_site || !host.eq_ignore_ascii_case(&self.autoridade) {
            log_json("warn", "recusado", host, Some(403), "web");
            return None;
        }
        // GET do mesmo endereço não manda Origin; o Referer diz que veio do app (usado no /log)
        let referer = valor("referer").unwrap_or("");
        let do_app = origem.is_some() || referer.starts_with(&format!("{}/", self.base));
        let cors = if do_app {
            vec![
                ("access-control-allow-origin", self.base.clone()),
                ("vary", "Origin".to_string()),
            ]
        } else {
            Vec::new()
        };
        Some(Cliente {
            cors,
            base: self.base.clone(),
        })
    }

    /// `index.html` do desktop com a ponte apontada para cá e os controles de toque.
    fn pagina(&self) -> String {
        let cabeca = format!(
            r#"<meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, viewport-fit=cover">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black">
  <link rel="apple-touch-icon" href="icone.png">
  <script>window.__TVCOMUM_PONTE__ = '{}';</script>"#,
            self.base.replace(['\'', '<', '\\'], "")
        );
        include_str!("../../../app/index.html")
            .replace(r#"<meta charset="UTF-8">"#, &cabeca)
            .replace(
                "</body>",
                "  <script src=\"js/toque.js\"></script>\n</body>",
            )
    }
}

macro_rules! arquivo {
    ($caminho:literal, $tipo:literal) => {
        Some(($tipo, &include_bytes!($caminho)[..]))
    };
}

const JS: &str = "text/javascript; charset=utf-8";

/// Os arquivos vão dentro do binário: nada do disco é alcançável por caminho.
fn embutido(caminho: &str) -> Option<(&'static str, &'static [u8])> {
    match caminho {
        "/css/style.css" => arquivo!("../../../app/css/style.css", "text/css; charset=utf-8"),
        "/js/app.js" => arquivo!("../../../app/js/app.js", "text/javascript; charset=utf-8"),
        "/js/config.js" => arquivo!(
            "../../../app/js/config.js",
            "text/javascript; charset=utf-8"
        ),
        "/js/desktop.js" => arquivo!(
            "../../../app/js/desktop.js",
            "text/javascript; charset=utf-8"
        ),
        "/js/registro.js" => {
            arquivo!(
                "../../../app/js/registro.js",
                "text/javascript; charset=utf-8"
            )
        }
        "/js/ts.js" => arquivo!("../../../app/js/ts.js", "text/javascript; charset=utf-8"),
        "/js/toque.js" => Some((JS, include_bytes!("../../../web/toque.js"))),
        "/js/vendor/hls.min.js" => Some((JS, include_bytes!("../../../app/js/vendor/hls.min.js"))),
        "/js/vendor/mpegts.js" => Some((JS, include_bytes!("../../../app/js/vendor/mpegts.js"))),
        "/icone.png" => arquivo!("../../icons/128x128@2x.png", "image/png"),
        _ => None,
    }
}

async fn servir_arquivo(State(estado): State<Estado>, uri: Uri, cabecalhos: HeaderMap) -> Response {
    let publico = estado.publico.as_deref();
    let Some(publico) = publico.filter(|p| p.conferir(&cabecalhos).is_some()) else {
        return servidor::texto(StatusCode::FORBIDDEN, "pedido recusado");
    };
    if uri.path() == "/" {
        return responder("text/html; charset=utf-8", publico.pagina());
    }
    match embutido(uri.path()) {
        Some((tipo, corpo)) => responder(tipo, corpo),
        None => servidor::texto(StatusCode::NOT_FOUND, "caminho não permitido"),
    }
}

fn responder(tipo: &'static str, corpo: impl IntoResponse) -> Response {
    let cabecalhos = [
        (header::CONTENT_TYPE, tipo),
        (header::CACHE_CONTROL, "no-cache"),
    ];
    (cabecalhos, corpo).into_response()
}

fn aplicacao(publico: Publico) -> Router {
    servidor::rotas()
        .fallback(servir_arquivo)
        .with_state(Estado::novo(PRAZO_CLIENTE, Some(Arc::new(publico))))
}

/// Sobe o modo web em `escutar`; `endereco` é o que o navegador abre.
pub fn iniciar(endereco: &str, escutar: &str) -> std::io::Result<EnderecoPonte> {
    let publico = Publico::de(endereco).ok_or_else(|| {
        let recado = format!("endereço inválido: {endereco} (use http://<ip>:<porta>)");
        std::io::Error::new(std::io::ErrorKind::InvalidInput, recado)
    })?;
    let ouvinte = TcpListener::bind(escutar)?;
    ouvinte.set_nonblocking(true)?;
    let porta = ouvinte.local_addr()?.port();
    std::thread::Builder::new()
        .name("tvcomum-web".into())
        .spawn(move || crate::seam::servir(ouvinte, aplicacao(publico)))?;
    Ok(EnderecoPonte {
        porta,
        base: format!("http://127.0.0.1:{porta}"),
    })
}
