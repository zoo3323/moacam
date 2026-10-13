"""Run with uv. Requires a signed-in MoaCam phone and the named live test camera."""
import argparse
import re
import shutil
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument('--serial', required=True)
p.add_argument('--camera', default='PC 연결 테스트')
p.add_argument('--adb', default=shutil.which('adb'))
p.add_argument('--screenshot', help='Optional screenshot of the test camera viewer')
args = p.parse_args()
if not args.adb:
    p.error('adb를 PATH에 넣거나 --adb로 경로를 지정하세요.')
prefix = [args.adb, '-s', args.serial]

def adb(*values):
    return subprocess.check_output(prefix + list(values), text=True).strip()

def nodes():
    adb('shell', 'uiautomator', 'dump', '/sdcard/moacam-smoke.xml')
    return list(ET.fromstring(adb('shell', 'cat', '/sdcard/moacam-smoke.xml')).iter('node'))

def bounds(n):
    return list(map(int, re.findall(r'\d+', n.get('bounds'))))

def wait_for(label):
    end = time.monotonic() + 15
    while time.monotonic() < end:
        for n in nodes():
            if label in (n.get('content-desc') or n.get('text') or ''):
                return n
    raise AssertionError('UI를 찾지 못함: ' + label)

adb('shell', 'am', 'force-stop', 'dev.njkim.moacam')
adb('shell', 'am', 'start', '-n', 'dev.njkim.moacam/.MainActivity')
card = wait_for(args.camera)
x1, y1, x2, y2 = bounds(card)
# The top of this semantic group is the camera preview's actual tappable region.
adb('shell', 'input', 'tap', str((x1 + x2) // 2), str(y1 + 100))
button = wait_for('시청 시작')
x1, y1, x2, y2 = bounds(button)
adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
time.sleep(3)
alive = subprocess.run(prefix + ['shell', 'pidof', 'dev.njkim.moacam'], capture_output=True, text=True)
assert alive.returncode == 0 and alive.stdout.strip(), 'FAIL: WebRTC 시청 시작 후 앱 프로세스가 종료됨'
wait_for('실시간')
playing = wait_for('시청 중')
assert playing.get('enabled') == 'false', 'FAIL: 시청 중에 시작 버튼이 활성화됨'
if args.screenshot:
    Path(args.screenshot).write_bytes(subprocess.check_output(prefix + ['exec-out', 'screencap', '-p']))
stop = wait_for('시청 종료')
x1, y1, x2, y2 = bounds(stop)
adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
start = wait_for('시청 시작')
assert start.get('enabled') == 'true', 'FAIL: 시청 종료 후 시작 버튼이 비활성화됨'
print('PASS: 앱 유지·실시간 연결·시청 중 시작 비활성화·종료 후 다시 시작 가능')
