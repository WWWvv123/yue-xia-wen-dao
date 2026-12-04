// 室内场景端到端 + 截图：node tools/test_interiors_ui.mjs [页面URL] [截图目录]
//   例：在仓库根目录 python3 -m http.server 8131，然后 node tools/test_interiors_ui.mjs http://127.0.0.1:8131/map/index.html /workspace/interiors-shots
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';
const PAGE = process.argv[2] || process.env.URL || 'http://127.0.0.1:8131/map/index.html';
const OUT = (process.argv[3] || new URL('../screens/interiors/', import.meta.url).pathname).replace(/\/?$/, '/');
fs.mkdirSync(OUT, { recursive: true });
const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fail = 0; const results = [];
const ok = (c, m) => { results.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; console.log(c ? 'ok  ' : 'FAIL', m); };
const wait = (ms) => page.waitForTimeout(ms);
const Y = (fn, ...a) => page.evaluate(fn, ...a);
const shot = (n) => page.screenshot({ path: OUT + n });
const ready = () => page.waitForFunction(() => window.__yx && window.__scene && window.__scene.npcs && window.__yx.IC?.scene, null, { timeout: 30000 });
const mapId = () => Y(() => __yx.mapId());
const tile = () => Y(() => __yx.playerTile());
async function hold(key, cond, ms = 4000) { await page.keyboard.down(key); const t0 = Date.now(); while (Date.now() - t0 < ms && !(await cond())) await wait(60); await page.keyboard.up(key); await wait(250); }
const quiet = () => Y(() => { __yx.setTime(1, 'noon'); __yx.state.paused = true; });

await page.goto(PAGE); await ready(); await Y(() => __yx.clearSave()); await page.reload(); await ready(); await wait(500);
ok(await mapId() === 'outer', '启动：无存档时在外门');
ok(!(await Y(() => __yx.readSave().ok)), '启动：localStorage 里没有存档');
await quiet();

// 1. 藏书阁：外门门口向上走 → 一楼
await Y(() => __yx.teleport(28, 17)); await wait(300); await shot('00_outer_library_door.png');
await hold('w', async () => (await mapId()) !== 'outer');
ok(await mapId() === 'library_f1', '藏书阁门口向上走 → 藏书阁一楼');
ok(JSON.stringify(await tile()) === '[8,11]', '一楼出生点 (8,11)');
await wait(400); await shot('01_door_transition_library_f1.png');
const sv1 = await Y(() => __yx.readSave());
ok(sv1.ok && sv1.save.map === 'library_f1' && sv1.save.pos.x === 8 && sv1.save.pos.y === 11 && sv1.save.facing === 'up', '切图自动存档（library_f1 8,11 朝上）');
ok(await Y(() => __yx.events.some((e) => e.type === 'map:enter' && e.map === 'library_f1' && e.from === 'outer')), 'map:enter 事件');
await Y(() => __yx.teleport(8, 5)); await wait(200); await shot('02_library_f1.png');
await page.keyboard.press('e'); await wait(300);
ok(await Y(() => __yx.isBlocking() && document.getElementById('dlg-name').textContent === '借阅登记簿'), '一楼：E 查看借阅登记簿');
await shot('02b_library_f1_interact.png'); await Y(() => __yx.advance()); await wait(200);
ok(!(await Y(() => __yx.isBlocking())), '对话关闭');
// 2. 楼梯上二楼
await Y(() => __yx.teleport(15, 3)); await wait(200);
await hold('w', async () => (await mapId()) !== 'library_f1');
ok(await mapId() === 'library_f2' && JSON.stringify(await tile()) === '[15,2]', '一楼楼梯 → 二楼 (15,2)');
await wait(400); await shot('03_library_f2.png');
await Y(() => __yx.teleport(3, 2)); await wait(150); await page.keyboard.press('e'); await wait(250);
ok(await Y(() => document.getElementById('dlg-name').textContent === '禁书柜'), '二楼：禁书柜');
await Y(() => __yx.advance()); await wait(150);
await Y(() => __yx.teleport(15, 2)); await wait(150);
await hold('w', async () => (await mapId()) !== 'library_f2');
ok(await mapId() === 'library_f1' && JSON.stringify(await tile()) === '[15,2]', '二楼楼梯 → 一楼 (15,2)');
// 3. 出门回外门门口
await Y(() => __yx.teleport(8, 11)); await wait(150);
await hold('s', async () => (await mapId()) !== 'library_f1');
ok(await mapId() === 'outer' && JSON.stringify(await tile()) === '[28,15]', '一楼出口 → 外门藏书阁门口 (28,15)');
ok(await Y(() => __yx.readSave().save.map === 'outer'), '出门也自动存档');
await wait(400); await shot('04_back_outside_library.png');
await wait(800); ok(await mapId() === 'outer', '出门后不会立刻又进门');

