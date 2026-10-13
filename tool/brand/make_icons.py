"""아이콘 PNG 만들기: uv run --no-project python tool/brand/make_icons.py (프로젝트 루트에서, Chrome 필요)"""
import subprocess, tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
svg = (root / 'tool/brand/icon.svg').read_text(encoding='utf-8')
sizes = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}

def shot(size, out, radius):
    html = f'<!doctype html><body style="margin:0;background:transparent"><div style="width:{size}px;height:{size}px;border-radius:{radius}%;overflow:hidden">{svg}</div>'
    with tempfile.NamedTemporaryFile('w', suffix='.html', delete=False, encoding='utf-8') as f:
        f.write(html)
    subprocess.run([chrome, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
                    f'--window-size={size},{size}', f'--screenshot={out}', f'file://{f.name}'], check=True, capture_output=True)

for name, size in sizes.items():
    shot(size, root / f'mobile/android/app/src/main/res/mipmap-{name}/ic_launcher.png', 22)
shot(192, root / 'web/public/icon-192.png', 22)
print('아이콘', len(sizes) + 1, '장')
