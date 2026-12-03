#!/usr/bin/env python3
"""Compose part variants into baked garments, write items_gen.json, thumbs, stress set."""
from __future__ import annotations
import json, os, sys, math, random, hashlib
from copy import deepcopy
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import binary_erosion, binary_dilation, distance_transform_edt, gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from attr import load_rules, finalize, assert_item_dims
from catalog import (
    CATALOG, TYPE_WEIGHTS, THEME_MIX, SWATCHES, KIND_MIX,
    sample_batch, primary_rates, tune_weights, apply_tuned, catalog_public,
    STRUCT_TOP, STRUCT_BOTTOM, STRUCT_DRESS, hamming, kind_of_bottom,
)

W, H, CX = 560, 1120, 280
WAIST_Y = 410
LEN_Y = {'短': 570, '及膝': 740, '及踝': 1020, '曳地': 1080}
BODY_PATH = os.path.join(ROOT, 'assets', 'nikki', 'female', 'layers', 'body.png')
HEAD_PATH = os.path.join(ROOT, 'assets', 'nikki', 'female', 'layers', 'head_front.png')
OUT_DIR = os.path.join(ROOT, 'assets', 'nikki', 'female', 'gen')
THUMB_DIR = os.path.join(OUT_DIR, 'thumbs')
PARTS_DIR = os.path.join(ROOT, 'assets', 'nikki', 'female', 'parts')
OUTLINE = np.array([26, 27, 30], np.float32)
OUTLINE_SOFT = np.array([60, 61, 66], np.float32)
GOLD = np.array([201, 176, 122], np.float32)
SILVER = np.array([201, 205, 214], np.float32)

def hex2rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], np.float32)

def segs_at(alpha, y, gap=4, thr=180):
    xs = np.where(alpha[y] > thr)[0]
    if len(xs) == 0:
        return []
    segs = []; a = int(xs[0]); prev = int(xs[0])
    for x in map(int, xs[1:]):
        if x > prev + gap:
            segs.append((a, prev)); a = x
        prev = x
    segs.append((a, prev))
    return segs

def _fill_nan_rows(arr):
    """Linear-ish fill: copy nearest valid row, short gaps only."""
    valid = ~np.isnan(arr[:, 0])
    idx = np.where(valid)[0]
    if len(idx) == 0:
        return arr
    out = arr.copy()
    for y in range(H):
        if not valid[y]:
            j = idx[np.argmin(np.abs(idx - y))]
            if abs(int(j) - y) <= 8:
                out[y] = arr[j]
    return out

def build_profiles(body_img):
    alpha = np.array(body_img)[:, :, 3]
    torso = np.full((H, 2), np.nan)
    larm = np.full((H, 2), np.nan)
    rarm = np.full((H, 2), np.nan)
    lleg = np.full((H, 2), np.nan)
    rleg = np.full((H, 2), np.nan)
    for y in range(H):
        segs = segs_at(alpha, y)
        if not segs:
            continue
        if y < 538:
            def score(s):
                mid = (s[0] + s[1]) / 2
                width = s[1] - s[0]
                return (width if width > 36 else 0) - abs(mid - CX) * 0.6
            t = max(segs, key=score)
            torso[y] = t
            lefts = [s for s in segs if s[1] < t[0] - 2]
            rights = [s for s in segs if s[0] > t[1] + 2]
            if lefts:
                larm[y] = max(lefts, key=lambda s: s[1] - s[0])
            if rights:
                rarm[y] = max(rights, key=lambda s: s[1] - s[0])
        else:
            legs = [s for s in segs if s[1] - s[0] > 10]
            if len(legs) >= 2:
                left = [s for s in legs if (s[0] + s[1]) / 2 < CX]
                right = [s for s in legs if (s[0] + s[1]) / 2 >= CX]
                if left:
                    lleg[y] = max(left, key=lambda s: s[1] - s[0])
                if right:
                    rleg[y] = max(right, key=lambda s: s[1] - s[0])
            elif len(legs) == 1:
                L, R = legs[0]
                lleg[y] = (L, 271)
                rleg[y] = (286, R)
    torso = _fill_nan_rows(torso)
    larm = _fill_nan_rows(larm)
    rarm = _fill_nan_rows(rarm)
    lleg = _fill_nan_rows(lleg)
    rleg = _fill_nan_rows(rleg)
    # hip/waist fallback from torso around 400-530, then legs
    hip = torso.copy()
    for y in range(538, H):
        if not np.isnan(lleg[y, 0]) and not np.isnan(rleg[y, 1]):
            hip[y] = (lleg[y, 0], rleg[y, 1])
    return dict(torso=torso, larm=larm, rarm=rarm, lleg=lleg, rleg=rleg, hip=hip, alpha=alpha)

def lr_at(prof, y):
    y = int(np.clip(y, 0, H - 1))
    row = prof[y]
    if np.isnan(row[0]):
        return None
    return float(row[0]), float(row[1])

def interp_lr(prof, y, default=None):
    r = lr_at(prof, y)
    if r:
        return r
    return default

def smooth_mask(m, sigma=1.7, thr=0.45):
    f = gaussian_filter(m.astype(np.float32), sigma)
    return f >= thr

# ---------------- masks ----------------
def band(mask, y0, y1, lefts, rights):
    y0, y1 = int(max(0, y0)), int(min(H - 1, y1))
    for y in range(y0, y1 + 1):
        L = int(np.clip(lefts[y], 0, W - 1))
        R = int(np.clip(rights[y], 0, W - 1))
        if R > L:
            mask[y, L:R + 1] = True

def ease_for(body_type, variant=0):
    if body_type == '合身':
        return 6 + variant * 1.5
    if body_type == '宽松':
        return 22 + variant * 3
    if body_type == '劲装束腰':
        return 5 + variant * 1.0
    return 9 + variant * 1.5  # 短款

def hem_y_top(body_type, variant=0):
    if body_type == '合身':
        return 502 + variant * 6
    if body_type == '宽松':
        return 538 + variant * 8
    if body_type == '劲装束腰':
        return 490 + variant * 6
    return 448 + variant * 6

def length_y(typ, variant=0):
    base = LEN_Y[typ]
    off = {-1, 0, 1}
    # variant 0..2
    return int(base + (variant - 1) * 12)

def torso_curves(P, y0, y1, ease, flare=0.0, cinch=0.0):
    lefts = np.zeros(H); rights = np.zeros(H)
    for y in range(int(y0), int(y1) + 1):
        lr = interp_lr(P['torso'], y) or interp_lr(P['hip'], y)
        if not lr:
            # extrapolate from last waist
            lr = interp_lr(P['torso'], min(y, 500)) or (CX - 80, CX + 80)
        L, R = lr
        t = (y - y0) / max(1, y1 - y0)
        e = ease + flare * t * 40
        if cinch:
            e = e - cinch * math.exp(-((y - WAIST_Y) / 28.0) ** 2)
        lefts[y] = L - e
        rights[y] = R + e
    return lefts, rights

