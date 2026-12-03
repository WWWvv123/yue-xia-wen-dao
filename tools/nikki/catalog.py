"""部件库存、主题抽样、与 attr_rules 对接。只调库存比例，不改规则数值。"""
from __future__ import annotations
import json, os, random, sys
from copy import deepcopy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from attr import load_rules, finalize

PALETTE = json.load(open(os.path.join(ROOT, 'data', 'nikki', 'palette.json'), encoding='utf8'))
SWATCHES = {s['id']: s for s in PALETTE['swatches']}

# 每类 12+ 变体，type 必须是规则里的键
def _vars(prefix, typ, n, names=None):
    out = []
    for i in range(n):
        nm = (names[i] if names and i < len(names) else f'{typ}·{chr(65+i)}')
        out.append({'id': f'{prefix}_{i+1:02d}', 'type': typ, 'name': nm, 'variant': i})
    return out

CATALOG = {
    'material': [
        {'id': 'mat_bu', 'type': '布', 'name': '棉布'},
        {'id': 'mat_sha', 'type': '纱', 'name': '薄纱'},
        {'id': 'mat_chou', 'type': '绸', 'name': '素绸'},
        {'id': 'mat_pi', 'type': '皮', 'name': '软皮'},
        {'id': 'mat_leis', 'type': '蕾丝', 'name': '蕾丝'},
    ],
    'collar': (
        _vars('col_jiao', '交领', 3, ['交领·正','交领·深','交领·宽'])
        + _vars('col_li', '立领', 3, ['立领·高','立领·低','立领·双层'])
        + _vars('col_guang', '广领', 3, ['广领·圆','广领·方','广领·舟'])
        + _vars('col_mo', '抹胸', 3, ['抹胸·平','抹胸·斜','抹胸·叠'])
        + _vars('col_lu', '露肩', 3, ['露肩·平','露肩·斜','露肩·花边'])
    ),  # 15
    'sleeve': (
        _vars('sl_zhai', '窄袖', 4, ['窄袖·直','窄袖·收','窄袖·襟','窄袖·绑'])
        + _vars('sl_guang', '广袖', 4, ['广袖·垂','广袖·阔','广袖·荷','广袖·深'])
        + _vars('sl_ban', '半臂', 4, ['半臂·平','半臂·灯笼','半臂·荷叶','半臂·紧'])
        + _vars('sl_wu', '无袖', 4, ['无袖·坦','无袖·滚边','无袖·挂肩','无袖·深袖笼'])
    ),  # 16
    'body': (
        _vars('bd_he', '合身', 4, ['合身·直','合身·收腰','合身·省道','合身·对襟'])
        + _vars('bd_kuan', '宽松', 4, ['宽松·直筒','宽松·袍','宽松·深衣','宽松·坠'])
        + _vars('bd_duan', '短款', 4, ['短款·齐腰','短款·露腰','短款·短褐','短款·截'])
    ),  # 12
    'hem': (
        _vars('hm_ping', '平摆', 4, ['平摆·直','平摆·微弧','平摆·厚边','平摆·狭'])
        + _vars('hm_he', '荷叶', 4, ['荷叶·细','荷叶·阔','荷叶·双层','荷叶·不齐'])
        + _vars('hm_kai', '开衩', 4, ['开衩·侧','开衩·高','开衩·双','开衩·斜'])
    ),  # 12
    'bottomStyle': (
        _vars('bt_ru', '襦裙', 3, ['襦裙·A字','襦裙·叠腰','襦裙·破片'])
        + _vars('bt_ma', '马面', 3, ['马面·经典','马面·宽裙门','马面·短裙门'])
        + _vars('bt_kuan', '宽裤', 3, ['宽裤·直','宽裤·阔腿','宽裤·绑腰'])
        + _vars('bt_zhai', '窄裤', 3, ['窄裤·直筒','窄裤·微收','窄裤·马裤'])
        + _vars('bt_sha', '纱笼', 3, ['纱笼·围','纱笼·斜襟','纱笼·层叠'])
    ),  # 15
    'length': (
        _vars('ln_ye', '曳地', 3, ['曳地·直','曳地·拖尾','曳地·前短后长'])
        + _vars('ln_huai', '及踝', 3, ['及踝·直','及踝·微敞','及踝·收'])
        + _vars('ln_xi', '及膝', 3, ['及膝·直','及膝·A字','及膝·收'])
        + _vars('ln_duan', '短', 3, ['短·齐腿根','短·迷你','短·斜摆'])
    ),  # 12
    'pleats': (
        _vars('pl_wu', '无褶', 4, ['无褶·素面','无褶·中缝','无褶·包裹','无褶·箱'])
        + _vars('pl_xi', '细褶', 4, ['细褶·密','细褶·疏','细褶·单侧','细褶·辐射'])
        + _vars('pl_bai', '百褶', 4, ['百褶·匀','百褶·箱褶','百褶·风琴','百褶·深'])
    ),  # 12
    'pattern': (
        _vars('pt_su', '纯色', 2, ['纯色·素','纯色·暗纹若隐'])
        + _vars('pt_yun', '云纹', 2, ['云纹·如意','云纹·散'])
        + _vars('pt_zhu', '竹纹', 2, ['竹纹·节','竹纹·叶'])
        + _vars('pt_mu', '牡丹', 1, ['牡丹·团花'])
        + _vars('pt_jin', '金线', 1, ['金线·锁'])
        + _vars('pt_rui', '锐纹', 1, ['锐纹·折'])
        + _vars('pt_huo', '火纹', 1, ['火纹·焰'])
        + _vars('pt_tao', '桃花', 1, ['桃花·疏'])
        + _vars('pt_die', '蝶纹', 1, ['蝶纹·双飞'])
    ),  # 12
    'embroidery': (
        _vars('em_none', '无', 1, ['无绣'])
        + _vars('em_su', '素绣', 4, ['素绣·胸花','素绣·藤','素绣·云','素绣·竹'])
        + _vars('em_jin', '金银绣', 4, ['金银绣·牡丹','金银绣·云肩','金银绣·边','金银绣·几何'])
        + _vars('em_man', '满绣', 3, ['满绣·花海','满绣·云锦','满绣·锦地'])
    ),  # 12
}

