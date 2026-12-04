// Q版小人 / 对话半身像 / 发型换装 测试。用法：node tools/test_chibi.mjs [地图URL，默认 http://127.0.0.1:8140/map/index.html]
import { chromium } from 'playwright-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:8140/map/index.html';
const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fail++; };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage(); const errs = [];
page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const ready = async () => { await page.waitForFunction(() => window.__yx && window.__scene && window.__scene.npcs && window.__scene.player.tex, null, { timeout: 40000 }); await page.waitForTimeout(500); };
const Y = (f, ...a) => page.evaluate(f, ...a);
await page.goto(URL); await ready();

// ---- 行走图规格
const info = await Y(() => {
  const s = __scene, pl = s.player, t = s.textures.get(pl.tex), src = t.getSourceImage();
  const npc = s.npcs[0], nt = s.textures.get(npc.def.sprite), ns = nt.getSourceImage();
  return { w: src.width, h: src.height, frames: t.getFrameNames().length, nw: ns.width, nh: ns.height, nframes: nt.getFrameNames().length, scale: pl.sprite.scaleX, npcs: s.npcs.map((n) => [n.def.id, s.textures.get(n.def.sprite).getSourceImage().width]), fw: t.get(0).width, fh: t.get(0).height };
});
ok(info.fw === 64 && info.fh === 80, `林晚帧 ${info.fw}×${info.fh}（>32×40）`);
ok(info.w === 192 && info.h === 320 && info.frames >= 12, `林晚图集 ${info.w}×${info.h}，4 向 × 3 帧`);
ok(info.npcs.length === 6 && info.npcs.every((n) => n[1] === 192), `6 位外门 NPC 都是 192×320 图集（${info.npcs.map((n) => n[0]).join(',')}）`);

