# Revisão de segurança — S2 a S5 (diff sobre feat/desktop)

Revisão feita pelo próprio autor do diff; não é uma revisão independente.

- Overlay (e02): só reescreve `src` de mídia para `/p?u=<url codificada>`; a ponte continua aplicando IP público, IP fixado e esquema http/https. Passa a haver mais tráfego pela ponte, sem novo destino permitido.
- Ponte (e04): a vaga passa a pertencer à tarefa de envio; cliente parado por 60 s perde a conexão (T-08). Sem mudança de CORS, `Host` ou faixas de IP.
- CI (e05): `permissions: contents: read`; ações de terceiros por tag (`pnpm/action-setup@v4`, além das já usadas). A porta de depuração do WebView2 só existe no binário compilado com a feature `smoke-cdp`, usado pelo smoke do CI; os instaladores são gerados sem ela.