# 库存类型权重（调这个，不调规则分值）。下面是 tuner 的起点。
# 略偏向两端，避免五维挤在中间。
TYPE_WEIGHTS = {
    'material': {'布': 22, '纱': 22, '绸': 20, '皮': 18, '蕾丝': 18},
    'collar':   {'交领': 22, '立领': 18, '广领': 18, '抹胸': 16, '露肩': 16},
    'sleeve':   {'窄袖': 24, '广袖': 24, '半臂': 20, '无袖': 22},
    'body':     {'合身': 28, '宽松': 36, '短款': 36},
    'hem':      {'平摆': 34, '荷叶': 33, '开衩': 33},
    'bottomStyle': {'襦裙': 20, '马面': 20, '宽裤': 22, '窄裤': 22, '纱笼': 16},
    'length':   {'曳地': 22, '及踝': 22, '及膝': 28, '短': 28},
    'pleats':   {'无褶': 36, '细褶': 32, '百褶': 32},
    'pattern':  {'纯色': 16, '云纹': 12, '竹纹': 12, '牡丹': 10, '金线': 10, '锐纹': 12, '火纹': 10, '桃花': 10, '蝶纹': 8},
    'embroidery': {'无': 28, '素绣': 26, '金银绣': 24, '满绣': 22},
}

