#!/usr/bin/env python3
"""总览_部件化.png：部件类型目录 + 样件网格 + 20 精品预设。"""
from __future__ import annotations
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_STD = '/workspace/nikki-std/outfits/总览_部件化.png'
OUT_REPO = os.path.join(ROOT, 'data', 'nikki', '总览_部件化.png')

def font(size, bold=True):
    path = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc' if bold else '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
    try:
        return ImageFont.truetype(path, size, index=2)
    except Exception:
        return ImageFont.load_default()

F, Fs, Fx = font(28), font(18), font(13)
HAND = json.load(open(os.path.join(ROOT, 'data/nikki/items.json'), encoding='utf8'))
GEN = json.load(open(os.path.join(ROOT, 'data/nikki/items_gen.json'), encoding='utf8'))
PAL = json.load(open(os.path.join(ROOT, 'data/nikki/palette.json'), encoding='utf8'))
CAT = json.load(open(os.path.join(ROOT, 'data/nikki/parts_catalog.json'), encoding='utf8'))
ITEMS = {**HAND['items'], **GEN['items']}
BASE = os.path.join(ROOT, 'assets/nikki/female/layers')
GEN_DIR = os.path.join(ROOT, 'assets/nikki/female/gen')

def layer_path(it, lid):
    if it.get('source') in ('gen', 'stress') or str(lid).startswith('gen_'):
        return os.path.join(GEN_DIR, lid + '.png')
    return os.path.join(ROOT, HAND['bases'][it['sex']]['dir'], lid + '.png')

def load_rgba(path):
    return Image.open(path).convert('RGBA') if os.path.exists(path) else Image.new('RGBA', (560, 1120), (0, 0, 0, 0))

BODY = load_rgba(os.path.join(BASE, 'body.png'))
HEAD = load_rgba(os.path.join(BASE, 'head_front.png'))

def tint(base, dye, hexcol):
    b = np.array(base)
    d = np.array(dye).astype(np.float32)
    h = hexcol.lstrip('#')
    rgb = np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], np.float32)
    mul = np.clip(d[..., :3] * rgb[None, None, :] / 255.0, 0, 255)
    a = d[..., 3:4] / 255.0
    out = b.astype(np.float32)
    out[..., :3] = out[..., :3] * (1 - a) + mul * a
    out[..., 3] = np.maximum(out[..., 3], d[..., 3])
    return Image.fromarray(out.astype(np.uint8))

def render_ids(ids, colorways=None):
    canvas = Image.new('RGBA', (560, 1120), (0, 0, 0, 0))
    layers = [('body', BODY, None), ]
    parts = []
    for iid in ids:
        it = ITEMS.get(iid)
        if not it:
            continue
        cw = None
        if colorways and iid in colorways:
            name = colorways[iid]
            cw = next((c for c in it.get('colorways') or [] if c['name'] == name or c.get('swatch') == name), None)
        for L in it['layers']:
            parts.append((L['z'], iid, L['id'], it, cw))
    parts.sort()
    canvas = Image.alpha_composite(canvas, BODY)
    for z, iid, lid, it, cw in parts:
        base = load_rgba(layer_path(it, lid))
        canvas = Image.alpha_composite(canvas, base)
        use = cw and not cw.get('default')
        hexcol = cw.get('hex') if cw else None
        dye_p = layer_path(it, lid + '_dye')
        if use and hexcol and os.path.exists(dye_p):
            canvas = Image.alpha_composite(canvas, tint(base, load_rgba(dye_p), hexcol))
    canvas = Image.alpha_composite(canvas, HEAD)
    return canvas

def thumb(im, w=160, h=320):
    c = im.crop((40, 30, 520, 1100)).resize((w, h), Image.Resampling.LANCZOS)
    bg = Image.new('RGBA', (w, h), (238, 241, 244, 255))
    return Image.alpha_composite(bg, c)

