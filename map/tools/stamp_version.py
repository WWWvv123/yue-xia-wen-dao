#!/usr/bin/env python3
"""给 map 页面的脚本 / 样式 / 资源 URL 打上缓存版本号 ?v=<内容哈希>（避免手机浏览器新旧文件混用）。

用法：python3 tools/stamp_version.py          # 重新计算并写入
      python3 tools/stamp_version.py --check  # 只检查是否最新（不是最新则退出码 1）
版本号 = map/src、map/assets、map/data、map/vendor、map/mobile.css、根目录 data/ 的内容哈希（不含 index.html 本身与 screens/）。
写入位置：map/index.html（window.__V、script/link 的 ?v=）、map/src/*.js 的 import 说明符、根 index.html 里进入 /map/ 的链接。
JS 里的 fetch / 资源加载统一经 src/ver.js 的 V() 追加 ?v=。
"""
import hashlib, os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MAP = os.path.join(ROOT, 'map')
IMP = re.compile(r"""(from\s+['"]|import\(\s*['"])(\./[A-Za-z0-9_\-]+\.js)(\?v=[0-9a-f]+)?(['"])""")
def strip_js(b): return IMP.sub(lambda m: m.group(1) + m.group(2) + m.group(4), b.decode('utf-8')).encode('utf-8')
def version():
    h = hashlib.sha1(); files = []
    for base in ('map/src', 'map/assets', 'map/data', 'map/vendor', 'data'):
        for d, _, fs in os.walk(os.path.join(ROOT, base)):
            files += [os.path.join(d, f) for f in fs]
    files.append(os.path.join(MAP, 'mobile.css'))
    for f in sorted(files):
        rel = os.path.relpath(f, ROOT).replace(os.sep, '/'); b = open(f, 'rb').read()
        if f.endswith('.js') and rel.startswith('map/src/'): b = strip_js(b)
        h.update(rel.encode()); h.update(b'\0'); h.update(b)
    return h.hexdigest()[:10]
def sub_file(path, fn):
    s = open(path, encoding='utf-8').read(); t = fn(s)
    if t != s: open(path, 'w', encoding='utf-8').write(t)
    return t != s
def stamp(v):
    changed = []
    def js(s): return IMP.sub(lambda m: f"{m.group(1)}{m.group(2)}?v={v}{m.group(4)}", s)
    for f in sorted(os.listdir(os.path.join(MAP, 'src'))):
        if f.endswith('.js') and sub_file(os.path.join(MAP, 'src', f), js): changed.append('map/src/' + f)
    def html(s):
        s = re.sub(r'<script>window\.__V="[0-9a-f]*"</script>\n?', '', s)
        s = s.replace('<link rel="stylesheet" href="mobile.css', '<script>window.__V="%s"</script>\n<link rel="stylesheet" href="mobile.css' % v, 1) if 'window.__V' not in s else s
        s = re.sub(r'(href="mobile\.css)(\?v=[0-9a-f]+)?"', r'\1?v=%s"' % v, s)
        s = re.sub(r'(src="vendor/phaser\.min\.js)(\?v=[0-9a-f]+)?"', r'\1?v=%s"' % v, s)
        s = re.sub(r'(src="src/main\.js)(\?v=[0-9a-f]+)?"', r'\1?v=%s"' % v, s)
        return s
    if sub_file(os.path.join(MAP, 'index.html'), html): changed.append('map/index.html')
    if sub_file(os.path.join(ROOT, 'index.html'), lambda s: re.sub(r'href="\./map/(\?v=[0-9a-f]+)?"', 'href="./map/?v=%s"' % v, s)): changed.append('index.html')
    return changed
if __name__ == '__main__':
    v = version()
    if '--check' in sys.argv:
        s = open(os.path.join(MAP, 'index.html'), encoding='utf-8').read()
        ok = f'window.__V="{v}"' in s and f'src/main.js?v={v}' in s
        print(('最新 ' if ok else '已过期，请运行 python3 tools/stamp_version.py：') + v); sys.exit(0 if ok else 1)
    ch = stamp(v); print('v=' + v, '更新了：', ch or '（无变化）')