# 主题抽样：生成时按拟主维度抽部件，保证 15% 门可达到
THEME_BIAS = {
    '清雅': {
        'material': {'纱': 6, '绸': 1.2, '布': 0.8, '蕾丝': 0.5, '皮': 0.05},
        'collar': {'交领': 6, '广领': 1.2, '立领': 0.4, '抹胸': 0.2, '露肩': 0.2},
        'sleeve': {'广袖': 7, '半臂': 0.6, '窄袖': 0.3, '无袖': 0.3},
        'body': {'合身': 5, '宽松': 1.2, '短款': 0.3},
        'hem': {'荷叶': 4, '平摆': 2, '开衩': 0.4},
        'bottomStyle': {'襦裙': 6, '纱笼': 2, '马面': 1, '宽裤': 0.4, '窄裤': 0.15},
        'length': {'及踝': 5, '曳地': 2, '及膝': 0.5, '短': 0.2},
        'pleats': {'细褶': 4, '百褶': 3, '无褶': 0.8},
        'pattern': {'云纹': 4, '竹纹': 4, '纯色': 1, '牡丹': 0.4, '金线': 0.3, '桃花': 0.4, '蝶纹': 0.3, '锐纹': 0.1, '火纹': 0.05},
        'embroidery': {'素绣': 5, '无': 2, '金银绣': 0.6, '满绣': 0.2},
        'swatches': ['qianhe', 'tianshui', 'yuebai', 'yabai', 'yinhui'],
    },
    '华贵': {
        'material': {'绸': 7, '纱': 1, '蕾丝': 0.8, '布': 0.2, '皮': 0.05},
        'collar': {'广领': 6, '交领': 1.2, '立领': 0.4, '抹胸': 0.8, '露肩': 0.8},
        'sleeve': {'广袖': 7, '窄袖': 0.3, '半臂': 0.2, '无袖': 0.4},
        'body': {'合身': 4, '宽松': 1.5, '短款': 0.4},
        'hem': {'荷叶': 3, '平摆': 2, '开衩': 0.8},
        'bottomStyle': {'马面': 7, '襦裙': 1.5, '纱笼': 0.6, '宽裤': 0.2, '窄裤': 0.1},
        'length': {'曳地': 7, '及踝': 2, '及膝': 0.2, '短': 0.1},
        'pleats': {'百褶': 5, '细褶': 2, '无褶': 0.6},
        'pattern': {'牡丹': 5, '金线': 5, '云纹': 0.6, '蝶纹': 0.5, '桃花': 0.4, '纯色': 0.3, '竹纹': 0.2, '锐纹': 0.05, '火纹': 0.05},
        'embroidery': {'金银绣': 5, '满绣': 4, '素绣': 0.6, '无': 0.2},
        'swatches': ['nuanjin', 'qianying', 'feixia', 'yuebai', 'yinhui'],
    },
    '飒爽': {
        'material': {'皮': 6, '布': 2, '绸': 0.4, '纱': 0.3, '蕾丝': 0.1},
        'collar': {'立领': 6, '交领': 1, '广领': 0.3, '抹胸': 0.6, '露肩': 0.5},
        'sleeve': {'窄袖': 6, '无袖': 3, '半臂': 0.8, '广袖': 0.15},
        'body': {'短款': 5, '合身': 2, '宽松': 0.5},
        'hem': {'开衩': 5, '平摆': 2, '荷叶': 0.4},
        'bottomStyle': {'窄裤': 7, '宽裤': 3, '纱笼': 0.3, '襦裙': 0.3, '马面': 0.2},
        'length': {'及膝': 5, '短': 4, '及踝': 0.6, '曳地': 0.1},
        'pleats': {'无褶': 5, '细褶': 1, '百褶': 0.4},
        'pattern': {'锐纹': 5, '火纹': 5, '纯色': 1, '云纹': 0.2, '竹纹': 0.2, '金线': 0.3, '牡丹': 0.1, '桃花': 0.1, '蝶纹': 0.1},
        'embroidery': {'无': 4, '素绣': 2, '金银绣': 0.6, '满绣': 0.15},
        'swatches': ['daiqing', 'mohui', 'xuanhei', 'nuanjin', 'feixia'],
    },
    '妩媚': {
        'material': {'蕾丝': 6, '纱': 2.5, '绸': 1, '布': 0.3, '皮': 0.4},
        'collar': {'抹胸': 5, '露肩': 5, '广领': 0.8, '交领': 0.3, '立领': 0.2},
        'sleeve': {'无袖': 5, '广袖': 1.2, '半臂': 1.2, '窄袖': 0.4},
        'body': {'短款': 5, '合身': 2, '宽松': 0.5},
        'hem': {'开衩': 5, '荷叶': 4, '平摆': 0.4},
        'bottomStyle': {'纱笼': 5, '襦裙': 2, '马面': 0.8, '窄裤': 0.8, '宽裤': 0.3},
        'length': {'短': 5, '及膝': 4, '及踝': 0.6, '曳地': 0.4},
        'pleats': {'细褶': 3, '无褶': 2, '百褶': 1.5},
        'pattern': {'桃花': 5, '蝶纹': 5, '牡丹': 0.8, '纯色': 0.6, '金线': 0.5, '云纹': 0.3, '竹纹': 0.2, '锐纹': 0.1, '火纹': 0.1},
        'embroidery': {'素绣': 3, '金银绣': 2.5, '无': 2, '满绣': 1},
        'swatches': ['qianying', 'feixia', 'yuebai', 'yinhui', 'nuanjin'],
    },
    '素朴': {
        'material': {'布': 7, '纱': 1, '绸': 0.3, '皮': 0.4, '蕾丝': 0.1},
        'collar': {'交领': 5, '立领': 2, '广领': 0.4, '抹胸': 0.15, '露肩': 0.1},
        'sleeve': {'半臂': 5, '窄袖': 4, '广袖': 0.4, '无袖': 0.5},
        'body': {'宽松': 7, '合身': 1.2, '短款': 0.4},
        'hem': {'平摆': 7, '荷叶': 0.6, '开衩': 0.3},
        'bottomStyle': {'宽裤': 6, '襦裙': 2, '窄裤': 0.6, '马面': 0.4, '纱笼': 0.2},
        'length': {'及踝': 4, '及膝': 2, '曳地': 0.8, '短': 0.4},
        'pleats': {'无褶': 7, '细褶': 1, '百褶': 0.3},
        'pattern': {'纯色': 7, '竹纹': 1.2, '云纹': 0.8, '锐纹': 0.3, '火纹': 0.2, '桃花': 0.2, '蝶纹': 0.1, '牡丹': 0.1, '金线': 0.1},
        'embroidery': {'无': 6, '素绣': 2, '金银绣': 0.2, '满绣': 0.05},
        'swatches': ['yabai', 'yunghui', 'yuebai', 'qianhe', 'tianshui'],
    },
}

