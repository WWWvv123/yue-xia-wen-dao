// 手机上林晚变成"黑团"（只剩后发发片）的回归测试 + 缓存版本号测试。
// 用法：node tools/test_mobile_chibi.mjs [根URL 默认 http://127.0.0.1:8131/] [截图目录]
//   覆盖：安卓 UA / 412×915 / DPR 2.75 与 3 / WebGL 与 Canvas 渲染器 / 桌面 1280×800；
//   ① 小人纹理是 Q 版整图（不透明像素数 ≈ 身体层，且不是只剩发片）；② 新的纯 JS 合成与旧 canvas 合成逐像素一致（8 发型×多发色×发梢）；
//   ③ 故障注入：getImageData 读回全空 / drawImage 失效 → 自检失败 → 改用预烘焙默认小人（不是黑团），半身像也一样；
//   ④ 所有 js/json/png/css 请求都带 ?v=（缓存版本号）；⑤ 0 控制台报错。
import { chromium } from 'playwright-core';
import fs from 'fs';
const ROOT = (process.argv[2] || 'http://127.0.0.1:8131/').replace(/\/?$/, '/'); const SHOTS = process.argv[3] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const GL = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], NOGL = ['--no-sandbox', '--disable-gpu', '--disable-webgl', '--disable-webgl2'];
const UA = 'Mozilla/5.0 (Linux; Android 14; 23117RK66C) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
let fail = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fail++; };
const OLD = fs.readFileSync(new URL('./legacy_compose_ref.js', import.meta.url), 'utf8');

async function open(browser, { vp, dpr, mobile, init, url = 'map/index.html' }) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: dpr, userAgent: mobile ? UA : undefined });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(); const errs = [], reqs = [];
  page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('request', (r) => reqs.push(r.url())); page.on('requestfailed', (r) => errs.push('reqfail ' + r.url()));
  await page.goto(ROOT + url);
  await page.waitForFunction(() => window.__yx && window.__scene && window.__scene.player && window.__scene.player.tex, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  return { ctx, page, errs, reqs };
}
const info = (page) => page.evaluate(() => { const s = __scene, pl = s.player, sp = pl.sprite; return { tex: pl.tex, frameW: sp.frame.width, frameH: sp.frame.height, renderer: s.game.renderer.type, ok: __yx.A.ok, visible: sp.visible }; });
// 取玩家小人在屏幕上的范围：玩家永远在相机中心，统计中心附近与背景不同的像素（含肤色）
let CLEAN; async function look(page, dpr, name) {
  const buf = await page.screenshot(); if (SHOTS) fs.writeFileSync(`${SHOTS}/${name}.png`, buf);
  CLEAN = CLEAN || await (await chromium.launch({ executablePath: exe, args: NOGL })).newPage();     // 干净页面做像素分析（被注入故障的页面读像素不可信）
  return CLEAN.evaluate(async ([b64, DPR]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const w = img.width, h = img.height, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    // 中心 ±(0.17w, 0.17h) 的窗口
    const cx = w / 2, cy = h / 2, rx = Math.round(w * 0.17), ry = Math.round(h * 0.17), d = x.getImageData(cx - rx, cy - ry, rx * 2, ry * 2).data;
    let skin = 0, dark = 0, minY = 1e9, maxY = -1, minX = 1e9, maxX = -1;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const r = d[i], g = d[i + 1], bl = d[i + 2], X = p % (rx * 2), Y = Math.floor(p / (rx * 2));
      const isSkin = r > 200 && g > 150 && g < 215 && bl > 120 && bl < 200 && r - bl > 25;     // 肤色
      const isDark = r < 60 && g < 60 && bl < 90;                                              // 发/衣深色
      if (isSkin) skin++; if (isDark) dark++;
      if (isSkin || isDark) { minY = Math.min(minY, Y); maxY = Math.max(maxY, Y); minX = Math.min(minX, X); maxX = Math.max(maxX, X); }
    }
    return { skin, dark, hCss: (maxY - minY + 1) / DPR, wCss: (maxX - minX + 1) / DPR };
  }, [buf.toString('base64'), dpr]);
}

