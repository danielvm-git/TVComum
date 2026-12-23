//! CORS da ponte: só a origem do app lê a resposta; nunca `*`.

use crate::seam::origem_do_app;

/// Cabeçalhos de CORS para a origem recebida.
///
/// `Some(vazio)` quando não há `Origin` (pedido de processo/cliente local);
/// `Some(dois)` com `Access-Control-Allow-Origin` + `Vary` para origem do app;
/// `None` para qualquer outra origem (o chamador responde 403 "pedido recusado").
pub fn permitir(origem: Option<&str>) -> Option<Vec<(&'static str, String)>> {
    match origem {
        None => Some(Vec::new()),
        Some(o) if origem_do_app(o) => Some(vec![
            ("access-control-allow-origin", o.trim().to_string()),
            ("vary", "Origin".to_string()),
        ]),
        Some(_) => None,
    }
}

/// Cabeçalhos extras do preflight (`OPTIONS /p`) para a origem já aceita.
pub fn preflight(
    cors: Vec<(&'static str, String)>,
    pediu_rede_privada: bool,
) -> Vec<(&'static str, String)> {
    let mut extras = cors;
    extras.push((
        "access-control-allow-methods",
        "GET, HEAD, OPTIONS".to_string(),
    ));
    extras.push(("access-control-allow-headers", "Range".to_string()));
    if pediu_rede_privada {
        extras.push(("access-control-allow-private-network", "true".to_string()));
    }
    extras
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn sem_origem_nao_manda_cors() {
        assert!(permitir(None).unwrap().is_empty());
    }

    // scenario: SC-e01s02-P0-05
    #[test]
    fn origens_do_app_sao_ecoadas() {
        for origem in [
            "tauri://localhost",
            "http://tauri.localhost",
            "https://tauri.localhost",
        ] {
            let c = permitir(Some(origem)).unwrap();
            assert_eq!(c[0], ("access-control-allow-origin", origem.to_string()));
            assert_eq!(c[1].0, "vary");
        }
    }

    // scenario: SC-e01s02-P0-05
    #[test]
    fn origem_estranha_e_recusada_e_nunca_vira_curinga() {
        for origem in ["https://atacante.example", "http://localhost:3000", "*"] {
            assert!(permitir(Some(origem)).is_none(), "{origem}");
        }
    }
}