# 拟主维度抽样比例（tuner 会改）
THEME_MIX = {'清雅': 0.20, '华贵': 0.20, '飒爽': 0.20, '妩媚': 0.20, '素朴': 0.20}

KIND_MIX = {'top': 0.42, 'bottom': 0.38, 'dress': 0.20}

TOP_SLOTS = ('material', 'collar', 'sleeve', 'body', 'hem', 'pattern', 'embroidery')
BOTTOM_SLOTS = ('material', 'bottomStyle', 'length', 'pleats', 'pattern', 'embroidery')
DRESS_SLOTS = ('material', 'collar', 'sleeve', 'body', 'hem', 'bottomStyle', 'length', 'pleats', 'pattern', 'embroidery')
STRUCT_TOP = ('collar', 'sleeve', 'body', 'hem')
STRUCT_BOTTOM = ('bottomStyle', 'length', 'pleats')
STRUCT_DRESS = ('collar', 'sleeve', 'body', 'hem', 'bottomStyle', 'length', 'pleats')

# 连衣裙不用裤类
DRESS_BOTTOM = ('襦裙', '马面', '纱笼')

def counts():
    return {k: {'n': len(v), 'types': _type_counts(v)} for k, v in CATALOG.items()}

def _type_counts(vs):
    d = {}
    for x in vs:
        d[x['type']] = d.get(x['type'], 0) + 1
    return d

def variants(slot, typ=None):
    xs = CATALOG[slot]
    if typ is not None:
        xs = [x for x in xs if x['type'] == typ]
    return xs

