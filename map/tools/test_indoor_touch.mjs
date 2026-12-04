// 室内触屏按钮：进入室内后，靠近可互动物件时「交互」按钮应高亮（can-act），走开后取消，且提示文字不含键盘 "E "。
// 用法：node tools/test_indoor_touch.mjs [页面URL，默认 http://127.0.0.1:8131/map/index.html?touch=1]
import { chromium } from 'playwright-core';
import fs from 'fs';
const PAGE = process.argv[2] || 'http://127.0.0.1:8131/map/index.html?touch=1';
const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fail = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fail++; };
const Y = (f, ...a) => page.evaluate(f, ...a); const wait = (ms) => page.waitForTimeout(ms);
await page.goto(PAGE); await page.waitForFunction(() => window.__yx && window.__scene && window.__yx.IC?.scene, null, { timeout: 30000 });
await Y(() => __yx.clearSave()); await page.reload(); await page.waitForFunction(() => window.__yx && window.__scene && window.__yx.IC?.scene, null, { timeout: 30000 }); await wait(400);
await Y(() => { __yx.setTime(1, 'noon'); __yx.state.paused = true; __yx.teleport(28, 17); }); await wait(300);
await page.keyboard.down('w'); for (let i = 0; i < 60 && (await Y(() => __yx.mapId())) === 'outer'; i++) await wait(100); await page.keyboard.up('w');
ok(await Y(() => __yx.mapId()) === 'library_f1', '进入藏书阁一楼');
await Y(() => __yx.teleport(8, 5)); await wait(300);
ok(await Y(() => document.body.classList.contains('touch')), '触屏模式开启');
ok(await Y(() => document.body.classList.contains('can-act')), '室内靠近物件：交互键高亮（can-act）');
ok(!(await Y(() => /^E /.test(document.getElementById('prompt').textContent))), '触屏提示不带键盘「E」：' + (await Y(() => document.getElementById('prompt').textContent)));
ok((await Y(() => document.getElementById('t-act-label').textContent)) === '互动', '按钮文字「互动」');
await Y(() => __yx.teleport(8, 9)); await wait(300);
ok(!(await Y(() => document.body.classList.contains('can-act'))), '走开后交互键取消高亮');
await Y(() => __yx.teleport(8, 5)); await wait(300);
await page.tap('#t-act'); await wait(300);
ok(await Y(() => __yx.isBlocking()), '点触屏交互键 → 打开互动对话');
ok(errs.length === 0, '0 控制台报错 ' + errs.slice(0, 2).join(' | '));
await browser.close(); process.exit(fail ? 1 : 0);
