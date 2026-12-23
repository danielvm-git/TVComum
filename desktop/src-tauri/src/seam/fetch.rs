//! Busca remota da ponte: resolve uma vez, confere o IP, fixa e segue até 5 saltos.

use std::net::{IpAddr, SocketAddr};
use std::time::Duration;

use reqwest::redirect::Policy;
use reqwest::Url;
use url::Host;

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
    pub url_final: Url,
}

/// O que fazer depois de um salto: parar com a resposta ou seguir o redirecionamento.
enum Seguinte {
    Parar,
    Ir(Url, Pedido),
}

/// Verbo e faixa de bytes que acompanham um salto.
struct Pedido {
    verbo: String,
    range: Option<String>,
}

/// Busca `busca.url` com os cabeçalhos pedidos, sem redirecionamento automático.
pub async fn buscar(busca: Busca, verbo: &str, range: Option<String>) -> Result<Resposta, Falha> {
    if !cabecalho_seguro(busca.ua.as_deref()) || !cabecalho_seguro(busca.referencia.as_deref()) {
        return Err(Falha::Recusado);
    }
    let mut url = Url::parse(&mapear_teste(&busca.url)).map_err(|_| Falha::Recusado)?;
    let mut pedido = Pedido {
        verbo: verbo.to_string(),
        range,
    };
    for salto in 0..=MAX_SALTOS {
        let resposta = um_salto(&url, &busca, &pedido).await?;
        match seguinte(&resposta, &url, salto, &pedido)? {
            Seguinte::Parar => return Ok(montar_resposta(resposta, url)),
            Seguinte::Ir(novo_url, novo_pedido) => {
                url = novo_url;
                pedido = novo_pedido;
            }
        }
    }
    Err(Falha::Recusado)
}

/// Um salto: resolve e fixa o IP do host, aplica os cabeçalhos e envia.
async fn um_salto(url: &Url, busca: &Busca, pedido: &Pedido) -> Result<reqwest::Response, Falha> {
    let (host, endereco) = alvo_publico(url).await?;
    let metodo = reqwest::Method::from_bytes(pedido.verbo.as_bytes()).map_err(|_| Falha::Rede)?;
    let mut req = cliente_fixado(&host, endereco)?
        .request(metodo, url.clone())
        .header(
            reqwest::header::USER_AGENT,
            busca.ua.clone().unwrap_or_else(|| UA_PADRAO.to_string()),
        );
    if let Some(referencia) = &busca.referencia {
        req = req.header(reqwest::header::REFERER, referencia);
    }
    if let Some(range) = &pedido.range {
        req = req.header(reqwest::header::RANGE, range);
    }
    req.send().await.map_err(|_| Falha::Rede)
}

/// Cliente que só conecta no IP já conferido, mantendo o nome para SNI e certificado.
/// `no_proxy()` é obrigatório: sem ele o reqwest usa HTTP_PROXY/HTTPS_PROXY do ambiente e quem
/// resolve o DNS passa a ser o proxy, anulando a fixação de IP (M-01/MF-1 dos revisores).
/// Usa `connect_timeout` + `read_timeout` (não `.timeout()` total) para não derrubar streams ao vivo.
fn cliente_fixado(host: &str, endereco: SocketAddr) -> Result<reqwest::Client, Falha> {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .resolve(host, endereco)
        .connect_timeout(Duration::from_secs(TIMEOUT_UPSTREAM))
        .read_timeout(Duration::from_secs(TIMEOUT_UPSTREAM))
        .build()
        .map_err(|_| Falha::Rede)
}

/// Lê um redirecionamento: revalida no próximo salto, respeita o teto e trata o 303.
fn seguinte(
    resposta: &reqwest::Response,
    url: &Url,
    salto: usize,
    pedido: &Pedido,
) -> Result<Seguinte, Falha> {
    let status = resposta.status().as_u16();
    let Some(loc) = destino(resposta, status)? else {
        return Ok(Seguinte::Parar);
    };
    if salto == MAX_SALTOS {
        return Err(Falha::Recusado);
    }
    let proximo = url.join(loc).map_err(|_| Falha::Recusado)?;
    Ok(Seguinte::Ir(proximo, pedido_do_salto(status, pedido)))
}

/// Cabeçalho `Location` quando a resposta é um redirecionamento que a ponte segue.
/// `Location` com bytes que não são UTF-8 é recusado (não dá para seguir sem inventar destino).
fn destino(resposta: &reqwest::Response, status: u16) -> Result<Option<&str>, Falha> {
    if !matches!(status, 301 | 302 | 303 | 307 | 308) {
        return Ok(None);
    }
    match resposta.headers().get(reqwest::header::LOCATION) {
        None => Ok(None),
        Some(v) => v.to_str().map(Some).map_err(|_| Falha::Recusado),
    }
}

