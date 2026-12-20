"""Teste de interface do TVComum com iptv-org e Radio Browser simulados (a rede real fica bloqueada aqui)."""
import json, os, re, sys, urllib.parse
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _check import check, finish

ROOT = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(ROOT, '..', 'tizen')
OUT = os.path.join(ROOT, 'shots'); os.makedirs(OUT, exist_ok=True)
VIDEO = open(os.path.join(ROOT, 'video.mp4'), 'rb').read()
MP3 = open(os.path.join(ROOT, 'radio.mp3'), 'rb').read()
LOGOS = [open(os.path.join(ROOT, f'logo{i}.png'), 'rb').read() for i in range(8)]
NAMES = ['TV Cultura', 'TV Brasil', 'Canal Saúde', 'Rede Minas', 'TV Câmara', 'TV Senado', 'Futura', 'TVE RS',
         'Deutsche Welle', 'France 24', 'NHK World', 'Al Jazeera', 'Euronews', 'RTP Internacional', 'TVE Internacional', 'CGTN']
counts = {'m3u': 0}

def m3u(path):
    counts['m3u'] += 1
    slug = re.sub(r'\W+', '', path)
    lines = ['#EXTM3U']
    for i in range(24):
        n = NAMES[(i + len(slug)) % len(NAMES)] + ('' if i < 16 else f' {i}')
        q = ['1080p', '720p', '480p', ''][i % 4]
        lab = ' [Geo-blocked]' if i % 7 == 3 else (' [Not 24/7]' if i % 9 == 5 else '')
        lines.append(f'#EXTINF:-1 tvg-id="{slug}{i}.br" tvg-logo="https://logos.test/{i % 8}.png" group-title="News;General",{n}' + (f' ({q})' if q else '') + lab)
        if i == 2: lines.append('#EXTVLCOPT:http-user-agent=Mozilla/5.0 Teste')
        # canal 1 tem uma fonte quebrada antes da boa; canal 4 está fora do ar
        if i == 1: lines.append(f'https://stream.test/broken/{slug}{i}.m3u8'); lines.append(f'#EXTINF:-1 tvg-id="{slug}{i}.br",{n} (360p)')
        lines.append('https://stream.test/hls/master.m3u8' if i == 0 else f'https://stream.test/{"dead" if i == 4 else "ok"}/{slug}{i}.mp4')
    return '\n'.join(lines) + '\n'

def stations(params):
    tag = params.get('tag', [''])[0] or params.get('countrycode', [''])[0] or params.get('name', [''])[0] or params.get('order', [''])[0]
    out = []
    for i in range(20):
        out.append({'stationuuid': f'{tag}-{i}', 'name': f'Rádio {tag.title()} {i}', 'favicon': f'https://logos.test/{i % 8}.png' if i % 3 else '',
                    'url_resolved': f'https://radio.test/{"dead" if i == 2 else "ok"}/{tag}{i}.mp3', 'url': '',
                    'tags': 'mpb,música brasileira,ao vivo' if i % 2 else 'jazz,instrumental', 'countrycode': 'BR', 'country': 'Brazil',
                    'codec': 'MP3', 'bitrate': 128, 'hls': 0})
    return out

def handle(route, request):
    u = urllib.parse.urlparse(request.url)
    cors = {'Access-Control-Allow-Origin': '*'}
    host, path = u.netloc, u.path
    if host == 'iptv-org.github.io':
        if path.endswith('countries.json'):
            data = [{'name': 'Brazil', 'code': 'BR', 'flag': '🇧🇷'}, {'name': 'Portugal', 'code': 'PT', 'flag': '🇵🇹'},
                    {'name': 'Germany', 'code': 'DE', 'flag': '🇩🇪'}, {'name': 'Japan', 'code': 'JP', 'flag': '🇯🇵'},
                    {'name': 'Uruguay', 'code': 'UY', 'flag': '🇺🇾'}, {'name': 'France', 'code': 'FR', 'flag': '🇫🇷'}]
            return route.fulfill(status=200, headers={**cors, 'Content-Type': 'application/json'}, body=json.dumps(data))
        if path.endswith('.m3u'):
            return route.fulfill(status=200, headers={**cors, 'Content-Type': 'audio/x-mpegurl'}, body=m3u(path))
    if host == 'all.api.radio-browser.info':
        return route.fulfill(status=200, headers={**cors, 'Content-Type': 'application/json'}, body=json.dumps([{'name': 'de1.api.radio-browser.info', 'ip': '1.2.3.4'}]))
    if host.endswith('api.radio-browser.info'):
        q = urllib.parse.parse_qs(u.query)
        if path.startswith('/json/stations/search'):
            return route.fulfill(status=200, headers={**cors, 'Content-Type': 'application/json'}, body=json.dumps(stations(q)))
        if path.startswith('/json/countrycodes'):
            return route.fulfill(status=200, headers={**cors, 'Content-Type': 'application/json'}, body=json.dumps([{'name': 'BR', 'stationcount': 900}, {'name': 'PT', 'stationcount': 300}, {'name': 'UY', 'stationcount': 80}]))
        if path.startswith('/json/url/'):
            return route.fulfill(status=200, headers={**cors, 'Content-Type': 'application/json'}, body='{"ok":true}')
    if host == 'logos.test':
        return route.fulfill(status=200, headers={**cors, 'Content-Type': 'image/png'}, body=LOGOS[int(re.sub(r'\D', '', path) or 0) % 8])
    if host == 'stream.test':
        if path.startswith('/hls/'):
            fp = os.path.join(ROOT, 'hls', path[5:])
            ct = 'application/vnd.apple.mpegurl' if fp.endswith('.m3u8') else 'text/vtt' if fp.endswith('.vtt') else 'video/mp2t'
            return route.fulfill(status=200, headers={**cors, 'Content-Type': ct}, body=open(fp, 'rb').read()) if os.path.isfile(fp) else route.fulfill(status=404, body='')
        if '/ok/' in path: return route.fulfill(status=200, headers={**cors, 'Content-Type': 'video/mp4'}, body=VIDEO)
        return route.fulfill(status=404, body='')
    if host == 'radio.test':
        if '/ok/' in path: return route.fulfill(status=200, headers={**cors, 'Content-Type': 'audio/mpeg'}, body=MP3)
        return route.fulfill(status=404, body='')
    return route.fulfill(status=404, body='')