// ---- 发型：6 种 × 颜色，换发型同步小人
const styles = await Y(() => [...document.querySelectorAll('#hairpicker')].length);
await page.keyboard.press('h'); await page.waitForTimeout(300);
ok(await Y(() => document.getElementById('hairpicker').style.display === 'block'), 'H 键打开发型面板');
ok((await Y(() => document.querySelectorAll('#hp-styles .hp-style').length)) === 8, '发型 8 种（长直/高马尾/双髻/盘发/披发/短发 + 低马尾/半披发）');
const ncol = await Y(() => document.querySelectorAll('#hp-colors .hp-sw').length);
ok(ncol === 23, `发色 ${ncol} 种（自然 11 + 统一色板 12）`);
ok((await Y(() => __yx.appearance())).hairStyle === 'low_ponytail' && (await Y(() => __yx.appearance())).hairColor === 'moheilan', '默认外观 = 设定卡林晚：低马尾 + 墨黑蓝调 #1E2230');
const names = await Y(() => [...document.querySelectorAll('#hp-styles .hp-style')].map((b) => b.getAttribute('aria-label')));
ok(['长直', '高马尾', '双髻', '盘发', '披发', '短发', '低马尾', '半披发'].every((n) => names.includes(n)), '发型名：' + names.join('、'));
ok(await Y(() => document.querySelector('#hp-styles .hp-style').getBoundingClientRect().height >= 44 && document.querySelector('#hp-colors .hp-sw').getBoundingClientRect().height >= 30), '按钮可点');
const hashOf = () => Y(() => { const s = __scene, t = s.textures.get(s.player.tex); const im = t.getSourceImage(); const c = document.createElement('canvas'); c.width = 64; c.height = 80; c.getContext('2d').drawImage(im, 0, 0, 64, 80, 0, 0, 64, 80); const d = c.getContext('2d').getImageData(0, 0, 64, 80).data; let h = 0; for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0; return [s.player.tex, h]; });
const h0 = await hashOf();
const seen = new Set([h0[1]]);
for (const st of ['high_ponytail', 'twin_buns', 'updo', 'loose_wavy', 'short_bob', 'half_loose', 'long_straight']) {
  await page.click(`#hp-styles .hp-style[data-style="${st}"]`); await page.waitForTimeout(150);
  const h = await hashOf(); seen.add(h[1]);
  ok((await Y(() => __yx.appearance().hairStyle)) === st, `选发型 ${st}：外观状态更新`);
}
ok(seen.size === 8, `8 种发型的小人画面互不相同（${seen.size}/8 种不同）`);
const before = await hashOf();
await page.click('#hp-colors .hp-sw[data-color="lizong"]'); await page.waitForTimeout(150);
const after = await hashOf();
ok(before[1] !== after[1] && before[0] !== after[0], '换发色：小人纹理重建并变化');
ok((await Y(() => __yx.appearance())).hairColor === 'lizong', '发色与发型分开保存');
// 染色：发片区域主色接近所选色（栗棕 #7B4B2E）
const px = await Y(() => { const s = __scene; const im = s.textures.get(s.player.tex).getSourceImage(); const c = document.createElement('canvas'); c.width = 192; c.height = 320; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, 64, 80).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 250 && d[i] > 90 && d[i] < 170 && d[i] > d[i + 2] + 25 && d[i + 1] > d[i + 2] + 5 && d[i] < 160) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } } return n ? [r / n, g / n, b / n, n] : null; });
ok(px && px[3] > 80 && px[0] > px[2], `染色生效（栗棕区域像素 ${px ? px.slice(0, 3).map(Math.round) : '无'}，${px ? px[3] : 0}px）`);
// 银发梢：发色附加选项（不是发型）：下端换成 #C9D3E6，发型不变
const th0 = await hashOf();
ok((await Y(() => document.querySelectorAll('#hp-tips .hp-tip').length)) === 2, '发梢选项：无 / 银发梢');
await page.click('#hp-tips .hp-tip[data-tips="silver"]'); await page.waitForTimeout(200);
const th1 = await hashOf();
ok(th0[1] !== th1[1] && (await Y(() => __yx.appearance())).hairStyle === 'long_straight', '选银发梢：小人变化、发型不变');
const tipPx = await Y(() => { const s = __scene; const im = s.textures.get(s.player.tex).getSourceImage(); const c = document.createElement('canvas'); c.width = 192; c.height = 320; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 3 * 80, 64, 80).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250 && d[i] > 150 && d[i + 2] > 170 && d[i + 2] > d[i] + 5 && d[i] < 215) n++; return n; });
ok(tipPx > 30, `银发梢染色生效（背面帧偏蓝银像素 ${tipPx}）`);
const ls = await Y(() => localStorage.getItem('yxwd.appearance'));
ok(ls && JSON.parse(ls).hairStyle === 'long_straight' && JSON.parse(ls).hairColor === 'lizong' && JSON.parse(ls).hairTips === 'silver', 'localStorage yxwd.appearance = ' + ls);
await page.click('#hp-styles .hp-style[data-style="twin_buns"]');
await page.keyboard.press('h'); await page.waitForTimeout(200);
ok(await Y(() => document.getElementById('hairpicker').style.display !== 'block'), 'H 键关闭面板');
// 刷新后保留
await page.reload(); await ready();
const ap = await Y(() => __yx.appearance());
ok(ap.hairStyle === 'twin_buns' && ap.hairColor === 'lizong' && ap.hairTips === 'silver', '刷新后保留所选发型/发色：' + JSON.stringify(ap));
// 菜单按钮可达
await page.click('#b-hair'); await page.waitForTimeout(200);
ok(await Y(() => document.getElementById('hairpicker').style.display === 'block'), '顶栏「发型」按钮可打开面板');
ok(await Y(() => __yx.isBlocking()), '发型面板打开时地图输入被阻塞');
await page.click('#hp-close');

