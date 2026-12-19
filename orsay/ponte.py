#!/usr/bin/env python3
"""
Ponte para TVs Samsung antigas (Orsay, 2012-2014): serve o TVComum e o AcervoTV.

Essas TVs muitas vezes não conseguem abrir as conexões seguras (HTTPS) de hoje.
Este programa roda no computador, recebe os pedidos da TV em HTTP simples e os
repassa à internet:

  /p?u=<endereço>     qualquer endereço http(s): listas de canais, rádios, logotipos
                      e streams. Playlists HLS (.m3u8) são reescritas para que cada
                      pedaço do vídeo também passe pela ponte. Parâmetros opcionais:
                      ua=<user-agent> e ref=<referer> para canais que exigem isso.
  /advancedsearch.php, /metadata/, /services/, /download/
                      repassados a https://archive.org (o que o AcervoTV usa).

Uso:
    python3 ponte.py            # escuta na porta 8090
    python3 ponte.py 9000       # outra porta

Depois ponha o endereço mostrado na tela em js/config.js de cada app no pendrive:
    TVComum/js/config.js:  var TVCOMUM_CONFIG = { ponte: 'http://192.168.0.10:8090' };
    AcervoTV/js/config.js: ponte: 'http://192.168.0.10:8090'
A TV e o computador precisam estar na mesma rede, com o computador ligado.
Por segurança a ponte não acessa endereços da sua rede local, só a internet.
"""
import ipaddress
import os
import re
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ARCHIVE = os.environ.get('ACERVO_UPSTREAM', 'https://archive.org')
ARCHIVE_PATHS = ('/advancedsearch.php', '/metadata/', '/services/', '/download/')
ALLOW_LOCAL = os.environ.get('PONTE_ALLOW_LOCAL') == '1'   # só para testes
PASS_HEADERS = ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges', 'Last-Modified', 'ETag', 'icy-name', 'icy-br', 'icy-genre')
DEFAULT_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
HLS_TYPES = ('mpegurl', 'm3u')


