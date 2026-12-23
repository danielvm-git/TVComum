//! Reescrita de playlists HLS (`.m3u8`) na ponte, com paridade a `orsay/ponte.py`.
//!
//! Só playlists válidas (`#EXTM3U` + `#EXT-X-`) até `MAX_PLAYLIST` (8 MiB) são reescritas;
//! listas `.m3u` comuns e streams binários passam intactos.

use futures_util::StreamExt;
use reqwest::Url;

pub const SNIFF: usize = 64 * 1024;
pub const MAX_PLAYLIST: usize = 8 * 1024 * 1024;

/// Lê pedaços do fluxo até atingir `limite` bytes ou EOF; devolve `true` se o fluxo acabou.
pub async fn ler_ate<S, E>(fluxo: &mut S, buf: &mut Vec<u8>, limite: usize) -> bool
where
    S: futures_util::Stream<Item = Result<axum::body::Bytes, E>> + Unpin,
{
    while buf.len() < limite {
        match fluxo.next().await {
            Some(Ok(pedaco)) => buf.extend_from_slice(&pedaco),
            Some(Err(_)) | None => return true,
        }
    }
    false
}

/// Como `ler_ate`, mas desiste depois de `prazo` (devolve `None` quando o prazo estoura).
pub async fn ler_ate_com_prazo<S, E>(
    fluxo: &mut S,
    buf: &mut Vec<u8>,
    limite: usize,
    prazo: std::time::Duration,
) -> Option<bool>
where
    S: futures_util::Stream<Item = Result<axum::body::Bytes, E>> + Unpin,
{
    tokio::time::timeout(prazo, ler_ate(fluxo, buf, limite))
        .await
        .ok()
}

/// Parâmetros extras preservados ao reembrulhar URLs de sub-playlists e segmentos.
pub struct Extras {
    pub ua: Option<String>,
    pub referencia: Option<String>,
}

/// Dica de que o pedido pode trazer uma playlist HLS (`hls=1` ou caminho `.m3u8`/`.m3u`).
pub fn dica_playlist(url: &str, parametro_hls: bool) -> bool {
    if parametro_hls {
        return true;
    }
    let caminho = Url::parse(url)
        .map(|u| u.path().to_ascii_lowercase())
        .unwrap_or_default();
    caminho.ends_with(".m3u8") || caminho.ends_with(".m3u")
}

/// O cabeçalho `Content-Type` indica playlist MPEGURL?
pub fn tipo_mpegurl(cabecalhos: &[(String, String)]) -> bool {
    cabecalhos
        .iter()
        .any(|(n, v)| n == "content-type" && v.to_ascii_lowercase().contains("mpegurl"))
}

/// Confirma se os primeiros bytes pertencem a uma playlist HLS (e não a uma lista `.m3u`).
pub fn eh_playlist(inicio: &[u8]) -> bool {
    let sem_bom = inicio.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(inicio);
    let aparado = sem_bom
        .iter()
        .position(|b| !b.is_ascii_whitespace())
        .map_or(&[][..], |i| &sem_bom[i..]);
    aparado.starts_with(b"#EXTM3U") && contem(aparado, b"#EXT-X-")
}

fn contem(palheiro: &[u8], agulha: &[u8]) -> bool {
    palheiro.windows(agulha.len()).any(|w| w == agulha)
}

/// Reescreve todas as URIs de uma playlist HLS para passarem pela ponte (`base/p?u=...`).
pub fn reescrever(texto: &str, url_final: &Url, base: &str, extras: &Extras) -> String {
    let mut saida = Vec::new();
    let mut proxima_eh_playlist = false;
    for linha in texto.lines() {
        let (nova, playlist) = linha_reescrita(linha, proxima_eh_playlist, url_final, base, extras);
        saida.push(nova);
        proxima_eh_playlist = playlist;
    }
    let mut corpo = saida.join("\n");
    corpo.push('\n');
    corpo
}

/// Traduz uma linha: diretiva HLS reescreve `URI="..."`; endereço é reembrulhado (`playlist` diz
/// se a linha seguinte é uma playlist, o que liga `hls=1`).
fn linha_reescrita(
    linha: &str,
    proxima: bool,
    url_final: &Url,
    base: &str,
    extras: &Extras,
) -> (String, bool) {
    let aparada = linha.trim();
    if aparada.is_empty() {
        return (linha.to_string(), proxima);
    }
    if aparada.starts_with('#') {
        let aninhada =
            aparada.starts_with("#EXT-X-MEDIA") || aparada.starts_with("#EXT-X-I-FRAME-STREAM-INF");
        return (
            reescrever_uris_tag(linha, url_final, base, extras, aninhada),
            aparada.starts_with("#EXT-X-STREAM-INF"),
        );
    }
    (
        resolver_e_embrulhar(aparada, url_final, base, extras, proxima),
        false,
    )
}