// ---- 对话半身像：说话人显示自己的脸；换发型同步
await Y(() => { __yx.setTime(1, 'morning'); __yx.snapNpcs(); const n = __yx.npcInfo().find((v) => v.visible); __yx.teleport(n.tile[0], n.tile[1] + 1); window.__nid = n.id; });
await page.waitForTimeout(400);
await Y(() => __yx.talkTo(window.__nid)); await page.waitForTimeout(500);
const d1 = await Y(() => ({ open: document.getElementById('dialog').style.display, pr: document.getElementById('npc-portrait').style.backgroundImage, lin: !!document.querySelector('#dlg-pl canvas'), lw: document.querySelector('#dlg-pl canvas')?.width }));
ok(d1.open === 'block' && /bust_/.test(d1.pr) && d1.lin && d1.lw === 256, `对话：NPC 半身像 ${d1.pr.replace(/url\("?|"?\)/g, '')} + 林晚半身像 canvas ${d1.lw}`);
const lhash = () => Y(() => { const c = document.querySelector('#dlg-pl canvas'); const d = c.getContext('2d').getImageData(0, 0, 256, 256).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0; return h; });
const a1 = await lhash(); await Y(() => __yx.setHair('short_bob', 'yinbai')); await page.waitForTimeout(200); const a2 = await lhash();
ok(a1 !== a2, '对话开着时换发型：林晚半身像同步变化');
await page.screenshot({ path: '/tmp/_chibi_dialog.png' });
// 表情差分：设定卡表情键 → 半身像
const e1 = await lhash(); await Y(() => __yx.setExpr('lin_wan', 'surprised')); await page.waitForTimeout(100); const e2 = await lhash();
ok(e1 !== e2, '林晚表情 surprised：半身像换了表情');
await Y(() => __yx.setExpr('lin_wan', 'neutral')); await page.waitForTimeout(100); ok((await lhash()) === e1, '林晚 neutral 回到默认表情');
const sprNpc = await Y(() => __scene.npcs.find((n) => n.def.id === window.__nid).def.sprite);
await Y((sp) => { const c = __yx.chibiChars.characters[sp]; const k = Object.keys(c.expressions).find((k) => c.expressions[k] !== c.face.mood); __yx.setExpr(sp, k); }, sprNpc);
ok(/bust_[a-z]+_[a-z]+\.png/.test(await Y(() => document.getElementById('npc-portrait').style.backgroundImage)), `NPC(${sprNpc}) 表情差分用 bust_{id}_{mood}.png`);
const missing = await Y(async () => { const miss = []; const C = __yx.chibiChars.characters; for (const [id, c] of Object.entries(C)) { for (const m of new Set(Object.values(c.expressions))) { if (m === c.face.mood) continue; const f = id === 'linwan' ? `assets/portraits/linwan_body_${m}.png` : `assets/portraits/bust_${id}_${m}.png`; if (!(await fetch(f)).ok) miss.push(f); } } return miss; });
ok(missing.length === 0, '设定卡全部表情键都有对应半身像差分文件' + (missing.length ? ' 缺：' + missing : ''));
for (let i = 0; i < 30 && (await Y(() => document.getElementById('dialog').style.display === 'block')); i++) { await Y(() => __yx.advance()); await page.waitForTimeout(60); }
// 不同 NPC 的半身像各不相同
const busts = await Y(() => __scene.npcs.map((n) => n.def.sprite));
const urls = new Set(); for (const b of busts) { const ok2 = await Y(async (b) => (await fetch(`assets/portraits/bust_${b}.png`)).ok, b); urls.add(b); if (!ok2) ok(false, '缺半身像 ' + b); }
ok(urls.size === 6, '6 位 NPC 各有半身像文件');
// 剧情节点 1-1 的说话人：赵砚 / 林晚 各显示自己的脸
await Y(() => { __yx.setHair('long_straight', 'wuhei', ''); __yx.setTime(1, 'night'); __yx.teleport(30, 8); }); await page.waitForTimeout(900);
const sp = new Set();
for (let i = 0; i < 40 && (await Y(() => document.getElementById('dialog').style.display === 'block')); i++) {
  sp.add(await Y(() => document.getElementById('dlg-name').textContent + '|' + document.getElementById('npc-portrait').style.backgroundImage.replace(/.*bust_|\.png.*/g, '') + '|' + document.getElementById('dlg-pl').className + '|' + document.getElementById('dlg-pr').className));
  await Y(() => __yx.advance()); await page.waitForTimeout(50);
}
const spk = [...sp]; ok(spk.length >= 2 && spk.some((s) => /林晚/.test(s)) && spk.some((s) => /赵砚/.test(s)), '1-1 对白里林晚/赵砚轮流作说话人：' + spk.slice(0, 4).join(' ; '));
ok(spk.some((s) => /^林晚\|[^|]*\|pl\|pr dim$/.test(s)) && spk.some((s) => /^赵砚\|zhao\|pl dim\|pr$/.test(s)), '说话人亮、非说话人变暗（林晚说话：左亮右暗；赵砚说话：左暗右亮）');
ok(errs.length === 0, '控制台 0 错误' + (errs.length ? JSON.stringify(errs) : ''));
await browser.close();
console.log(fail ? `\n${fail} 项失败` : '\n全部通过'); process.exit(fail ? 1 : 0);
