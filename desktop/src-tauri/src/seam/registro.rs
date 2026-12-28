//! Registro do app: cada evento vira uma linha JSON no stderr e, depois de `abrir`, num arquivo.

use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const NOME_DO_ARQUIVO: &str = "tvcomum.log";
/// Acima disso o arquivo vira `tvcomum.log.1` e um novo começa.
pub const TAMANHO_MAXIMO: u64 = 2 * 1024 * 1024;

struct Arquivo {
    caminho: PathBuf,
    saida: File,
    tamanho: u64,
}

static ARQUIVO: Mutex<Option<Arquivo>> = Mutex::new(None);

/// Passa a gravar também em `<pasta>/tvcomum.log`; devolve o caminho do arquivo.
pub fn abrir(pasta: &Path) -> std::io::Result<PathBuf> {
    std::fs::create_dir_all(pasta)?;
    let caminho = pasta.join(NOME_DO_ARQUIVO);
    let novo = abrir_arquivo(caminho.clone())?;
    if let Ok(mut atual) = ARQUIVO.lock() {
        *atual = Some(novo);
    }
    Ok(caminho)
}

fn abrir_arquivo(caminho: PathBuf) -> std::io::Result<Arquivo> {
    let saida = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&caminho)?;
    let tamanho = saida.metadata()?.len();
    Ok(Arquivo {
        caminho,
        saida,
        tamanho,
    })
}

/// Guarda o arquivo cheio como `.1` (apagando o anterior) e abre um vazio.
fn girar(arquivo: &mut Arquivo) -> std::io::Result<()> {
    std::fs::rename(&arquivo.caminho, arquivo.caminho.with_extension("log.1"))?;
    *arquivo = abrir_arquivo(arquivo.caminho.clone())?;
    Ok(())
}

/// Grava a linha no arquivo; falha de disco nunca derruba a ponte.
fn gravar(linha: &str) {
    let Ok(mut atual) = ARQUIVO.lock() else {
        return;
    };
    let Some(arquivo) = atual.as_mut() else {
        return;
    };
    if arquivo.tamanho > TAMANHO_MAXIMO && girar(arquivo).is_err() {
        return;
    }
    if writeln!(arquivo.saida, "{linha}").is_ok() {
        arquivo.tamanho += linha.len() as u64 + 1;
    }
}

/// Linha de log em JSON (uma linha) — `level`, `timestamp`, `message`, `evento`, `url`, `status`, `motivo`.
/// A URL perde o que vem depois do `?` (pode ser um token) e é truncada em 120 caracteres.
pub fn linha_json(
    nivel: &str,
    evento: &str,
    url: &str,
    status: Option<u16>,
    motivo: &str,
) -> String {
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let sem_parametros = url.split('?').next().unwrap_or("");
    let curta: String = sem_parametros.chars().take(120).collect();
    format!(
        "{{\"level\":\"{}\",\"timestamp\":{},\"message\":\"{}\",\"evento\":\"{}\",\"url\":\"{}\",\"status\":{},\"motivo\":\"{}\"}}",
        escapar(nivel),
        ms,
        escapar(evento),
        escapar(evento),
        escapar(&curta),
        status.map(|s| s.to_string()).unwrap_or_else(|| "null".into()),
        escapar(motivo),
    )
}

/// Escreve a linha JSON no stderr e no arquivo de log.
pub fn log_json(nivel: &str, evento: &str, url: &str, status: Option<u16>, motivo: &str) {
    let linha = linha_json(nivel, evento, url, status, motivo);
    eprintln!("{linha}");
    gravar(&linha);
}

fn escapar(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(char::is_control, " ")
}

#[cfg(test)]
mod testes {
    use super::*;

    // scenario: SC-e01s02-P1-08
    #[test]
    fn linha_json_tem_os_campos_obrigatorios() {
        let l = linha_json(
            "warn",
            "recusado",
            "http://exemplo.test/1",
            Some(403),
            "endereco",
        );
        for campo in [
            "\"level\":\"warn\"",
            "\"timestamp\":",
            "\"message\":\"recusado\"",
            "\"evento\":\"recusado\"",
            "\"status\":403",
            "\"motivo\":\"endereco\"",
        ] {
            assert!(l.contains(campo), "faltou {campo} em {l}");
        }
        assert!(linha_json("warn", "x", "", None, "").contains("\"status\":null"));
        assert!(linha_json("warn", "x", "http://a/\"b\"", None, "").contains("\\\"b\\\""));
        let longa = "a".repeat(200);
        let truncada = linha_json("warn", "x", &longa, None, "");
        let url_campo = truncada
            .split("\"url\":\"")
            .nth(1)
            .and_then(|r| r.split('"').next())
            .unwrap_or("");
        assert_eq!(url_campo.len(), 120, "{truncada}");
    }

    #[test]
    fn linha_json_nao_leva_os_parametros_do_endereco() {
        let l = linha_json("warn", "x", "http://a.test/v.m3u8?token=segredo", None, "");
        assert!(l.contains("\"url\":\"http://a.test/v.m3u8\""), "{l}");
        assert!(!l.contains("segredo"));
    }

    #[test]
    fn grava_no_arquivo_e_gira_quando_enche() {
        let pasta = std::env::temp_dir().join(format!("tvcomum-log-{}", std::process::id()));
        let caminho = abrir(&pasta).expect("abrir o log");
        std::fs::write(&caminho, "x".repeat(TAMANHO_MAXIMO as usize + 1)).expect("encher");
        abrir(&pasta).expect("reabrir o log");
        log_json("warn", "depois_de_girar", "", None, "");
        let novo = std::fs::read_to_string(&caminho).expect("ler o log");
        assert!(novo.contains("depois_de_girar"));
        assert!(novo.len() < 100_000);
        assert!(caminho.with_extension("log.1").is_file());
        let _ = std::fs::remove_dir_all(pasta);
    }
}