def is_public(host):
    """Recusa endereços da rede local, para a ponte não virar porta de entrada para ela."""
    if ALLOW_LOCAL:
        return True
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return True   # deixa o erro de DNS aparecer adiante
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split('%')[0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            return False
    return True


def looks_hls(url, ctype):
    path = urllib.parse.urlparse(url).path.lower()
    return path.endswith('.m3u8') or any(t in (ctype or '').lower() for t in HLS_TYPES)


class Ponte(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    # ------------------------------------------------------------ montagem de endereços
    def _base(self):
        return 'http://' + (self.headers.get('Host') or '%s:%d' % self.server.server_address)

    def _wrap(self, url, extra):
        q = {'u': url}
        q.update(extra)
        if urllib.parse.urlparse(url).path.lower().endswith('.m3u8'):
            q['hls'] = '1'
        return self._base() + '/p?' + urllib.parse.urlencode(q)

    def _rewrite_playlist(self, text, final_url, extra):
        out = []
        next_is_variant = False
        for line in text.splitlines():
            s = line.strip()
            if not s:
                out.append(line)
                continue
            if s.startswith('#'):
                if s.startswith('#EXT-X-STREAM-INF') or s.startswith('#EXT-X-I-FRAME-STREAM-INF'):
                    next_is_variant = s.startswith('#EXT-X-STREAM-INF')

                def sub(m):
                    absu = urllib.parse.urljoin(final_url, m.group(1))
                    return 'URI="%s"' % self._wrap(absu, dict(extra, **({'hls': '1'} if ('#EXT-X-MEDIA' in s or 'I-FRAME' in s) else {})))
                out.append(re.sub(r'URI="([^"]+)"', sub, line))
                continue
            absu = urllib.parse.urljoin(final_url, s)
            ex = dict(extra)
            if next_is_variant:
                ex['hls'] = '1'
            out.append(self._wrap(absu, ex))
            next_is_variant = False
        return '\n'.join(out) + '\n'

    # ------------------------------------------------------------ repasse
    def _send_error_text(self, code, msg):
        body = msg.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def _route(self, head_only=False):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/p':
            q = urllib.parse.parse_qs(parsed.query)
            url = (q.get('u') or [''])[0]
            target = urllib.parse.urlparse(url)
            if target.scheme not in ('http', 'https') or not target.hostname:
                return self._send_error_text(400, 'endereço inválido')
            if not is_public(target.hostname):
                return self._send_error_text(403, 'a ponte não acessa a rede local')
            extra = {}
            for k in ('ua', 'ref'):
                if q.get(k):
                    extra[k] = q[k][0]
            headers = {'User-Agent': extra.get('ua') or DEFAULT_UA}
            if extra.get('ref'):
                headers['Referer'] = extra['ref']
            return self._forward(url, headers, head_only, extra, force_hls=q.get('hls') == ['1'])
        if parsed.path == '/':
            return self._send_error_text(200, 'Ponte da TV no ar.')
        if any(self.path.startswith(p) for p in ARCHIVE_PATHS):
            return self._forward(ARCHIVE + self.path, {'User-Agent': 'AcervoTV-ponte/1.1'}, head_only, None, False)
        return self._send_error_text(404, 'caminho não permitido')

    def _forward(self, url, headers, head_only, extra, force_hls):
        if self.headers.get('Range'):
            headers['Range'] = self.headers['Range']
        req = urllib.request.Request(url, headers=headers, method='HEAD' if head_only else 'GET')
        try:
            resp = urllib.request.urlopen(req, timeout=30)
        except urllib.error.HTTPError as e:
            resp = e
        except Exception as e:  # rede fora, DNS, certificado etc.
            return self._send_error_text(502, 'falha ao buscar %s: %s' % (url, e))
        try:
            status = resp.status if hasattr(resp, 'status') else resp.code
            ctype = resp.headers.get('Content-Type', '')
            final_url = resp.geturl() if hasattr(resp, 'geturl') else url
            if extra is not None and status == 200 and not head_only and (force_hls or looks_hls(final_url, ctype)):
                raw = resp.read(4 * 1024 * 1024)
                text = raw.decode('utf-8', 'replace')
                if text.lstrip('\ufeff').startswith('#EXTM3U'):
                    body = self._rewrite_playlist(text, final_url, extra).encode('utf-8')
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                    self.send_header('Content-Length', str(len(body)))
                    self.send_header('Cache-Control', 'no-cache')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(body)
                    return
                # não era playlist: devolve como veio
                self.send_response(status)
                self.send_header('Content-Type', ctype or 'application/octet-stream')
                self.send_header('Content-Length', str(len(raw)))
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(raw)
                return
            self.send_response(status)
            for h in PASS_HEADERS:
                v = resp.headers.get(h)
                if v:
                    self.send_header(h, v)
            self.send_header('Access-Control-Allow-Origin', '*')
            if not resp.headers.get('Content-Length'):
                # rádio e TS ao vivo não têm fim: a conexão fecha quando a TV parar
                self.send_header('Connection', 'close')
                self.close_connection = True
            self.end_headers()
            if head_only:
                return
            while True:
                chunk = resp.read(64 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass  # a TV fechou a conexão (trocou de canal, saiu do player)
        finally:
            try:
                resp.close()
            except Exception:
                pass

    def do_GET(self):
        self._route()

    def do_HEAD(self):
        self._route(head_only=True)

    def log_message(self, fmt, *args):
        sys.stderr.write('%s  %s\n' % (self.address_string(), (fmt % args)[:200]))


def local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.0.2.1', 9))   # não envia nada; só descobre a interface da rede local
        return s.getsockname()[0]
    except Exception:
        return '127.0.0.1'
    finally:
        s.close()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8090
    srv = ThreadingHTTPServer(('0.0.0.0', port), Ponte)
    srv.daemon_threads = True
    addr = 'http://%s:%d' % (local_ip(), port)
    print('Ponte da TV no ar (TVComum e AcervoTV).')
    print('Endereço para os arquivos js/config.js no pendrive:  %s' % addr)
    print('Ctrl+C para parar.')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
