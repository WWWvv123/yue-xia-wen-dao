// 手机端适配测试（Playwright 移动模拟）。用法：node tools/test_mobile.mjs [根URL，如 http://127.0.0.1:8140/] [截图目录]
// 覆盖：竖屏 390×844 / 横屏 844×390 / 桌面 1280×800；0 控制台报错、不可滚动、摇杆/点地移动、交互键、菜单键、触屏控件仅触屏显示。
import { chromium } from 'playwright-core';
import fs from 'fs';
const ROOT = (process.argv[2] || 'http://127.0.0.1:8140/').replace(/\/?$/, '/');
const SHOTS = process.argv[3] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fail = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fail++; };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

async function open(viewport, mobile, url) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 3 : 1, userAgent: mobile ? UA : undefined });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(url);
  return { ctx, page, errs };
}
const ready = (page) => page.waitForFunction(() => window.__yx && window.__scene && window.__scene.npcs && window.__scene.player, null, { timeout: 40000 });
const shot = (page, n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png` });
async function touchDrag(page, cdp, x0, y0, dx, dy, holdMs) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / 5, y: y0 + dy * i / 5, id: 1 }] });
  await page.waitForTimeout(holdMs);
  const j = await page.evaluate(() => ({ ...window.__joyState?.() }));
  return j;
}
const touchEnd = (cdp) => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const noScroll = (page) => page.evaluate(() => [document.scrollingElement.scrollTop, document.scrollingElement.scrollLeft, document.scrollingElement.scrollHeight <= innerHeight + 1, document.scrollingElement.scrollWidth <= innerWidth + 1]);

for (const [name, vp] of [['竖屏 390×844', { width: 390, height: 844 }], ['横屏 844×390', { width: 844, height: 390 }]]) {
  const tag = vp.width < vp.height ? 'portrait' : 'landscape';
  console.log(`\n=== 地图 ${name} ===`);
  const { ctx, page, errs } = await open(vp, true, ROOT + 'map/index.html');
  await ready(page); await page.waitForTimeout(800);
  const cdp = await ctx.newCDPSession(page);
  ok(await page.evaluate(() => document.body.classList.contains('touch')), '触屏界面已启用（body.touch）');
  ok(await page.evaluate(() => ['joy', 't-act', 't-menu'].every((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width > 0 && getComputedStyle(document.getElementById(id)).display !== 'none'; })), '摇杆 / 交互键 / 菜单键可见');
  ok(await page.evaluate(() => ['t-act', 't-menu', 't-wardrobe', 't-follow'].every((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })), '触屏按钮 ≥44px');
  ok(await page.evaluate(() => document.getElementById('hudmenu') && true), 'HUD 菜单存在');
  const sz = await page.evaluate(() => { const c = document.querySelector('#game canvas'); const r = c.getBoundingClientRect(); return { cw: c.width, ch: c.height, w: r.width, h: r.height, iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio }; });
  ok(Math.abs(sz.w - sz.iw) < 1.5 && Math.abs(sz.h - sz.ih) < 1.5, `画布 CSS 尺寸贴合视口 (${sz.w}×${sz.h} vs ${sz.iw}×${sz.ih})`);
  ok(sz.cw >= sz.iw * 1.9, `画布按 DPR 放大绘制 (${sz.cw}px 内部宽, dpr=${sz.dpr})`);
  // 防滚动：用手势强行上拉/下拉
  await cdp.send('Input.synthesizeScrollGesture', { x: vp.width / 2, y: vp.height / 2, yDistance: -300, gestureSourceType: 'touch' }).catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 500)); await page.waitForTimeout(150);
  const ns = await noScroll(page); ok(ns[0] === 0 && ns[1] === 0 && ns[2] && ns[3], `页面不可滚动 ${JSON.stringify(ns)}`);
  const vm = await page.evaluate(() => document.querySelector('meta[name=viewport]').content);
  ok(/user-scalable=no/.test(vm) && /maximum-scale=1/.test(vm) && /viewport-fit=cover/.test(vm), 'viewport meta：' + vm);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#game canvas')).touchAction === 'none' && getComputedStyle(document.documentElement).overscrollBehaviorY === 'none'), 'touch-action:none / overscroll-behavior:none');
  await shot(page, `map_${tag}_start`);

  // 摇杆：往右拖 → 玩家向右走
  await page.evaluate(() => { __yx.setTime(1, 'morning'); __yx.teleport(26, 26); });
  await page.evaluate(() => (window.__t0 = __yx.playerTile()));
  const jb = await page.evaluate(() => { const r = document.getElementById('joy').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await touchDrag(page, cdp, jb[0], jb[1], 60, 0, 900);
  const mid = await page.evaluate(() => ({ t: __yx.playerTile(), px: __yx.npcPx().find((p) => p[0] === 'player') }));
  ok(await page.evaluate(() => document.getElementById('joy').classList.contains('on')), '按住摇杆：摇杆高亮');
  await touchEnd(cdp); await page.waitForTimeout(150);
  const t0 = await page.evaluate(() => window.__t0);
  ok(mid.t[0] > t0[0] || mid.px[1] > t0[0] * 32 + 24, `摇杆向右：玩家 ${JSON.stringify(t0)} → ${JSON.stringify(mid.t)}`);
  const px1 = await page.evaluate(() => __yx.npcPx().find((p) => p[0] === 'player')); await page.waitForTimeout(300);
  const px2 = await page.evaluate(() => __yx.npcPx().find((p) => p[0] === 'player'));
  ok(px1[1] === px2[1] && px1[2] === px2[2], '松手即停');

  // 点地移动：点玩家右侧 3 格
  await page.evaluate(() => __yx.teleport(26, 26)); await page.waitForTimeout(500);
  const scr = await page.evaluate(() => { const c = __scene.cameras.main; const p = __scene.player; const z = c.zoom; const css = innerWidth / (c.width / 1); return { x: (p.x - c.worldView.centerX) * z / (c.width / innerWidth) + innerWidth / 2, y: (p.y - c.worldView.centerY) * z / (c.width / innerWidth) + innerHeight / 2 }; });
  const tapX = Math.min(vp.width - 20, scr.x + 90), tapY = scr.y - 20;
  await page.touchscreen.tap(tapX, tapY); await page.waitForTimeout(1200);
  const after = await page.evaluate(() => ({ t: __yx.playerTile(), goal: __scene.player.goal }));
  ok(after.goal && after.t[0] > 26, `点地移动：玩家走向点击格 → ${JSON.stringify(after.t)} 目标 ${JSON.stringify(after.goal)}`);

  // 交互键：走到沈清梧/任意可见 NPC 旁，点“交谈”
  const npc = await page.evaluate(() => { __yx.setTime(1, 'morning'); __yx.snapNpcs(); const v = __yx.npcInfo().filter((n) => n.visible)[0]; if (v) __yx.teleport(v.tile[0], v.tile[1] + 1); return v && v.id; });
  await page.waitForTimeout(700);
  const labelBefore = await page.evaluate(() => document.getElementById('t-act-label').textContent);
  await page.evaluate(() => { __scene.bumpCooldown = __scene.time.now + 99999; });   // 避免“碰到就搭话”抢先，验证按键本身
  if (await page.evaluate(() => !document.body.classList.contains('can-act'))) { await page.evaluate((id) => { const n = __scene.npcs.find((x) => x.def.id === id); __scene.player.x = n.x; __scene.player.y = n.y + 30; }, npc); await page.waitForTimeout(300); }
  ok(await page.evaluate(() => document.body.classList.contains('can-act')), `靠近 NPC：交互键高亮（${labelBefore}）`);
  await page.touchscreen.tap(...(await page.evaluate(() => { const r = document.getElementById('t-act').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.getElementById('dialog').style.display === 'block'), '点交互键：对话框打开');
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('touch')).display === 'none'), '对话中摇杆/按钮隐藏');
  ok(await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('dlg-text')).fontSize) >= 16), '对话文字 ≥16px');
  await shot(page, `map_${tag}_dialogue_npc`);
  const dbox = await page.evaluate(() => { const r = document.getElementById('dialog').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  ok(dbox[0] >= -1 && dbox[0] + dbox[2] <= vp.width + 1 && dbox[1] >= 0, `对话框在屏内 ${dbox.map(Math.round)}`);
  for (let i = 0; i < 40 && (await page.evaluate(() => document.getElementById('dialog').style.display === 'block')); i++) {
    const box = await page.evaluate(() => { const r = document.getElementById('dialog').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 24]; });
    await page.touchscreen.tap(box[0], box[1]); await page.waitForTimeout(120);
  }
  ok(await page.evaluate(() => document.getElementById('dialog').style.display !== 'block'), '轻点对话框可逐句推进并结束');

  // 1-1 夜晚 (30,8)
  await page.evaluate(() => { __scene.bumpCooldown = 0; __yx.setTime(1, 'night'); __yx.teleport(30, 8); }); await page.waitForTimeout(900);
  const open11 = await page.evaluate(() => document.getElementById('dialog').style.display === 'block' && __yx.events.some((e) => e.type === 'scene' && e.id === '1-1'));
  ok(open11, '夜晚 (30,8) 触发 1-1 剧情对话');
  await page.waitForTimeout(300); await shot(page, `map_${tag}_dialogue`);
  for (let i = 0; i < 80 && (await page.evaluate(() => document.getElementById('dlg-choices').style.display !== 'flex' && document.getElementById('dialog').style.display === 'block')); i++) {
    const box = await page.evaluate(() => { const r = document.getElementById('dialog').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 20]; });
    await page.touchscreen.tap(box[0], box[1]); await page.waitForTimeout(80);
  }
  const hasChoice = await page.evaluate(() => document.getElementById('dlg-choices').style.display === 'flex');
  if (hasChoice) {
    await shot(page, `map_${tag}_choices`);
    const bh = await page.evaluate(() => [...document.querySelectorAll('#dlg-choices button')].map((b) => b.getBoundingClientRect().height));
    ok(bh.every((h) => h >= 44), `选项按钮 ≥44px 高 (${bh.map(Math.round)})`);
    const b0 = await page.evaluate(() => { const r = document.querySelector('#dlg-choices button').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.touchscreen.tap(...b0); await page.waitForTimeout(300);
    ok(await page.evaluate(() => __yx.events.some((e) => e.type === 'choice')), '轻点选项生效');
  }
  for (let i = 0; i < 40 && (await page.evaluate(() => document.getElementById('dialog').style.display === 'block' || document.getElementById('battle').style.display === 'block')); i++) {
    const inBattle = await page.evaluate(() => document.getElementById('battle').style.display === 'block');
    if (inBattle) break;
    const box = await page.evaluate(() => { const r = document.getElementById('dialog').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 20]; });
    await page.touchscreen.tap(box[0], box[1]); await page.waitForTimeout(80);
  }
  await page.waitForTimeout(800);
  // 战斗界面（1-1 后无战斗则用 startFight）
  if (await page.evaluate(() => document.getElementById('battle').style.display !== 'block')) { await page.evaluate(() => { __yx.startFight({ monsterId: 'shandao_yehu', firstStrike: 'front', seed: 7 }); }); await page.waitForTimeout(900); }
  ok(await page.evaluate(() => document.getElementById('battle').style.display === 'block'), '战斗界面打开');
  const bb = await page.evaluate(() => { const r = document.querySelector('.bt-box').getBoundingClientRect(); const sk = [...document.querySelectorAll('.bt-skills button')].map((b) => { const q = b.getBoundingClientRect(); return [q.height, q.bottom]; }); return { r: [r.left, r.top, r.right, r.bottom], sk }; });
  ok(bb.r[0] >= -1 && bb.r[2] <= vp.width + 1 && bb.r[3] <= vp.height + 1, `战斗框在屏内 ${bb.r.map(Math.round)}`);
  ok(bb.sk.length > 0 && bb.sk.every((s) => s[0] >= 44 && s[1] <= vp.height), `技能按钮 ≥44px 且全部可见 (${bb.sk.length} 个)`);
  await shot(page, `map_${tag}_battle`);
  await page.touchscreen.tap(...(await page.evaluate(() => { const r = document.querySelector('.bt-skills button:not([disabled])').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => document.querySelector('.bt-log').innerText.length > 10), '轻点技能出招，战斗日志有内容');
  for (let i = 0; i < 90 && (await page.evaluate(() => !document.getElementById('bt-ok') || document.getElementById('bt-result').style.display !== 'block')); i++) {
    const b = await page.evaluate(() => { const x = document.querySelector('.bt-skills button:not([disabled])'); if (!x) return null; const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    if (b) await page.touchscreen.tap(...b); await page.waitForTimeout(200);
  }
  if (await page.evaluate(() => document.getElementById('bt-result')?.style.display === 'block')) {
    await shot(page, `map_${tag}_battle_result`);
    await page.touchscreen.tap(...(await page.evaluate(() => { const r = document.getElementById('bt-ok').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
    await page.waitForTimeout(500);
  }
  ok(await page.evaluate(() => document.getElementById('battle').style.display !== 'block'), '轻点“继续”关闭战斗');
  await page.evaluate(() => { __scene.foxes.forEach((f) => f.s.destroy()); __scene.foxes = []; });   // 清掉野狐：免得它们在接下来的等待里又贴上来开战，把后面的菜单测试挡住（偶发的计时问题）
  await page.waitForTimeout(2800);

  // 菜单键
  await page.evaluate(() => { __yx.freeze(false); });
  const mb = await page.evaluate(() => { const r = document.getElementById('t-menu').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  for (let k = 0; k < 3 && !(await page.evaluate(() => document.body.classList.contains('menu-open'))); k++) { await page.evaluate(() => { __yx.freeze(false); }); await page.touchscreen.tap(...mb); await page.waitForTimeout(350); }
  ok(await page.evaluate(() => document.body.classList.contains('menu-open') && getComputedStyle(document.getElementById('hudmenu')).display !== 'none'), '点菜单键：菜单面板展开');
  const mbs = await page.evaluate(() => [...document.querySelectorAll('#hudmenu button')].map((b) => b.getBoundingClientRect().height));
  ok(mbs.every((h) => h >= 44), `菜单按钮 ≥44px (${mbs.length} 个)`);
  await shot(page, `map_${tag}_menu`);
  await page.touchscreen.tap(...(await page.evaluate(() => { const r = document.getElementById('b-wardrobe').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await page.waitForTimeout(700);
  ok(await page.evaluate(() => document.getElementById('wardrobe').style.display === 'block' && !document.body.classList.contains('menu-open')), '菜单 → 衣橱 打开（菜单自动收起）');
  await shot(page, `map_${tag}_wardrobe`);
  const wr = await page.evaluate(() => { const r = document.getElementById('wardrobe').getBoundingClientRect(); const c = document.getElementById('wd-close').getBoundingClientRect(); return [r.right <= innerWidth + 1, c.width >= 44 && c.height >= 44]; });
  ok(wr[0] && wr[1], '衣橱适配屏宽，关闭键 ≥44px');
  await page.touchscreen.tap(...(await page.evaluate(() => { const r = document.getElementById('wd-close').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.getElementById('wardrobe').style.display !== 'block'), '关闭衣橱');
  // 旋转 / 改尺寸后画布跟随
  await page.setViewportSize({ width: vp.height, height: vp.width }); await page.waitForTimeout(700);
  const sz2 = await page.evaluate(() => { const r = document.querySelector('#game canvas').getBoundingClientRect(); return [r.width, r.height, innerWidth, innerHeight]; });
  ok(Math.abs(sz2[0] - sz2[2]) < 1.5 && Math.abs(sz2[1] - sz2[3]) < 1.5, `旋转后画布跟随视口 (${sz2.map(Math.round)})`);
  ok(errs.length === 0, '控制台 0 错误' + (errs.length ? ' ' + JSON.stringify(errs) : ''));
  await ctx.close();
}

console.log('\n=== 地图 桌面 1280×800（键盘，无触屏控件）===');
{
  const { ctx, page, errs } = await open({ width: 1280, height: 800 }, false, ROOT + 'map/index.html');
  await ready(page); await page.waitForTimeout(600);
  ok(await page.evaluate(() => !document.body.classList.contains('touch')), '桌面：无 body.touch');
  ok(await page.evaluate(() => ['touch', 't-menu'].every((id) => getComputedStyle(document.getElementById(id)).display === 'none')), '桌面：触屏控件隐藏');
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('hudmenu')).display === 'contents' && getComputedStyle(document.getElementById('b-wardrobe')).display !== 'none'), '桌面：HUD 按钮仍在顶栏');
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('help')).display !== 'none'), '桌面：操作提示保留');
  await page.evaluate(() => { __yx.setTime(1, 'morning'); __yx.teleport(26, 26); }); await page.waitForTimeout(400);
  const a = await page.evaluate(() => __yx.npcPx().find((p) => p[0] === 'player'));
  await page.keyboard.down('d'); await page.waitForTimeout(700); await page.keyboard.up('d');
  const b = await page.evaluate(() => __yx.npcPx().find((p) => p[0] === 'player'));
  ok(b[1] > a[1] + 20, `键盘 D 向右移动 (${Math.round(a[1])} → ${Math.round(b[1])})`);
  await page.mouse.click(640, 300); await page.waitForTimeout(300);
  ok(await page.evaluate(() => __scene.player.path.length > 0 || !!__scene.player.goal), '鼠标点地移动仍可用');
  let wdOpen = false;
  for (let k = 0; k < 4 && !wdOpen; k++) {   // 偶发：搭话对话恰好在此刻弹出，推进完再试
    for (let i = 0; i < 40 && await page.evaluate(() => __yx.isBlocking()); i++) { await page.evaluate(() => __yx.advance()); await page.waitForTimeout(60); }
    await page.keyboard.press('c'); await page.waitForTimeout(400);
    wdOpen = await page.evaluate(() => document.getElementById('wardrobe').style.display === 'block');
  }
  ok(wdOpen, 'C 键打开衣橱');
  await page.keyboard.press('c');
  await shot(page, 'map_desktop');
  ok(errs.length === 0, '控制台 0 错误' + (errs.length ? ' ' + JSON.stringify(errs) : ''));
  await ctx.close();
}

for (const [name, vp, mob] of [['首页 竖屏 390×844', { width: 390, height: 844 }, true], ['首页 桌面 1280×800', { width: 1280, height: 800 }, false]]) {
  console.log(`\n=== ${name} ===`);
  const { ctx, page, errs } = await open(vp, mob, ROOT);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => { const a = document.querySelector('a.map-entry'); const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), w: r.width, h: r.height, vis: r.width > 0, hs: document.scrollingElement.scrollWidth <= innerWidth + 1, vm: document.querySelector('meta[name=viewport]').content }; });
  ok(info.vis && /^\.\/map\/(\?v=[0-9a-f]+)?$/.test(info.href) && info.h >= 44, `首页有“进入外门地图”入口 (${Math.round(info.w)}×${Math.round(info.h)}) → ${info.href}`);
  ok(info.hs, '首页无横向溢出');
  ok(/user-scalable=no/.test(info.vm) && /viewport-fit=cover/.test(info.vm), '首页 viewport meta');
  ok(await page.evaluate(() => getComputedStyle(document.body).touchAction === 'manipulation'), '首页 touch-action:manipulation（禁双击缩放）');
  if (mob) {
    const small = await page.evaluate(() => [...document.querySelectorAll('.scene-text,.world-body,.choice-btn')].filter((e) => e.offsetParent).map((e) => parseFloat(getComputedStyle(e).fontSize)));
    ok(small.length > 0 && small.every((f) => f >= 16), `首页正文/选项字号 ≥16px (${[...new Set(small)]})`);
  }
  await shot(page, mob ? 'home_portrait' : 'home_desktop');
  // 点击入口进入地图
  await Promise.all([page.waitForURL(/map\/?(index\.html)?$/, { timeout: 15000 }).catch(() => {}), page.locator('a.map-entry').click()]);
  await page.waitForTimeout(500);
  ok(/\/map\//.test(page.url()), '点入口跳到 /map/：' + page.url());
  await ready(page); ok(true, '地图页加载完成');
  ok(errs.length === 0, '控制台 0 错误' + (errs.length ? ' ' + JSON.stringify(errs) : ''));
  await ctx.close();
}
await browser.close();
console.log(fail ? `\n${fail} 项失败` : '\n全部通过'); process.exit(fail ? 1 : 0);