def pick_type(slot, theme, rng, weights=None):
    tw = (weights or TYPE_WEIGHTS).get(slot, {})
    bias = THEME_BIAS[theme].get(slot, {})
    types = list({v['type'] for v in CATALOG[slot]})
    if slot == 'bottomStyle' and theme:  # dress restriction applied by caller
        pass
    ws = []
    for t in types:
        ws.append(max(0.0001, tw.get(t, 1) * bias.get(t, 1)))
    return rng.choices(types, weights=ws, k=1)[0]

def pick_variant(slot, typ, rng):
    xs = variants(slot, typ)
    return rng.choice(xs)

def pick_quality(parts, rng):
    score = 0
    if parts.get('material') == '绸': score += 2
    if parts.get('embroidery') in ('金银绣', '满绣'): score += 3
    if parts.get('embroidery') == '满绣': score += 1
    if parts.get('pattern') in ('牡丹', '金线'): score += 2
    if parts.get('length') == '曳地': score += 1
    if parts.get('bottomStyle') == '马面': score += 1
    if parts.get('material') in ('布',) and parts.get('embroidery') in ('无', None) and parts.get('pattern') == '纯色':
        score -= 2
    if score >= 6: return '珍稀'
    if score >= 3: return '精良' if rng.random() < 0.75 else '珍稀'
    if score >= 1: return '精良' if rng.random() < 0.55 else '普通'
    return '普通' if rng.random() < 0.8 else '精良'

def pick_swatch(theme, parts, rng):
    dark_ok = parts.get('material') == '皮' or theme in ('飒爽',)
    cands = list(THEME_BIAS[theme]['swatches'])
    if parts.get('material') == '皮' or theme == '飒爽' and rng.random() < 0.45:
        cands = ['daiqing', 'mohui', 'xuanhei'] + cands
    if theme == '华贵':
        cands = ['nuanjin', 'qianying'] + cands
    # unique preserve order
    seen, seq = set(), []
    for s in cands:
        if s not in seen and s in SWATCHES:
            seen.add(s); seq.append(s)
    return rng.choice(seq)

def extra_colorways(default_id, theme, rng, n=2):
    pool = [s for s in SWATCHES if s != default_id]
    # keep one contrast
    rng.shuffle(pool)
    out = []
    for s in pool:
        if len(out) >= n: break
        out.append(s)
    return out

def sample_parts(kind, theme, rng, weights=None):
    slots = {'top': TOP_SLOTS, 'bottom': BOTTOM_SLOTS, 'dress': DRESS_SLOTS}[kind]
    parts, chosen = {}, {}
    for slot in slots:
        typ = pick_type(slot, theme, rng, weights)
        if kind == 'dress' and slot == 'bottomStyle':
            # reroll until allowed
            for _ in range(12):
                typ = pick_type(slot, theme, rng, weights)
                if typ in DRESS_BOTTOM:
                    break
            else:
                typ = rng.choice(DRESS_BOTTOM)
        var = pick_variant(slot, typ, rng)
        parts[slot] = typ
        chosen[slot] = var
    return parts, chosen

def struct_key(kind, chosen):
    slots = {'top': STRUCT_TOP, 'bottom': STRUCT_BOTTOM, 'dress': STRUCT_DRESS}[kind]
    return tuple(chosen[s]['id'] for s in slots)

def hamming(a, b):
    return sum(x != y for x, y in zip(a, b))

def kind_of_bottom(style):
    return {'襦裙': 'skirt', '马面': 'skirt', '宽裤': 'trousers', '窄裤': 'trousers', '纱笼': 'sarong'}[style]

def item_name(kind, parts, swatch):
    colorn = SWATCHES[swatch]['name']
    pat = '' if parts.get('pattern') in ('纯色', None) else parts.get('pattern', '')
    if kind == 'top':
        return f"{colorn}{pat}{parts['collar']}{parts['sleeve']}{parts['body']}衣"
    if kind == 'bottom':
        return f"{colorn}{pat}{parts['length']}{parts.get('pleats','')}{parts['bottomStyle']}"
    # dress: avoid 裤
    return f"{colorn}{pat}{parts['collar']}{parts['length']}{parts['bottomStyle']}"

