#!/usr/bin/env python3
"""Playwright: 0 console errors; perf at 200 and 2000; filter/search screenshots."""
import sys, json, subprocess, time, os, statistics
from playwright.sync_api import sync_playwright

root = sys.argv[1] if len(sys.argv) > 1 else '/workspace/nikki-std'
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(root, 'screens')
port = int(sys.argv[3]) if len(sys.argv) > 3 else 8791
os.makedirs(out, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(port), '--directory', root],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.6)

def measure(page, label):
    res = page.evaluate("""async () => {
      const mem = performance.memory ? {
        usedMB: +(performance.memory.usedJSHeapSize/1048576).toFixed(2),
        totalMB: +(performance.memory.totalJSHeapSize/1048576).toFixed(2)
      } : null;
      const view = document.getElementById('wardview');
      let fps = null;
      if (view) {
        const frames = [];
        let last = performance.now();
        await new Promise(resolve => {
          let n = 0;
          const start = performance.now();
          function tick(t){
            frames.push(t-last); last=t; n++;
            view.scrollTop = (n*80) % Math.max(1, view.scrollHeight-view.clientHeight);
            if (t-start < 1000) requestAnimationFrame(tick); else resolve();
          }
          requestAnimationFrame(tick);
        });
        const dts = frames.filter(x => x>0 && x<100);
        const mean = dts.reduce((a,b)=>a+b,0)/Math.max(1,dts.length);
        fps = +(1000/mean).toFixed(1);
        view.scrollTop = 0;
      }
      // filter / search latency
      const q = document.getElementById('qsearch');
      let searchMs = null, filterMs = null;
      if (q) {
        const t0 = performance.now();
        q.value = '交领';
        q.dispatchEvent(new Event('input', {bubbles:true}));
        searchMs = +(performance.now()-t0).toFixed(2);
        const t1 = performance.now();
        const tag = document.getElementById('ftag');
        if (tag) { tag.value='宗门'; tag.dispatchEvent(new Event('change',{bubbles:true})); }
        filterMs = +(performance.memory && window._lastFilterMs) || +(performance.now()-t1).toFixed(2);
        // reset
        q.value=''; q.dispatchEvent(new Event('input',{bubbles:true}));
        if (tag) { tag.value=''; tag.dispatchEvent(new Event('change',{bubbles:true})); }
      }
      return {
        ready: document.body.dataset.ready,
        itemCount: (window.NIKKI && window.NIKKI.data && window.NIKKI.data.items)
          ? Object.keys(window.NIKKI.data.items).length : null,
        mem, fps, searchMs, filterMs,
        lastFilterMs: window._lastFilterMs || null
      };
    }""")
    res['label'] = label
    return res

errs = []
perf = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        def attach(pg):
            pg.on('console', lambda m: errs.append(('console.'+m.type, m.text)) if m.type in ('error','warning') else None)
            pg.on('pageerror', lambda e: errs.append(('pageerror', str(e))))
            pg.on('requestfailed', lambda r: errs.append(('requestfailed', r.url)))
            pg.on('response', lambda r: errs.append(('http%d'%r.status, r.url)) if r.status>=400 else None)

        # --- 200 items ---
        pg = b.new_page(viewport={'width': 1400, 'height': 900})
        attach(pg)
        t0 = time.time()
        pg.goto(f'http://localhost:{port}/index.html', wait_until='networkidle')
        pg.wait_for_selector('body[data-ready="1"]', timeout=60000)
        load200 = time.time() - t0
        pg.wait_for_timeout(400)
        # wardrobe of gen items
        if pg.locator('#fslot').count():
            pg.select_option('#fslot', 'top')
            pg.wait_for_timeout(250)
        pg.screenshot(path=f'{out}/wardrobe_filter_top.png', full_page=False)
        m200 = measure(pg, '200')
        m200['loadSec'] = round(load200, 3)
        perf.append(m200)
        # search screenshot
        pg.fill('#qsearch', '交领')
        pg.dispatch_event('#qsearch', 'input')
        pg.wait_for_timeout(250)
        pg.screenshot(path=f'{out}/wardrobe_search.png', full_page=False)
        # premium preset
        if pg.locator('[data-preset="精品·宴会·牡丹夜宴"]').count():
            pg.click('[data-preset="精品·宴会·牡丹夜宴"]')
            pg.wait_for_timeout(600)
        else:
            # click first 精品 button if dataset missing from bar
            loc = pg.locator('#presets button', has_text='牡丹夜宴')
            if loc.count(): loc.first.click(); pg.wait_for_timeout(600)
        pg.screenshot(path=f'{out}/preset_premium.png', full_page=False)
        # by 套装
        pg.click('[data-group-mode="按套装"]')
        pg.wait_for_timeout(200)
        pg.screenshot(path=f'{out}/wardrobe_premium_sets.png', full_page=False)
        pg.close()

        # --- 2000 stress ---
        pg = b.new_page(viewport={'width': 1400, 'height': 900})
        attach(pg)
        t0 = time.time()
        pg.goto(f'http://localhost:{port}/index.html?stress=1', wait_until='networkidle')
        pg.wait_for_selector('body[data-ready="1"]', timeout=90000)
        load2k = time.time() - t0
        pg.wait_for_timeout(500)
        m2k = measure(pg, '2000')
        m2k['loadSec'] = round(load2k, 3)
        perf.append(m2k)
        pg.screenshot(path=f'{out}/wardrobe_stress_2000.png', full_page=False)
        pg.close()
        b.close()
finally:
    srv.terminate()

errs = [e for e in errs if 'favicon' not in str(e).lower()]
print('PERF', json.dumps(perf, ensure_ascii=False, indent=2))
print('ERRORS', json.dumps(errs, ensure_ascii=False))
open(os.path.join(out, 'perf_parts.json'), 'w', encoding='utf8').write(json.dumps({'perf': perf, 'errors': errs}, ensure_ascii=False, indent=2))
sys.exit(1 if errs else 0)