def app_files(route, request):
    p = urllib.parse.urlparse(request.url).path.lstrip('/') or 'index.html'
    fp = os.path.join(APP, p)
    if not os.path.isfile(fp): return route.fulfill(status=404, body='')
    ct = {'html': 'text/html', 'css': 'text/css', 'js': 'application/javascript', 'png': 'image/png'}.get(p.rsplit('.', 1)[-1], 'application/octet-stream')
    route.fulfill(status=200, headers={'Content-Type': ct + '; charset=utf-8'}, body=open(fp, 'rb').read())


errs = []
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=os.environ.get('CHROME'), args=['--autoplay-policy=no-user-gesture-required'])
    pg = br.new_page(viewport={'width': 1920, 'height': 1080})
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    for pat in ['https://iptv-org.github.io/**', 'https://*.radio-browser.info/**', 'https://logos.test/**', 'https://stream.test/**', 'https://radio.test/**']:
        pg.route(pat, handle)
    pg.route('http://tvcomum.test/**', app_files)
    pg.goto('http://tvcomum.test/index.html'); pg.wait_for_timeout(2500)
    def key(k, n=1, w=150):
        for _ in range(n): pg.keyboard.press(k); pg.wait_for_timeout(w)
    def focused():
        return pg.evaluate("(() => { const f=document.querySelector('.screen:not([hidden]) .focused'); return f ? (f.dataset.key||'')+' | '+f.textContent.slice(0,50) : null })()")
    key('Enter'); pg.wait_for_timeout(5000)   # primeiro canal = HLS com legenda
    print('engine/diag:', pg.evaluate("document.querySelector('video') && document.querySelector('video').textTracks.length"))
    key('ArrowRight', 3); print('focus:', focused())
    key('Enter'); pg.wait_for_timeout(400); print('picker opts:', pg.evaluate("[...document.querySelectorAll('.picker .opt')].map(o=>o.textContent)"))
    pg.evaluate("window.__log=[]; const v=document.querySelector('video'); for (const t of v.textTracks) t.addEventListener('cuechange', ()=>window.__log.push([v.currentTime.toFixed(2), t.mode, t.activeCues.length, document.querySelector('.player .subtitle').textContent]))")
    key('ArrowDown'); key('Enter'); pg.wait_for_timeout(3500)
    print('cc btn:', pg.evaluate("document.querySelector('[data-key=cc]').textContent"))
    print('debug:', pg.evaluate("(()=>{const v=document.querySelector('video'); const t=v.textTracks[0]; return {time:v.currentTime, paused:v.paused, mode:t.mode, kind:t.kind, label:t.label, cues:t.cues?t.cues.length:null, active:t.activeCues?t.activeCues.length:null}})()"))
    print('subtitle text:', repr(pg.evaluate("document.querySelector('.player .subtitle').textContent")))
    check('o closed caption aparece', 'CLOSED CAPTION' in pg.evaluate("document.querySelector('.player .subtitle').textContent"))
    key('Escape'); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(OUT, '20_cc.png'))
    print('after esc:', pg.evaluate("(()=>{const s=document.querySelector('.player .subtitle'); const r=s.getBoundingClientRect(); const cs=getComputedStyle(s); return {text:s.textContent, top:r.top, h:r.height, w:r.width, z:cs.zIndex, vis:cs.visibility, disp:cs.display, color:cs.color, t:document.querySelector('video').currentTime}})()"))
    print('log:', pg.evaluate("window.__log.slice(-8)"))
    print('pref:', pg.evaluate("localStorage.getItem('tvcomum.cc')"))
    br.close()
finish(errs)
