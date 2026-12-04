"""立绘 → Q版 小人 程序化绘制库（Pillow，纯自绘，无任何第三方/AI 素材）。
规范见 docs/立绘转Q版规范.md。同一份角色 spec 既能画「立绘(tall)」也能画「Q版(chibi)」，
所以发色/发型/发饰/衣服主色/配饰天然一致。成年人：脸不画大圆眼、不画婴儿肥，Q版约 2.7 头身。
"""
import math
from PIL import Image, ImageDraw, ImageChops, ImageFilter

def mix(a, b, t): return tuple(int(round(a[i] * (1 - t) + b[i] * t)) for i in range(3))
MONO = False        # 灰度模式：发片画成灰度图，运行时再「灰度×色相」染色（和衣橱 _dye 同一思路）
def shade_of(c, t=0.22):
    if MONO: return tuple(int(v * (1 - 0.9 * t - 0.05)) for v in c)
    return mix(c, (60, 40, 90), t)       # 偏冷紫的暗部，分块上色
def hi_of(c, t=0.35):
    if MONO: return (255, 255, 255)
    return mix(c, (255, 255, 255), t)
LINE = (38, 26, 40)                                            # 深色描边基色
def line_of(c):
    if MONO: return (58, 58, 58)
    return mix(c, LINE, 0.78)

def smooth(pts, closed=True, n=7):
    """Catmull-Rom 平滑，得到有机曲线"""
    P = list(pts)
    if closed: P = [P[-1]] + P + [P[0], P[1]]
    else: P = [P[0]] + P + [P[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n):
            t = k / n; t2 = t * t; t3 = t2 * t
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in (0, 1)))
    if not closed: out.append(P[-2])
    return out