def apply_hem_edge(mask, y_hem, style, variant, lefts, rights, slit_side='left'):
    """Modify the bottom few dozen rows for 荷叶 / 开衩 / 平摆."""
    y_hem = int(y_hem)
    if style == '平摆':
        # slight arc (variant 1) or straight
        if variant % 4 == 1:
            for y in range(y_hem - 8, min(H, y_hem + 10)):
                # already filled to y_hem; add a gentle dip in center
                pass
        return
    if style == '荷叶':
        amp = 10 + variant * 3
        period = 22 + variant * 4
        for y in range(y_hem - 2, min(H - 1, y_hem + amp + 6)):
            for x in range(W):
                # lobe height from a cosine
                # only near the projected hem width
                # use distance below wavy hem
                # approximate L,R at y_hem
                pass
        L0, R0 = lefts[y_hem], rights[y_hem]
        for x in range(int(L0) - 4, int(R0) + 5):
            wave = (1 + math.cos((x - L0) / period * 2 * math.pi)) / 2
            hy = int(y_hem + 2 + amp * wave)
            x = int(np.clip(x, 0, W - 1))
            hy = int(np.clip(hy, 0, H - 1))
            # fill from y_hem to wavy
            mask[y_hem:hy + 1, x] = True
        return
    if style == '开衩':
        slit_h = 70 + variant * 22
        side = slit_side
        L0, R0 = int(lefts[y_hem]), int(rights[y_hem])
        if side == 'left':
            x0, x1 = L0, min(L0 + 16, R0 - 20)
        else:
            x0, x1 = max(R0 - 16, L0 + 20), R0
        y0 = max(0, y_hem - slit_h)
        mask[y0:y_hem + 1, x0:x1 + 1] = False
        return

def cut_neckline(mask, P, collar_type, variant):
    """Remove fabric from the neck opening."""
    yy, xx = np.mgrid[0:H, 0:W]
    if collar_type == '立领':
        # small oval opening; fabric stays high
        cy, cx = 210 + variant, CX
        rx, ry = 28 + variant * 2, 22 + variant
        opening = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1
        opening &= yy < 230 + variant * 3
        mask[opening] = False
        return
    if collar_type == '交领':
        depth = 88 + variant * 16  # V depth
        top = 214
        bot = top + depth
        # V: |x-CX| / halfw + (y-top) related
        half = 46 + variant * 6
        v = (yy >= top) & (yy <= bot) & (np.abs(xx - CX) <= half * (1 - (yy - top) / max(1, depth)) + 6)
        # also clear a triangle above
        v |= (yy < top) & (yy >= 198) & (np.abs(xx - CX) < 36)
        mask[v] = False
        return
    if collar_type == '广领':
        # wide but shallow — sit on the shoulders, not a strapless cut
        bot = 236 + variant * 4
        rx = 62 + variant * 6
        opening = (yy >= 198) & (yy <= bot) & (((xx - CX) / rx) ** 2 + ((yy - 214) / (bot - 198)) ** 2 <= 1.0)
        mask[opening] = False
        return
    if collar_type == '抹胸':
        cut_y = 268 + variant * 6
        mask[:cut_y, :] = False
        # slight curve up at sides, down at center
        for x in range(W):
            dip = int(8 * (1 - ((x - CX) / 140) ** 2)) if abs(x - CX) < 140 else 0
            mask[:cut_y + max(0, dip), x] = False
        return
    if collar_type == '露肩':
        cut_y = 248 + variant * 5
        mask[:cut_y, :] = False
        # drop shoulders: clear outer upper
        for y in range(cut_y, cut_y + 28):
            t = (y - cut_y) / 28
            keep = 70 + 50 * t  # half width kept in center
            mask[y, :int(CX - keep)] = False
            mask[y, int(CX + keep):] = False
        return
    if collar_type in ('兜帽', '斗篷领'):
        cy, cx = 208, CX
        rx, ry = 26 + variant, 20
        opening = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1
        opening &= yy < 226
        mask[opening] = False
        return

def add_collar_piece(mask, P, collar_type, variant):
    """Add collar fabric (lapels, standing band, off-shoulder band)."""
    if collar_type == '立领':
        # standing band around neck using torso at y=198-228
        for y in range(196, 230 + variant * 2):
            lr = interp_lr(P['torso'], min(y + 8, 240)) or (CX - 40, CX + 40)
            L, R = lr
            # tighter than torso
            pad = 4 + (230 - y) * 0.15
            L, R = L + 8 - pad, R - 8 + pad
            L, R = int(L), int(R)
            if R > L:
                mask[y, L:R + 1] = True
        return
    if collar_type == '交领':
        # two overlapping lapels
        depth = 88 + variant * 16
        top, bot = 214, 214 + depth
        width = 34 + variant * 4
        for y in range(top, min(bot, H)):
            t = (y - top) / max(1, depth)
            # left lapel going down-right
            cx_l = CX - 20 + t * 18
            # right lapel going down-left
            cx_r = CX + 20 - t * 18
            w = width * (1 - 0.3 * t)
            for cx in (cx_l, cx_r):
                L, R = int(cx - w / 2), int(cx + w / 2)
                mask[y, max(0, L):min(W, R + 1)] = True
        return
    if collar_type == '抹胸':
        # a band
        y0 = 268 + variant * 6
        for y in range(y0, y0 + 28):
            lr = interp_lr(P['torso'], y) or (CX - 90, CX + 90)
            L, R = int(lr[0] - 8), int(lr[1] + 8)
            mask[y, max(0, L):min(W, R + 1)] = True
        return
    if collar_type == '露肩':
        y0 = 248 + variant * 5
        for y in range(y0, y0 + 22):
            lr = interp_lr(P['torso'], y + 10) or (CX - 100, CX + 100)
            L, R = int(lr[0] - 18), int(lr[1] + 18)
            mask[y, max(0, L):min(W, R + 1)] = True
        return
    if collar_type == '兜帽':
        # hood crown around the head (head layer covers the face) + shoulder cowl
        for y in range(70, 230):
            if y < 120:
                half = 36 + int((y - 70) * 1.15)
            else:
                half = 90 + variant * 4
                # dip for face opening already cut
            L, R = CX - half, CX + half
            mask[y, max(0, int(L)):min(W, int(R) + 1)] = True
        for y in range(200, 290 + variant * 4):
            lr = interp_lr(P['torso'], min(y, 280)) or (CX - 100, CX + 100)
            extra = 22 + variant * 3
            mask[y, max(0, int(lr[0] - extra)):min(W, int(lr[1] + extra) + 1)] = True
        return
    if collar_type == '斗篷领':
        # high band + short capelet over the shoulders
        for y in range(196, 230):
            lr = interp_lr(P['torso'], min(y + 8, 240)) or (CX - 40, CX + 40)
            pad = 2 + (230 - y) * 0.1
            L, R = int(lr[0] + 6 - pad), int(lr[1] - 6 + pad)
            if R > L:
                mask[y, L:R + 1] = True
        y1 = 345 + variant * 12
        for y in range(210, y1):
            t = (y - 210) / max(1, y1 - 210)
            lr = interp_lr(P['torso'], min(y, 300)) or (CX - 100, CX + 100)
            extra = 30 + 36 * math.sin(min(1, t * 1.1) * math.pi)
            if t > 0.75:
                extra *= (1 - (t - 0.75) / 0.25 * 0.55)
            mask[y, max(0, int(lr[0] - extra)):min(W, int(lr[1] + extra) + 1)] = True
        return
    # 广领: a modest binding already from uncut fabric; add a thin rim
    return

