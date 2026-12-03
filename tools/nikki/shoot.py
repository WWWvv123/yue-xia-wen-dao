import sys, json, subprocess, time, os
from playwright.sync_api import sync_playwright
root=sys.argv[1]; url_path=sys.argv[2] if len(sys.argv)>2 else 'index.html'; out=sys.argv[3] if len(sys.argv)>3 else os.path.join(root,'screens')
port=int(sys.argv[4]) if len(sys.argv)>4 else 8765
os.makedirs(out,exist_ok=True)
srv=subprocess.Popen(['python3','-m','http.server',str(port),'--directory',root],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
errs=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':1280,'height':800})
    pg.on('console',lambda m: errs.append(('console.'+m.type,m.text)) if m.type in('error','warning') else None)
    pg.on('pageerror',lambda e: errs.append(('pageerror',str(e))))
    pg.on('requestfailed',lambda r: errs.append(('requestfailed',r.url)))
    pg.on('response',lambda r: errs.append(('http%d'%r.status,r.url)) if r.status>=400 else None)
    pg.goto(f'http://localhost:{port}/{url_path}'); pg.wait_for_selector('body[data-ready="1"]',timeout=30000)
    pg.screenshot(path=f'{out}/1_female_preset.png')
    pg.click('[data-sex="male"]'); pg.click('[data-preset="玄衣远行"]'); pg.wait_for_timeout(600)
    pg.screenshot(path=f'{out}/2_male_preset.png')
    # dye: male robe + trousers
    pg.evaluate("""()=>{const i=document.querySelectorAll('input[type=color]');i[0].value='#8a3b3b';i[0].dispatchEvent(new Event('input'));}"""); pg.wait_for_timeout(500)
    pg.evaluate("""()=>{const i=document.querySelectorAll('input[type=color]');i[1].value='#5b7a5b';i[1].dispatchEvent(new Event('input'));}"""); pg.wait_for_timeout(500)
    pg.screenshot(path=f'{out}/3_dye_male.png')
    pg.click('[data-sex="female"]'); pg.click('[data-preset="守山便装"]'); pg.wait_for_timeout(400)
    pg.click('[data-item="dress_sakura"]'); pg.wait_for_timeout(600)   # 套装占上衣+下装 -> 自动脱下上衣、裤
    pg.screenshot(path=f'{out}/4_exclusivity_dress.png')
    msg=pg.inner_text('#msg'); print('MSG',msg)
    pg.evaluate("""()=>{const i=document.querySelectorAll('input[type=color]');i[0].value='#9a86c8';i[0].dispatchEvent(new Event('input'));}"""); pg.wait_for_timeout(600)
    pg.screenshot(path=f'{out}/5_dye_female.png')
    b.close()
finally:
  srv.terminate()
print('ERRORS',json.dumps(errs,ensure_ascii=False))
