import sys, json, subprocess, time, os
from playwright.sync_api import sync_playwright

root=sys.argv[1] if len(sys.argv)>1 else '/workspace/nikki-std'
url_path=sys.argv[2] if len(sys.argv)>2 else 'index.html'
out=sys.argv[3] if len(sys.argv)>3 else os.path.join(root,'screens')
port=int(sys.argv[4]) if len(sys.argv)>4 else 8780
os.makedirs(out, exist_ok=True)
srv=subprocess.Popen(['python3','-m','http.server',str(port),'--directory',root],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(0.8)
errs=[]
def on_console(m):
    if m.type in ('error','warning'): errs.append(('console.'+m.type, m.text))
try:
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg=b.new_page(viewport={'width':1280,'height':800})
        pg.on('console', on_console)
        pg.on('pageerror', lambda e: errs.append(('pageerror', str(e))))
        pg.on('requestfailed', lambda r: errs.append(('requestfailed', r.url)))
        pg.on('response', lambda r: errs.append(('http%d'%r.status, r.url)) if r.status>=400 else None)
        pg.goto(f'http://localhost:{port}/{url_path}')
        pg.wait_for_selector('body[data-ready="1"]', timeout=30000)

        # 4) female preset already applied (宴会·樱粉配鹤氅)
        pg.screenshot(path=f'{out}/preset_female.png')

        # 5) male preset
        pg.click('[data-sex="male"]')
        pg.wait_for_timeout(300)
        # apply 宗门·玄衣远行 if not auto
        if pg.locator('[data-preset="宗门·玄衣远行"]').count():
            pg.click('[data-preset="宗门·玄衣远行"]')
        pg.wait_for_timeout(500)
        pg.screenshot(path=f'{out}/preset_male.png')

        # back to female, apply a preset, then style-grouped wardrobe
        pg.click('[data-sex="female"]')
        pg.wait_for_timeout(250)
        pg.click('[data-preset="宴会·樱粉配鹤氅"]')
        pg.wait_for_timeout(500)
        pg.click('[data-group-mode="按风格"]')
        pg.wait_for_timeout(400)
        pg.screenshot(path=f'{out}/wardrobe_by_style.png')

        # clash hint: 备用女弟子上衣 + 浅樱襦裙 (no shared occasion/aesthetic)
        pg.click('[data-preset="只看底模"]')
        pg.wait_for_timeout(2900)  # let toast fade
        pg.click('[data-item="top_p002"]')
        pg.wait_for_timeout(200)
        pg.click('[data-item="skirt_p015"]')
        pg.wait_for_timeout(300)
        if pg.locator('#harmony[data-state="warn"]').count():
            pg.click('#harmony')
            pg.wait_for_timeout(250)
        pg.screenshot(path=f'{out}/clash_hint.png')
        state=pg.get_attribute('#harmony','data-state')
        print('HARMONY', state)

        # auto-swap toast: wear trousers while skirt is on
        pg.locator('#harmonymenu').evaluate('e=>e.hidden=true') if pg.locator('#harmonymenu').count() else None
        pg.click('[data-item="bottom_p033"]')
        pg.wait_for_timeout(400)  # toast visible
        pg.screenshot(path=f'{out}/toast_skirt_trousers.png')
        toast=pg.inner_text('#toast')
        print('TOAST', toast)

        # also shoot repo-style default group after
        pg.click('[data-group-mode="按部位"]')
        pg.wait_for_timeout(200)

        b.close()
finally:
    srv.terminate()
# filter favicon
errs=[e for e in errs if 'favicon' not in str(e).lower()]
print('ERRORS', json.dumps(errs, ensure_ascii=False))
