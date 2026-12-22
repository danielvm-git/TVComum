//! Busca remota da ponte: resolve uma vez, confere o IP, fixa e segue até 5 saltos.

use std::net::{IpAddr, SocketAddr};
use std::time::Duration;

use reqwest::redirect::Policy;
use reqwest::Url;

use crate::seam::{ip_publico, CABECALHOS_REPASSADOS, MAX_SALTOS, TIMEOUT_UPSTREAM, UA_PADRAO};

/// Pedido que chegou em `/p`.
pub struct Busca {
    pub url: String,
    pub ua: Option<String>,
    pub referencia: Option<String>,
}

/// Falha da ponte: `Recusado` vira 403, `Rede` vira 502 (sem detalhe).
#[derive(Debug, PartialEq, Eq)]
pub enum Falha {
    Recusado,
    Rede,
}

/// Resposta pronta para repassar ao cliente.
pub struct Resposta {
    pub status: u16,
    pub cabecalhos: Vec<(String, String)>,
    pub corpo: reqwest::Response,
    pub sem_tamanho: bool,
}

/// Busca `busca.url` com os cabeçalhos pedidos, sem redirecionamento automático.
pub async fn buscar(busca: Busca, verbo: &str, range: Option<String>) -> Result<Resposta, Falha> {
    if !cabecalho_seguro(busca.ua.as_deref()) || !cabecalho_seguro(busca.referencia.as_deref()) {
        return Err(Falha::Recusado);
    }
    let mut url = Url::parse(&mapear_teste(&busca.url)).map_err(|_| Falha::Recusado)?;
    let mut verbo = verbo.to_string();
    let mut range = range;

    for salto in 0..=MAX_SALTOS {
        let (host, endereco) = alvo_publico(&url).await?;
        let cliente = reqwest::Client::builder()
            .redirect(Policy::none())
            .resolve(&host, endereco)
            .timeout(Duration::from_secs(TIMEOUT_UPSTREAM))
            .build()
            .map_err(|_| Falha::Rede)?;
        let metodo = reqwest::Method::from_bytes(verbo.as_bytes()).map_err(|_| Falha::Rede)?;
        let mut pedido = cliente.request(metodo, url.clone()).header(
            reqwest::header::USER_AGENT,
            busca.ua.clone().unwrap_or_else(|| UA_PADRAO.to_string()),
        );
        if let Some(r) = &busca.referencia {
            pedido = pedido.header(reqwest::header::REFERER, r);
        }
        if let Some(r) = &range {
            pedido = pedido.header(reqwest::header::RANGE, r);
        }
        let resposta = pedido.send().await.map_err(|_| Falha::Rede)?;
        let status = resposta.status().as_u16();

        if matches!(status, 301 | 302 | 303 | 307 | 308) {
            let destino = resposta
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);
            if let Some(loc) = destino {
                if salto == MAX_SALTOS {
                    return Err(Falha::Recusado);
                }
                url = url.join(&loc).map_err(|_| Falha::Recusado)?;
                if status == 303 {
                    verbo = "GET".to_string();
                    range = None;
                }
                continue;
            }
        }

        let cabecalhos = resposta
            .headers()
            .iter()
            .filter_map(|(nome, valor)| {
                let n = nome.as_str().to_ascii_lowercase();
                if CABECALHOS_REPASSADOS.contains(&n.as_str()) {
                    valor.to_str().ok().map(|v| (n, v.to_string()))
                } else {
                    None
                }
            })
            .collect();
        let sem_tamanho = !resposta.headers().contains_key(reqwest::header::CONTENT_LENGTH);
        return Ok(Resposta { status, cabecalhos, corpo: resposta, sem_tamanho });
    }
    Err(Falha::Recusado)
}

/// Resolve o host e devolve o IP público que será fixado para este salto.
async fn alvo_publico(url: &Url) -> Result<(String, SocketAddr), Falha> {
    if !matches!(url.scheme(), "http" | "https") {
        return Err(Falha::Recusado);
    }
    let host = url.host_str().ok_or(Falha::Recusado)?.to_string();
    let porta = url.port_or_known_default().ok_or(Falha::Recusado)?;
    if let Ok(ip) = host.parse::<IpAddr>() {
        if !ip_publico(ip) {
            return Err(Falha::Recusado);
        }
        return Ok((host, SocketAddr::new(ip, porta)));
    }
    let enderecos: Vec<SocketAddr> = tokio::net::lookup_host((host.as_str(), porta))
        .await
        .map_err(|_| Falha::Rede)?
        .collect();
    if enderecos.is_empty() {
        return Err(Falha::Rede);
    }
    for e in &enderecos {
        if !ip_publico(e.ip()) {
            return Err(Falha::Recusado);
        }
    }
    Ok((host, enderecos[0]))
}

/// `ua`/`ref` com CR, LF ou NUL quebrariam a requisição upstream (T-07).
fn cabecalho_seguro(valor: Option<&str>) -> bool {
    match valor {
        None => true,
        Some(v) => !v.contains(['\r', '\n', '\0']),
    }
}

/// Gancho de teste `TVCOMUM_PONTE_TEST_MAP="origem=base,origem2=base2"` (vazio em produção).
fn mapear_teste(url: &str) -> String {
    let mapa = match std::env::var("TVCOMUM_PONTE_TEST_MAP") {
        Ok(m) if !m.trim().is_empty() => m,
        _ => return url.to_string(),
    };
    for par in mapa.split(',') {
        if let Some((origem, base)) = par.split_once('=') {
            let (origem, base) = (origem.trim(), base.trim());
            if !origem.is_empty() && url.starts_with(origem) {
                return format!("{base}{}", &url[origem.len()..]);
            }
        }
    }
    url.to_string()
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn cabecalho_com_quebra_e_recusado() {
        assert!(cabecalho_seguro(Some("Agente/1.0")));
        assert!(!cabecalho_seguro(Some("Agente\r\nX-Injetado: 1")));
        assert!(!cabecalho_seguro(Some("Agente\nX: 1")));
        assert!(!cabecalho_seguro(Some("Agente\0")));
    }
}