def sleeve_mask(P, sleeve_type, variant, material):
    m = np.zeros((H, W), dtype=bool)
    if sleeve_type == '无袖' or sleeve_type == '护腕':
        for y in range(236, 305):
            lr = interp_lr(P['torso'], y)
            if not lr:
                continue
            # thin armhole binding, follows torso edge
            w = 7 + variant
            m[y, max(0, int(lr[0]-4)):int(lr[0]+w)] = True
            m[y, int(lr[1]-w):min(W, int(lr[1]+4))] = True
        if sleeve_type == '无袖':
            return m
        # 护腕：前臂护具，贴合手臂
        for side, arm, hx in (('l', P['larm'], 70), ('r', P['rarm'], 490)):
            for y in range(448, 528):
                lr = interp_lr(arm, min(y, 520))
                if lr:
                    mid = (lr[0] + lr[1]) / 2
                else:
                    tlr = interp_lr(P['torso'], 248) or (200, 360)
                    sx = tlr[0] + 2 if side == 'l' else tlr[1] - 2
                    mid = sx + (hx - sx) * ((y - 248) / 280.0)
                wid = 15 + variant
                m[y, max(0, int(mid - wid)):min(W, int(mid + wid) + 1)] = True
        return m

    def one_sleeve(side):
        y_sh = 246
        tlr = interp_lr(P['torso'], y_sh) or (200, 360)
        if side == 'l':
            sx, sy = tlr[0] + 2, y_sh
            hx, hy = 70, 520
            arm = P['larm']
            out_sign = -1
        else:
            sx, sy = tlr[1] - 2, y_sh
            hx, hy = 490, 520
            arm = P['rarm']
            out_sign = 1
        if sleeve_type == '窄袖':
            end_y, w0, w1 = 515 - variant * 3, 24 + variant, 14 + variant
        elif sleeve_type == '束袖':
            end_y, w0, w1 = 518, 22 + variant, 11  # 贴臂，腕部收束
        elif sleeve_type == '半臂':
            end_y, w0, w1 = 372 + variant * 7, 26 + variant, 20 + variant
        else:  # 广袖 — hang beside the body, flare outward only
            end_y, w0, w1 = 590 + variant * 18, 28 + variant, 46 + variant * 7
        n = max(8, int(end_y - sy))
        for i in range(n + 1):
            t = i / n
            y = int(sy + (end_y - sy) * t)
            lr = interp_lr(arm, min(y, 520))
            # prefer arm midline, else lerp shoulder→wrist
            if lr and sleeve_type != '广袖':
                mid = (lr[0] + lr[1]) / 2
            elif lr and t < 0.45:
                mid = (lr[0] + lr[1]) / 2
            else:
                mid = sx + (hx - sx) * (t if sleeve_type != '广袖' else min(0.55, t * 0.7))
            wid = w0 * (1 - t) + w1 * t
            if sleeve_type == '广袖':
                # only flare outward; keep inner edge near the arm
                inner_w = max(10, w0 * 0.55 * (1 - 0.2 * t))
                outer_w = wid
                # rounded hanging hem: shorten outer corners
                drop = (end_y - sy) * (1 - 0.22 * t * t)
                y_use = int(sy + drop) if t > 0.55 else y
                if side == 'l':
                    L, R = int(mid - outer_w), int(mid + inner_w)
                else:
                    L, R = int(mid - inner_w), int(mid + outer_w)
                y = y_use
            else:
                L, R = int(mid - wid), int(mid + wid)
            if 0 <= y < H and R > L:
                m[y, max(0, L):min(W, R + 1)] = True
            # close armpit: from torso edge to sleeve mid, upper third only
            if t < 0.35:
                tlr2 = interp_lr(P['torso'], y)
                if tlr2:
                    if side == 'l':
                        a, b = int(tlr2[0] - 2), int(mid + 4)
                    else:
                        a, b = int(mid - 4), int(tlr2[1] + 2)
                    if b > a:
                        m[y, max(0, a):min(W, b + 1)] = True
        # 广袖: extra hanging drape, still outward-only, with a curved bottom
        if sleeve_type == '广袖':
            y1 = int(end_y)
            for y in range(int(sy + 20), y1 + 1):
                t = (y - sy) / max(1, y1 - sy)
                mid = sx + (hx - sx) * min(0.5, t * 0.55)
                mid = mid + out_sign * 12 * t
                inner_w = 12 + 6 * (1 - t)
                outer_w = w0 + (w1 - w0) * t
                # elliptic hem: skip pixels past the curve
                # x extent shrinks near y1 on the outer corner already via mid
                if side == 'l':
                    L, R = int(mid - outer_w), int(mid + inner_w)
                else:
                    L, R = int(mid - inner_w), int(mid + outer_w)
                # curve the bottom: at lower t, shrink outer
                frac = max(0, (t - 0.72) / 0.28)
                if frac > 0:
                    cut = int(outer_w * 0.55 * frac)
                    if side == 'l':
                        L += cut
                    else:
                        R -= cut
                if R > L:
                    m[y, max(0, L):min(W, R + 1)] = True
    one_sleeve('l'); one_sleeve('r')
    if sleeve_type == '束袖':
        # 腕部束带：略厚一圈
        for side, arm, hx in (('l', P['larm'], 70), ('r', P['rarm'], 490)):
            for y in range(500, 524):
                lr = interp_lr(arm, min(y, 520))
                if lr:
                    mid = (lr[0] + lr[1]) / 2
                else:
                    tlr = interp_lr(P['torso'], 248) or (200, 360)
                    sx = tlr[0] + 2 if side == 'l' else tlr[1] - 2
                    mid = sx + (hx - sx) * 0.95
                wid = 13 + variant
                m[y, max(0, int(mid - wid)):min(W, int(mid + wid) + 1)] = True
    return m

