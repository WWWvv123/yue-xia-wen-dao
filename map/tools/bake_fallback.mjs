// 烘焙预烘焙的默认林晚（小人图集 + 半身像）到 map/assets/chibi/fallback/。用法：node tools/bake_fallback.mjs [URL]
// 在无头浏览器里用真实合成路径（Appearance）画出默认发型/发色，再存成 PNG。
import { chromium } from 'playwright-core';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const URL = process.argv[2] || 'http://127.0.0.1:8131/map/index.html';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/chibi/fallback/');
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p)), args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.goto(URL);
await p.waitForFunction(() => window.__yx && window.__yx.A && window.__yx.A.ok, null, { timeout: 40000 });
const r = await p.evaluate(() => { const A = __yx.A; return { sheet: A.chibiSheet('low_ponytail', 'moheilan', '').toDataURL('image/png'), bust: A.bustCanvas('low_ponytail', 'moheilan', '').toDataURL('image/png') }; });
for (const [k, f] of [['sheet', 'linwan_sheet.png'], ['bust', 'linwan_bust.png']]) fs.writeFileSync(OUT + f, Buffer.from(r[k].split(',')[1], 'base64'));
console.log('baked', fs.readdirSync(OUT)); await b.close();
