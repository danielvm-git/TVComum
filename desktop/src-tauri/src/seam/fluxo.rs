//! Entrega do corpo em fluxo: a vaga da ponte pertence à tarefa que envia os pedaços
//! (se o cliente fechar, ou ficar `prazo` sem ler, a tarefa termina e a vaga volta — T-08).

use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use futures_util::{stream, StreamExt};
use tokio::sync::{mpsc, OwnedSemaphorePermit, Semaphore};

/// Vaga ocupada por um pedido: volta ao semáforo quando o valor é descartado.
pub struct Vaga {
    _permissao: OwnedSemaphorePermit,
    pub prazo: Duration,
}

impl Vaga {
    /// Reserva uma vaga do semáforo com o prazo de cliente dado (ou `None` se não houver).
    pub fn pegar(vagas: &Arc<Semaphore>, prazo: Duration) -> Option<Vaga> {
        vagas.clone().try_acquire_owned().ok().map(|p| Vaga {
            _permissao: p,
            prazo,
        })
    }
}

/// Corpo da resposta: vazio no HEAD, senão o prefixo já lido seguido do resto do upstream.
pub fn corpo_de(prefixo: Vec<u8>, corpo: reqwest::Response, eh_head: bool, vaga: Vaga) -> Body {
    if eh_head {
        return Body::empty();
    }
    Body::from_stream(combinar_fluxo(prefixo, corpo.bytes_stream(), vaga))
}

/// Passa o fluxo adiante por uma tarefa própria, que segura a vaga.
pub fn combinar_fluxo<S>(
    prefixo: Vec<u8>,
    fluxo: S,
    vaga: Vaga,
) -> impl futures_util::Stream<Item = Result<axum::body::Bytes, std::io::Error>>
where
    S: futures_util::Stream<Item = Result<axum::body::Bytes, reqwest::Error>> + Send + 'static,
{
    let (envio, recebe) = mpsc::channel(4);
    let inicio = (!prefixo.is_empty()).then(|| Ok(axum::body::Bytes::from(prefixo)));
    let fluxo = stream::iter(inicio).chain(fluxo.map(|r| r.map_err(std::io::Error::other)));
    tokio::spawn(tarefa_de_envio(fluxo, envio, vaga));
    stream::unfold(
        recebe,
        |mut r| async move { r.recv().await.map(|p| (p, r)) },
    )
}

/// Empurra os pedaços para o cliente até o fluxo acabar, o cliente fechar ou o prazo vencer.
async fn tarefa_de_envio<S>(
    fluxo: S,
    envio: mpsc::Sender<Result<axum::body::Bytes, std::io::Error>>,
    vaga: Vaga,
) where
    S: futures_util::Stream<Item = Result<axum::body::Bytes, std::io::Error>>,
{
    let mut fluxo = std::pin::pin!(fluxo);
    loop {
        let pedaco = tokio::select! {
            p = fluxo.next() => p,
            _ = envio.closed() => None,
        };
        let Some(pedaco) = pedaco else { break };
        if envio.send_timeout(pedaco, vaga.prazo).await.is_err() {
            break;
        }
    }
}
