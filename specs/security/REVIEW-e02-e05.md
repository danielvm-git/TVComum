# Revisão de segurança — S2 a S5 (diff sobre feat/desktop)

Revisão feita pelo próprio autor do diff; a revisão independente (dupla-cega) das S2–S5 está em
`specs/verifications/REVIEW-S2-S5-A.md` e `REVIEW-S2-S5-B.md`.

- Overlay (e02): só reescreve `src` de mídia para `/p?u=<url codificada>`; a ponte continua aplicando IP público, IP fixado e esquema http/https. Passa a haver mais tráfego pela ponte, sem novo destino permitido.
- Ponte (e04): a vaga passa a pertencer à tarefa de envio; cliente parado por 60 s perde a conexão (T-08). Sem mudança de CORS, `Host` ou faixas de IP.
- CI (e05): `permissions: contents: read`; ações de terceiros por tag (`pnpm/action-setup@v4`, além das já usadas). A porta de depuração do WebView2 (9222) só existe com a **feature de compilação** `smoke-cdp` (`desktop/src-tauri/Cargo.toml`: `smoke-cdp = []`, sem `default`) e `#[cfg(all(windows, feature = "smoke-cdp"))]` em `desktop/src-tauri/src/lib.rs`, que passa `additional_browser_args` ao wry (os dois primeiros argumentos repetem os padrões do wry, que essa chamada substitui). Variável de ambiente e registro do Windows **não** funcionam com o wry (foi o achado do BUG-005). O job `package` gera e envia os instaladores **antes** de recompilar com a feature, e o binário de smoke não é publicado como artefato. Em release normal a feature não é ligada, então a porta 9222 não existe.

- **Sniff HLS com prazo (revisão A, rodada 2)**: se o upstream goteja e o prazo do cliente estoura
  no meio do *sniff*, a resposta é **502** em texto puro (com CORS) — a playlist parcial não é
  repassada crua, porque o hls.js buscaria os pedaços fora da ponte (fora da fixação de IP). Se a
  playlist já terminou dentro do prazo, é reescrita normal; se nunca foi playlist, o prefixo lido
  segue para o cliente como antes.
