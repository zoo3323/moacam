"""모아캠 글꼴 만들기: uv run --no-project --with fonttools --with brotli python -I make_fonts.py <프로젝트> <Pretendard 폴더> <BlackHanSans.ttf>"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset

project, pretendard, blackhan = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
# 이미 들어 있는 MoaSans 와 같은 글자 범위로 맞춘다.
base = TTFont(project / 'mobile/assets/fonts/MoaSans-Regular.otf')
unicodes = sorted(base.getBestCmap().keys())
print('MoaSans 글자 수', len(unicodes))
for weight in ('SemiBold', 'ExtraBold'):
    font = TTFont(pretendard / f'Pretendard-{weight}.otf')
    options = subset.Options(); options.layout_features = ['*']; options.name_IDs = ['*']; options.notdef_outline = True
    s = subset.Subsetter(options); s.populate(unicodes=unicodes); s.subset(font)
    for name in font['name'].names:
        if name.nameID in (1, 4, 6, 16):
            text = name.toUnicode().replace('Pretendard', 'MoaSans')
            name.string = text
    for out in (project / 'mobile/assets/fonts', project / 'web/public/fonts'):
        font.save(out / f'MoaSans-{weight}.otf')
    print(weight, (project / f'mobile/assets/fonts/MoaSans-{weight}.otf').stat().st_size)
# 제목 글꼴: 앱은 ttf 그대로, 웹은 woff2.
display = TTFont(blackhan)
display.save(project / 'mobile/assets/fonts/BlackHanSans-Regular.ttf')
display.flavor = 'woff2'
display.save(project / 'web/public/fonts/BlackHanSans-Regular.woff2')
print('BlackHanSans woff2', (project / 'web/public/fonts/BlackHanSans-Regular.woff2').stat().st_size)