// 4. 外门居所
await Y(() => __yx.teleport(30, 35)); await wait(200);
await hold('w', async () => (await mapId()) !== 'outer');
ok(await mapId() === 'dorm' && JSON.stringify(await tile()) === '[6,9]', '外门居所门口向上 → 居所 (6,9)');
await Y(() => { __yx.state.hpPct = 0.4; __yx.teleport(2, 2); }); await wait(200); await shot('05_dorm.png');
await page.keyboard.press('e'); await wait(250);
ok(await Y(() => document.getElementById('dlg-name').textContent === '床' && __yx.state.hpPct === 1), '居所：床上休息，气血回满');
await shot('05b_dorm_bed.png'); await Y(() => __yx.advance()); await wait(150);
await Y(() => __yx.teleport(3, 2)); await wait(150);
// 衣柜在 (2,1)，从 (3,2) 最近的是衣柜
await page.keyboard.press('e'); await wait(400);
ok(await Y(() => document.getElementById('wardrobe').style.display === 'block'), '居所：衣柜打开衣橱');
await page.keyboard.press('c'); await wait(200);
// 5. 存档 → 刷新 → 读档
await Y(() => { __yx.teleport(7, 5); __yx.scene?.player; __yx.setTime(3, 'night'); __yx.state.flags.test_flag = true; __yx.state.lingshi = 77; window.__scene.player.dir = 'left'; __yx.save(); });
await page.reload(); await ready(); await wait(600);
ok(await mapId() === 'dorm' && JSON.stringify(await tile()) === '[7,5]', '刷新后读档：回到居所 (7,5)');
ok(await Y(() => __yx.state.flags.test_flag === true && __yx.state.lingshi === 77 && window.__scene.player.dir === 'left'), '读档：flags / 灵石 / 朝向');
ok(await Y(() => { const s = __yx.readSave().save; return s.day === 3 && s.period === 'night' && __yx.state.t >= 2 * 1440 + 1140; }), '读档：第 3 日 · 夜');
await shot('06_dorm_loaded_night.png');
await quiet();
await Y(() => __yx.teleport(6, 9)); await wait(150);
await hold('s', async () => (await mapId()) !== 'dorm');
ok(await mapId() === 'outer' && JSON.stringify(await tile()) === '[30,34]', '居所出口 → 外门居所门口 (30,34)');
// 居所门内一排横走不进门（受害者房 NPC 仍能走到）
await Y(() => __yx.teleport(30, 33)); await wait(150);
await hold('a', async () => false, 500);
ok(await mapId() === 'outer', '在居所门内一格向左走不会进门');

// 6. 长老院
await Y(() => __yx.teleport(8, 16)); await wait(150);
await hold('w', async () => (await mapId()) !== 'outer');
ok(await mapId() === 'elder' && JSON.stringify(await tile()) === '[8,10]', '长老院门口向上 → 长老院 (8,10)');
await Y(() => __yx.teleport(8, 4)); await wait(200); await shot('07_elder.png');
await page.keyboard.press('e'); await wait(250);
ok(await Y(() => document.getElementById('dlg-name').textContent === '长老的案几'), '长老院：长老的案几');
await Y(() => __yx.advance()); await wait(150);
await Y(() => __yx.teleport(8, 10)); await wait(150);
await hold('s', async () => (await mapId()) !== 'elder');
ok(await mapId() === 'outer' && JSON.stringify(await tile()) === '[8,14]', '长老院出口 → (8,14)');

// 7. 膳堂：点击建筑本体自动走进去
await Y(() => __yx.teleport(14, 34)); await wait(300);
const scr = await Y(() => { const c = window.__scene.cameras.main; const p = c.getWorldPoint(0, 0); return { x: (10 * 32 + 16 - p.x) * c.zoom, y: (32 * 32 + 16 - p.y) * c.zoom }; });
await page.mouse.click(scr.x, scr.y);
for (let i = 0; i < 60 && (await mapId()) === 'outer'; i++) await wait(100);
ok(await mapId() === 'canteen', '点击膳堂建筑 → 自动走到门口进门');
await Y(() => { __yx.state.hpPct = 0.5; __yx.teleport(8, 4); }); await wait(250); await shot('08_canteen.png');
await page.keyboard.press('e'); await wait(250);
ok(await Y(() => document.getElementById('dlg-name').textContent === '打饭柜台' && Math.abs(__yx.state.hpPct - 0.8) < 1e-9), '膳堂：打饭 +30% 气血');
await Y(() => __yx.advance()); await wait(150);
await Y(() => __yx.teleport(8, 10)); await wait(150);
await hold('s', async () => (await mapId()) !== 'canteen');
ok(await mapId() === 'outer' && JSON.stringify(await tile()) === '[10,34]', '膳堂出口 → (10,34)');

// 8. 外门其余功能仍正常：NPC 可见、可对话；URL ?nosave 时不写档
ok(await Y(() => window.__scene.npcs.some((n) => n.visible && n.sprite.visible)), '回到外门后 NPC 精灵重新显示');
await Y(() => __yx.overview(true)); await wait(400); await shot('09_outer_overview_after.png'); await Y(() => __yx.overview(false));
await page.goto(PAGE.replace(/\?.*$/, '') + '?nosave=1'); await ready(); await Y(() => __yx.clearSave()); await quiet();
await Y(() => __yx.teleport(28, 16)); await hold('w', async () => (await mapId()) !== 'outer');
ok(await mapId() === 'library_f1' && !(await Y(() => __yx.readSave().ok)), '?nosave=1：照常进门但不写存档');
await page.goto(PAGE.replace(/\?.*$/, '') + '?newgame=1'); await ready();
ok(await mapId() === 'outer', '?newgame=1：清档从外门开始');

const real = errs.filter((e) => !/GL Driver|GPU stall/.test(e));
const exp404 = real.filter((e) => /404/.test(e) && /story/.test(e));
const bad = real.filter((e) => !exp404.includes(e));
ok(bad.length === 0, `控制台无错误（${bad.length}）`); if (bad.length) console.log(bad);
fs.writeFileSync(OUT + 'interiors_ui_report.txt', results.join('\n') + '\n' + bad.join('\n') + '\n');
await browser.close();
console.log(fail ? `\n${fail} 项失败` : '\n全部通过'); process.exit(fail ? 1 : 0);