/// Substitui ocorrências de `URI="..."` em diretivas HLS (`#EXT-X-KEY`, `#EXT-X-MEDIA`, etc.).
fn reescrever_uris_tag(
    linha: &str,
    url_final: &Url,
    base: &str,
    extras: &Extras,
    eh_hls: bool,
) -> String {
    let mut out = String::with_capacity(linha.len());
    let mut resto = linha;
    while let Some((antes, valor, apos)) = cortar_uri(resto) {
        out.push_str(antes);
        out.push_str(&resolver_e_embrulhar(
            valor, url_final, base, extras, eh_hls,
        ));
        out.push('"');
        resto = apos;
    }
    out.push_str(resto);
    out
}

/// Corta a próxima ocorrência de `URI="..."`: (antes, valor, depois das aspas).
fn cortar_uri(resto: &str) -> Option<(&str, &str, &str)> {
    let pos = resto.find("URI=\"")?;
    let (antes, depois) = resto.split_at(pos + 5);
    let fim = depois.find('"')?;
    let (valor, apos) = depois.split_at(fim);
    Some((antes, valor, &apos[1..]))
}

fn resolver_e_embrulhar(
    bruta: &str,
    url_final: &Url,
    base: &str,
    extras: &Extras,
    eh_hls: bool,
) -> String {
    let Ok(alvo) = url_final.join(bruta) else {
        return bruta.to_string();
    };
    embrulhar(base, &alvo, extras, eh_hls)
}

/// Monta `<base>/p?u=<alvo>[&ua=...][&ref=...][&hls=1]`.
pub fn embrulhar(base: &str, alvo: &Url, extras: &Extras, eh_hls: bool) -> String {
    let Ok(mut ponte) = Url::parse(&format!("{base}/p")) else {
        return alvo.to_string();
    };
    let marcar_hls = eh_hls || alvo.path().to_ascii_lowercase().ends_with(".m3u8");
    {
        let mut q = ponte.query_pairs_mut();
        q.append_pair("u", alvo.as_str());
        if let Some(ua) = extras.ua.as_deref().filter(|s| !s.is_empty()) {
            q.append_pair("ua", ua);
        }
        if let Some(rf) = extras.referencia.as_deref().filter(|s| !s.is_empty()) {
            q.append_pair("ref", rf);
        }
        if marcar_hls {
            q.append_pair("hls", "1");
        }
    }
    ponte.to_string()
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn detecta_playlist_hls_e_ignora_lista_m3u_ou_binario() {
        assert!(eh_playlist(b"#EXTM3U\n#EXT-X-VERSION:3\nseg.ts\n"));
        assert!(eh_playlist(
            b"\xef\xbb\xbf  \n#EXTM3U\n#EXT-X-TARGETDURATION:6\n"
        ));
        assert!(!eh_playlist(
            b"#EXTM3U\n#EXTINF:-1,Canal\nhttps://a/b.m3u8\n"
        ));
        assert!(!eh_playlist(b"G@\x00\x12binario mpegts"));
    }

    #[test]
    fn reescreve_master_com_relativo_absoluto_e_uri_em_tag() {
        let base_url = Url::parse("https://cdn.example/live/master.m3u8").unwrap();
        let extras = Extras {
            ua: Some("Agente".into()),
            referencia: Some("https://ref.test/".into()),
        };
        let texto = "#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,URI=\"audio/pt.m3u8\"\n#EXT-X-STREAM-INF:BANDWIDTH=1\nlow/index.m3u8\n";
        let out = reescrever(texto, &base_url, "http://127.0.0.1:9999", &extras);
        assert!(out.contains("URI=\"http://127.0.0.1:9999/p?u=https%3A%2F%2Fcdn.example%2Flive%2Faudio%2Fpt.m3u8&ua=Agente&ref=https%3A%2F%2Fref.test%2F&hls=1\""), "{out}");
        assert!(out.contains("\nhttp://127.0.0.1:9999/p?u=https%3A%2F%2Fcdn.example%2Flive%2Flow%2Findex.m3u8&ua=Agente&ref=https%3A%2F%2Fref.test%2F&hls=1\n"), "{out}");
    }

    #[test]
    fn reescreve_media_sem_marcar_segmento_ts_como_hls() {
        let base_url = Url::parse("https://cdn.example/live/low/index.m3u8").unwrap();
        let extras = Extras {
            ua: None,
            referencia: None,
        };
        let texto = "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"\n#EXTINF:4,\nseg1.ts\n";
        let out = reescrever(texto, &base_url, "http://127.0.0.1:9999", &extras);
        assert!(out.contains("URI=\"http://127.0.0.1:9999/p?u=https%3A%2F%2Fcdn.example%2Flive%2Flow%2Fkey.bin\""), "{out}");
        assert!(
            out.contains(
                "\nhttp://127.0.0.1:9999/p?u=https%3A%2F%2Fcdn.example%2Flive%2Flow%2Fseg1.ts\n"
            ),
            "{out}"
        );
        assert!(!out.contains("hls=1"), "{out}");
    }
}