def main():
    W = 1400
    pad = 28
    # ---- section 1: part catalog counts / type chips ----
    rows = []
    labels = {
        'material': '材质', 'collar': '领', 'sleeve': '袖', 'body': '衣身', 'hem': '下摆',
        'bottomStyle': '下装款式', 'length': '长度', 'pleats': '褶', 'pattern': '花纹', 'embroidery': '刺绣'
    }
    y = 0
    # we'll measure later; compose on a long canvas
    # pick one baked item per type for a mini strip
    type_item = {}
    for iid, it in GEN['items'].items():
        for slot, info in (it.get('parts') or {}).items():
            typ = info['type']
            type_item.setdefault((slot, typ), iid)

    # header height estimate
    # section 2: 48 sample items (16 per group, or all mixed 8x6)
    samples = []
    for g in ('top', 'dress', 'bottom'):
        xs = [i for i, it in GEN['items'].items() if it['group'] == g]
        samples.extend(xs[:16] if g != 'bottom' else xs[:16])
    samples = samples[:48]

    presets = list(GEN['presets']['female'].items())  # 20

    # pre-render thumbs
    print('render sample thumbs…')
    sample_thumbs = [thumb(render_ids([iid]), 150, 300) for iid in samples]
    print('render 20 presets…')
    preset_thumbs = []
    for name, p in presets:
        im = render_ids(p['items'], p.get('colorways'))
        preset_thumbs.append((name, thumb(im, 180, 360)))

    # type strip: use the item thumb crop of first matching, or just a color chip + name
    # Use a compact text/chip catalog (full figure grid would be huge). Plus a few part examples.
    print('layout…')
    # compute height
    header_h = 220
    cat_h = 10 * 52 + 80
    samp_cols, samp_w, samp_h = 8, 150, 300
    samp_rows = (len(samples) + samp_cols - 1) // samp_cols
    samp_sec = 70 + samp_rows * (samp_h + 28)
    pre_cols, pre_w, pre_h = 5, 180, 360
    pre_rows = 4
    pre_sec = 70 + pre_rows * (pre_h + 48)
    H = header_h + cat_h + samp_sec + pre_sec + 80
    canvas = Image.new('RGB', (W, H), (243, 241, 236))
    dr = ImageDraw.Draw(canvas)

    def text(xy, s, f=F, fill='#2a2a2a'):
        dr.text(xy, s, font=f, fill=fill)

    text((pad, 24), '《月下问道》部件化换装 · 总览', F, '#2a2a2a')
    sub = (f"库存：领 {CAT['counts']['collar']['n']} · 袖 {CAT['counts']['sleeve']['n']} · 衣身 {CAT['counts']['body']['n']} · "
           f"下摆 {CAT['counts']['hem']['n']} · 下装 {CAT['counts']['bottomStyle']['n']} · 长度 {CAT['counts']['length']['n']} · "
           f"褶 {CAT['counts']['pleats']['n']} · 花纹 {CAT['counts']['pattern']['n']} · 刺绣 {CAT['counts']['embroidery']['n']}")
    text((pad, 64), sub, Fs, '#555')
    dstat = GEN['distinctness']['structural']
    pix = GEN['distinctness']['silhouette']
    text((pad, 92),
         f"生成 {GEN['count']} 件（上衣 {GEN['counts']['top']} · 下装 {GEN['counts']['bottom']} · 连身 {GEN['counts']['dress']}）；"
         f"结构汉明 min 衣/下/裙 = {dstat['top']['min_hamming']}/{dstat['bottom']['min_hamming']}/{dstat['dress']['min_hamming']}；"
         f"剪影 Jaccard 距 mean {pix['mean_jaccard_distance']} p10 {pix['p10']}",
         Fx, '#666')
    pr = GEN['primaryRates']
    text((pad, 116), '200 件主维度：' + '  '.join(f'{k} {v*100:.1f}%' for k, v in pr.items()) + '（配色方案不计入 200）', Fx, '#666')
    text((pad, 140), '规则：小胡桃权威五维（材质+部件+花纹+刺绣，品质上限，部件投票风格，qi 气机）。染色不改五维。', Fx, '#666')
    text((pad, 164), '美术说明：程序化绘制，剪影可辨、同底模锚点；广袖/交领等仍偏简化，不是手绘成品。', Fx, '#666')

    y = header_h
    text((pad, y), '一、部件类型目录（每类 12+ 变体，下列为类型）', Fs)
    y += 36
    for slot, lab in labels.items():
        types = CAT['counts'][slot]['types']
        text((pad, y), lab, Fs, '#3E5A6A')
        x = pad + 90
        for typ, n in types.items():
            w = 8 * (len(typ) + 3) + 16
            dr.rounded_rectangle((x, y - 2, x + w, y + 24), 8, fill='#fff', outline='#c9c2b6')
            text((x + 8, y), f'{typ}×{n}', Fx)
            x += w + 8
        y += 48

    y += 10
    text((pad, y), '二、生成衣装样例（48 / 200，含上衣、连身、下装）', Fs)
    y += 36
    for i, th in enumerate(sample_thumbs):
        r, c = divmod(i, samp_cols)
        x = pad + c * (samp_w + 16)
        yy = y + r * (samp_h + 28)
        canvas.paste(th, (x, yy))
        name = ITEMS[samples[i]]['name']
        if len(name) > 12:
            name = name[:12] + '…'
        dr.text((x, yy + samp_h + 2), name, font=Fx, fill='#444')
    y += samp_rows * (samp_h + 28) + 16

    text((pad, y), '三、精品推荐 20 套（每场合 4 套；部分为设计套装，凑齐 3 件五维各 +1）', Fs)
    y += 36
    for i, (name, th) in enumerate(preset_thumbs):
        r, c = divmod(i, pre_cols)
        x = pad + c * (pre_w + 24)
        yy = y + r * (pre_h + 48)
        canvas.paste(th, (x, yy))
        lab = name.replace('精品·', '')
        dr.text((x, yy + pre_h + 4), lab, font=Fx, fill='#333')

    os.makedirs(os.path.dirname(OUT_STD), exist_ok=True)
    canvas.save(OUT_STD, optimize=True)
    # also repo copy next to data
    canvas.save(OUT_REPO, optimize=True)
    print('wrote', OUT_STD, canvas.size)

if __name__ == '__main__':
    main()