for (const [label, args] of [['WebGL', GL], ['Canvas渲染器', NOGL]]) {
  const browser = await chromium.launch({ executablePath: exe, args });
  for (const [tag, vp, dpr, mobile] of [['412x915 DPR3', { width: 412, height: 915 }, 3, true], ['412x915 DPR2.75', { width: 412, height: 915 }, 2.75, true], ['1280x800 桌面', { width: 1280, height: 800 }, 1, false]]) {
    if (label !== 'WebGL' && tag.includes('2.75')) continue;
    const { ctx, page, errs, reqs } = await open(browser, { vp, dpr, mobile });
    const i = await info(page); const L = `[${label} ${tag}]`;
    ok((label === 'WebGL' ? i.renderer === 2 : i.renderer === 1), `${L} 渲染器 ${i.renderer === 2 ? 'WebGL' : 'Canvas'}`);
    ok(i.ok && /^linwan_\d+$/.test(i.tex) && i.frameW === 64 && i.frameH === 80, `${L} 林晚用合成的 Q 版图集 ${i.tex}，帧 ${i.frameW}×${i.frameH}`);
    const cov = await page.evaluate(() => { const A = __yx.A, t = __scene.textures.get(__scene.player.tex).getSourceImage(); const c = document.createElement('canvas'); c.width = t.width; c.height = t.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(t, 0, 0); const d = x.getImageData(0, 0, t.width, t.height); return [t.width, t.height, A.constructor.opaque(d), A.constructor.opaque(A._pix(A.imgs[A.d.chibiBase.body]))]; });
    ok(cov[0] === 192 && cov[1] === 320 && cov[2] >= cov[3] * 0.9, `${L} 图集 ${cov[0]}×${cov[1]}，不透明像素 ${cov[2]} ≥ 身体层 ${cov[3]} 的 90%（不是只剩发片）`);
    const lk = await look(page, dpr, `player_${label}_${tag}`.replace(/[ ×]/g, '_'));
    ok(lk.skin > 150 && lk.hCss > 40 && lk.wCss > 18, `${L} 屏幕上小人有脸/肤色(${lk.skin}px)，高 ${lk.hCss.toFixed(0)}×宽 ${lk.wCss.toFixed(0)} CSS px（黑团是 宽≈6）`);
    const unv = reqs.filter((u) => u.startsWith(ROOT.replace(/\/$/, '')) && /\.(js|json|png|css)(\?|$)/.test(u) && !/[?&]v=[0-9a-f]+/.test(u) && !/favicon/.test(u));
    ok(unv.length === 0, `${L} 所有 js/json/png/css 请求都带 ?v=（共 ${reqs.filter((u) => /\.(js|json|png|css)\?/.test(u)).length} 个${unv.length ? '，缺：' + unv.slice(0, 3) : ''}）`);
    ok(errs.length === 0, `${L} 0 控制台报错 ${errs.slice(0, 2).join(' | ')}`);
    if (label === 'WebGL' && tag === '412x915 DPR3') {   // 新旧合成逐像素对比
      const diff = await page.evaluate(async (old) => {
        const A = __yx.A, mk = new Function(old + '; return legacy;')(), L = mk(A); let worst = 0, n = 0, cnt = 0;
        const cmp = (a, b) => { const da = a.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, a.width, a.height).data, db = b.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, b.width, b.height).data; let m = 0; for (let i = 0; i < da.length; i += 4) { if (!da[i + 3] && !db[i + 3]) continue; const e = Math.max(Math.abs(da[i + 3] - db[i + 3]), da[i + 3] > 64 ? Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])) : 0); if (e > m) m = e; } return m; };
        for (const s of A.styles) for (const c of ['moheilan', A.colors[5].id, A.colors[12].id]) for (const t of ['', 'silver']) { worst = Math.max(worst, cmp(A.chibiSheet(s.id, c, t), L.chibiSheet(s.id, c, t)), cmp(A.bustCanvas(s.id, c, t), L.bustCanvas(s.id, c, t))); cnt += 2; }
        return { worst, cnt };
      }, OLD);
      ok(diff.worst <= 10, `${L} 新合成与旧 canvas 合成逐像素一致（${diff.cnt} 张，最大色差 ${diff.worst}/255 ≤ 10；仅比较 alpha>25% 的像素，更淡的边缘像素 canvas 预乘取整本来就有小偏差）`);
    }
    await ctx.close();
  }
  await browser.close();
}

// ③ 故障注入
const INJECT = {
  'getImageData 读回全空（隐私/指纹保护类浏览器）': () => { const g = CanvasRenderingContext2D.prototype.getImageData; CanvasRenderingContext2D.prototype.getImageData = function (...a) { const d = g.apply(this, a); d.data.fill(0); return d; }; },
  'putImageData 失效（合成结果写不回画布）': () => { CanvasRenderingContext2D.prototype.putImageData = function () {}; },
  'drawImage 只有第一次落笔（复现手机上只剩后发）': () => { const dr = CanvasRenderingContext2D.prototype.drawImage; const seen = new WeakMap(); CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (!(this.canvas && this.canvas.width === 192 && this.canvas.height === 320)) return dr.apply(this, a); const n = seen.get(this.canvas) || 0; seen.set(this.canvas, n + 1); if (n === 0) return dr.apply(this, a); }; },
};
const IMMUNE = new Set(['drawImage 只有第一次落笔（复现手机上只剩后发）']);   // 新合成不靠多层 drawImage，所以这个故障对它无效（旧版就是栽在这类问题上）
{
  const browser = await chromium.launch({ executablePath: exe, args: GL });
  for (const [name, fn] of Object.entries(INJECT)) {
    const { ctx, page, errs } = await open(browser, { vp: { width: 412, height: 915 }, dpr: 3, mobile: true, init: fn });
    const i = await info(page); const L = `[故障注入：${name}]`;
    if (IMMUNE.has(name)) ok(i.ok === true && /^linwan_\d+$/.test(i.tex), `${L} 新合成不受影响，仍是合成的完整小人 ${i.tex}`);
    else ok(i.ok === false && i.tex === 'linwan_fb', `${L} 自检失败 → 改用预烘焙小人 ${i.tex}`);
    const lk = await look(page, 3, `fallback_${Object.keys(INJECT).indexOf(name)}`);
    ok(lk.skin > 150 && lk.hCss > 40 && lk.wCss > 18, `${L} 屏幕上仍是完整小人（肤色 ${lk.skin}px，高 ${lk.hCss.toFixed(0)}×宽 ${lk.wCss.toFixed(0)}），不是黑团`);
    const bust = await page.evaluate(() => { const c = __yx.A.bustCanvas(); const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return __yx.A.constructor.opaque(d); });
    ok(IMMUNE.has(name) || name.startsWith('getImageData') || bust > 4000, `${L} 半身像也是预烘焙整图（不透明 ${bust}）`);
    ok(!errs.some((e) => /Uncaught|TypeError|ReferenceError/.test(e)), `${L} 无脚本异常 ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
}
if (CLEAN) await CLEAN.context().browser().close();
console.log(fail ? `\n${fail} 项失败` : '\n全部通过'); process.exit(fail ? 1 : 0);