def compatible(kind, tags, aesthetic):
    if kind == 'top':
        kinds = ['trousers', 'skirt', 'sarong', 'outer', 'shoes', 'acc', 'under']
    elif kind == 'dress':
        kinds = ['outer', 'shoes', 'acc', 'under']
    else:
        kinds = ['top', 'outer', 'shoes', 'acc', 'under']
    return {'kinds': kinds, 'tags': list(tags), 'aesthetic': list(aesthetic), 'items': [], 'incompatible': []}

def build_item(idx, kind, theme, rng, weights=None, rules=None, prefix='gen'):
    parts, chosen = sample_parts(kind, theme, rng, weights)
    quality = pick_quality(parts, rng)
    sw = pick_swatch(theme, parts, rng)
    hexcol = SWATCHES[sw]['hex']
    fin = finalize(parts, quality=quality, swatch=sw, hexcol=hexcol, kind=kind, rules=rules)
    dims = fin['dims']
    aesthetic = sorted(dims, key=lambda d: (-dims[d], d))[:2]
    tags = fin['tags']
    extras = extra_colorways(sw, theme, rng, 2)
    colorways = [{
        'name': SWATCHES[sw]['name'], 'swatch': sw, 'hex': hexcol, 'default': True
    }]
    for e in extras:
        colorways.append({'name': SWATCHES[e]['name'], 'swatch': e, 'hex': SWATCHES[e]['hex']})
    iid = f'{prefix}_{kind}_{idx:04d}'
    group = 'top' if kind == 'top' else ('dress' if kind == 'dress' else 'bottom')
    occupies = ['top'] if kind == 'top' else (['top', 'bottom'] if kind == 'dress' else ['bottom'])
    item_kind = kind if kind != 'bottom' else kind_of_bottom(parts['bottomStyle'])
    z = 40 if kind == 'top' else (28 if kind == 'dress' else (30 if item_kind in ('skirt', 'sarong') else 25))
    rec = {
        'name': item_name(kind, parts, sw),
        'sex': 'female',
        'group': group,
        'occupies': occupies,
        'layers': [{'id': iid, 'z': z}],
        'dims': dims,
        'tags': tags,
        'qi': fin['qi'],
        'dye': {'layers': [iid]},
        'kind': item_kind,
        'aesthetic': aesthetic,
        'palette': {'family': SWATCHES[sw]['name'], 'hex': [c['hex'] for c in colorways]},
        'colorways': colorways,
        'compatibleWith': compatible(kind, tags, aesthetic),
        'fit': {
            'waistY': 410 if kind != 'top' else None,
            'length': parts.get('length') or ('短' if parts.get('body') == '短款' else '中'),
        },
        'quality': quality,
        'parts': {slot: {'id': chosen[slot]['id'], 'type': chosen[slot]['type'], 'name': chosen[slot]['name']} for slot in chosen},
        'source': 'gen',
        'themeIntent': theme,
        'set': None,
    }
    return rec, struct_key(kind, chosen), fin

def sample_batch(n, rng, weights=None, rules=None, prefix='gen', unique_struct=True, min_hamming=2):
    rules = rules or load_rules()
    weights = weights or TYPE_WEIGHTS
    themes = list(THEME_MIX)
    tw = [THEME_MIX[t] for t in themes]
    kinds = list(KIND_MIX)
    kw = [KIND_MIX[k] for k in kinds]
    used = {'top': [], 'bottom': [], 'dress': []}
    items = []
    attempts = 0
    idx = 1
    while len(items) < n and attempts < n * 40:
        attempts += 1
        kind = rng.choices(kinds, weights=kw, k=1)[0]
        theme = rng.choices(themes, weights=tw, k=1)[0]
        rec, key, fin = build_item(idx, kind, theme, rng, weights, rules, prefix)
        if unique_struct:
            if any(hamming(key, k) == 0 for k in used[kind]):
                continue
            if min_hamming and used[kind] and min(hamming(key, k) for k in used[kind]) < min_hamming:
                continue
        used[kind].append(key)
        rec['_struct'] = key
        items.append(rec)
        idx += 1
    return items

