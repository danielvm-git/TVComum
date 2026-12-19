"""Gera os arquivos falsos usados nos testes: vídeo, rádio, logotipos e uma transmissão HLS com legenda (precisa de Pillow e ffmpeg)."""
import os, random, subprocess
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.abspath(__file__))
run = lambda *a: subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *a], check=True, cwd=ROOT)
run('-f', 'lavfi', '-i', 'testsrc2=size=640x480:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '240', '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '35', '-c:a', 'aac', '-b:a', '32k', '-movflags', '+faststart', 'video.mp4')
run('-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=44100', '-t', '60', '-c:a', 'libmp3lame', '-b:a', '64k', 'radio.mp3')
random.seed(5)
for i in range(8):
    im = Image.new('RGBA', (200, 120), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([10, 20, 190, 100], radius=18, fill=(random.randint(80, 255), random.randint(80, 255), random.randint(80, 255), 255))
    d.text((30, 50), f'CANAL {i}', fill=(0, 0, 0, 255)); im.save(os.path.join(ROOT, f'logo{i}.png'))
os.makedirs(os.path.join(ROOT, 'hls'), exist_ok=True)
f = lambda t: f'00:{int(t // 60):02d}:{int(t % 60):02d},{int((t % 1) * 1000):03d}'
open(os.path.join(ROOT, 'hls', 'subs.srt'), 'w').write('\n'.join(f'{i + 1}\n{f(i * 3)} --> {f(i * 3 + 2.5)}\nCLOSED CAPTION DE TESTE {i + 1}\n' for i in range(40)))
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '../video.mp4', '-i', 'subs.srt', '-t', '120', '-map', '0:v', '-map', '0:a', '-map', '1:s',
                '-c:v', 'copy', '-c:a', 'copy', '-c:s', 'webvtt', '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod',
                '-hls_segment_filename', 'seg_%v_%03d.ts', '-var_stream_map', 'v:0,a:0,s:0,sgroup:subtitle',
                '-master_pl_name', 'master.m3u8', 'stream_%v.m3u8'], check=True, cwd=os.path.join(ROOT, 'hls'))
print('ok')
