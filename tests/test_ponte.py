"""Testes da ponte (orsay/ponte.py). Rode:  python3 tests/test_ponte.py  [caminho/da/ponte.py]

Sobe dois servidores falsos: 127.0.0.2 faz o papel da "internet" e 127.0.0.3 o de um aparelho da rede
de casa (roteador, câmera). A ponte é iniciada num processo à parte e tratada como se 127.0.0.2 fosse
um endereço público; todo o resto da faixa 127.x continua sendo rede local para ela.
"""
import http.client, os, socket, subprocess, sys, threading, time, unittest, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
PONTE = os.path.abspath(sys.argv.pop(1)) if len(sys.argv) > 1 and sys.argv[1].endswith('.py') else os.path.join(HERE, '..', 'orsay', 'ponte.py')


def _pode_escutar(endereco):
    """Diz se dá para abrir um servidor neste endereço sem alias de rede (macOS só tem 127.0.0.1 no loopback)."""
    fam = socket.AF_INET6 if ':' in endereco else socket.AF_INET
    s = socket.socket(fam, socket.SOCK_STREAM)
    try:
        s.bind((endereco, 0))
        return True
    except OSError:
        return False
    finally:
        s.close()


# No Linux o loopback inteiro (127.0.0.0/8) responde. No macOS só 127.0.0.1 sem alias,
# então a "internet" falsa vira o próprio 127.0.0.1 (liberado por PONTE_TEST_PUBLIC) e a
# "rede de casa" vira ::1, que nunca é público.
if _pode_escutar('127.0.0.2') and _pode_escutar('127.0.0.3'):
    NET, LAN = '127.0.0.2', '127.0.0.3'
else:
    NET, LAN = '127.0.0.1', '::1'
SECRET = b'SEGREDO-DO-ROTEADOR'
BIG_M3U = ('#EXTM3U\n' + ''.join('#EXTINF:-1 tvg-id="C%d.br" group-title="News",Canal %d\nhttps://cdn.example/c%d/index.m3u8\n' % (i, i, i) for i in range(70000))).encode()
BIG_TS = b'G' * (6 * 1024 * 1024)
seen = {}


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