def skirt_mask(P, style, length, pleats, variant, hem_style=None):
    m = np.zeros((H, W), dtype=bool)
    y0 = WAIST_Y - 8
    y1 = length_y(length, variant)
    # waist width
    lr0 = interp_lr(P['torso'], WAIST_Y) or interp_lr(P['hip'], WAIST_Y) or (CX - 100, CX + 100)
    w0 = (lr0[1] - lr0[0]) / 2 + 8
    if style == '窄裤':
        band(m, y0, 536, *torso_curves(P, y0, 536, ease=8 + variant, flare=0.04))
        for y in range(536, min(H, y1 + 1)):
            for side, prof in (('l', P['lleg']), ('r', P['rleg'])):
                lr = interp_lr(prof, y)
                if not lr:
                    continue
                e_out = 12 + variant * 2
                e_in = 2  # keep the crotch/leg gap open
                if side == 'l':
                    L, R = int(lr[0] - e_out), int(lr[1] + e_in)
                else:
                    L, R = int(lr[0] - e_in), int(lr[1] + e_out)
                m[y, max(0, L):min(W, R + 1)] = True
        # force a 6–10px gap down the inseam
        for y in range(540, min(H, y1 + 1)):
            m[y, 273:287] = False
        return m
    if style == '宽裤':
        band(m, y0, 536, *torso_curves(P, y0, 536, ease=14 + variant * 2, flare=0.12))
        lr_hip = interp_lr(P['hip'], 540) or (CX - 90, CX + 90)
        half = (lr_hip[1] - lr_hip[0]) / 2 + 14 + variant * 5
        for y in range(536, min(H, y1 + 1)):
            t = (y - 536) / max(1, y1 - 536)
            flare = 6 + 16 * t * (0.4 + 0.3 * variant)
            wid = half * 0.52 + flare
            mid_l, mid_r = CX - 32 - 6 * t, CX + 32 + 6 * t
            for mid, side in ((mid_l, 'l'), (mid_r, 'r')):
                if side == 'l':
                    L, R = int(mid - wid), int(min(mid + wid * 0.72, 274))
                else:
                    L, R = int(max(mid - wid * 0.72, 286)), int(mid + wid)
                if R > L:
                    m[y, max(0, L):min(W, R + 1)] = True
        for y in range(540, min(H, y1 + 1)):
            m[y, 274:287] = False
        return m
    # skirts / 纱笼 / 马面 / 襦裙
    flare = {'襦裙': 0.55, '马面': 0.45, '纱笼': 0.7}[style]
    if length == '短':
        flare *= 0.7
    if length == '曳地':
        flare += 0.25
    lefts = np.zeros(H); rights = np.zeros(H)
    for y in range(y0, min(H, y1 + 1)):
        t = (y - y0) / max(1, y1 - y0)
        lr = interp_lr(P['hip'], min(y, 530)) or lr0
        mid = CX
        half = (lr[1] - lr[0]) / 2 + 10 + flare * t * 110
        if style == '纱笼':
            # slightly asymmetric
            lefts[y] = mid - half + 8 * t
            rights[y] = mid + half + 10 * t
        else:
            lefts[y] = mid - half
            rights[y] = mid + half
    band(m, y0, y1, lefts, rights)
    hem = hem_style or ('平摆' if style == '马面' else '平摆')
    apply_hem_edge(m, y1, hem, variant, lefts, rights, slit_side='left' if style != '纱笼' else 'right')
    if style == '马面':
        # extra: center panel is already filled; we'll shade later
        pass
    return m

def top_mask(P, parts, chosen):
    body_t = parts['body']; hem_t = parts['hem']; col_t = parts['collar']
    bv = chosen['body']['variant']; hv = chosen['hem']['variant']; cv = chosen['collar']['variant']
    ease = ease_for(body_t, bv)
    y_hem = hem_y_top(body_t, bv)
    y0 = 198
    flare = 0.12 if body_t == '宽松' else (0.02 if body_t in ('合身', '劲装束腰') else 0.08)
    cinch = 10 if body_t == '劲装束腰' else 0
    lefts, rights = torso_curves(P, y0, y_hem, ease, flare, cinch=cinch)
    m = np.zeros((H, W), dtype=bool)
    band(m, y0, y_hem, lefts, rights)
    if body_t == '劲装束腰':
        # 腰绦
        for y in range(WAIST_Y - 14, WAIST_Y + 16):
            lr = interp_lr(P['torso'], y) or (CX - 90, CX + 90)
            extra = 14
            m[y, max(0, int(lr[0] - extra)):min(W, int(lr[1] + extra) + 1)] = True
    apply_hem_edge(m, y_hem, hem_t, hv, lefts, rights, slit_side='right' if hv % 2 else 'left')
    cut_neckline(m, P, col_t, cv)
    add_collar_piece(m, P, col_t, cv)
    sl = sleeve_mask(P, parts['sleeve'], chosen['sleeve']['variant'], parts['material'])
    m |= sl
    return m

def dress_mask(P, parts, chosen):
    m = top_mask(P, parts, chosen)
    # extend into skirt from waist, ignore short top hem if 短款 — dress uses length
    # remove tiny top hem if below waist? 短款 top hem is above waist; for dress we still want long skirt
    # Rebuild: top above waist + skirt
    body_t = parts['body']; col_t = parts['collar']
    bv = chosen['body']['variant']; cv = chosen['collar']['variant']
    ease = ease_for(body_t if body_t != '短款' else '合身', bv)
    y_join = WAIST_Y + 4
    cinch = 10 if body_t == '劲装束腰' else 0
    lefts, rights = torso_curves(P, 198, y_join, ease, 0.05, cinch=cinch)
    m = np.zeros((H, W), dtype=bool)
    band(m, 198, y_join, lefts, rights)
    if body_t == '劲装束腰':
        for y in range(WAIST_Y - 14, WAIST_Y + 16):
            lr = interp_lr(P['torso'], y) or (CX - 90, CX + 90)
            m[y, max(0, int(lr[0] - 14)):min(W, int(lr[1] + 14) + 1)] = True
    cut_neckline(m, P, col_t, cv)
    add_collar_piece(m, P, col_t, cv)
    sl = sleeve_mask(P, parts['sleeve'], chosen['sleeve']['variant'], parts['material'])
    m |= sl
    style = parts['bottomStyle']
    if style not in ('襦裙', '马面', '纱笼'):
        style = '襦裙'
    sm = skirt_mask(P, style, parts['length'], parts['pleats'], chosen['length']['variant'],
                    hem_style=parts.get('hem'))
    m |= sm
    return m

def bottom_mask(P, parts, chosen):
    return skirt_mask(P, parts['bottomStyle'], parts['length'], parts['pleats'],
                      chosen['length']['variant'], hem_style=None)