def primary_rates(items, rules=None):
    rules = rules or load_rules()
    n = max(1, len(items))
    c = {d: 0 for d in rules['dims']}
    for it in items:
        dims = it['dims']
        p = max(rules['dims'], key=lambda d: (dims[d], -rules['dims'].index(d)))
        c[p] += 1
        it['primary'] = p
    return {d: c[d] / n for d in rules['dims']}, c

def tune_weights(target=0.15, n=1000, seed=20261203, max_rounds=18):
    """只改 TYPE_WEIGHTS 与 THEME_MIX，不改规则数值。返回 (weights, mix, history)."""
    rules = load_rules()
    weights = deepcopy(TYPE_WEIGHTS)
    mix = dict(THEME_MIX)
    history = []
    # 部件加分表，用于把不足维度的类型权重拉高
    tables = {
        'material': rules['material'], 'collar': rules['collar'], 'sleeve': rules['sleeve'],
        'body': rules['body'], 'hem': rules['hem'], 'bottomStyle': rules['bottomStyle'],
        'length': rules['length'], 'pleats': rules['pleats'], 'pattern': rules['pattern'],
        'embroidery': rules['embroidery'],
    }
    for rd in range(max_rounds):
        rng = random.Random(seed + rd * 17)
        items = sample_batch(n, rng, weights, rules, prefix='sim', unique_struct=False, min_hamming=0)
        rates, cnt = primary_rates(items, rules)
        history.append({'round': rd, 'rates': rates, 'counts': cnt, 'mix': dict(mix)})
        if all(v >= target for v in rates.values()):
            return weights, mix, history, items
        # 调整主题混合与类型权重
        for d, r in rates.items():
            gap = target + 0.02 - r
            if gap > 0:
                mix[d] = min(0.36, mix[d] * (1 + 1.4 * gap / target))
                # 提升对该维有正加分的类型
                for slot, tab in tables.items():
                    for typ, add in tab.items():
                        if add.get(d, 0) > 0:
                            weights[slot][typ] = weights[slot].get(typ, 1) * (1 + 0.15 * add[d] * gap / target)
                        elif add.get(d, 0) < 0:
                            weights[slot][typ] = weights[slot].get(typ, 1) * (1 + 0.05 * add[d] * gap / target)
            elif r > 0.28:
                mix[d] = max(0.12, mix[d] * 0.92)
        # 归一主题
        s = sum(mix.values())
        for d in mix:
            mix[d] /= s
        # 把全局 THEME_MIX 同步（sample_batch 读模块级）
        THEME_MIX.update(mix)
    rng = random.Random(seed + 99)
    items = sample_batch(n, rng, weights, rules, prefix='sim', unique_struct=False, min_hamming=0)
    rates, cnt = primary_rates(items, rules)
    history.append({'round': 'final', 'rates': rates, 'counts': cnt, 'mix': dict(mix)})
    return weights, mix, history, items

def apply_tuned(weights, mix):
    TYPE_WEIGHTS.clear(); TYPE_WEIGHTS.update(weights)
    THEME_MIX.clear(); THEME_MIX.update(mix)

def catalog_public():
    """可序列化的库存（含当前权重）。"""
    return {
        'version': 1,
        'status': '小胡桃权威规则下的部件库存',
        'counts': counts(),
        'typeWeights': deepcopy(TYPE_WEIGHTS),
        'themeMix': dict(THEME_MIX),
        'categories': {k: v for k, v in CATALOG.items()},
        'lengthY': {'短': 570, '及膝': 740, '及踝': 1020, '曳地': 1080},
        'waistY': 410,
    }

if __name__ == '__main__':
    w, m, h, items = tune_weights()
    apply_tuned(w, m)
    rates, _ = primary_rates(items)
    print('mix', m)
    print('rates', {k: round(v, 3) for k, v in rates.items()})
    print('rounds', len(h))