/// 303 vira GET e descarta o `Range`; os demais saltos repetem verbo e faixa.
fn pedido_do_salto(status: u16, pedido: &Pedido) -> Pedido {
    if status == 303 {
        return Pedido {
            verbo: "GET".to_string(),
            range: None,
        };
    }
    Pedido {
        verbo: pedido.verbo.clone(),
        range: pedido.range.clone(),
    }
}

/// Monta a resposta da ponte com os cabeçalhos repassados.
fn montar_resposta(resposta: reqwest::Response, url_final: Url) -> Resposta {
    let status = resposta.status().as_u16();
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
    let sem_tamanho = !resposta
        .headers()
        .contains_key(reqwest::header::CONTENT_LENGTH);
    Resposta {
        status,
        cabecalhos,
        corpo: resposta,
        sem_tamanho,
        url_final,
    }
}

/// Resolve o host e devolve o IP público que será fixado para este salto.
async fn alvo_publico(url: &Url) -> Result<(String, SocketAddr), Falha> {
    if !matches!(url.scheme(), "http" | "https") {
        return Err(Falha::Recusado);
    }
    let porta = url.port_or_known_default().ok_or(Falha::Recusado)?;
    let host = url.host_str().ok_or(Falha::Recusado)?.to_string();
    // `url.host()` já separa literal IPv4/IPv6 (sem colchetes) de nome DNS (SF-1).
    let endereco = match url.host() {
        Some(Host::Ipv4(v4)) => literal(IpAddr::V4(v4), porta)?,
        Some(Host::Ipv6(v6)) => literal(IpAddr::V6(v6), porta)?,
        Some(Host::Domain(_)) => resolver_dns(&host, porta).await?,
        None => return Err(Falha::Recusado),
    };
    Ok((host, endereco))
}

/// Endereço literal: só segue se o IP for público.
fn literal(ip: IpAddr, porta: u16) -> Result<SocketAddr, Falha> {
    ip_publico(ip)
        .then(|| SocketAddr::new(ip, porta))
        .ok_or(Falha::Recusado)
}

/// Nome DNS: resolve uma vez e exige que todo endereço seja público.
async fn resolver_dns(host: &str, porta: u16) -> Result<SocketAddr, Falha> {
    let enderecos: Vec<SocketAddr> = tokio::net::lookup_host((host, porta))
        .await
        .map_err(|_| Falha::Rede)?
        .collect();
    conferir_enderecos(&enderecos)?;
    Ok(enderecos[0])
}

/// Todo endereço resolvido precisa ser público (bloqueia DNS rebinding com resposta mista).
fn conferir_enderecos(enderecos: &[SocketAddr]) -> Result<(), Falha> {
    if enderecos.is_empty() {
        return Err(Falha::Rede);
    }
    if enderecos.iter().any(|e| !ip_publico(e.ip())) {
        return Err(Falha::Recusado);
    }
    Ok(())
}

/// `ua`/`ref` com CR, LF ou NUL quebrariam a requisição upstream (T-07).
fn cabecalho_seguro(valor: Option<&str>) -> bool {
    match valor {
        None => true,
        Some(v) => !v.contains(['\r', '\n', '\0']),
    }
}

/// Gancho de teste `TVCOMUM_PONTE_TEST_MAP="origem=base,origem2=base2"`.
/// Só vale em build de depuração: em release a variável é ignorada (SEC-001).
fn mapear_teste(url: &str) -> String {
    if !cfg!(debug_assertions) {
        return url.to_string();
    }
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

    // scenario: SC-e01s02-P0-08
    #[test]
    fn cabecalho_com_quebra_e_recusado() {
        assert!(cabecalho_seguro(Some("Agente/1.0")));
        assert!(!cabecalho_seguro(Some("Agente\r\nX-Injetado: 1")));
        assert!(!cabecalho_seguro(Some("Agente\nX: 1")));
        assert!(!cabecalho_seguro(Some("Agente\0")));
    }

    // scenario: SC-e01s02-P0-04
    #[test]
    fn ipv6_literal_vai_pelo_caminho_de_ip() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let curto = |u: &str| runtime.block_on(alvo_publico(&Url::parse(u).unwrap()));
        assert_eq!(curto("http://[::1]/").unwrap_err(), Falha::Recusado);
        assert_eq!(
            curto("http://[::ffff:127.0.0.1]/").unwrap_err(),
            Falha::Recusado
        );
        assert_eq!(curto("http://[fe80::1]/").unwrap_err(), Falha::Recusado);
        assert!(curto("http://[2606:4700:4700::1111]/").is_ok());
        assert!(curto("http://[::1]:8590/").is_err());
    }

    #[test]
    fn enderecos_mistos_sao_recusados() {
        let publico: SocketAddr = "8.8.8.8:80".parse().unwrap();
        let privado: SocketAddr = "192.168.0.1:80".parse().unwrap();
        assert!(conferir_enderecos(&[publico]).is_ok());
        assert_eq!(
            conferir_enderecos(&[publico, privado]),
            Err(Falha::Recusado)
        );
        assert_eq!(conferir_enderecos(&[]), Err(Falha::Rede));
    }
}
