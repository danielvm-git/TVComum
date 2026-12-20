#!/usr/bin/env python3
"""
Ponte para TVs Samsung antigas (Orsay, 2012-2014): serve o TVComum e o AcervoTV.

Essas TVs muitas vezes não conseguem abrir as conexões seguras (HTTPS) de hoje.
Este programa roda no computador, recebe os pedidos da TV em HTTP simples e os
repassa à internet:

  /p?u=<endereço>     qualquer endereço http(s) da internet: listas de canais, rádios,
                      logotipos e streams. Playlists HLS são reescritas para que cada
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

Segurança, sem senha nem cadastro:
  - a ponte só busca endereços da internet. Cada endereço (inclusive os de cada
    redirecionamento) é resolvido uma vez, conferido e conectado nesse mesmo IP, então
    nem redirecionamentos nem truques de DNS a fazem chegar ao roteador, a câmeras ou
    a outros aparelhos da casa;
  - pedidos feitos por páginas da web (com Origin ou Sec-Fetch-Site de outro site) ou
    com um nome de host estranho são recusados. A TV não manda nada disso (no máximo
    Origin "null" ou "file://", que são aceitos);
  - as respostas não liberam a leitura por outros sites (sem Access-Control-Allow-Origin);
  - mensagens de erro não dizem o que aconteceu na rede, e há limite de conexões.
"""
import http.client
import ipaddress
import os
import re
import socket
import ssl
import sys
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ARCHIVE = os.environ.get('ACERVO_UPSTREAM', 'https://archive.org')
ARCHIVE_PATHS = ('/advancedsearch.php', '/metadata/', '/services/', '/download/')
# só para os testes automáticos: IPs tratados como se fossem da internet
TEST_PUBLIC = set(filter(None, os.environ.get('PONTE_TEST_PUBLIC', '').split(',')))
PASS_HEADERS = ('Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges', 'Last-Modified', 'ETag',
                'icy-name', 'icy-br', 'icy-genre', 'icy-metaint')
DEFAULT_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
UPSTREAM_TIMEOUT = 30
CLIENT_TIMEOUT = 60
MAX_CONNECTIONS = 24
MAX_REDIRECTS = 5
SNIFF = 64 * 1024              # o que se lê para saber se a resposta é uma playlist HLS
MAX_PLAYLIST = 8 * 1024 * 1024  # playlist HLS maior que isso passa sem reescrita
REDIRECT_CODES = (301, 302, 303, 307, 308)
TLS = ssl.create_default_context()


class Refused(Exception):
    """Endereço que a ponte não busca (rede local, esquema estranho, redirecionamentos demais)."""


# ---------------------------------------------------------------- endereços

def global_ip(ip_text):
    if ip_text in TEST_PUBLIC:
        return True
    ip = ipaddress.ip_address(ip_text.split('%')[0])
    if ip.version == 6 and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global


def resolve(host, port):
    """Resolve o nome uma única vez. Recusa se qualquer endereço dele não for da internet."""
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise OSError('DNS falhou para %s' % host)
    ips = []
    for info in infos:
        ip = info[4][0]
        if not global_ip(ip):
            raise Refused('endereço da rede local')
        ips.append(ip)
    if not ips:
        raise OSError('DNS sem resposta para %s' % host)
    return ips[0]


class PinnedHTTP(http.client.HTTPConnection):
    """Conecta no IP já conferido, mas fala com o servidor usando o nome original."""

    def __init__(self, host, port, ip):
        super().__init__(host, port, timeout=UPSTREAM_TIMEOUT)
        self._ip = ip

    def connect(self):
        self.sock = socket.create_connection((self._ip, self.port), self.timeout)


