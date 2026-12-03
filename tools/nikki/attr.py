"""五维 / 风格 / 气机结算。规则只读 data/nikki/attr_rules.json，不得改规则数值。"""
from __future__ import annotations
import json, os
from copy import deepcopy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
RULES_PATH = os.path.join(ROOT, 'data', 'nikki', 'attr_rules.json')

def load_rules(path=None):
    return json.load(open(path or RULES_PATH, encoding='utf8'))

def _add(dst, src, k=1):
    for d, v in (src or {}).items():
        dst[d] = dst.get(d, 0) + v * k

def _luma(hexcol):
    if not hexcol: return 1.0
    h = hexcol[1:] if hexcol.startswith('#') else hexcol
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255.0

def score_dims(parts, rules=None):
    """parts: dict with keys material,collar,sleeve,body,hem,bottomStyle,length,pleats,pattern,embroidery (values are type names). Missing keys skipped."""
    R = rules or load_rules()
    dims = {d: 0 for d in R['dims']}
    table = {
        'material': R['material'],
        'collar': R['collar'],
        'sleeve': R['sleeve'],
        'body': R['body'],
        'hem': R['hem'],
        'bottomStyle': R['bottomStyle'],
        'length': R['length'],
        'pleats': R['pleats'],
        'pattern': R['pattern'],
        'embroidery': R['embroidery'],
    }
    hua_pe = 0  # 花纹+刺绣的华贵合计，封顶
    cap_pe = R.get('patternEmbroideryHuaGuiCap', 4)
    for key, tab in table.items():
        typ = parts.get(key)
        if typ and typ in tab:
            addend = dict(tab[typ])
            if key in ('pattern', 'embroidery') and '华贵' in addend:
                hua_pe += addend.pop('华贵')
            _add(dims, addend)
    if hua_pe:
        dims['华贵'] = dims.get('华贵', 0) + min(hua_pe, cap_pe)
    lo, hi = R['clamp']
    for d in list(dims):
        dims[d] = max(lo, min(hi, dims[d]))
    return dims

def _ranked(dims, R):
    """最高维并列时按官方维序（清雅>华贵>飒爽>妩媚>素朴）取先者。"""
    return sorted(R['dims'], key=lambda d: (-dims[d], R['dims'].index(d)))

def _primary_of(dims, R):
    return _ranked(dims, R)[0]

def apply_quality_and_shape(dims, quality='普通', rules=None):
    """小胡桃权威结算顺序：
    1) 调用方已将部件加总并 clamp 0–10；
    2) 主维领先修正：primary<10 则 +1，==10 则次高 −1，循环直到领先 ≥2；
    3) 品质上限从最低的非主维扣，永不扣主维；
    4) 若五维都 ≥5，扣最低的非主维，直到不再如此。
    """
    R = rules or load_rules()
    lo, hi = R['clamp']
    dims = {d: int(dims[d]) for d in R['dims']}
    lead_need = R['primaryGap']['minLead']
    # 2) lead correction — always reach ≥2
    for _ in range(24):
        r = _ranked(dims, R)
        if dims[r[0]] - dims[r[1]] >= lead_need:
            break
        if dims[r[0]] < hi:
            dims[r[0]] += 1
        else:
            if dims[r[1]] > lo:
                dims[r[1]] -= 1
            else:
                break
    primary = _primary_of(dims, R)
    # 3) quality cap: never deduct the primary
    cap = R['qualityCap'][quality]
    for _ in range(80):
        if sum(dims.values()) <= cap:
            break
        order = sorted((d for d in R['dims'] if d != primary),
                       key=lambda d: (dims[d], R['dims'].index(d)))
        stuck = True
        for d in order:
            if dims[d] > lo:
                dims[d] -= 1
                stuck = False
                break
        if stuck:
            break
    # 4) not all ≥5: decrement lowest non-primary
    while all(dims[d] >= 5 for d in R['dims']):
        order = sorted((d for d in R['dims'] if d != primary),
                       key=lambda d: (dims[d], R['dims'].index(d)))
        trimmed = False
        for d in order:
            if dims[d] > lo:
                dims[d] -= 1
                trimmed = True
                break
        if not trimmed:
            break
    for d in dims:
        dims[d] = max(lo, min(hi, dims[d]))
    return dims

