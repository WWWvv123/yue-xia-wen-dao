#!/usr/bin/env python3
"""生成 Q版行走图 / 对话半身像 / 立绘（程序绘制，Pillow）。用法：python3 tools/gen_chibi.py
输出：
  assets/sprites/{shen,su,ye,liu,wen,zhao,linwan}.png   192×320（3 帧×4 向，每帧 64×80；行 down/left/right/up）
  assets/chibi/linwan_{body,acc}.png                    林晚可换发型：身体层 / 常驻配饰层（花、耳坠）
  assets/chibi/hair/{style}_{back,front}.png            发片（灰度，运行时染色）：后发(在身体后) / 前发(在脸上)
  assets/portraits/bust_{id}.png                        256×256 Q版半身像（NPC 烘焙好）
  assets/portraits/linwan_{body,acc}.png + hair/        林晚半身像的分层版本
  assets/portraits/tall_{id}.png                        立绘（简化全身像）
"""
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image
from chibi_lib import draw_char, GEOM
from chibi_chars import CHARS

R = os.path.join(os.path.dirname(__file__), '..')
A = f'{R}/assets'
for d in ('sprites', 'chibi/hair', 'portraits/hair'): os.makedirs(f'{A}/{d}', exist_ok=True)
FW, FH = 64, 80
VIEWS = ['down', 'left', 'right', 'up']
HAIR_STYLES = ['long_straight', 'high_ponytail', 'twin_buns', 'updo', 'loose_wavy', 'short_bob', 'low_ponytail', 'half_loose']

def sheet_layers(spec, hair=None, mono=False):
    """返回 {layer: 192×320 sheet}"""
    out = {k: Image.new('RGBA', (FW * 3, FH * 4), (0, 0, 0, 0)) for k in ('back', 'body', 'front', 'acc')}
    for c in range(3):
        L = {v: draw_char(spec, v, 'chibi', c, layers=True, hair=hair, hair_mono=mono) for v in ('down', 'left', 'up')}
        L['right'] = {k: im.transpose(Image.FLIP_LEFT_RIGHT) for k, im in L['left'].items()}
        for r, v in enumerate(VIEWS):
            for k in out: out[k].alpha_composite(L[v][k], (c * FW, r * FH))
    return out

def compose(layers, order=('back', 'body', 'front', 'acc')):
    base = Image.new('RGBA', layers['body'].size, (0, 0, 0, 0))
    for k in order: base.alpha_composite(layers[k])
    return base

import copy
def moods_of(spec):
    d = spec['face']['mood']
    return sorted({m for m in spec.get('expressions', {}).values() if m != d})

BUST_BOX = (10, 2, 54, 46)      # 设计坐标 u：头 + 肩（半身像裁切框）

def bust_from(spec, hair=None, mono=False):
    import chibi_lib
    S = 12                                   # 12 倍超采样；画完直接裁切，不先缩成 64×80
    orig = chibi_lib.Fig.result_layers
    chibi_lib.Fig.result_layers = lambda self: {k: v.copy() for k, v in self.layers.items()}
    try: L = draw_char(spec, 'down', 'chibi', 0, S=S, layers=True, hair=hair, hair_mono=mono)
    finally: chibi_lib.Fig.result_layers = orig
    x0, y0, x1, y1 = [int(v * S) for v in BUST_BOX]
    return {k: im.crop((x0, y0, x1, y1)).resize((256, 256), Image.LANCZOS) for k, im in L.items()}

if __name__ == '__main__':
    only = sys.argv[1:] or None
    # ---- NPC：烘焙
    for k, spec in CHARS.items():
        if k == 'linwan': continue
        lay = sheet_layers(spec)
        compose(lay).save(f'{A}/sprites/{k}.png')
        b = bust_from(spec); compose(b).save(f'{A}/portraits/bust_{k}.png')
        for m in moods_of(spec):          # 表情差分：bust_{id}_{mood}.png（设定卡表情键 → 渲染表情 见 expressions）
            sp2 = copy.deepcopy(spec); sp2['face']['mood'] = m
            compose(bust_from(sp2)).save(f'{A}/portraits/bust_{k}_{m}.png')
    # ---- 林晚：分层（身体 / 配饰 / 每种发型的前后发片）
    spec = CHARS['linwan']
    lay = sheet_layers(spec, mono=False)
    lay['body'].save(f'{A}/chibi/linwan_body.png'); lay['acc'].save(f'{A}/chibi/linwan_acc.png')
    compose(lay).save(f'{A}/sprites/linwan.png')         # 默认外观烘焙版（兜底）
    bl = bust_from(spec); bl['body'].save(f'{A}/portraits/linwan_body.png'); bl['acc'].save(f'{A}/portraits/linwan_acc.png')
    compose(bl).save(f'{A}/portraits/bust_linwan.png')
    for m in moods_of(spec):              # 林晚：每种表情只换身体层（含脸），发片/配饰层共用
        sp2 = copy.deepcopy(spec); sp2['face']['mood'] = m
        bust_from(sp2)['body'].save(f'{A}/portraits/linwan_body_{m}.png')
    for st in HAIR_STYLES:
        hl = sheet_layers(spec, hair=st, mono=True)
        hl['back'].save(f'{A}/chibi/hair/{st}_back.png'); hl['front'].save(f'{A}/chibi/hair/{st}_front.png')
        bh = bust_from(spec, hair=st, mono=True)
        bh['back'].save(f'{A}/portraits/hair/{st}_back.png'); bh['front'].save(f'{A}/portraits/hair/{st}_front.png')
    # ---- 立绘
    for k, spec in CHARS.items():
        draw_char(spec, 'down', 'tall', 0, S=5).save(f'{A}/portraits/tall_{k}.png')
    print('ok')