class Fig:
    """画布：设计坐标 u（frame 宽×高），内部按 S 倍超采样；part() 逐件叠放，每件自带描边+分块暗部"""
    ORDER = ('back', 'body', 'front', 'acc')
    def __init__(self, w, h, S=6):
        self.w, self.h, self.S = w, h, S
        self.layers = {k: Image.new('RGBA', (w * S, h * S), (0, 0, 0, 0)) for k in self.ORDER}; self.cur = 'body'
    @property
    def im(self): return self.layers[self.cur]
    def result_layers(self):
        return {k: v.resize((self.w, self.h), Image.LANCZOS) for k, v in self.layers.items()}
    def _mask(self, shapes):
        S = self.S; m = Image.new('L', self.im.size, 0); d = ImageDraw.Draw(m)
        for sh in shapes:
            k = sh[0]
            if k == 'poly': d.polygon([(x * S, y * S) for x, y in sh[1]], fill=255)
            elif k == 'ell': _, cx, cy, rx, ry = sh; d.ellipse([(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S], fill=255)
            elif k == 'line':
                _, pts, wd = sh; pp = [(x * S, y * S) for x, y in pts]; d.line(pp, fill=255, width=max(1, int(wd * S)), joint='curve')
                r = wd * S / 2
                for x, y in (pp[0], pp[-1]): d.ellipse([x - r, y - r, x + r, y + r], fill=255)
        return m
    def part(self, shapes, color, shade=True, outline=True, ow=0.9, off=(-1.5, -2.0), shade_c=None, hi=None, hi_off=None, clip=None):
        S = self.S; m = self._mask(shapes)
        if clip is not None: m = ImageChops.multiply(m, clip)
        if outline:
            r = ow * S
            o = m.filter(ImageFilter.GaussianBlur(r * 0.55)).point(lambda v: 255 if v > 14 else 0)
            ol = Image.new('RGBA', self.layers['body'].size, line_of(color) + (255,)); self.im.alpha_composite(Image.composite(ol, Image.new('RGBA', self.layers['body'].size, (0, 0, 0, 0)), o))
        fill = Image.new('RGBA', self.layers['body'].size, color + (255,))
        layer = Image.composite(fill, Image.new('RGBA', self.layers['body'].size, (0, 0, 0, 0)), m)
        if shade:        # 暗部 = 自身 − 自身向左上平移（光从左上来）→ 右下一道月牙
            sm = ImageChops.subtract(m, ImageChops.offset(m, int(-off[0] * S), int(-off[1] * S)))
            sm = sm.point(lambda v: 255 if v > 100 else 0)
            sc = shade_c or shade_of(color)
            layer.alpha_composite(Image.composite(Image.new('RGBA', self.layers['body'].size, sc + (255,)), Image.new('RGBA', self.layers['body'].size, (0, 0, 0, 0)), ImageChops.multiply(sm, m)))
        if hi and hi_off:   # 高光块
            hm = ImageChops.subtract(m, ImageChops.offset(m, int(hi_off[0] * S), int(hi_off[1] * S))).point(lambda v: 255 if v > 100 else 0)
            layer.alpha_composite(Image.composite(Image.new('RGBA', self.layers['body'].size, hi + (255,)), Image.new('RGBA', self.layers['body'].size, (0, 0, 0, 0)), ImageChops.multiply(hm, m)))
        self.im.alpha_composite(layer)
        return m
    def strokes(self, items, color=LINE, wd=0.6):
        """细线/点（五官、衣褶）：items = [(pts, width?)]"""
        S = self.S; d = ImageDraw.Draw(self.im)
        for it in items:
            pts, w = (it, wd) if isinstance(it[0], tuple) else it
            pp = [(x * S, y * S) for x, y in pts]
            d.line(pp, fill=color + (255,), width=max(1, int(w * S)), joint='curve')
            r = w * S / 2
            for x, y in (pp[0], pp[-1]): d.ellipse([x - r, y - r, x + r, y + r], fill=color + (255,))
    def dot(self, cx, cy, rx, ry, color, alpha=255):
        S = self.S; ov = Image.new('RGBA', self.layers['body'].size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
        d.ellipse([(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S], fill=color + (alpha,)); self.im.alpha_composite(ov)
    def result(self, size=None, only=None):
        base = Image.new('RGBA', self.layers['body'].size, (0, 0, 0, 0))
        for k in self.ORDER:
            if only is None or k in only: base.alpha_composite(self.layers[k])
        return base.resize((self.w, self.h) if size is None else size, Image.LANCZOS)

def ell_pts(cx, cy, rx, ry, n=24, a0=0, a1=360):
    return [(cx + rx * math.cos(math.radians(a)), cy + ry * math.sin(math.radians(a))) for a in [a0 + (a1 - a0) * i / n for i in range(n + 1)]]

# ---------------------------------------------------------------- 几何
GEOM = {
    # 设计坐标 u：Q版 frame 64×80，约 2.7 头身（头 ≈ 24u 高，含发约 28u）
    'chibi': dict(w=64, h=80, cx=32, head_cy=24, rx=12.6, ry=11.6, neck=35.2, sh_y=38.5, sh_w=8.6, waist_y=50, waist_w=6.6, hip_y=55,
                  hem_y=70, hem_w=12.5, feet_y=77, arm_len=13, hand_r=1.9, leg_gap=3.2, eye_dy=2.6, eye_dx=5.0, eye_rx=1.95, eye_ry=2.3),
    # 立绘（程序绘制的简化全身像）：约 7 头身
    'tall': dict(w=140, h=300, cx=70, head_cy=44, rx=15.5, ry=18.5, neck=62, sh_y=70, sh_w=22, waist_y=132, waist_w=15, hip_y=150,
                 hem_y=272, hem_w=34, feet_y=288, arm_len=74, hand_r=3.4, leg_gap=5, eye_dy=3.5, eye_dx=7.2, eye_rx=3.1, eye_ry=3.6),
}

NEW_HAIR = ('long_straight', 'twin_buns', 'updo', 'loose_wavy', 'short_bob', 'low_ponytail', 'half_loose', 'short_braids', 'short_topknot')

def _tall_spec(spec):
    """Q版 spec 里的 hem_y 等是 Q版 单位；画立绘时按比例换算"""
    import copy
    sp = copy.deepcopy(spec); O = sp['outfit']; c, t = GEOM['chibi'], GEOM['tall']
    def frac(y): return (y - c['waist_y']) / (c['feet_y'] - c['waist_y'])
    for k in ('hem_y', 'coat_hem'):
        if k in O: O[k] = t['waist_y'] + frac(O[k]) * (t['feet_y'] - t['waist_y'] - 8)
    for k in ('hem_w', 'sleeve_wide'):
        if k in O: O[k] = O[k] * 2.3
    return sp

def draw_char(spec, view='down', mode='chibi', frame=0, S=6, layers=False, hair=None, hair_mono=False):
    """画一个角色。view: down/up/left；frame: 0 站立 / 1 迈左 / 2 迈右（Q版行走）。
    layers=True 返回 {back, body, front, acc} 四层（后发在身体后面、前发在脸上面）；否则合成单图。
    hair: 覆盖 spec 的发型 id（长直/高马尾/双髻/盘发/披发/短发）；hair_mono: 发片画成灰度（运行时染色）。"""
    global MONO
    g = GEOM[mode]; F = Fig(g['w'], g['h'], S); cx = g['cx']
    import copy
    sp = copy.deepcopy(spec) if mode == 'chibi' else _tall_spec(spec)
    if hair: sp['hair']['style'] = hair
    MONO = False
    sc = g['rx'] / 12.6          # 相对 Q版 的整体比例，用于饰品/五官等小件
    bob = {0: 0, 1: -0.9, 2: -0.9}[frame] if mode == 'chibi' else 0
    swing = {0: 0, 1: 1, 2: -1}[frame] if mode == 'chibi' else 0
    sk = sp['skin']; cy = g['head_cy'] + bob
    side = view == 'left'
    hx = cx - (1.3 if side else 0)           # 侧面时头略前移
    chib = mode == 'chibi'
    if hair_mono:
        sp['hair']['color'] = (225, 225, 225)
    # ---- 地面影子（仅 Q版）→ 画在身体层
    F.cur = 'body'
    if chib: F.dot(cx, g['feet_y'] - 0.5, 11, 2.6, (20, 10, 30), 70)
    # ---- 后发（身体后面；背面视角里长发垂在背上，所以并入前发层）
    F.cur = 'front' if view == 'up' else 'back'
    MONO = hair_mono
    _back_hair(F, sp, view, g, cx, cy, hx, bob, sc, chib)
    MONO = False
    F.cur = 'body'
    _legs(F, sp, view, g, cx, bob, swing, chib)
    _body(F, sp, view, g, cx, bob, swing, chib)
    ny = g['neck'] + bob
    F.part([('poly', [(cx - 2.6 * sc, ny - 3), (cx + 2.6 * sc, ny - 3), (cx + 2.8 * sc, ny + 2.6), (cx - 2.8 * sc, ny + 2.6)])], sk, ow=0.7)
    _head(F, sp, view, g, cx, cy, hx, sc, chib)
    _face(F, sp, view, g, cx, cy, hx, sc, chib)
    F.cur = 'front'
    MONO = hair_mono
    _front_hair(F, sp, view, g, cx, cy, hx, sc, chib)
    MONO = False
    F.cur = 'acc'
    _accessories(F, sp, view, g, cx, cy, hx, bob, sc, chib)
    return F.result_layers() if layers else F.result()

# ================================================================ 各部件
def _back_hair(F, sp, view, g, cx, cy, hx, bob, sc, chib):
    H = sp['hair']; hc = H['color']; st = H['style']; rx, ry = g['rx'], g['ry']
    L = H.get('length', 0)         # 披发长度（占 Q版 躯干比例），0 = 无
    top = cy - ry
    kk = 1 if chib else 4.4
    if st in NEW_HAIR and st != 'long_straight':
        return _hair_back_new(F, sp, view, g, cx, cy, hx, bob, sc, chib, kk)
    if st in ('long_halfup', 'long_straight'):
        # 披肩长发：背后一大片，下摆到腰
        bot = cy + ry + (22 if chib else 100) * 1.0 + bob
        if view == 'left':
            pts = [(hx + 3, cy - ry + 1), (hx + 9.5, cy - 2), (hx + 12, cy + 8), (hx + 11.5, bot - 4), (hx + 8, bot + 1), (hx + 2, bot - 1), (hx - 2, cy + 10), (hx - 3, cy - 4)]
        else:
            w = rx + (3.2 if chib else 5)
            pts = [(cx - w, cy - 2), (cx - w - 1, cy + 12), (cx - w - .2, bot - 3), (cx - w * .7, bot + 1), (cx, bot - 1.5), (cx + w * .7, bot + 1), (cx + w + .2, bot - 3), (cx + w + 1, cy + 12), (cx + w, cy - 2), (cx, top)]
        F.part([('poly', smooth(pts))], hc, hi=hi_of(hc, .22), hi_off=(1.2, 3.0) if False else None)
    elif st == 'high_ponytail':
        bot = cy + ry + (H.get('tail', 14) if chib else 5 * H.get('tail', 14)) + bob
        if view == 'up':
            pts = [(cx - 3, top - 3), (cx + 4, top - 2), (cx + 6, cy + 4), (cx + 4.5, bot - 3), (cx + 1, bot + 2), (cx - 3, bot - 2), (cx - 4.5, cy + 6)]
            F.part([('poly', smooth(pts))], hc)
        elif view == 'left':
            pts = [(hx + 6, top + 1), (hx + 12, cy - 3), (hx + 13.5, cy + 8), (hx + 11, bot - 2), (hx + 7, bot + 1), (hx + 7.5, cy + 6), (hx + 4, cy - 2)]
            F.part([('poly', smooth(pts))], hc)
        else:
            pts = [(cx + rx - 2, top + 1), (cx + rx + 3.2, cy), (cx + rx + 3.5, cy + 10), (cx + rx + 1, bot - 2), (cx + rx - 1.5, cy + 8)]
            F.part([('poly', smooth(pts))], hc)
    elif st == 'side_bun':
        if view == 'down': F.part([('ell', cx + rx - 3, cy + 5, 4.6, 4.8)], hc)
        elif view == 'up': F.part([('ell', cx, cy + 6.5, 5.2, 5.0)], hc)
        elif view == 'left': F.part([('ell', hx + rx - 1, cy + 4, 5.0, 5.2)], hc)
    elif st == 'halfup_long':
        bot = cy + ry + (18 if chib else 90) + bob
        if view == 'left':
            pts = [(hx + 3, top + 2), (hx + 10, cy - 1), (hx + 11.5, cy + 12), (hx + 10, bot - 3), (hx + 5, bot), (hx + 2, cy + 8)]
        else:
            w = rx + (1.8 if chib else 3)
            pts = [(cx - w, cy), (cx - w - .3, cy + 12), (cx - w * .8, bot - 2), (cx, bot + .5), (cx + w * .8, bot - 2), (cx + w + .3, cy + 12), (cx + w, cy), (cx, top)]
        F.part([('poly', smooth(pts))], hc)
    elif st == 'short_tail':
        bot = cy + ry + (5 if chib else 24) + bob
        if view == 'up': F.part([('poly', smooth([(cx - 3.4, cy - 1), (cx + 3.4, cy - 1), (cx + 3, bot), (cx, bot + 2.5), (cx - 3, bot)]))], hc)
        elif view == 'left': F.part([('poly', smooth([(hx + 8, cy - 2), (hx + 13, cy + 3), (hx + 12, bot), (hx + 9, bot + 1.5), (hx + 8, cy + 5)]))], hc)
        elif view == 'down': F.part([('poly', smooth([(cx + rx - 2, cy), (cx + rx + 1.5, cy + 3), (cx + rx + 1.5, bot - 2), (cx + rx - 1, bot - 3)]))], hc)
    elif st in ('daoji', 'guan'):
        pass

def _wavy_bottom(x0, x1, y, n, amp):
    pts = []
    for i in range(n + 1):
        t = i / n; pts.append((x0 + (x1 - x0) * t, y + (amp if i % 2 == 0 else -amp * .6)))
    return pts

def _hair_back_new(F, sp, view, g, cx, cy, hx, bob, sc, chib, kk):
    H = sp['hair']; hc = H['color']; st = H['style']; rx, ry = g['rx'], g['ry']; top = cy - ry
    if st == 'loose_wavy':
        bot = cy + ry + 11 * kk + bob; w = rx + 4.4 * (1 if chib else 1.4)
        if view == 'left':
            pts = [(hx + 2.5, top + 1), (hx + 10.5, cy - 2), (hx + 13.2, cy + 8), (hx + 12.4, bot - 3), (hx + 9, bot + 1.8), (hx + 6, bot - 1), (hx + 3, bot + 1.4), (hx - 1.5, cy + 9), (hx - 3, cy - 4)]
        else:
            pts = [(cx - w, cy - 2), (cx - w - 1.4, cy + 8)] + _wavy_bottom(cx - w - 1.0, cx + w + 1.0, bot, 6, 1.6) + [(cx + w + 1.4, cy + 8), (cx + w, cy - 2), (cx, top)]
        F.part([('poly', smooth(pts, n=5))], hc)
    elif st == 'short_bob':
        bot = cy + ry - (0.8 if chib else 3) + bob; w = rx + 1.9 * (1 if chib else 1.5)
        if view == 'left':
            pts = [(hx + 2.5, top + 1), (hx + 10.5, cy - 1), (hx + 11.6, bot - 2), (hx + 8, bot + 1.4), (hx + 2, bot - .6), (hx - 2.2, cy + 6), (hx - 3, cy - 4)]
        else:
            pts = [(cx - w, cy - 2), (cx - w - .5, bot - 1), (cx - w * .55, bot + 1.6), (cx + w * .55, bot + 1.6), (cx + w + .5, bot - 1), (cx + w, cy - 2), (cx, top)]
        F.part([('poly', smooth(pts, n=5))], hc)
    elif st == 'twin_buns':
        bot = cy + ry + 13 * kk + bob; wd = 4.2 * (1 if chib else 1.5)
        if view == 'left':
            F.part([('poly', smooth([(hx + 4, cy - 2), (hx + 11, cy), (hx + 11.4, bot - 2), (hx + 7.5, bot + 1), (hx + 4.4, bot - 1), (hx + 3.6, cy + 6)], n=4))], hc)
        else:
            for s_ in (-1, 1):
                xo = cx + s_ * (rx + 1.6)
                F.part([('poly', smooth([(xo - wd * .5, cy - 2), (xo + wd * .6, cy - 2), (xo + s_ * 1.2 + wd * .55, bot - 2), (xo + s_ * .6, bot + 1.3), (xo - wd * .55, bot - 1.5)], n=4))], hc)
    elif st == 'low_ponytail':
        bot = cy + ry + 13 * kk + bob; ty = cy + ry * .55
        if view == 'up': F.part([('poly', smooth([(cx - 2.6, ty), (cx + 2.6, ty), (cx + 3.4, bot - 3), (cx + .6, bot + 1.6), (cx - 2.4, bot - 1.2)], n=4))], hc)
        elif view == 'left': F.part([('poly', smooth([(hx + rx * .62, ty - 1), (hx + rx * .62 + 4.2, ty + 2), (hx + rx * .62 + 5, bot - 3), (hx + rx * .62 + 2, bot + 1.2), (hx + rx * .62 - .6, bot - 2)], n=4))], hc)
        else: F.part([('poly', smooth([(cx - 3.2, ty), (cx + 3.2, ty), (cx + 3.6, bot - 4), (cx, bot), (cx - 3.4, bot - 3)], n=4))], hc)
    elif st == 'half_loose':
        bot = cy + ry + 14 * kk + bob
        if view == 'left': pts = [(hx + 3, top + 2), (hx + 10, cy - 1), (hx + 11.2, cy + 11), (hx + 9.6, bot - 3), (hx + 5, bot), (hx + 2, cy + 8)]
        else:
            w = rx + (1.9 if chib else 3)
            pts = [(cx - w, cy), (cx - w - .3, cy + 11), (cx - w * .8, bot - 2), (cx, bot + .5), (cx + w * .8, bot - 2), (cx + w + .3, cy + 11), (cx + w, cy), (cx, top)]
        F.part([('poly', smooth(pts))], hc)
    elif st == 'short_braids':
        bot = cy + ry + 2.6 * kk + bob; w = rx + 1.7 * (1 if chib else 1.5)
        if view == 'left': pts = [(hx + 2.5, top + 1), (hx + 10.5, cy - 1), (hx + 11.6, bot - 2), (hx + 8, bot + 1.4), (hx + 2, bot - .6), (hx - 2.2, cy + 6), (hx - 3, cy - 4)]
        else: pts = [(cx - w, cy - 2), (cx - w - .4, bot - 1), (cx - w * .55, bot + 1.6), (cx + w * .55, bot + 1.6), (cx + w + .4, bot - 1), (cx + w, cy - 2), (cx, top)]
        F.part([('poly', smooth(pts, n=5))], hc)
    elif st == 'updo':
        if view == 'left':
            F.part([('ell', hx + rx * .72, cy - ry * .38, 5.8 * sc, 5.4 * sc)], hc)

def _legs(F, sp, view, g, cx, bob, swing, chib):

    O = sp['outfit']; boot = O.get('boots', (74, 62, 74)); fy = g['feet_y']
    trousers = O.get('trousers')
    hem = g['hem_y'] if not O.get('hem_y') else O['hem_y']
    if not chib:
        for sgn in (-1, 1):
            x = cx + sgn * g['leg_gap'] * 1.8
            if trousers or O.get('legs'):
                F.part([('poly', smooth([(x - 7, hem - 6), (x + 7, hem - 6), (x + 5.2, fy - 4), (x - 5.2, fy - 4)], n=3))], trousers or O['legs'], shade_c=shade_of(trousers or O['legs'], .3), ow=0.9)
            F.part([('ell', x + sgn * 1.2, fy - 2, 8.4, 4.4)], boot, ow=0.9)
        return
    # Q版：小腿 + 鞋
    if view == 'left':
        a = 2.6 * swing
        F.part([('poly', [(cx - 3 + a - 1.2, hem - 3), (cx - 3 + a + 1.6, hem - 3), (cx - 3 + a + 1.8, fy - 2), (cx - 3 + a - 2.6, fy - 2)])], trousers or O.get('legs', sp['skin']), shade=False, ow=0.7)
        F.part([('ell', cx - 3.8 + a, fy - 1.4, 3.8, 2.0)], boot, shade=False, ow=0.7)
        b = -2.6 * swing
        F.part([('poly', [(cx + 1 + b - 1.2, hem - 3), (cx + 1 + b + 1.6, hem - 3), (cx + 1 + b + 1.8, fy - 2), (cx + 1 + b - 2.6, fy - 2)])], trousers or O.get('legs', sp['skin']), shade=False, ow=0.7)
        F.part([('ell', cx + .2 + b, fy - 1.4, 3.8, 2.0)], boot, shade=False, ow=0.7)
        return
    for sgn, ph in ((-1, swing), (1, -swing)):
        x = cx + sgn * g['leg_gap']; lift = -1.5 if ph > 0 else 0
        F.part([('poly', [(x - 1.8, hem - 3), (x + 1.8, hem - 3), (x + 1.7, fy - 2 + lift), (x - 1.7, fy - 2 + lift)])], trousers or O.get('legs', sp['skin']), shade=False, ow=0.7)
        F.part([('ell', x + sgn * 0.3, fy - 1.3 + lift, 3.5, 2.1)], boot, shade=False, ow=0.7)

def _body(F, sp, view, g, cx, bob, swing, chib):
    O = sp['outfit']; sk = sp['skin']; k = O['kind']
    sy, wy, hy, sw, ww, hw = g['sh_y'] + bob, g['waist_y'] + bob, g['hem_y'] + (bob if chib else 0), g['sh_w'], g['waist_w'], g['hem_w']
    side = view == 'left'
    if k in ('jinzhuang', 'apron'): hw = O.get('hem_w', hw * (0.78 if k == 'jinzhuang' else 1.0))
    hw = O.get('hem_w', hw)
    top, skirt, trim, sash = O['top'], O.get('skirt'), O.get('trim', (240, 230, 200)), O.get('sash')
    coat = O.get('coat'); sleeve_c = coat or O.get('sleeve') or top
    hemy = O.get('hem_y', hy)
    narrow = 0.62 if side else 1.0
    wav = lambda x, y, i: (x, y + (0.8 if i % 2 else -0.4))
    # ---- 下装
    if skirt:
        if side: pts = [(cx - 6.5, wy - 1), (cx + 5.5, wy - 1), (cx + 8.2, hemy - 1), (cx + 5, hemy + 0.8), (cx - 1, hemy - 0.4), (cx - 7, hemy + 0.8), (cx - 9, hemy - 1)]
        else: pts = [(cx - ww, wy - 1), (cx + ww, wy - 1), (cx + hw * .96, hemy - 1), (cx + hw * .6, hemy + 0.9), (cx + hw * .2, hemy - .3), (cx - hw * .2, hemy + .9), (cx - hw * .6, hemy - .2), (cx - hw * .96, hemy + .6)]
        F.part([('poly', smooth(pts, n=5))], skirt, shade_c=shade_of(skirt, .26), off=(-2.2, -1.2) if chib else (-3, -2))
        if not side and chib:
            F.strokes([[(cx - 1.5, wy + 3), (cx - 3.5, hemy - 2)], [(cx + 3, wy + 3), (cx + 5, hemy - 2)]], color=shade_of(skirt, .38), wd=.45)
    elif O.get('trousers'):
        t = O['trousers']
        if chib: F.part([('poly', smooth([(cx - ww - .5, wy), (cx + ww + .5, wy), (cx + ww + 1.2, hemy - 1), (cx - ww - 1.2, hemy - 1)], n=3))], t, shade_c=shade_of(t, .3))
    # ---- 躯干
    if side: tor = [(cx - 4.8, sy - 1), (cx + 4.8, sy - 1), (cx + 5.2, wy), (cx + 5.0, wy + 4), (cx - 5.0, wy + 4), (cx - 5.2, wy)]
    else: tor = [(cx - sw + 1.2, sy - 1), (cx + sw - 1.2, sy - 1), (cx + ww + .4, wy), (cx + ww + 1.2, wy + (4 if chib else 14)), (cx - ww - 1.2, wy + (4 if chib else 14)), (cx - ww - .4, wy)]
    F.part([('poly', smooth(tor, n=4))], top, shade_c=shade_of(top, .26))
    if k == 'robe' and not skirt:    # 长袍：衣身直通下摆
        if side: body = [(cx - 5.2, sy), (cx + 5.2, sy), (cx + 7.5, hemy - 1), (cx + 4, hemy + 0.8), (cx - 2, hemy), (cx - 7.5, hemy + 0.6)]
        else: body = [(cx - sw + 1, sy), (cx + sw - 1, sy), (cx + ww + .8, wy), (cx + hw, hemy - 1), (cx + hw * .5, hemy + 1), (cx, hemy - .2), (cx - hw * .5, hemy + 1), (cx - hw, hemy - .6), (cx - ww - .8, wy)]
        F.part([('poly', smooth(body, n=5))], top, shade_c=shade_of(top, .26), off=(-2.4, -1.4) if chib else (-3, -2))
    if k == 'apron':
        a = O['apron']
        if view == 'down':
            F.part([('poly', smooth([(cx - 4.2, sy + 3.5), (cx + 4.2, sy + 3.5), (cx + 6.4, wy + 1), (cx + 7.6, hemy - 5), (cx - 7.6, hemy - 5), (cx - 6.4, wy + 1)], n=4))], a, shade_c=shade_of(a, .14))
            F.strokes([[(cx - 4.2, sy + 3.5), (cx - 6.5, sy - 0.5)], [(cx + 4.2, sy + 3.5), (cx + 6.5, sy - 0.5)]], color=line_of(a), wd=.5)
        elif view == 'up':
            F.strokes([[(cx - 6.5, sy), (cx + 6.5, wy)], [(cx + 6.5, sy), (cx - 6.5, wy)]], color=line_of(a), wd=.55)
    # ---- 外袍（鹤氅等）
    if coat:
        ch = O.get('coat_hem', hemy)
        if view == 'down':
            for sgn in (-1, 1):
                pts = [(cx + sgn * 2.4, sy - 1.5), (cx + sgn * (sw + 1.2), sy - 1.2), (cx + sgn * (ww + 3.6), wy), (cx + sgn * (hw + 1.4), ch - 1), (cx + sgn * (hw * .55), ch + .9), (cx + sgn * 3.2, ch - .4)]
                F.part([('poly', smooth(pts, n=4))], coat, shade_c=shade_of(coat, .16), off=(-2, -1.2))
        elif view == 'up':
            pts = [(cx - sw - .2, sy - 1.4), (cx + sw + .2, sy - 1.4), (cx + ww + 3.4, wy), (cx + hw + 1.4, ch - 1), (cx + hw * .5, ch + 1), (cx, ch - .3), (cx - hw * .5, ch + 1), (cx - hw - 1.4, ch - 1), (cx - ww - 3.4, wy)]
            F.part([('poly', smooth(pts, n=4))], coat, shade_c=shade_of(coat, .16))
        else:
            pts = [(cx - 5.6, sy - 1.4), (cx + 5.6, sy - 1.4), (cx + 6.6, wy), (cx + 8.2, ch - 1), (cx + 3, ch + 1), (cx - 3, ch - .2), (cx - 8.2, ch + .8), (cx - 6.6, wy)]
            F.part([('poly', smooth(pts, n=4))], coat, shade_c=shade_of(coat, .16))
        # 袖口纹饰（鹤）省略，仅留袖缘线
    # ---- 腰带/束腰
    if sash:
        if side: F.part([('poly', [(cx - 5.4, wy - 1.6), (cx + 5.4, wy - 1.6), (cx + 5.4, wy + 1.8), (cx - 5.4, wy + 1.8)])], sash, shade=False, ow=0.6)
        else:
            F.part([('poly', [(cx - ww - 1.4, wy - 1.7), (cx + ww + 1.4, wy - 1.7), (cx + ww + 1.6, wy + 1.9), (cx - ww - 1.6, wy + 1.9)])], sash, shade=False, ow=0.6)
            if view == 'down' and O.get('knot', True):
                F.part([('poly', [(cx - 1.4, wy + 1.5), (cx + 1.4, wy + 1.5), (cx + 2.8, wy + 7), (cx + 0.6, wy + 6), (cx, wy + 8), (cx - 0.6, wy + 6), (cx - 2.8, wy + 7)])], sash, shade=False, ow=0.5)
    # ---- 领口（交领 V 形）
    if view == 'down':
        col = O.get('collar', trim)
        F.part([('poly', [(cx - 3.8, sy - 2.4), (cx - 1.4, sy - 2.4), (cx + 1.4, sy + 6), (cx + 0.2, sy + 6.4)]), ('poly', [(cx + 3.8, sy - 2.4), (cx + 1.4, sy - 2.4), (cx - 1.4, sy + 6), (cx - 0.2, sy + 6.4)])], col, shade=False, ow=0.5)
    elif view == 'up':
        F.part([('poly', [(cx - 3.6, sy - 2.5), (cx + 3.6, sy - 2.5), (cx + 3.4, sy - .2), (cx - 3.4, sy - .2)])], O.get('collar', trim), shade=False, ow=0.5)
    # ---- 手臂 + 袖
    _arms(F, sp, view, g, cx, bob, swing, sleeve_c, chib)

def _arms(F, sp, view, g, cx, bob, swing, sleeve_c, chib):
    O = sp['outfit']; sk = sp['skin']; sy = g['sh_y'] + bob; al = g['arm_len']
    wide = O.get('sleeve_wide', 0)          # 宽袖：袖口外扩量
    cuff = O.get('cuff')
    if view == 'left':
        a = 3.2 * swing
        # 近侧手臂（画在身体前面）
        x0, y0 = cx - 0.5, sy + 0.8; x1, y1 = cx - 0.5 + a, sy + al - 2
        F.part([('poly', smooth([(x0 - 2.3, y0), (x0 + 2.3, y0), (x1 + 2.3 + wide, y1), (x1 - 2.3 - wide * .3, y1)], n=3))], sleeve_c, shade=True, ow=0.7)
        F.part([('ell', x1 + 0.3, y1 + 1.4, g['hand_r'], g['hand_r'] * 1.05)], sk, shade=False, ow=0.6)
        return
    for sgn, ph in ((-1, swing), (1, -swing)):
        x0 = cx + sgn * (g['sh_w'] - 1.2); y0 = sy + 0.5
        dy = -1.6 * ph if chib else 0
        x1 = cx + sgn * (g['sh_w'] + (1.6 if chib else 9)); y1 = sy + al + dy
        if view == 'up': pass
        w0 = 2.4 if chib else 5.2; w1 = w0 + wide
        poly = [(x0 - w0 * .8, y0), (x0 + w0 * .8, y0), (x1 + w1 * sgn * .2 + w1 * .55, y1), (x1 + w1 * sgn * .2 - w1 * .55, y1)]
        if sgn < 0 and not chib: pass
        F.part([('poly', smooth(poly, n=3))], sleeve_c, shade_c=shade_of(sleeve_c, .2), ow=0.7)
        if cuff: F.part([('poly', [(x1 - w1 * .55 + sgn * .2 * w1, y1 - 1.6), (x1 + w1 * .55 + sgn * .2 * w1, y1 - 1.6), (x1 + w1 * .6 + sgn * .2 * w1, y1 + .2), (x1 - w1 * .6 + sgn * .2 * w1, y1 + .2)])], cuff, shade=False, ow=0.4)
        F.part([('ell', x1 + sgn * .2 * w1, y1 + (1.7 if chib else 3.4), g['hand_r'], g['hand_r'] * 1.05)], sk, shade=False, ow=0.6)

def _head(F, sp, view, g, cx, cy, hx, sc, chib):
    sk = sp['skin']; rx, ry = g['rx'], g['ry']
    if view == 'left':
        pts = ell_pts(hx, cy, rx * .92, ry, 28)
        pts = [(x - (1.2 * sc if y > cy + ry * .3 else 0), y) for x, y in pts]
        F.part([('poly', pts)], sk, shade_c=shade_of(sk, .13), off=(-1.2, -1.2))
        # 鼻
        F.part([('poly', [(hx - rx * .92 + .2, cy + 3 * sc), (hx - rx * .92 - 1.1 * sc, cy + 5.4 * sc), (hx - rx * .92 + 1, cy + 5.8 * sc)])], sk, shade=False, outline=True, ow=.45)
    else:
        # 下巴稍尖、略瘦的成年脸型：上宽下收
        pts = [(cx - rx, cy - 1 * sc), (cx - rx * .97, cy + ry * .45), (cx - rx * .6, cy + ry * .88), (cx, cy + ry), (cx + rx * .6, cy + ry * .88), (cx + rx * .97, cy + ry * .45), (cx + rx, cy - 1 * sc), (cx + rx * .8, cy - ry * .8), (cx, cy - ry), (cx - rx * .8, cy - ry * .8)]
        F.part([('poly', smooth(pts, n=6))], sk, shade_c=shade_of(sk, .13), off=(-1.2, -1.4))
        if view == 'down':   # 耳
            for s_ in (-1, 1): F.part([('ell', cx + s_ * (rx + .2), cy + 3 * sc, 1.5 * sc, 2.2 * sc)], sk, shade=False, ow=0.5)

def _front_hair(F, sp, view, g, cx, cy, hx, sc, chib):
    H = sp['hair']; hc = H['color']; st = H['style']; rx, ry = g['rx'], g['ry']; top = cy - ry
    hh = hi_of(hc, .3)
    R = rx + (0.9 * sc)
    if view == 'up':
        pts = [(cx - R, cy + 1), (cx - R * .98, cy + ry * .6), (cx - R * .5, cy + ry * .95), (cx, cy + ry * 1.02), (cx + R * .5, cy + ry * .95), (cx + R * .98, cy + ry * .6), (cx + R, cy + 1), (cx + R * .85, cy - ry * .85), (cx, cy - ry - 1.4 * sc), (cx - R * .85, cy - ry * .85)]
        F.part([('poly', smooth(pts, n=6))], hc, hi=hh, hi_off=(0, 0) if False else None)
        # 天使环高光
        F.part([('poly', smooth([(cx - R * .6, cy - ry * .45), (cx, cy - ry * .62), (cx + R * .6, cy - ry * .45), (cx, cy - ry * .4)], n=4))], hh, shade=False, outline=False)
    elif view == 'left':
        pts = [(hx - rx * .8, cy - ry * .35), (hx - rx * .45, cy - ry * .98), (hx + 2, cy - ry - 1.2 * sc), (hx + rx * .9, cy - ry * .6), (hx + rx * 1.05, cy + ry * .5), (hx + rx * .5, cy + ry * .75), (hx + 2.5, cy + 1), (hx + 1, cy - 3 * sc), (hx - rx * .4, cy - ry * .45)]
        F.part([('poly', smooth(pts, n=6))], hc)
        F.part([('poly', smooth([(hx - rx * .3, cy - ry * .78), (hx + 3, cy - ry * .92), (hx + rx * .7, cy - ry * .55), (hx + 3, cy - ry * .6)], n=4))], hh, shade=False, outline=False)
    else:
        # 刘海：分缝 + 两侧鬓发（成人感：额头留出一点，不盖眼）
        bang = H.get('bangs', 'part'); sl = H.get('side', 8 if st == 'short_bob' else 4)
        pts = [(cx - R, cy + sl * sc), (cx - R, cy - 2 * sc), (cx - R * .85, cy - ry * .85), (cx - R * .35, cy - ry - 1.5 * sc), (cx + R * .35, cy - ry - 1.5 * sc), (cx + R * .85, cy - ry * .85), (cx + R, cy - 2 * sc), (cx + R, cy + sl * sc),
               (cx + R * .8, cy + (sl - 2.8) * sc), (cx + R * .62, cy - 2.2 * sc)]
        if bang == 'part':
            pts += [(cx + R * .3, cy - 4.4 * sc), (cx + 0.8 * sc, cy - 6.6 * sc), (cx - R * .2, cy - 4.0 * sc), (cx - R * .55, cy - 2.2 * sc), (cx - R * .8, cy + (sl - 2.8) * sc)]
        elif bang == 'swept':
            pts += [(cx + R * .2, cy - 5.2 * sc), (cx - R * .3, cy - 5 * sc), (cx - R * .62, cy - 2.8 * sc), (cx - R * .8, cy + (sl - 2.6) * sc)]
        elif bang == 'short':
            pts += [(cx + R * .35, cy - 5.2 * sc), (cx, cy - 4.2 * sc), (cx - R * .35, cy - 5.4 * sc), (cx - R * .62, cy - 2.4 * sc), (cx - R * .8, cy + (sl - 3) * sc)]
        elif bang == 'none':
            pts = [(cx - R, cy + sl * sc), (cx - R, cy - 2 * sc), (cx - R * .85, cy - ry * .85), (cx - R * .35, cy - ry - 1.5 * sc), (cx + R * .35, cy - ry - 1.5 * sc), (cx + R * .85, cy - ry * .85), (cx + R, cy - 2 * sc), (cx + R, cy + sl * sc), (cx + R * .8, cy - 1.4 * sc), (cx + R * .45, cy - ry * .6), (cx - R * .45, cy - ry * .6), (cx - R * .8, cy - 1.4 * sc)]
        F.part([('poly', smooth(pts, n=5))], hc)
        F.part([('poly', smooth([(cx - R * .5, cy - ry * .72), (cx, cy - ry * .86), (cx + R * .5, cy - ry * .72), (cx, cy - ry * .6)], n=4))], hh, shade=False, outline=False)
        if st == 'low_ponytail':       # 左侧(画面右)留一缕鬓发
            F.part([('poly', smooth([(cx + R - .6, cy + 2 * sc), (cx + R + 1.4 * sc, cy + 4), (cx + R + .8 * sc, cy + ry + 7 * sc), (cx + R - 1.0, cy + ry + 4.4 * sc)], n=4))], hc, ow=.7)
        elif st == 'guan':             # 两鬓各垂一缕
            for s_ in (-1, 1):
                F.part([('poly', smooth([(cx + s_ * (R - .5), cy + 1 * sc), (cx + s_ * (R + 1.0 * sc), cy + 3), (cx + s_ * (R + .6 * sc), cy + ry + 3 * sc), (cx + s_ * (R - 1.0), cy + ry + 1.4 * sc)], n=4))], hc, ow=.6)
        elif st == 'short_braids' and chib:     # 两侧细麻花辫垂在胸前
            for s_ in (-1, 1):
                bx0 = cx + s_ * (R + .2)
                for i in range(4):
                    by = cy + ry * .55 + i * 2.5
                    F.part([('ell', bx0 + s_ * (.35 if i % 2 else -.15), by, 1.7, 1.45)], hc, ow=.55)
        if H.get('style') in ('long_halfup', 'halfup_long', 'long_straight', 'loose_wavy', 'half_loose'):    # 垂到胸前的两缕
            for s_ in (-1, 1):
                F.part([('poly', smooth([(cx + s_ * (R - .6), cy + 2 * sc), (cx + s_ * (R + 1.8 * sc), cy + 4), (cx + s_ * (R + 1.2 * sc), cy + ry + 7 * sc), (cx + s_ * (R - .8), cy + ry + 5 * sc)], n=4))], hc, ow=.7)
    # ---- 发髻/发顶造型
    kk = 1 if chib else 4.4
    if st == 'twin_buns':      # 成年女子的双挽髻：位于头顶两侧偏上，不是低龄的双马尾
        if view == 'left': F.part([('ell', hx + 1.5, top + 1.0 * sc, 4.6 * sc, 4.2 * sc)], hc)
        else:
            for s_ in (-1, 1):
                F.part([('ell', cx + s_ * rx * .62, top + 1.4 * sc, 4.4 * sc, 4.0 * sc)], hc)
                F.part([('poly', smooth([(cx + s_ * rx * .62 - 2.6 * sc, top + .2 * sc), (cx + s_ * rx * .62, top - .6 * sc), (cx + s_ * rx * .62 + 2.6 * sc, top + .2 * sc), (cx + s_ * rx * .62, top + 1 * sc)], n=4))], hi_of(hc, .28), shade=False, outline=False)
    elif st == 'updo':
        if view == 'down': F.part([('ell', hx, top - 1.6 * sc, 5.6 * sc, 4.6 * sc)], hc); F.part([('poly', smooth([(hx - 3.6 * sc, top - 2.4 * sc), (hx, top - 4.2 * sc), (hx + 3.6 * sc, top - 2.4 * sc), (hx, top - 1.4 * sc)], n=4))], hi_of(hc, .28), shade=False, outline=False)
        elif view == 'up': F.part([('ell', cx, top + 3.4 * sc, 6.4 * sc, 5.6 * sc)], hc); F.part([('poly', smooth([(cx - 4 * sc, top + 1.6 * sc), (cx, top + 0 * sc), (cx + 4 * sc, top + 1.6 * sc), (cx, top + 2.6 * sc)], n=4))], hi_of(hc, .28), shade=False, outline=False)
    elif st in ('long_straight', 'loose_wavy', 'short_bob'):
        pass
    elif st == 'half_loose':       # 半披发 + 木簪小发髻
        bx = hx if view != 'left' else hx + 2
        F.part([('ell', bx, top - 1.2 * sc, 3.6 * sc, 3.0 * sc)], hc)
        F.part([('poly', smooth([(bx - 2.4 * sc, top - 2.4 * sc), (bx, top - 3.5 * sc), (bx + 2.4 * sc, top - 2.4 * sc)], closed=False)+[(bx, top - 1.8 * sc)])], hi_of(hc, .28), shade=False, outline=False)
    elif st == 'short_topknot':
        F.part([('ell', hx + (1.6 if view == 'left' else 0), top - 1.6 * sc, 2.9 * sc, 2.7 * sc)], hc)
    elif st == 'long_halfup':
        bx = hx if view != 'left' else hx + 2
        F.part([('ell', bx, top - 1.6 * sc, 5.0 * sc, 4.0 * sc)], hc)
        F.part([('poly', smooth([(bx - 3.6 * sc, top - 3.2 * sc), (bx, top - 4.6 * sc), (bx + 3.6 * sc, top - 3.2 * sc)], closed=False)+[(bx, top - 2.4 * sc)])], hi_of(hc, .28), shade=False, outline=False)
    elif st == 'high_ponytail':
        if view == 'down': F.part([('ell', cx + 2.5 * sc, top - 1.2 * sc, 3.6 * sc, 3.0 * sc)], hc)
        if view == 'up': F.part([('ell', cx, top - 0.5, 3.8 * sc, 3.6 * sc)], hc)
    elif st == 'daoji':
        bx = hx
        F.part([('ell', bx, top - 2.2 * sc, 4.4 * sc, 4.4 * sc)], hc)
    elif st == 'guan':
        F.part([('ell', hx, top - 2 * sc, 3.8 * sc, 4.0 * sc)], hc)
    elif st == 'halfup_long':
        F.part([('ell', hx, top - 1.2 * sc, 3.4 * sc, 3.2 * sc)], hc)
    elif st == 'short_tail':
        F.part([('ell', hx + (1 if view == 'up' else 0), top - .2, 3.6 * sc, 3.0 * sc)], hc) if view in ('up',) else None

def _face(F, sp, view, g, cx, cy, hx, sc, chib):
    if view == 'up': return
    fm = sp.get('face', {}); ec = fm.get('eye', (70, 50, 70)); kind = fm.get('kind', 'f'); mood = fm.get('mood', 'calm')
    if mood == 'villain': ec = (150, 34, 44)
    ex, ey = g['eye_dx'], cy + g['eye_dy']; erx, ery = g['eye_rx'], g['eye_ry']
    brow_c = fm.get('brow', sp['hair']['color']); brow_c = mix(brow_c, LINE, .35)
    # 眉：内端(靠鼻)/外端的纵向偏移（正=向下）。stern 内压、sad 内扬、surprised 整体上抬
    din, dout = 0.0, 0.0
    if mood in ('stern', 'villain'): din, dout = 1.0, -0.3
    elif mood == 'sad': din, dout = -1.0, 0.6
    elif mood == 'surprised': din, dout = -1.4, -1.4
    elif mood == 'squint': din = dout = -0.4
    if fm.get('droop'): dout += 0.55
    if view == 'left':
        x = hx - g['rx'] * .92 + 4.0 * sc
        _eye(F, x, ey, erx * .85, ery, ec, kind, mood, 1)
        F.strokes([[(x - 2.2 * sc, ey - 4.2 * sc + din * sc), (x + 1.6 * sc, ey - 4.6 * sc + dout * sc)]], color=brow_c, wd=.7 * sc if kind == 'm' else .55 * sc)
        F.strokes([[(x - 3 * sc, ey + 5 * sc), (x - 1.4 * sc, ey + 5.5 * sc)]], color=(150, 80, 90), wd=.5 * sc)
        return
    for s_ in (-1, 1): _eye(F, hx + s_ * ex, ey, erx, ery, ec, kind, mood, s_)
    bw = (0.8 if kind == 'm' else .55) * sc
    for s_ in (-1, 1):
        by = ey - (4.6 if kind != 'm' else 4.0) * sc
        lift = -0.9 * sc if (mood == 'smirk' and s_ == 1) else 0
        i_, o_ = din * sc + lift, dout * sc + lift
        if kind == 'm': F.strokes([[(hx + s_ * (ex + 2.7 * sc), by + 0.3 * sc + o_), (hx + s_ * (ex - .5 * sc), by - 0.9 * sc + (i_ + o_) / 2), (hx + s_ * (ex - 2.6 * sc), by + 0.1 + i_)]], color=brow_c, wd=bw)
        else: F.strokes([[(hx + s_ * (ex + 2.4 * sc), by + .4 * sc + o_), (hx + s_ * ex, by - .5 * sc + (i_ + o_) / 2), (hx + s_ * (ex - 2.2 * sc), by + .1 + i_)]], color=brow_c, wd=bw)
    # 腮红（女性淡；blush 表情男女都加重）
    ba = 150 if mood == 'blush' else (60 if kind == 'f' else 0)
    if ba:
        for s_ in (-1, 1): F.dot(hx + s_ * (ex + 1.2 * sc), ey + 4.2 * sc, 2.6 * sc, 1.4 * sc, (240, 120, 140), ba)
    # 鼻影、嘴
    F.strokes([[(hx - .3 * sc, ey + 3.6 * sc), (hx + .5 * sc, ey + 4.2 * sc)]], color=shade_of(sp['skin'], .5), wd=.4 * sc)
    my = ey + 6.7 * sc
    mc = (176, 84, 96) if kind == 'f' else (150, 88, 84)
    if mood in ('squint', 'soft'): F.strokes([smooth([(hx - 2.2 * sc, my - .4), (hx, my + 1.1 * sc), (hx + 2.2 * sc, my - .4)], closed=False, n=5)], color=mc, wd=.55 * sc)
    elif mood == 'blush': F.strokes([smooth([(hx - 1.5 * sc, my - .1), (hx, my + .8 * sc), (hx + 1.5 * sc, my - .1)], closed=False, n=5)], color=mc, wd=.5 * sc)
    elif mood in ('smirk', 'villain'): F.strokes([smooth([(hx - 1.7 * sc, my + .2), (hx + .4 * sc, my + .6 * sc), (hx + 2.3 * sc, my - .9 * sc)], closed=False, n=5)], color=mc, wd=.55 * sc)
    elif mood == 'surprised': F.dot(hx, my + .3 * sc, .95 * sc, 1.15 * sc, (150, 70, 82)); F.dot(hx, my + .45 * sc, .5 * sc, .7 * sc, (190, 100, 110))
    elif mood == 'stern': F.strokes([smooth([(hx - 1.7 * sc, my + .5), (hx, my - .1 * sc), (hx + 1.7 * sc, my + .5)], closed=False, n=4)], color=mc, wd=.55 * sc)
    elif mood == 'sad': F.strokes([smooth([(hx - 1.4 * sc, my + .6), (hx, my - .1), (hx + 1.4 * sc, my + .6)], closed=False, n=4)], color=mc, wd=.5 * sc)
    elif mood == 'blank': F.strokes([[(hx - 1.3 * sc, my + .2), (hx + 1.3 * sc, my + .2)]], color=mc, wd=.5 * sc)
    else: F.strokes([smooth([(hx - 1.6 * sc, my), (hx, my + .55 * sc), (hx + 1.6 * sc, my)], closed=False, n=4)], color=mc, wd=.5 * sc)
    if fm.get('wrinkles'):
        for s_ in (-1, 1):
            F.strokes([[(hx + s_ * (ex + 3.5 * sc), ey + 1.5 * sc), (hx + s_ * (ex + 4.2 * sc), ey + 3.4 * sc)], [(hx + s_ * 2.8 * sc, ey + 4.6 * sc), (hx + s_ * 3.6 * sc, ey + 7 * sc)]], color=shade_of(sp['skin'], .55), wd=.35 * sc)

def _eye(F, x, y, rx, ry, ec, kind, mood, s_):
    if mood in ('squint',):       # 眯眼笑：向上的弧线
        F.strokes([smooth([(x - rx * 1.1, y + .5), (x, y - ry * .55), (x + rx * 1.1, y + .5)], closed=False, n=5)], color=LINE, wd=.8 * (rx / 2.15))
        return
    k = rx / 2.15
    if kind == 'm': ry = ry * .82
    if mood in ('stern', 'villain'): ry *= .82
    elif mood == 'surprised': ry *= 1.22; rx *= 1.05
    elif mood == 'sad': ry *= .9
    elif mood == 'blush': ry *= .92
    F.part([('ell', x, y, rx, ry)], (252, 250, 250), shade=False, outline=False)
    ir = 1.08 if mood in ('villain', 'surprised') else 1.0
    if mood == 'surprised': ir = .8
    F.part([('ell', x, y + .1, rx * .78 * ir, ry * .95 * (1 if mood != 'surprised' else .85))], ec, shade=False, outline=False)
    F.part([('ell', x, y + .15, rx * .42 * ir, ry * .55)], (30, 20, 34), shade=False, outline=False)
    F.dot(x - rx * .28, y - ry * .3, rx * .26, ry * .26, (255, 255, 255)); F.dot(x + rx * .3, y + ry * .35, rx * .13, ry * .13, (255, 255, 255), 200)
    # 上睑线 + 外眼角（女性微挑睫）
    lw = (.75 if kind == 'f' else .85) * k
    F.strokes([smooth([(x - rx * 1.05, y - ry * .25), (x - rx * .3, y - ry * 1.02), (x + rx * .6, y - ry * .95), (x + rx * 1.1, y - ry * .35)], closed=False, n=5)], color=LINE, wd=lw)
    if kind == 'f': F.strokes([[(x + s_ * rx * 1.05, y - ry * .3), (x + s_ * rx * 1.6, y - ry * .75)]], color=LINE, wd=.5 * k)
    if mood == 'blank': F.dot(x, y, rx * .9, ry * .9, (255, 255, 255), 60)

def _style_pins(F, sp, view, g, cx, cy, hx, sc):
    st = sp['hair']['style']; top = cy - g['ry']; rx = g['rx']; ry = g['ry']; c = (232, 198, 112)
    def pin(x0, y0, x1, y1):
        F.strokes([[(x0, y0), (x1, y1)]], color=line_of(c), wd=1.5 * sc); F.strokes([[(x0, y0), (x1, y1)]], color=c, wd=.85 * sc)
    if st == 'twin_buns' and view != 'left':
        for s_ in (-1, 1): xx = cx + s_ * rx * .62; pin(xx - 3.4 * sc, top + 3.2 * sc, xx + 3.8 * sc, top - .4 * sc) if s_ < 0 else pin(xx + 3.4 * sc, top + 3.2 * sc, xx - 3.8 * sc, top - .4 * sc)
    elif st == 'half_loose':
        c = (160, 110, 70); bx = hx if view != 'left' else hx + 2
        F.strokes([[(bx - 4.6 * sc, top - .2 * sc), (bx + 4.8 * sc, top - 2.8 * sc)]], color=line_of(c), wd=1.4 * sc); F.strokes([[(bx - 4.6 * sc, top - .2 * sc), (bx + 4.8 * sc, top - 2.8 * sc)]], color=c, wd=.8 * sc)
    elif st == 'low_ponytail':
        c = (150, 110, 80); ty = cy + ry * .55
        if view == 'up': F.part([('ell', cx, ty + .3, 3.2, 1.0)], c, shade=False, ow=.4)
        elif view == 'left': F.part([('ell', hx + rx * .62 + 1.6, ty + .4, 2.2, 1.0)], c, shade=False, ow=.4)
    elif st == 'short_braids' and view == 'down':
        for s_ in (-1, 1): F.part([('ell', cx + s_ * (rx + 1.0 * sc + .2), cy + ry * .55 + 4 * 2.5 - .6, 1.5, .9)], (192, 69, 58), shade=False, ow=.4)
    elif st == 'twin_buns': pin(hx - 1 * sc, top + 3.6 * sc, hx + 6 * sc, top - .2 * sc)
    elif st == 'updo':
        if view == 'down': pin(hx - 5.4 * sc, top - .4 * sc, hx + 5.6 * sc, top - 3.4 * sc)
        elif view == 'up': pin(cx - 6.2 * sc, top + 2.4 * sc, cx + 6.4 * sc, top + 5.4 * sc)
        else: pin(hx + rx * .72 - 5 * sc, cy - ry * .38 + 3.4 * sc, hx + rx * .72 + 5.6 * sc, cy - ry * .38 - 2.4 * sc)

def _accessories(F, sp, view, g, cx, cy, hx, bob, sc, chib):
    _style_pins(F, sp, view, g, cx, cy, hx, sc)
    for a in sp.get('acc', []):
        t = a['t']; fn = ACC.get(t)
        if fn: fn(F, sp, a, view, g, cx, cy, hx, bob, sc, chib)

def _petal(F, x, y, r, rot, c):
    pts = []
    for i in range(5):
        a = math.radians(rot + 72 * i); pts.append((x + math.cos(a) * r * 1.9, y + math.sin(a) * r * 1.9))
        a2 = math.radians(rot + 72 * i + 36); pts.append((x + math.cos(a2) * r * .8, y + math.sin(a2) * r * .8))
    return F.part([('poly', smooth(pts, n=3))], c, shade=False, ow=.35)

def acc_flower(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    c = a.get('color', (247, 176, 200)); top = cy - g['ry']
    if view == 'left': x, y = hx + 1.2, cy - g['ry'] * .42
    elif view == 'up': x, y = cx - 8.4 * sc, cy - g['ry'] * .3
    else: x, y = cx - 8.0 * sc, cy - g['ry'] * .52
    for dx, dy, r in ((0, 0, 1.55 * sc), (-3.2 * sc, 2.4 * sc, 1.15 * sc), (-1.4 * sc, 4.8 * sc, 1.0 * sc)):
        _petal(F, x + dx, y + dy, r, 10 + dx * 7, c); F.dot(x + dx, y + dy, r * .38, r * .38, (255, 230, 150))
    F.part([('ell', x - 4.2 * sc, y + 3.8 * sc, 1.5 * sc, .8 * sc)], (140, 190, 140), shade=False, ow=.3)    # 叶

def acc_crescent(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    top = cy - g['ry']; c = a.get('color', (232, 224, 190))
    if view == 'up': return
    x = hx + (2 if view == 'left' else 0)
    pts = ell_pts(x, top - 3.2 * sc, 3.1 * sc, 3.1 * sc, 14, 210, 520)
    pts2 = ell_pts(x + 1.1 * sc, top - 3.5 * sc, 2.6 * sc, 2.6 * sc, 14, 520, 210)
    F.part([('poly', pts + pts2)], c, shade=False, ow=.45)

def acc_pin(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 发簪 + 流苏
    c = a.get('color', (230, 196, 110)); top = cy - g['ry']
    if view == 'up': x0 = cx + 3.5 * sc
    elif view == 'left': x0 = hx + 3
    else: x0 = cx + 6.2 * sc
    y0 = top + (-1.4 * sc)
    F.strokes([[(x0 - 5.5 * sc, y0 - .6), (x0 + 5.5 * sc, y0 + .8 * sc)]], color=line_of(c), wd=1.5 * sc)
    F.strokes([[(x0 - 5.5 * sc, y0 - .6), (x0 + 5.5 * sc, y0 + .8 * sc)]], color=c, wd=.85 * sc)
    if view != 'up':
        F.strokes([[(x0 + 5.3 * sc, y0 + .8 * sc), (x0 + 5.3 * sc, y0 + 6 * sc)]], color=(240, 210, 220), wd=.45 * sc); F.dot(x0 + 5.3 * sc, y0 + 6.4 * sc, .8 * sc, 1.1 * sc, a.get('tassel', (240, 150, 170)))

def acc_earring(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    c = a.get('color', (244, 150, 175))
    if view == 'up': return
    if view == 'left': F.strokes([[(hx + .6, cy + 5 * sc), (hx + .6, cy + 7 * sc)]], color=(220, 210, 200), wd=.35 * sc); F.dot(hx + .6, cy + 8 * sc, .95 * sc, 1.3 * sc, c); return
    for s_ in (-1, 1):
        x = cx + s_ * (g['rx'] + .2)
        F.strokes([[(x, cy + 5 * sc), (x, cy + 7.2 * sc)]], color=(220, 210, 200), wd=.35 * sc); F.dot(x, cy + 8.2 * sc, .95 * sc, 1.35 * sc, c); F.dot(x - .25, cy + 7.8 * sc, .3 * sc, .3 * sc, (255, 255, 255))

def acc_hair_tie(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    c = a.get('color', (200, 50, 70)); top = cy - g['ry']
    if view == 'down': x, y = cx + 2.5 * sc, top + 1.6 * sc
    elif view == 'up': x, y = cx, top + 2.4
    elif view == 'left': x, y = hx + 8.2, top + 3.4
    else: return
    F.part([('ell', x, y, 3.2 * sc, 1.0 * sc)], c, shade=False, ow=.4)

def acc_headband(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    c = a.get('color', (140, 200, 180)); rx, ry = g['rx'], g['ry']
    if view == 'up': return
    pts = ell_pts(hx, cy - 1.0, rx + .8, ry - 1.6, 20, 195, 345)
    F.strokes([pts], color=line_of(c), wd=2.0 * sc); F.strokes([pts], color=c, wd=1.2 * sc)
    if view == 'down': F.part([('poly', smooth([(hx + rx - 1, cy - ry * .72 + 1), (hx + rx + 2.5 * sc, cy - ry * .55 + 3), (hx + rx + 1.2, cy - ry * .4 + 5.5), (hx + rx - 1.5, cy - ry * .55 + 1)], n=3))], c, shade=False, ow=.4)

def acc_jade_guan(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    top = cy - g['ry']; c = a.get('color', (150, 205, 185)); x = hx + (1.5 if view == 'left' else 0)
    F.part([('poly', smooth([(x - 3.2 * sc, top - .8 * sc), (x + 3.2 * sc, top - .8 * sc), (x + 2.6 * sc, top - 4.6 * sc), (x - 2.6 * sc, top - 4.6 * sc)], n=3))], c, ow=.55)
    if view != 'up': F.strokes([[(x - 5 * sc, top + .2), (x + 5 * sc, top + .2)]], color=line_of(c), wd=.8 * sc)

def acc_beard(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    c = a.get('color', (240, 240, 240)); ln = a.get('len', 9) if chib else a.get('len', 9) * 4.4
    if view == 'up': return
    x = hx - (g['rx'] * .45 if view == 'left' else 0); w = 6.6 * sc
    pts = [(x - w, cy + 7 * sc), (x - w * .6, cy + 7.6 * sc), (x, cy + 9.6 * sc), (x + w * .6, cy + 7.6 * sc), (x + w, cy + 7 * sc), (x + w * .8, cy + g['ry'] + ln * .6), (x, cy + g['ry'] + ln), (x - w * .8, cy + g['ry'] + ln * .6)]
    if view == 'left': pts = [(x - 4 * sc, cy + 5 * sc), (x + 2 * sc, cy + 3.6 * sc), (x + 3.6 * sc, cy + 6 * sc), (x + 2.6 * sc, cy + g['ry'] + ln * .6), (x - 1.6 * sc, cy + g['ry'] + ln), (x - 4 * sc, cy + g['ry'] + ln * .3)]
    F.part([('poly', smooth(pts, n=4))], c, shade_c=(200, 205, 220), ow=.7)

def acc_goatee(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    if view in ('up', 'left'): return
    c = a.get('color', (60, 56, 66))
    F.part([('poly', smooth([(hx - 2.2 * sc, cy + g['ry'] - 3.4 * sc), (hx + 2.2 * sc, cy + g['ry'] - 3.4 * sc), (hx + 1.2 * sc, cy + g['ry'] + .6 * sc), (hx, cy + g['ry'] + 2.4 * sc), (hx - 1.2 * sc, cy + g['ry'] + .6 * sc)], n=3))], c, shade=False, ow=.4)

def acc_sword(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 腰侧佩剑
    c = a.get('color', (70, 70, 90)); wy = g['waist_y'] + bob; k = 1 if chib else 3.8
    if view == 'up': F.strokes([[(cx - 10, wy + 3), (cx + 9, wy - 6 * k * .5)]], color=line_of(c), wd=2.2); F.strokes([[(cx - 10, wy + 3), (cx + 9, wy - 6 * k * .5)]], color=c, wd=1.4); return
    x = cx + (10.5 if view == 'down' else 2)
    if view == 'left': x = cx + 2
    F.strokes([[(x + 3 * k, wy - 2), (x - 3.2 * k, wy + 17 * k)]], color=line_of(c), wd=2.4); F.strokes([[(x + 3 * k, wy - 2), (x - 3.2 * k, wy + 17 * k)]], color=c, wd=1.5)
    F.strokes([[(x + 2.6 * k, wy - 2.6), (x + 4.3 * k, wy + .6)]], color=(200, 170, 90), wd=1.1)

def acc_staff(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 拐杖
    c = a.get('color', (130, 92, 60)); x = cx - (g['sh_w'] + 3.4) if view != 'left' else cx - 1.5; fy = g['feet_y']
    top = g['sh_y'] + 8 if chib else g['sh_y'] + 40
    F.strokes([[(x, top), (x, fy - 1)]], color=line_of(c), wd=2.0 if chib else 4); F.strokes([[(x, top), (x, fy - 1)]], color=c, wd=1.2 if chib else 2.6)
    F.part([('ell', x, top - 1, 2.0 if chib else 4, 2.2 if chib else 4.5)], c, shade=False, ow=.5)

def acc_pendant(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 腰佩
    c = a.get('color', (150, 205, 185)); wy = g['waist_y'] + bob
    if view != 'down': return
    x = cx - 5.2
    F.strokes([[(x, wy + 1.5), (x, wy + 5.0)]], color=(220, 200, 160), wd=.4)
    if a.get('shape') == 'crescent':      # 裂开的月牙玉佩
        outer = ell_pts(x, wy + 7.2, 1.9, 1.9, 14, 100, 260); inner = ell_pts(x + 1.0, wy + 7.0, 1.55, 1.55, 14, 260, 100)
        F.part([('poly', outer + inner)], c, shade=False, ow=.45)
        F.strokes([[(x - 1.6, wy + 6.6), (x - .6, wy + 7.2)]], color=(110, 130, 120), wd=.25)
    else: F.part([('ell', x, wy + 6.6, 1.25, 1.7)], c, shade=False, ow=.4)

def acc_gourd(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 丹药葫芦
    c = a.get('color', (210, 140, 70)); wy = g['waist_y'] + bob
    if view == 'up': return
    x = cx + 6.6 if view == 'down' else cx + 3
    F.part([('ell', x, wy + 5.6, 1.8, 1.9), ('ell', x, wy + 8.4, 2.4, 2.6)], c, shade=False, ow=.5)

def acc_bracer(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):
    pass

def _kw(g): return g['sh_w'] / 8.6

def acc_cape(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 土黄短披肩（大师兄标识）
    c = a.get('color', (140, 106, 62)); sy = g['sh_y'] + bob; sw = g['sh_w']; k = _kw(g)
    if view == 'down':
        for s_ in (-1, 1):
            F.part([('poly', smooth([(cx + s_ * 3.4, sy - 2.5), (cx + s_ * (sw + 1.4), sy - 1.6), (cx + s_ * (sw + 2.5 * k), sy + 3 * k), (cx + s_ * (sw + 2.7 * k), sy + 7.6 * k), (cx + s_ * sw * .5, sy + 8.6 * k), (cx + s_ * 2.0, sy + 5 * k)], n=3))], c, shade_c=shade_of(c, .25), ow=.7)
    elif view == 'up':
        F.part([('poly', smooth([(cx - 3.4, sy - 2.5), (cx + 3.4, sy - 2.5), (cx + sw + 1.4, sy - 1.6), (cx + sw + 2.7 * k, sy + 7.8 * k), (cx + sw * .4, sy + 9 * k), (cx - sw * .4, sy + 9 * k), (cx - sw - 2.7 * k, sy + 7.8 * k), (cx - sw - 1.4, sy - 1.6)], n=3))], c, shade_c=shade_of(c, .25), ow=.7)
    else:
        F.part([('poly', smooth([(cx - 4.8, sy - 2), (cx + 4.8, sy - 2), (cx + 6.2, sy + 3 * k), (cx + 5.6, sy + 8 * k), (cx - 5.6, sy + 8.4 * k), (cx - 6.2, sy + 3 * k)], n=3))], c, shade_c=shade_of(c, .25), ow=.7)

def acc_bells(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 腰间巡夜铃
    n = a.get('n', 1); c = a.get('color', (222, 184, 90)); wy = g['waist_y'] + bob; k = _kw(g)
    if view == 'up': return
    for i in range(n):
        if view == 'down': x = cx + 4.6 * k - (n - 1) * .95 + i * 1.9
        else: x = cx + 1.0 + i * 1.5
        F.strokes([[(x, wy + 1.8 * k), (x, wy + 3.4 * k)]], color=(120, 80, 60), wd=.35)
        F.part([('ell', x, wy + 4.4 * k, 1.15 * k ** .6, 1.25 * k ** .6)], c, shade=False, ow=.45)

def acc_umbrella(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 旧油纸伞（收拢，提在手里）
    c = a.get('color', (47, 90, 68)); k = _kw(g); fy = g['feet_y']; sy = g['sh_y'] + bob
    x = cx - (g['sh_w'] + 3.0 * k) if view != 'left' else cx - 1.6
    y0 = sy + g['arm_len'] * .62; y1 = fy - 1.5
    wd = 1.9 * k ** .7
    F.strokes([[(x, y0 - 3 * k ** .8), (x, y0)]], color=line_of((130, 92, 60)), wd=1.5 * k ** .6); F.strokes([[(x, y0 - 3 * k ** .8), (x, y0)]], color=(150, 106, 68), wd=.9 * k ** .6)
    F.part([('poly', smooth([(x - wd * .3, y0), (x + wd * .3, y0), (x + wd, y0 + (y1 - y0) * .3), (x + wd * .55, y0 + (y1 - y0) * .72), (x, y1), (x - wd * .55, y0 + (y1 - y0) * .72), (x - wd, y0 + (y1 - y0) * .3)], n=3))], c, shade_c=shade_of(c, .3), ow=.6)
    F.strokes([[(x - wd * .9, y0 + (y1 - y0) * .34), (x + wd * .9, y0 + (y1 - y0) * .34)]], color=(210, 190, 140), wd=.55 * k ** .5)

def acc_fan(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 折扇（扇面写「归」）
    k = _kw(g); sy = g['sh_y'] + bob
    if view == 'up': return
    x = cx + g['sh_w'] + 2.4 * k if view == 'down' else cx + 2.2; y = sy + g['arm_len'] - 3.6 * k
    F.strokes([[(x - .6 * k, y - 1.6 * k), (x + 1.4 * k, y + 6.2 * k)]], color=(90, 70, 60), wd=2.1 * k ** .6)
    F.strokes([[(x - .6 * k, y - 1.6 * k), (x + 1.4 * k, y + 6.2 * k)]], color=a.get('color', (245, 242, 235)), wd=1.3 * k ** .6)
    if view == 'down' and chib: F.dot(x + .4, y + 1.9, .45, .45, (150, 60, 60))

def acc_teacup(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 紫砂茶杯（永远端着）
    c = a.get('color', (128, 70, 78)); k = _kw(g); sy = g['sh_y'] + bob
    if view == 'up': return
    x = cx - 5.6 * k if view == 'down' else cx - 3.6; y = sy + g['arm_len'] - 5 * k
    F.part([('ell', x, y + 1.1 * k, 2.5 * k ** .7, 1.0 * k ** .7)], (200, 190, 170), shade=False, ow=.4)
    F.part([('poly', smooth([(x - 1.9 * k ** .7, y - .6 * k), (x + 1.9 * k ** .7, y - .6 * k), (x + 1.4 * k ** .7, y + 1.2 * k), (x - 1.4 * k ** .7, y + 1.2 * k)], n=3))], c, shade=False, ow=.45)
    F.dot(x, y - .6 * k, 1.9 * k ** .7, .55 * k ** .7, (70, 50, 46))

def acc_ledger(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 腰间厚名册
    c = a.get('color', (120, 84, 60)); wy = g['waist_y'] + bob; k = _kw(g)
    if view == 'up': return
    x = cx - 7.6 * k if view == 'down' else cx - 1.5
    F.part([('poly', [(x - 1.7 * k ** .8, wy + 1.8 * k), (x + 1.7 * k ** .8, wy + 1.8 * k), (x + 1.7 * k ** .8, wy + 7.4 * k), (x - 1.7 * k ** .8, wy + 7.4 * k)])], c, shade=False, ow=.5)
    F.strokes([[(x - 1.0 * k ** .8, wy + 2.8 * k), (x - 1.0 * k ** .8, wy + 6.6 * k)]], color=(230, 215, 180), wd=.5)

def acc_pill_case(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 腰间丹药匣
    c = a.get('color', (120, 70, 52)); wy = g['waist_y'] + bob; k = _kw(g)
    if view == 'up': return
    x = cx + 6.2 * k if view == 'down' else cx + 1.5
    F.part([('poly', [(x - 2.0 * k ** .8, wy + 2.2 * k), (x + 2.0 * k ** .8, wy + 2.2 * k), (x + 2.0 * k ** .8, wy + 6.4 * k), (x - 2.0 * k ** .8, wy + 6.4 * k)])], c, shade=False, ow=.5)
    F.dot(x, wy + 4.3 * k, .6, .6, (226, 190, 100))

def acc_pen(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 耳后别的毛笔
    if view != 'down': return
    c = a.get('color', (60, 44, 40)); x = cx - g['rx'] - .4
    F.strokes([[(x + .5, cy + 1.6 * sc), (x - 2.2 * sc, cy - 4.4 * sc)]], color=line_of(c), wd=1.2 * sc); F.strokes([[(x + .5, cy + 1.6 * sc), (x - 2.2 * sc, cy - 4.4 * sc)]], color=(150, 110, 80), wd=.7 * sc)
    F.dot(x - 2.2 * sc, cy - 4.8 * sc, .6 * sc, .8 * sc, (230, 225, 215))

def acc_bag(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 斜挎小布包
    c = a.get('color', (170, 118, 70)); sy = g['sh_y'] + bob; wy = g['waist_y'] + bob; sw = g['sh_w']; ww = g['waist_w']; k = _kw(g)
    if view == 'down':
        F.strokes([[(cx - sw + 1.6, sy - .6), (cx + ww + 1.0, wy + 3.2 * k)]], color=line_of(c), wd=1.5); F.strokes([[(cx - sw + 1.6, sy - .6), (cx + ww + 1.0, wy + 3.2 * k)]], color=c, wd=.9)
        F.part([('poly', smooth([(cx + ww - 1.8 * k, wy + 2.6 * k), (cx + ww + 3.2 * k, wy + 2.6 * k), (cx + ww + 3.4 * k, wy + 7.8 * k), (cx + ww - 1.8 * k, wy + 7.8 * k)], n=3))], c, shade_c=shade_of(c, .25), ow=.6)
        F.part([('poly', [(cx + ww - 1.8 * k, wy + 2.6 * k), (cx + ww + 3.2 * k, wy + 2.6 * k), (cx + ww + 3.3 * k, wy + 4.8 * k), (cx + ww - 1.7 * k, wy + 4.8 * k)])], shade_of(c, .18), shade=False, ow=.5)
    elif view == 'up':
        F.strokes([[(cx - sw + 1.6, sy - .6), (cx + ww + 1.0, wy + 3.2 * k)]], color=line_of(c), wd=1.5); F.strokes([[(cx - sw + 1.6, sy - .6), (cx + ww + 1.0, wy + 3.2 * k)]], color=c, wd=.9)
    else:
        F.part([('poly', smooth([(cx + 1.0, wy + 2.4 * k), (cx + 6.0 * k, wy + 2.4 * k), (cx + 6.2 * k, wy + 7.6 * k), (cx + 1.0, wy + 7.6 * k)], n=3))], c, shade_c=shade_of(c, .25), ow=.6)

def acc_strand(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 垂在脸侧的银白挑染
    if view != 'down': return
    c = a.get('color', (220, 220, 228)); R = g['rx'] + .9 * sc
    F.part([('poly', smooth([(cx - R + .2, cy - 2.4 * sc), (cx - R + 2.6 * sc, cy - 1 * sc), (cx - R + 2.2 * sc, cy + g['ry'] * .9), (cx - R + .6, cy + g['ry'] + 3 * sc), (cx - R - .6, cy + g['ry'] * .7)], n=4))], c, shade_c=(180, 184, 200), ow=.6)

def acc_crown(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 银冠束发
    c = a.get('color', (184, 196, 204)); top = cy - g['ry']
    if view == 'down': x, y = cx + 2.5 * sc, top + .4 * sc
    elif view == 'up': x, y = cx, top + .2
    else: x, y = hx + 8.2, top + 3.2
    F.part([('poly', smooth([(x - 2.4 * sc, y + 1.2 * sc), (x - 2.0 * sc, y - 1.4 * sc), (x, y - 2.8 * sc), (x + 2.0 * sc, y - 1.4 * sc), (x + 2.4 * sc, y + 1.2 * sc)], n=3))], c, ow=.55)
    F.dot(x, y - .8 * sc, .5 * sc, .5 * sc, (255, 255, 255), 220)

def acc_token(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 执法令牌
    c = a.get('color', (184, 196, 204)); wy = g['waist_y'] + bob; k = _kw(g)
    if view == 'up': return
    x = cx - 5.4 * k if view == 'down' else cx + 1.0
    F.strokes([[(x, wy + 1.6 * k), (x, wy + 3.4 * k)]], color=(150, 50, 56), wd=.5)
    F.part([('poly', smooth([(x - 1.6 * k ** .8, wy + 3.2 * k), (x + 1.6 * k ** .8, wy + 3.2 * k), (x + 1.6 * k ** .8, wy + 7.2 * k), (x, wy + 8 * k), (x - 1.6 * k ** .8, wy + 7.2 * k)], n=2))], c, shade=False, ow=.5)

def acc_red_thread(F, sp, a, view, g, cx, cy, hx, bob, sc, chib):    # 手腕旧红线
    k = _kw(g); sy = g['sh_y'] + bob
    if view == 'up': return
    x = cx - g['sh_w'] - 1.7 * k if view == 'down' else cx - .5; y = sy + g['arm_len'] - 3.2 * k
    F.part([('ell', x, y, 1.5 * k ** .7, .6 * k ** .7)], (190, 50, 56), shade=False, ow=.3)

ACC = dict(flower=acc_flower, crescent=acc_crescent, pin=acc_pin, earring=acc_earring, hair_tie=acc_hair_tie, headband=acc_headband,
           jade_guan=acc_jade_guan, beard=acc_beard, goatee=acc_goatee, sword=acc_sword, staff=acc_staff, pendant=acc_pendant, gourd=acc_gourd, cape=acc_cape, bells=acc_bells, umbrella=acc_umbrella, fan=acc_fan, teacup=acc_teacup, ledger=acc_ledger, pill_case=acc_pill_case, pen=acc_pen, bag=acc_bag, strand=acc_strand, crown=acc_crown, token=acc_token, red_thread=acc_red_thread)