class Up(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def send(self, code, body, ctype='text/plain', extra=None):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        seen[self.path.split('?')[0]] = dict(self.headers)
        p = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(p.query)
        if self.server.server_address[0] == LAN:
            return self.send(200, SECRET)
        if p.path == '/go':
            return self.send(302, b'', extra={'Location': q['to'][0]})
        if p.path == '/ok':
            return self.send(200, b'conteudo publico')
        if p.path == '/list.m3u':
            return self.send(200, BIG_M3U, 'audio/x-mpegurl')
        if p.path == '/live/master.m3u8':
            return self.send(200, b'#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nhttps://cdn.example/hi.m3u8\n', 'application/vnd.apple.mpegurl')
        if p.path == '/live/low/index.m3u8':
            return self.send(200, b'#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:6,\nseg1.ts\n', 'application/vnd.apple.mpegurl')
        if p.path == '/hls/stream.ts':
            return self.send(200, BIG_TS, 'video/mp2t')
        if p.path == '/media.ts':
            if self.headers.get('Range') == 'bytes=0-9':
                return self.send(206, BIG_TS[:10], 'video/mp2t', {'Content-Range': 'bytes 0-9/%d' % len(BIG_TS)})
            return self.send(200, BIG_TS, 'video/mp2t')
        if p.path.startswith('/metadata/'):
            return self.send(200, b'{"ok":1}', 'application/json')
        return self.send(404, b'')

    def log_message(self, *a): pass


def servidor_em(host, port):
    if ':' in host:
        class Servidor6(ThreadingHTTPServer):
            address_family = socket.AF_INET6
        return Servidor6((host, port), Up)
    return ThreadingHTTPServer((host, port), Up)


class PonteTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.up_port = free_port()
        for host in (NET, LAN):
            srv = servidor_em(host, cls.up_port)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
        cls.port = free_port()
        env = dict(os.environ, PONTE_TEST_PUBLIC=NET, ACERVO_UPSTREAM='http://%s:%d' % (NET, cls.up_port))
        runner = ('import runpy, sys, ipaddress\n'
                  'm = runpy.run_path(sys.argv[1], run_name="ponte_teste")\n'
                  # a ponte antiga não tem PONTE_TEST_PUBLIC: troca a função de checagem por uma equivalente
                  'if "TEST_PUBLIC" not in m:\n'
                  '    def is_public(host):\n'
                  '        import socket\n'
                  '        for i in socket.getaddrinfo(host, None):\n'
                  '            ip = i[4][0]\n'
                  '            if ip != "%s" and (ipaddress.ip_address(ip).is_private or ipaddress.ip_address(ip).is_loopback): return False\n'
                  '        return True\n'
                  '    m["Ponte"]._route.__globals__["is_public"] = is_public\n'
                  'from http.server import ThreadingHTTPServer\n'
                  'srv = m.get("make_server", lambda port: ThreadingHTTPServer(("127.0.0.1", port), m["Ponte"]))(int(sys.argv[2]))\n'
                  'srv.serve_forever()\n') % NET
        cls.proc = subprocess.Popen([sys.executable, '-c', runner, PONTE, str(cls.port)], env=env, stderr=subprocess.DEVNULL)
        for _ in range(50):
            try: socket.create_connection(('127.0.0.1', cls.port), 0.2).close(); break
            except OSError: time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.proc.kill()

    def get(self, url, headers=None, raw_path=None):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=20)
        path = raw_path or '/p?' + urllib.parse.urlencode({'u': url})
        c.request('GET', path, headers=headers or {})
        r = c.getresponse()
        body = r.read()
        c.close()
        return r, body

    def up(self, path, host=NET):
        return 'http://%s:%d%s' % ('[%s]' % host if ':' in host else host, self.up_port, path)

    # ---- item 1: a ponte não pode virar porta de entrada para a rede de casa
    def test_lan_direto_recusado(self):
        r, b = self.get(self.up('/x', LAN))
        self.assertEqual(r.status, 403)
        self.assertNotIn(SECRET, b)

    def test_lan_por_redirecionamento_recusado(self):
        r, b = self.get(self.up('/go?to=' + urllib.parse.quote(self.up('/x', LAN), safe='')))
        self.assertNotEqual(r.status, 200)
        self.assertNotIn(SECRET, b)

    def test_redirecionamento_para_outro_esquema_recusado(self):
        r, b = self.get(self.up('/go?to=' + urllib.parse.quote('file:///etc/passwd', safe='')))
        self.assertNotEqual(r.status, 200)
        self.assertNotIn(b'root:', b)

    def test_redirecionamento_publico_funciona(self):
        r, b = self.get(self.up('/go?to=' + urllib.parse.quote(self.up('/ok'), safe='')))
        self.assertEqual((r.status, b), (200, b'conteudo publico'))

    def test_cgnat_recusado(self):
        r, _ = self.get('http://100.64.0.1/')
        self.assertEqual(r.status, 403)

    def test_host_estranho_recusado(self):  # DNS rebinding: o navegador manda o nome do site atacante
        r, b = self.get(self.up('/ok'), {'Host': 'atacante.example:%d' % self.port})
        self.assertEqual(r.status, 403)

    def test_origin_de_site_recusado(self):
        for origin in ('https://atacante.example', 'http://8.8.8.8', 'https://192.168.0.1.atacante.example'):
            r, _ = self.get(self.up('/ok'), {'Origin': origin})
            self.assertEqual(r.status, 403, origin)
        r, _ = self.get(self.up('/ok'), {'Sec-Fetch-Site': 'cross-site'})
        self.assertEqual(r.status, 403)

    def test_origin_da_tv_aceito(self):
        for origin in ('null', 'file://', 'http://127.0.0.1', 'http://192.168.0.20:8080'):
            r, b = self.get(self.up('/ok'), {'Origin': origin})
            self.assertEqual(r.status, 200, origin)

    def test_sem_cors_aberto(self):
        r, _ = self.get(self.up('/ok'))
        self.assertIsNone(r.getheader('Access-Control-Allow-Origin'))

    def test_erro_502_generico(self):
        r, b = self.get('http://%s:%d/' % (NET, free_port()))
        self.assertEqual(r.status, 502)
        for leak in (b'refused', b'Errno', b'recusad', NET.encode()):
            self.assertNotIn(leak, b)

    # ---- item 2: listas e HLS
    def test_lista_m3u_passa_intacta(self):
        r, b = self.get(self.up('/list.m3u'))
        self.assertEqual(r.status, 200)
        self.assertEqual(len(b), len(BIG_M3U))
        self.assertEqual(b, BIG_M3U)

    def test_playlist_hls_reescrita(self):
        r, b = self.get(self.up('/live/master.m3u8'))
        lines = [l for l in b.decode().splitlines() if l and not l.startswith('#')]
        self.assertEqual(len(lines), 2)
        for l in lines:
            self.assertTrue(l.startswith('http://127.0.0.1:%d/p?' % self.port), l)
            self.assertIn('hls=1', l)
        r, b = self.get(urllib.parse.parse_qs(urllib.parse.urlparse(lines[0]).query)['u'][0])
        t = b.decode()
        self.assertIn('URI="http://127.0.0.1:%d/p?' % self.port, t)
        self.assertIn(urllib.parse.quote(self.up('/live/low/seg1.ts'), safe=''), t)

    def test_stream_com_hls_no_caminho_nao_e_cortado(self):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=30)
        c.request('GET', '/p?' + urllib.parse.urlencode({'u': self.up('/hls/stream.ts'), 'hls': '1'}))
        b = c.getresponse().read()
        self.assertEqual(len(b), len(BIG_TS))

    def test_range_nao_vai_para_playlist(self):
        r, b = self.get(self.up('/live/master.m3u8'), {'Range': 'bytes=0-10'})
        self.assertEqual(r.status, 200)
        self.assertNotIn('Range', seen['/live/master.m3u8'])
        self.assertIn(b'/p?', b)

    def test_range_vai_para_video(self):
        r, b = self.get(self.up('/media.ts'), {'Range': 'bytes=0-9'})
        self.assertEqual((r.status, len(b)), (206, 10))

    def test_zz_limite_de_conexoes(self):  # roda por último: ocupa todas as vagas e depois as libera
        socks = [socket.create_connection(('127.0.0.1', self.port), 5) for _ in range(24)]
        time.sleep(0.3)
        extra = socket.create_connection(('127.0.0.1', self.port), 5)
        extra.settimeout(5)
        self.assertIn(b'503', extra.recv(200))
        for s in socks + [extra]:
            s.close()
        time.sleep(0.3)
        r, _ = self.get(self.up('/ok'))
        self.assertEqual(r.status, 200)

    def test_caminhos_do_acervo(self):
        r, b = self.get(None, raw_path='/metadata/teste')
        self.assertEqual((r.status, b), (200, b'{"ok":1}'))


if __name__ == '__main__':
    unittest.main(verbosity=2)