class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, host, port, ip):
        super().__init__(host, port, timeout=UPSTREAM_TIMEOUT, context=TLS)
        self._ip = ip

    def connect(self):
        sock = socket.create_connection((self._ip, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)  # certificado conferido pelo nome


def fetch(url, headers, method='GET'):
    """Busca seguindo redirecionamentos, conferindo cada um. Devolve (resposta, conexão, url final)."""
    for _ in range(MAX_REDIRECTS + 1):
        parts = urllib.parse.urlsplit(url)
        if parts.scheme not in ('http', 'https') or not parts.hostname:
            raise Refused('esquema não permitido')
        https = parts.scheme == 'https'
        port = parts.port or (443 if https else 80)
        ip = resolve(parts.hostname, port)
        conn = (PinnedHTTPS if https else PinnedHTTP)(parts.hostname, port, ip)
        path = (parts.path or '/') + ('?' + parts.query if parts.query else '')
        conn.request(method, path, headers=headers)
        resp = conn.getresponse()
        location = resp.getheader('Location')
        if resp.status in REDIRECT_CODES and location:
            resp.close()
            conn.close()
            url = urllib.parse.urljoin(url, location)
            if resp.status == 303:
                method = 'GET'
            headers = {k: v for k, v in headers.items() if k != 'Range'} if resp.status == 303 else headers
            continue
        return resp, conn, url
    raise Refused('redirecionamentos demais')


def is_hls_playlist(head):
    text = head.lstrip(b'\xef\xbb\xbf').lstrip()
    return text.startswith(b'#EXTM3U') and b'#EXT-X-' in text


def tv_origin(origin):
    """Origens que a TV pode mandar: nenhuma, "null", "file://" (app aberto do pendrive) ou um endereço local.
    Uma página da internet nunca tem essas origens."""
    if origin in ('null', 'file://', ''):
        return True
    m = re.match(r'^https?://(\[[0-9a-fA-F:.]+\]|[^:/]+)(?::\d+)?$', origin)
    if not m:
        return False
    host = m.group(1).strip('[]').lower()
    if host == 'localhost':
        return True
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_private or ip.is_loopback


def local_names():
    names = {'localhost'}
    for n in (socket.gethostname(), socket.getfqdn()):
        n = (n or '').lower().rstrip('.')
        if n:
            names.update({n, n.split('.')[0], n.split('.')[0] + '.local', n.split('.')[0] + '.lan'})
    return names


LOCAL_NAMES = local_names()


# ---------------------------------------------------------------- servidor

class Ponte(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = CLIENT_TIMEOUT

    def _client_ok(self):
        origin = self.headers.get('Origin')
        if origin is not None and not tv_origin(origin.strip()):
            return False                         # pedido feito por uma página de outro site
        site = self.headers.get('Sec-Fetch-Site')
        if site is not None and site not in ('none', 'same-origin'):
            return False
        host = (self.headers.get('Host') or '').strip().lower()
        if not host:
            return True                          # clientes HTTP/1.0 antigos não mandam Host
        m = re.match(r'^\[([0-9a-f:.]+)\](?::\d+)?$', host) or re.match(r'^([^:]+)(?::\d+)?$', host)
        if not m:
            return False
        name = m.group(1)
        try:
            ipaddress.ip_address(name)
            return True
        except ValueError:
            return name in LOCAL_NAMES           # nome de outro site = DNS rebinding

    def _base(self):
        return 'http://' + (self.headers.get('Host') or '%s:%d' % self.server.server_address[:2])

    def _wrap(self, url, extra, hls=False):
        q = {'u': url}
        q.update(extra)
        if hls or urllib.parse.urlsplit(url).path.lower().endswith('.m3u8'):
            q['hls'] = '1'
        return self._base() + '/p?' + urllib.parse.urlencode(q)

    def _rewrite_playlist(self, text, final_url, extra):
        out = []
        next_is_playlist = False
        for line in text.splitlines():
            s = line.strip()
            if not s:
                out.append(line)
                continue
            if s.startswith('#'):
                next_is_playlist = s.startswith('#EXT-X-STREAM-INF')
                nested = s.startswith('#EXT-X-MEDIA') or s.startswith('#EXT-X-I-FRAME-STREAM-INF')

                def sub(m):
                    return 'URI="%s"' % self._wrap(urllib.parse.urljoin(final_url, m.group(1)), extra, hls=nested)
                out.append(re.sub(r'URI="([^"]+)"', sub, line))
                continue
            out.append(self._wrap(urllib.parse.urljoin(final_url, s), extra, hls=next_is_playlist))
            next_is_playlist = False
        return '\n'.join(out) + '\n'

    def _plain(self, code, msg):
        body = msg.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def _route(self):
        if not self._client_ok():
            return self._plain(403, 'pedido recusado')
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path == '/p':
            q = urllib.parse.parse_qs(parsed.query)
            url = (q.get('u') or [''])[0]
            extra = {k: q[k][0] for k in ('ua', 'ref') if q.get(k)}
            headers = {'User-Agent': extra.get('ua') or DEFAULT_UA}
            if extra.get('ref'):
                headers['Referer'] = extra['ref']
            playlist_hint = q.get('hls') == ['1'] or urllib.parse.urlsplit(url).path.lower().endswith(('.m3u8', '.m3u'))
            return self._forward(url, headers, extra, playlist_hint)
        if parsed.path == '/':
            return self._plain(200, 'Ponte da TV no ar.')
        if parsed.path.startswith(ARCHIVE_PATHS):
            return self._forward(ARCHIVE + self.path, {'User-Agent': 'AcervoTV-ponte/1.2'}, None, False)
        return self._plain(404, 'caminho não permitido')

    def _forward(self, url, headers, extra, playlist_hint):
        rewrite = extra is not None
        # playlists são sempre pedidas inteiras, para poderem ser reescritas
        if self.headers.get('Range') and not (rewrite and playlist_hint):
            headers['Range'] = self.headers['Range']
        try:
            resp, conn, final_url = fetch(url, headers, 'HEAD' if self.command == 'HEAD' else 'GET')
        except Refused as e:
            self.log_message('recusado %s: %s', url[:120], e)
            return self._plain(403, 'a ponte só busca endereços da internet')
        except Exception as e:  # rede fora, DNS, certificado etc.: o detalhe fica só no terminal
            self.log_message('falha ao buscar %s: %s', url[:120], e)
            return self._plain(502, 'a ponte não conseguiu buscar este endereço')
        try:
            head = b''
            ctype = resp.getheader('Content-Type', '') or ''
            maybe_playlist = rewrite and resp.status == 200 and self.command != 'HEAD' and (
                playlist_hint or 'mpegurl' in ctype.lower())
            if maybe_playlist:
                head = resp.read(SNIFF)
                if is_hls_playlist(head):
                    rest = resp.read(MAX_PLAYLIST - len(head) + 1)
                    if len(head) + len(rest) <= MAX_PLAYLIST:
                        body = self._rewrite_playlist((head + rest).decode('utf-8', 'replace'), final_url, extra).encode('utf-8')
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                        self.send_header('Content-Length', str(len(body)))
                        self.send_header('Cache-Control', 'no-cache')
                        self.end_headers()
                        self.wfile.write(body)
                        return
                    head += rest
            # qualquer outra coisa (listas .m3u, vídeo, áudio, imagens) passa inteira, sem mudança
            self.send_response(resp.status)
            for h in PASS_HEADERS:
                v = resp.getheader(h)
                if v:
                    self.send_header(h, v)
            if not resp.getheader('Content-Length'):
                # rádio e TS ao vivo não têm fim: a conexão fecha quando a TV parar
                self.send_header('Connection', 'close')
                self.close_connection = True
            self.end_headers()
            if self.command == 'HEAD':
                return
            if head:
                self.wfile.write(head)
            while True:
                chunk = resp.read(64 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            self.close_connection = True  # a TV fechou a conexão (trocou de canal, saiu do player)
        finally:
            resp.close()
            conn.close()

    def do_GET(self):
        self._route()

    def do_HEAD(self):
        self._route()

    def log_message(self, fmt, *args):
        sys.stderr.write('%s  %s\n' % (self.address_string(), (fmt % args)[:240]))


class Servidor(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, addr, handler):
        super().__init__(addr, handler)
        self.slots = threading.BoundedSemaphore(MAX_CONNECTIONS)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            try:
                request.sendall(b'HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
            except OSError:
                pass
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


def make_server(port, host='0.0.0.0'):
    return Servidor((host, port), Ponte)


def local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.0.2.1', 9))   # não envia nada; só descobre a interface da rede local
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8090
    srv = make_server(port)
    print('Ponte da TV no ar (TVComum e AcervoTV).')
    print('Endereço para os arquivos js/config.js no pendrive:  http://%s:%d' % (local_ip(), port))
    print('Ctrl+C para parar.')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
