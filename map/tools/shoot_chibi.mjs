// 截图：地图+对话（1280×800 / 390×844，仅视口缩放）、发型面板、发型对照原图。用法：node tools/shoot_chibi.mjs [URL] [输出目录]
import { chromium } from 'playwright-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:8140/map/index.html';
const OUT = process.argv[3] || '/workspace/mobile-shots/work';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [tag, vp] of [['1280x800', { width: 1280, height: 800 }], ['390x844', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: tag === '390x844' ? 3 : 1 }); const page = await ctx.newPage();
  await page.goto(URL); await page.waitForFunction(() => window.__yx && window.__scene && window.__scene.player.tex); await page.waitForTimeout(700);
  const Y = (f, ...a) => page.evaluate(f, ...a);
  // 地图：聚拢几位 NPC 到林晚身边，方便看清小人
  await Y(() => { __yx.setTime(1, 'morning'); __yx.snapNpcs(); __yx.teleport(30, 14); });
  await Y(() => { const s = __scene; const vis = s.npcs.filter((n) => n.visible); vis.slice(0, 5).forEach((n, i) => { n.x = (26 + i * 2) * 32 + 16; n.y = 16 * 32 + 24; n.path = []; n.dir = 'down'; }); });
  await page.waitForTimeout(900); await page.screenshot({ path: `${OUT}/map_${tag}.png` });
  // 对话
  await Y(() => { const n = __scene.npcs.find((n) => n.visible); __yx.teleport(Math.floor(n.x / 32), Math.floor(n.y / 32) + 1); window.__nid = n.def.id; }); await page.waitForTimeout(300);
  await Y(() => __yx.talkTo(window.__nid)); await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/dialogue_${tag}.png` });
  await Y(() => { for (let i = 0; i < 30; i++) __yx.advance(); }); await page.waitForTimeout(200);
  // 剧情 1-1：林晚发言（左亮）/赵砚发言（右亮）
  await Y(() => { __yx.setTime(1, 'night'); __yx.teleport(30, 8); }); await page.waitForTimeout(900);
  for (let i = 0; i < 12; i++) { const nm = await Y(() => document.getElementById('dlg-name').textContent); if (nm === '赵砚') break; await Y(() => __yx.advance()); await page.waitForTimeout(80); }
  await page.waitForTimeout(250); await page.screenshot({ path: `${OUT}/dialogue_story_${tag}.png` });
  for (let i = 0; i < 80 && (await Y(() => document.getElementById('dialog').style.display === 'block' && document.getElementById('dlg-choices').style.display !== 'flex')); i++) { await Y(() => __yx.advance()); await page.waitForTimeout(40); }
  // 发型面板
  await page.reload(); await page.waitForFunction(() => window.__yx && window.__scene && window.__scene.player.tex); await page.waitForTimeout(500);
  await Y(() => { __yx.setHair('low_ponytail', 'moheilan', 'silver'); __yx.openHair(); }); await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/hairpicker_${tag}.png` });
  if (tag === '390x844') { await Y(() => { const h = document.getElementById('hairpicker'); h.scrollTop = h.scrollHeight; }); await page.waitForTimeout(200); await page.screenshot({ path: `${OUT}/hairpicker_${tag}_scrolled.png` }); }
  if (tag === '1280x800') {
    // 发型对照原图：8 发型 × 6 列（5 发色 + 墨黑蓝调配银发梢），真实染色路径（Appearance.chibiSheet/bustCanvas）
    const colors = ['moheilan', 'lizong', 'yinbai', 'yingfen', 'wulan', 'moheilan+silver'];
    const data = await Y((colors) => {
      const A = __yx.A, out = {};
      const frame = (st, c, tips, row) => { const w = 64, h = 80, cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(A.chibiSheet(st, c, tips), 0, row * h, w, h, 0, 0, w, h); return cv.toDataURL(); };
      for (const s of A.styles) for (const cc of colors) {
        const [c, tips] = cc.split('+'), t = tips || '';
        out[s.id + '|' + cc] = { chibi: frame(s.id, c, t, 0), back: frame(s.id, c, t, 3), side: frame(s.id, c, t, 1), bust: A.bustCanvas(s.id, c, t).toDataURL() };
      }
      return { out, styles: A.styles.map((s) => [s.id, s.name]), colors: colors.map((cc) => [cc, A.color(cc.split('+')[0]).name + (cc.includes('+') ? '＋银发梢' : '')]) };
    }, colors);
    fs.writeFileSync(`${OUT}/hair_grid.json`, JSON.stringify(data));
  }
  await ctx.close();
}
await browser.close(); console.log('ok');
