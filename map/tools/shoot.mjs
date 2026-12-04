// 无头 chromium 验证并截图：node tools/shoot.mjs   (需要 npm i playwright-core 与系统 google-chrome / chromium)
import { chromium } from 'playwright-core';
import fs from 'fs';
const PAGE = process.env.URL || 'http://127.0.0.1:8123/index.html';
const OUT = new URL('../screens/', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(PAGE); await page.waitForFunction(() => window.__yx && window.__scene && window.__scene.npcs, null, { timeout: 30000 });
const Y = (fn, ...a) => page.evaluate(fn, ...a);
const wait = (ms) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: OUT + n });
const report = {};
await wait(800);
// 1 总览（晨，NPC 就位）
await Y(() => window.__yx.overview(true)); await wait(400); await shot('01_overview_morning.png');
report.morning = await Y(() => window.__yx.npcInfo());
await Y(() => window.__yx.overview(false));
// 2 玩家走到沈清梧身边对话（晨：演武坪）
await Y(() => window.__yx.teleport(29, 25)); await wait(500);
await page.keyboard.press('e'); await wait(400); await shot('02_talk_shen_qingwu.png');
await Y(() => window.__yx.advance()); await wait(100);
// 3 衣橱面板：换披风套装
await Y(() => window.__yx.advance()); await wait(100); await Y(() => window.__yx.advance());
await page.keyboard.press('c'); await wait(600);
await page.getByRole('button', { name: '月华披风' }).first().click(); await wait(800); await shot('03_wardrobe.png');
await page.keyboard.press('c'); await wait(200);
// 4 披风立绘出现在对话里
await Y(() => window.__yx.talkTo('liu_zhanglao')); await wait(700); await shot('04_dialogue_portrait_cape.png');
await Y(() => { for (let i = 0; i < 5; i++) window.__yx.advance(); });
// 5 夜晚 NPC 位置：第7日夜（温行之去藏书阁二楼）；沈清梧好感>=120 在屋顶
await Y(() => { window.__yx.state.affection.shen_qingwu = 130; window.__yx.setTime(7, 'noon'); });
await wait(300); await Y(() => window.__yx.snapNpcs());
await Y(() => window.__yx.setTime(7, 'night')); await wait(300);
report.nightWalking = await Y(() => window.__yx.npcInfo());
await wait(2500); await Y(() => { window.__yx.snapNpcs(); });  // 走路中截一帧后再到位
await Y(() => { window.__yx.overview(true); }); await wait(600); await shot('05_night_npcs_overview.png');
report.night = await Y(() => window.__yx.npcInfo());
await Y(() => window.__yx.overview(false));
// 5b 温行之夜路：绕藏书阁后墙小路（不走主路）
await Y(() => { window.__yx.setTime(8, 'noon'); }); await wait(200); await Y(() => window.__yx.snapNpcs());
await Y(() => { window.__yx.state.paused = true; window.__yx.setTime(8, 'night'); });
const trail = [];
for (let i = 0; i < 400; i++) { const w = (await Y(() => window.__yx.npcInfo())).find((n) => n.id === 'wen_xingzhi'); trail.push(w.tile.join(',')); if (w.tile[0] >= 21 && w.tile[0] <= 24 && w.tile[1] === 16) { await Y((t) => window.__yx.teleport(t[0] - 3, t[1] + 2), w.tile); await wait(200); break; } await wait(100); }
report.wenRoute = [...new Set(trail)].join(' ');
await shot('05b_wen_back_wall_route.png');
await Y(() => { window.__yx.state.paused = false; window.__yx.snapNpcs(); });
// 6 怪物区（夜）：靠近后山石阶 -> 触发战斗钩子
await Y(() => window.__yx.teleport(35, 13)); await wait(300);
report.foxes = await Y(() => window.__yx.foxes());
const f = report.foxes[0];
await Y((f) => window.__yx.teleport(f[0], f[1] + 2), f); await wait(300); await shot('06_monster_zone_night.png');
await Y((f) => window.__yx.teleport(f[0], f[1]), f); await wait(900);
await shot('07_battle_hook.png');
report.events = await Y(() => window.__yx.events);
// 白天无怪
await Y(() => window.__yx.setTime(8, 'noon')); await wait(300); report.foxesDay = await Y(() => window.__yx.foxes());
// 锁定出口提示
await Y(() => window.__yx.teleport(30, 41)); await wait(500); await shot('08_locked_exit.png');
report.eventsAll = await Y(() => window.__yx.events.map((e) => e.type + (e.id ? ':' + e.id : '')));
report.errors = errs;
fs.writeFileSync(OUT + 'report.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1).slice(0, 6000));
await browser.close();
