# Security Plan — desktop network seam

Pending S4. Invariants carried from `orsay/ponte.py` (reference: README § Riscos conhecidos):

- Network seam MUST fetch public internet addresses only.
- Network seam MUST pin each resolved IP across redirects (blocks DNS rebinding).
- Network seam MUST NOT add `Access-Control-Allow-Origin` headers that open responses to other sites.
- Network seam MUST limit concurrent connections.
- Network seam MUST NOT reveal network details in error messages.
- HLS playlist rewrite MUST apply only to real HLS playlists; other responses pass through.