def assert_item_dims(dims, quality='普通', rules=None, label=''):
    """硬断言：总分 ≤ 品质上限，主维 − 次高 ≥ 2。违例抛 AssertionError。"""
    R = rules or load_rules()
    cap = R['qualityCap'][quality]
    total = sum(dims[d] for d in R['dims'])
    r = _ranked(dims, R)
    lead = dims[r[0]] - dims[r[1]]
    prefix = (label + ': ') if label else ''
    if total > cap:
        raise AssertionError(f'{prefix}总分 {total} 超过{quality}上限 {cap}；dims={dims}')
    if lead < R['primaryGap']['minLead']:
        raise AssertionError(
            f'{prefix}主维 {r[0]}={dims[r[0]]} 仅领先 {r[1]}={dims[r[1]]}（差 {lead} < 2）；dims={dims}')
    return True

def _match_when(when, parts, dark=False):
    if 'any' in when:
        return any(_match_when(w, parts, dark) for w in when['any'])
    for k, v in when.items():
        if k == 'dark':
            if bool(v) != bool(dark):
                return False
            continue
        pv = parts.get(k)
        if isinstance(v, list):
            if pv not in v:
                return False
        else:
            if pv != v:
                return False
    return True

def score_tags(parts, rules=None, hexcol=None, kind=None):
    R = rules or load_rules()
    S = R['styleTags']
    if kind in (S.get('fixed') or {}):
        return list(S['fixed'][kind])
    votes = {s: 0 for s in R['styles']}
    total = 0
    part_votes = S['partVotes']
    for key, tab in part_votes.items():
        typ = parts.get(key)
        if typ and typ in tab:
            for st, v in tab[typ].items():
                votes[st] = votes.get(st, 0) + v
                total += v
    dark = _luma(hexcol) < S.get('darkLuma', 0.35) if hexcol else False
    if dark:
        dv = int(S.get('darkVotes', 2))
        votes['夜行'] = votes.get('夜行', 0) + dv
        total += dv
    for combo in S['comboVotes']:
        if _match_when(combo['when'], parts, dark=dark):
            for st, v in combo['give'].items():
                votes[st] = votes.get(st, 0) + v
                total += v
    fallback = S.get('fallbackTag', '居家')
    if total <= 0:
        return [fallback]
    ranked = sorted(votes, key=lambda s: (-votes[s], s))
    thr = S['threshold'] * total
    out = []
    for s in ranked[: S['maxTags']]:
        if votes[s] >= thr and votes[s] > 0:
            out.append(s)
    # 无一维达到 40%：只取最高一票，保证每件至少 1 个标签
    if not out:
        top = ranked[0]
        out = [top] if votes[top] > 0 else [fallback]
    return out

def score_qi(parts, swatch=None, rules=None):
    R = rules or load_rules()
    q = R['qiFrom']
    qi = None
    pat = parts.get('pattern')
    if pat and pat in q.get('byPattern', {}):
        qi = q['byPattern'][pat]
    elif swatch and swatch in q.get('bySwatch', {}):
        qi = q['bySwatch'][swatch]
    return qi

def finalize(parts, quality='普通', swatch=None, hexcol=None, kind=None, rules=None):
    R = rules or load_rules()
    dims = apply_quality_and_shape(score_dims(parts, R), quality, R)
    tags = score_tags(parts, R, hexcol=hexcol, kind=kind)
    qi = score_qi(parts, swatch=swatch, rules=R)
    primary = max(R['dims'], key=lambda d: (dims[d], -R['dims'].index(d)))
    return {
        'dims': dims,
        'tags': tags,
        'qi': qi,
        'quality': quality,
        'primary': primary,
        'total': sum(dims.values()),
    }

def aesthetic_sum(worn_items, liked_two, rules=None):
    """全身喜欢两维之和。连衣裙 kind=dress 按 2 件。鞋饰不计入。"""
    R = rules or load_rules()
    ignore = set(R['outfit']['ignoreSlotsForStyle'])
    w = 0
    for it in worn_items:
        kind = it.get('kind')
        if kind in ignore or it.get('group') in ignore:
            continue
        weight = R['outfit']['onePieceWeight'] if kind in ('dress', 'swim') and it.get('occupies') and set(it['occupies']) >= {'top', 'bottom'} or kind == 'dress' else 1
        # swim one-piece: only if occupies top+bottom; two-piece swim stays 1. Rule says 连衣裙/连体按2件.
        if kind == 'swim' and 'inner' in (it.get('occupies') or []) and 'bottom' not in (it.get('occupies') or []):
            # 连体 may only occupy inner in our schema; treat group swim one-piece as 2 if flagged
            weight = 2 if it.get('onePiece') or it.get('name', '').find('连体') >= 0 else 1
        dims = it.get('dims') or {}
        w += weight * sum(dims.get(d, 0) for d in liked_two)
    return w