# ---------------- shading / pattern / embroidery ----------------
def render_fabric(mask, rgb, material, seed=0):
    m = mask.astype(bool)
    a = gaussian_filter(m.astype(np.float32), 0.55)
    dist = distance_transform_edt(m)
    edge = np.clip(dist / 9.0, 0, 1)
    yy, xx = np.ogrid[0:H, 0:W]
    light = np.clip(1.0 - (yy - 180) / 1000.0, 0.25, 1.0)
    rng = np.random.RandomState(seed & 0xFFFF)
    fold = 0.035 * np.sin(xx / (13.0 + seed % 5) + seed) * np.sin(yy / 40.0)
    highlight = 0.13 * edge * light
    shadow = 0.25 * (1 - edge)
    rgb = np.array(rgb, dtype=np.float32)
    alpha_scale = 1.0
    if material == '绸':
        sheen = 0.16 * np.exp(-((xx - (CX + 8)) / 36.0) ** 2) * edge * light
        highlight = highlight + sheen
        rgb = rgb * 1.02
    elif material == '皮':
        shadow = shadow * 1.35
        highlight = highlight * 0.5 + 0.18 * (edge > 0.9) * (light > 0.45)
        rgb = rgb * 0.82
    elif material == '纱':
        alpha_scale = 0.80
        highlight *= 0.65
        shadow *= 0.7
    elif material == '黑纱':
        alpha_scale = 0.66
        rgb = rgb * 0.42 + np.array([26.0, 27.0, 30.0], np.float32) * 0.35
        highlight *= 0.45
        shadow *= 0.75
    elif material == '蕾丝':
        alpha_scale = 0.88
    elif material == '布':
        shadow *= 1.05
    col = rgb[None, None, :] * (1.0 - shadow[..., None] + highlight[..., None] + fold[..., None])
    col = np.clip(col, 0, 255)
    # lace holes
    if material == '蕾丝':
        step, r = 12, 2.0
        yy, xx = np.mgrid[0:H, 0:W]
        # hexagonal lattice of small circles
        ox = (xx + ((yy // step) % 2) * (step / 2)) % step - step / 2
        oy = yy % step - step / 2
        holes = ((ox * ox + oy * oy) <= r * r) & (dist > 7) & m
        a = a * (~holes)
    out = np.zeros((H, W, 4), np.float32)
    out[..., :3] = col
    out[..., 3] = np.clip(a * 255 * alpha_scale, 0, 255)
    out[a < 0.04] = 0
    return out

def add_outline(rgba, mask, material):
    m = mask.astype(bool)
    er1 = binary_erosion(m, iterations=1)
    edge = m & ~er1
    col = OUTLINE_SOFT if material in ('纱', '蕾丝', '黑纱') else OUTLINE
    rgba[edge, :3] = col
    rgba[edge, 3] = np.maximum(rgba[edge, 3], 245 if material not in ('纱', '黑纱') else 200)
    # second pixel slightly softer
    er2 = binary_erosion(er1, iterations=1)
    inner = er1 & ~er2
    rgba[inner, :3] = rgba[inner, :3] * 0.72 + col * 0.28
    return rgba

def _stamp_flower(canvas, mask, cx, cy, r, color, petals=5, alpha=200):
    yy, xx = np.ogrid[-r:r + 1, -r:r + 1]
    for i in range(petals):
        ang = i * 2 * math.pi / petals
        px, py = int(round(math.cos(ang) * r * 0.45)), int(round(math.sin(ang) * r * 0.45))
        rr = (r * 0.55)
        petal = (xx - px) ** 2 + (yy - py) ** 2 <= rr * rr
        # blit
        y0, x0 = cy - r, cx - r
        y1, x1 = y0 + petal.shape[0], x0 + petal.shape[1]
        sy0, sx0 = max(0, y0), max(0, x0)
        sy1, sx1 = min(H, y1), min(W, x1)
        if sy1 <= sy0 or sx1 <= sx0:
            continue
        py0, px0 = sy0 - y0, sx0 - x0
        sub = petal[py0:py0 + (sy1 - sy0), px0:px0 + (sx1 - sx0)]
        mm = mask[sy0:sy1, sx0:sx1] & sub
        canvas[sy0:sy1, sx0:sx1, :3][mm] = color
        canvas[sy0:sy1, sx0:sx1, 3][mm] = np.maximum(canvas[sy0:sy1, sx0:sx1, 3][mm], alpha)

def _stamp_butterfly(canvas, mask, cx, cy, s, color, alpha=200):
    for dx, sc in ((-1, 1), (1, 1)):
        for a, b, rr in ((6, 4, 0.9), (4, 3, 0.7)):
            r = int(s * rr)
            y0, x0 = cy - r, cx + dx * int(s * 0.4) - r
            yy, xx = np.ogrid[-r:r + 1, -r:r + 1]
            wing = (xx ** 2) / (a ** 2 + 1e-6) + (yy ** 2) / (b ** 2 + 1e-6) <= 1
            y1, x1 = y0 + wing.shape[0], x0 + wing.shape[1]
            sy0, sx0 = max(0, y0), max(0, x0)
            sy1, sx1 = min(H, y1), min(W, x1)
            if sy1 <= sy0 or sx1 <= sx0:
                continue
            sub = wing[sy0 - y0:sy0 - y0 + (sy1 - sy0), sx0 - x0:sx0 - x0 + (sx1 - sx0)]
            mm = mask[sy0:sy1, sx0:sx1] & sub
            canvas[sy0:sy1, sx0:sx1, :3][mm] = color
            canvas[sy0:sy1, sx0:sx1, 3][mm] = np.maximum(canvas[sy0:sy1, sx0:sx1, 3][mm], alpha)

def pattern_overlay(rgba, mask, ptype, variant, base_rgb, accent):
    m = mask.astype(bool)
    if ptype == '纯色':
        return rgba, None  # no metal
    yy, xx = np.mgrid[0:H, 0:W]
    dark = np.clip(base_rgb * 0.72, 0, 255)
    gold = GOLD
    layer = np.zeros((H, W), dtype=bool)
    metal = np.zeros((H, W), dtype=bool)
    if ptype == '云纹':
        val = np.sin(xx / (28 + variant * 4) + 0.8 * np.sin(yy / 22.0)) * np.sin((yy + variant * 5) / 36.0)
        layer = (np.abs(val - 0.35) < 0.10) & m
        rgba[layer, :3] = dark
    elif ptype == '竹纹':
        step = 34 + variant * 6
        for x in range(40, W - 40, step):
            col = (np.abs(xx - x) <= (1 + variant % 2)) & m & (yy > 200)
            # nodes
            rgba[col, :3] = dark
            layer |= col
            for y in range(240, 1000, 48):
                node = m & (np.abs(xx - x) <= 3) & (np.abs(yy - y) <= 2)
                rgba[node, :3] = dark
        # leaves
        for x in range(40, W - 40, step):
            for y in range(260, 960, 70):
                for sgn in (-1, 1):
                    for k in range(8):
                        px, py = x + sgn * k, y - k // 2
                        if 0 <= py < H and 0 <= px < W and m[py, px]:
                            rgba[py, px, :3] = dark
    elif ptype == '牡丹':
        rng = random.Random(40 + variant)
        for _ in range(14):
            cx, cy = rng.randint(120, 440), rng.randint(260, 900)
            if m[cy, cx]:
                _stamp_flower(rgba, m, cx, cy, rng.randint(14, 22), dark, 5, 210)
    elif ptype == '金线':
        for y in range(220, 1100, 14 + variant * 2):
            row = m[y]
            rgba[y, row, :3] = gold
            metal[y, row] = True
            if y + 1 < H:
                rgba[y + 1, m[y + 1], :3] = gold * 0.85
                metal[y + 1, m[y + 1]] = True
        # a few diagonals
        for t in range(-400, 800, 70):
            for i in range(H):
                x = t + int(i * 0.45)
                if 0 <= x < W and m[i, x]:
                    rgba[i, x, :3] = gold
                    metal[i, x] = True
    elif ptype == '锐纹':
        # thin chevrons
        layer = (np.abs(((yy + variant * 3) + np.abs(xx - CX) * 0.7) % 20) < 1.6) & m
        rgba[layer, :3] = dark
    elif ptype == '火纹':
        rng = random.Random(70 + variant)
        for _ in range(22):
            cx, cy = rng.randint(130, 430), rng.randint(250, 980)
            hgt = rng.randint(16, 28)
            for k in range(hgt):
                wid = max(1, int((1 - k / hgt) * 7))
                y = cy - k
                if 0 <= y < H:
                    sl = m[y, max(0, cx - wid):min(W, cx + wid + 1)]
                    rgba[y, max(0, cx - wid):min(W, cx + wid + 1), :3][sl] = dark * (0.85 + 0.15 * k / hgt)
    elif ptype == '桃花':
        rng = random.Random(90 + variant)
        pink = np.clip(base_rgb * 0.6 + np.array([226, 182, 184]) * 0.4, 0, 255)
        for _ in range(28):
            cx, cy = rng.randint(110, 450), rng.randint(240, 980)
            if m[cy, cx]:
                _stamp_flower(rgba, m, cx, cy, rng.randint(6, 11), pink, 5, 200)
    elif ptype == '蝶纹':
        rng = random.Random(110 + variant)
        for _ in range(16):
            cx, cy = rng.randint(120, 440), rng.randint(250, 960)
            if m[cy, cx]:
                _stamp_butterfly(rgba, m, cx, cy, rng.randint(8, 13), dark, 200)
    elif ptype == '暗纹':
        # 低对比暗纹，不抢主色
        val = (np.sin(xx / (18.0 + variant)) * np.sin(yy / (24.0 + variant))
               * np.sin((xx + yy) / 32.0))
        layer = (np.abs(val) > 0.62) & m
        shade = np.clip(base_rgb * 0.78, 0, 255)
        rgba[layer, :3] = shade
    return rgba, metal

def embroidery_overlay(rgba, mask, etype, variant, metal_acc=None):
    m = mask.astype(bool)
    metal = metal_acc if metal_acc is not None else np.zeros((H, W), dtype=bool)
    if etype in ('无', None):
        return rgba, metal
    rng = random.Random(200 + variant)
    if etype == '素绣':
        color = np.clip(rgba[:, :, :3].mean(axis=(0, 1)) * 0 + np.array([168, 181, 154], np.float32), 0, 255)
        n, rad, chest_only = 8, (8, 14), variant % 4
        pts = []
        # chest
        pts += [(rng.randint(230, 330), rng.randint(280, 360)) for _ in range(3)]
        if variant != 0:
            pts += [(rng.randint(140, 420), rng.randint(460, 980)) for _ in range(4)]
        for cx, cy in pts:
            if 0 <= cy < H and 0 <= cx < W and m[cy, cx]:
                _stamp_flower(rgba, m, cx, cy, rng.randint(*rad), color, 5, 210)
        return rgba, metal
    color = GOLD if variant % 2 == 0 else SILVER
    if etype == '金银绣':
        pts = [(280, 320), (240, 310), (320, 310), (200, 500), (360, 500)]
        pts += [(rng.randint(160, 400), rng.randint(600, 1000)) for _ in range(6)]
        for cx, cy in pts:
            if 0 <= cy < H and 0 <= cx < W and m[cy, cx]:
                _stamp_flower(rgba, m, cx, cy, rng.randint(9, 15), color, 5, 230)
                metal[max(0, cy - 16):cy + 17, max(0, cx - 16):cx + 17] |= (
                    m[max(0, cy - 16):cy + 17, max(0, cx - 16):cx + 17]
                    & (np.linalg.norm(
                        np.stack(np.mgrid[max(0, cy - 16):cy + 17, max(0, cx - 16):cx + 17]) -
                        np.array([[[cy]], [[cx]]]), axis=0) < 16)
                )
        # hem line
        ys = np.where(m.any(1))[0]
        if len(ys):
            yb = int(ys.max())
            for y in range(max(0, yb - 4), yb + 1):
                rgba[y, m[y], :3] = color
                metal[y, m[y]] = True
        return rgba, metal
    # 满绣
    for _ in range(90):
        cx, cy = rng.randint(100, 460), rng.randint(220, 1040)
        if m[cy, cx]:
            _stamp_flower(rgba, m, cx, cy, rng.randint(6, 12), color, 5, 200)
            metal[cy, cx] = True
    # approximate metal coverage: where color is close to gold after stamps — mark all embroidered by a second pass
    # simpler: mark a dilated set around random points already painted gold
    distc = np.linalg.norm(rgba[:, :, :3] - color[None, None, :], axis=2)
    metal |= m & (distc < 28) & (rgba[:, :, 3] > 40)
    return rgba, metal

def add_pleat_shading(rgba, mask, pleats, variant, style=None):
    if pleats in ('无褶', None):
        if style == '马面':
            # central panel seams
            for x in (CX - 36, CX + 36):
                for y in range(WAIST_Y, H):
                    if mask[y, x]:
                        rgba[y, x, :3] *= 0.72
        return rgba
    spacing = 8 if pleats == '细褶' else 16
    if variant % 2:
        spacing += 2
    yy, xx = np.mgrid[0:H, 0:W]
    # only below waist
    below = mask & (yy >= WAIST_Y - 4)
    phase = np.abs(((xx - CX + variant * 3) % spacing) - spacing / 2) / (spacing / 2)
    shade = 0.14 if pleats == '细褶' else 0.22
    rgba[below, :3] *= (1.0 - shade * (1 - phase[below]))[..., None]
    return rgba

def to_dye_layer(rgba, metal):
    """Grayscale dyeable fabric; metal/gold embroidery alpha=0 so default gold stays."""
    rgb = rgba[:, :, :3]
    a = rgba[:, :, 3]
    gray = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2])
    # normalize gray to mid so multiply has room; keep relative shading
    # map: keep gray as-is (already shaded)
    dye = np.zeros_like(rgba)
    dye[:, :, 0] = dye[:, :, 1] = dye[:, :, 2] = gray
    dye[:, :, 3] = a
    if metal is not None:
        dye[metal, 3] = 0
    return dye

def compose_item(P, rec):
    parts = {k: v['type'] for k, v in rec['parts'].items()}
    chosen = rec['parts']
    # chosen already {slot:{id,type,name}} — need variant index
    ch = {}
    for slot, info in rec['parts'].items():
        # look up variant from catalog
        v = next(x for x in CATALOG[slot] if x['id'] == info['id'])
        ch[slot] = v
    kind = rec['group']
    if kind == 'top':
        mask = top_mask(P, parts, ch)
    elif kind == 'dress':
        mask = dress_mask(P, parts, ch)
    else:
        mask = bottom_mask(P, parts, ch)
    # close pinholes then smooth the silhouette
    mask = binary_dilation(mask, iterations=2)
    mask = binary_erosion(mask, iterations=1)
    mask = smooth_mask(mask, sigma=1.6, thr=0.40)
    sw = rec['colorways'][0]['swatch']
    rgb = hex2rgb(SWATCHES[sw]['hex'])
    seed = int(hashlib.md5(rec['name'].encode()).hexdigest()[:8], 16)
    rgba = render_fabric(mask, rgb, parts['material'], seed)
    # pleats
    rgba = add_pleat_shading(rgba, mask, parts.get('pleats'), ch.get('pleats', {}).get('variant', 0) if parts.get('pleats') else 0, parts.get('bottomStyle'))
    rgba, metal_p = pattern_overlay(rgba, mask, parts.get('pattern'), ch.get('pattern', {}).get('variant', 0), rgb, GOLD)
    rgba, metal = embroidery_overlay(rgba, mask, parts.get('embroidery'), ch.get('embroidery', {}).get('variant', 0), metal_p)
    rgba = add_outline(rgba, mask, parts['material'])
    # clip any pixels with zero alpha
    dye = to_dye_layer(rgba, metal)
    return rgba.astype(np.uint8), dye.astype(np.uint8), mask

def save_png(arr, path):
    Image.fromarray(arr, 'RGBA').save(path, optimize=True)

def pixel_stats(masks):
    """Pairwise silhouette Hamming / mean absolute alpha-mask difference on a sample."""
    n = len(masks)
    if n < 2:
        return {}
    # downsample for speed
    small = [m[::8, ::8].astype(np.uint8) for m in masks]
    # sample up to 80 random pairs + compare each to a few
    rng = random.Random(1)
    diffs = []
    idxs = list(range(n))
    for i in idxs:
        js = rng.sample([j for j in idxs if j != i], k=min(5, n - 1))
        for j in js:
            a, b = small[i], small[j]
            union = np.logical_or(a, b).sum()
            if union == 0:
                continue
            xor = np.logical_xor(a, b).sum()
            diffs.append(xor / union)
    diffs.sort()
    return {
        'pairs_sampled': len(diffs),
        'mean_jaccard_distance': round(float(np.mean(diffs)), 4),
        'p10': round(float(diffs[int(0.1 * (len(diffs) - 1))]), 4),
        'p50': round(float(diffs[int(0.5 * (len(diffs) - 1))]), 4),
        'min': round(float(diffs[0]), 4),
        'max': round(float(diffs[-1]), 4),
    }


def load_handmade():
    return json.load(open(os.path.join(ROOT, 'data', 'nikki', 'items.json'), encoding='utf8'))

def make_thumb(body, head, garment, path):
    # faint body + garment, cropped and scaled
    base = np.array(body, dtype=np.float32)
    hd = np.array(head, dtype=np.float32)
    g = garment.astype(np.float32)
    # fade body
    base[..., 3] *= 0.35
    # composite body, garment, head
    def over(dst, src):
        a = src[..., 3:4] / 255.0
        dst[..., :3] = src[..., :3] * a + dst[..., :3] * (1 - a)
        dst[..., 3] = np.clip(src[..., 3] + dst[..., 3] * (1 - a[..., 0]), 0, 255)
        return dst
    canvas = np.zeros((H, W, 4), np.float32)
    canvas = over(canvas, base)
    canvas = over(canvas, g)
    canvas = over(canvas, hd)
    im = Image.fromarray(canvas.astype(np.uint8), 'RGBA')
    # crop body box roughly
    im = im.crop((40, 40, 520, 1100)).resize((140, 280), Image.Resampling.LANCZOS)
    im.save(path, optimize=True)

def pick_presets(items, handmade, n=20):
    """20 精品推荐 spanning 5 styles. Some are 3-piece designed sets."""
    by_tag = {s: [] for s in ['宗门', '宴会', '出行', '夜行', '居家']}
    for iid, it in items.items():
        for t in it.get('tags') or []:
            if t in by_tag:
                by_tag[t].append(iid)
    # fallback: use themeIntent if no tags
    for iid, it in items.items():
        intent_map = {'清雅': '宗门', '华贵': '宴会', '飒爽': '出行', '妩媚': '宴会', '素朴': '居家'}
        if not it.get('tags'):
            t = intent_map.get(it.get('themeIntent'))
            if t:
                by_tag[t].append(iid)
    shoes = 'shoes_yl'
    outers = {'宗门': 'outer_p092', '宴会': 'cape_p090', '出行': 'outer_p092', '夜行': 'cape_p090', '居家': 'outer_p092'}
    acc = 'acc_crown'
    styles = ['宗门', '宴会', '出行', '夜行', '居家']
    used = set()
    presets = {}
    set_counter = 1

    def take(tag, group, prefer_quality=None):
        cands = [i for i in by_tag[tag] if items[i]['group'] == group and i not in used]
        if prefer_quality:
            q = [i for i in cands if items[i].get('quality') == prefer_quality]
            if q:
                cands = q
        # prefer matching tag as first tag
        cands.sort(key=lambda i: (0 if (items[i].get('tags') or [None])[0] == tag else 1,
                                  -items[i]['dims'][max(items[i]['dims'], key=items[i]['dims'].get)]))
        return cands[0] if cands else None

    names = {
        '宗门': ['清谈鹤氅', '云纹问道', '竹影束发', '素练守山'],
        '宴会': ['牡丹夜宴', '金线曳地', '月华广袖', '绯霞满绣'],
        '出行': ['窄袖山行', '及膝劲装', '皮甲夜驰', '利落短褐'],
        '夜行': ['黛青藏锋', '玄里软皮', '月下披风', '墨灰锐纹'],
        '居家': ['宽袖布衣', '纱质便袍', '交领闲坐', '月白散 pleats'],
    }
    # fix typo later
    names['居家'][3] = '月白细褶'

    for si, style in enumerate(styles):
        for k in range(4):
            name = f'精品·{style}·{names[style][k]}'
            use_dress = (k == 2)
            ids = []
            set_id = None
            if use_dress:
                d = take(style, 'dress', '珍稀') or take(style, 'dress') or take(style, 'dress', '精良')
                if not d:
                    use_dress = False
                else:
                    ids = [d, outers[style], shoes if style != '居家' else acc]
                    used.add(d)
            if not use_dress:
                top = take(style, 'top', '精良') or take(style, 'top')
                bot = take(style, 'bottom', '精良') or take(style, 'bottom')
                if not top or not bot:
                    # relax: any unused
                    top = top or next((i for i, it in items.items() if it['group'] == 'top' and i not in used), None)
                    bot = bot or next((i for i, it in items.items() if it['group'] == 'bottom' and i not in used), None)
                if top:
                    used.add(top); ids.append(top)
                if bot:
                    used.add(bot); ids.append(bot)
                third = outers[style] if k % 2 == 0 else (acc if style in ('宗门', '宴会') else shoes)
                ids.append(third)
            # designed set for first 2 of each style (3 pieces: 2 gen + 1 handmade)
            if k < 2 and len([x for x in ids if x in items]) >= 2:
                set_id = f'set_jing_{set_counter:02d}'
                set_counter += 1
                for x in ids:
                    if x in items:
                        items[x]['set'] = set_id
            # colorways: use each gen item's default
            cws = {}
            for x in ids:
                if x in items and items[x].get('colorways'):
                    cws[x] = items[x]['colorways'][0]['name']
            presets[name] = {'items': ids, 'style': style, 'colorways': cws, 'set': set_id, 'premium': True}
    return presets

def write_stress(items, path, n=2000):
    keys = list(items.keys())
    out = {}
    for i in range(n):
        src_id = keys[i % len(keys)]
        src = deepcopy(items[src_id])
        nid = f'stress_{i:04d}'
        # keep same baked layer id
        src['name'] = src['name'] + f'·试{i:04d}'
        src['source'] = 'stress'
        src['stressOf'] = src_id
        # unique id, same layers
        out[nid] = src
    json.dump({'version': 1, 'count': n, 'note': '合成压力集：复用 200 件已烘焙图层，仅复制记录。', 'items': out},
              open(path, 'w', encoding='utf8'), ensure_ascii=False, indent=2)
    return path

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(THUMB_DIR, exist_ok=True)
    os.makedirs(PARTS_DIR, exist_ok=True)
    rules = load_rules()
    print('tuning inventory…')
    weights, mix, hist, _ = tune_weights(target=0.15, n=1000, seed=20261203, max_rounds=24)
    apply_tuned(weights, mix, hist[-1].get("dark") if hist else None)
    cat = catalog_public()
    cat_path = os.path.join(ROOT, 'data', 'nikki', 'parts_catalog.json')
    json.dump(cat, open(cat_path, 'w', encoding='utf8'), ensure_ascii=False, indent=2)
    print('catalog written', {k: v['n'] for k, v in cat['counts'].items()}, 'mix', mix)

    rng = random.Random(20261203)
    print('sampling 200 structural items…')
    batch = sample_batch(200, rng, weights, rules, prefix='gen', unique_struct=True, min_hamming=2)
    if len(batch) < 200:
        print('WARN only got', len(batch), 'with hamming>=2, relaxing bottoms after greedy')
        # fill with unique tuples (hamming>=1)
        extra = sample_batch(200 - len(batch) + 20, random.Random(99), weights, rules, prefix='gen',
                             unique_struct=True, min_hamming=1)
        have = {tuple(x.get('_struct')) for x in batch}
        for it in extra:
            if tuple(it.get('_struct')) in have:
                continue
            batch.append(it)
            have.add(tuple(it['_struct']))
            if len(batch) >= 200:
                break
    batch = batch[:200]
    # reindex ids sequentially by kind
    items = {}
    counters = {'top': 1, 'bottom': 1, 'dress': 1}
    for rec in batch:
        kind = rec['group']
        n = counters[kind]; counters[kind] += 1
        iid = f'gen_{kind}_{n:04d}'
        rec['layers'][0]['id'] = iid
        rec['dye']['layers'] = [iid]
        rec.pop('_struct', None)
        rec.pop('primary', None)
        items[iid] = rec
    print('counts', {k: sum(1 for v in items.values() if v['group'] == k) for k in counters}, 'total', len(items))
    for iid, rec in items.items():
        assert_item_dims(rec['dims'], rec.get('quality') or '普通', rules, label=iid)
    print('assertions passed:', len(items), 'generated items')

    body = Image.open(BODY_PATH).convert('RGBA')
    head = Image.open(HEAD_PATH).convert('RGBA')
    P = build_profiles(body)
    print('baking', len(items), 'pngs…')
    masks = []
    ids_order = list(items)
    for i, iid in enumerate(ids_order):
        rec = items[iid]
        rgba, dye, mask = compose_item(P, rec)
        save_png(rgba, os.path.join(OUT_DIR, iid + '.png'))
        save_png(dye, os.path.join(OUT_DIR, iid + '_dye.png'))
        make_thumb(body, head, rgba, os.path.join(THUMB_DIR, iid + '.png'))
        masks.append(mask)
        if (i + 1) % 25 == 0:
            print(' ', i + 1, '/', len(items), iid, rec['name'])

    # distinctness
    by_kind = {'top': [], 'bottom': [], 'dress': []}
    keys = {'top': STRUCT_TOP, 'bottom': STRUCT_BOTTOM, 'dress': STRUCT_DRESS}
    for iid, rec in items.items():
        kind = rec['group']
        tup = tuple(rec['parts'][s]['id'] for s in keys[kind])
        by_kind[kind].append((iid, tup))
    ham = {}
    for kind, lst in by_kind.items():
        ds = []
        for i in range(len(lst)):
            for j in range(i + 1, len(lst)):
                ds.append(hamming(lst[i][1], lst[j][1]))
        ham[kind] = {
            'n': len(lst),
            'min_hamming': min(ds) if ds else None,
            'mean_hamming': round(sum(ds) / len(ds), 3) if ds else None,
            'pairs_lt_2': sum(1 for d in ds if d < 2),
        }
    pix = pixel_stats(masks)
    print('hamming', ham)
    print('pixel', pix)

    handmade = load_handmade()
    presets = pick_presets(items, handmade, 20)
    print('presets', len(presets), list(presets))

    rates, cnt = primary_rates(list(items.values()), rules)
    payload = {
        'version': 1,
        'generatedFrom': ['data/nikki/attr_rules.json', 'data/nikki/parts_catalog.json'],
        'count': len(items),
        'counts': {k: sum(1 for v in items.values() if v['group'] == k) for k in counters},
        'partCounts': {k: v['n'] for k, v in cat['counts'].items()},
        'distinctness': {'structural': ham, 'silhouette': pix, 'rule': '同槽位结构部件汉明距离目标 ≥ 2；配色方案不计入 200 件'},
        'primaryRates': rates,
        'items': items,
        'presets': {'female': presets},
    }
    outp = os.path.join(ROOT, 'data', 'nikki', 'items_gen.json')
    json.dump(payload, open(outp, 'w', encoding='utf8'), ensure_ascii=False, indent=2)
    write_stress(items, os.path.join(ROOT, 'data', 'nikki', 'items_stress.json'), 2000)
    print('wrote', outp, 'and stress 2000')

if __name__ == '__main__':
    main()
