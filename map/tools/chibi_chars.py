"""读取 data/chibi_characters.json（7 位角色参数卡）。颜色数组转成 tuple 供绘制库使用。"""
import json, os
_P = os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'chibi_characters.json')
def _tup(o):
    if isinstance(o, list) and len(o) == 3 and all(isinstance(v, (int, float)) for v in o): return tuple(o)
    if isinstance(o, list): return [_tup(v) for v in o]
    if isinstance(o, dict): return {k: _tup(v) for k, v in o.items()}
    return o
CHARS = _tup(json.load(open(_P, encoding='utf8'))['characters'])
