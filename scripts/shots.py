import sys, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width':1360,'height':900})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    for v in ['overview','screen','queue','follow','river','child','learn','warn','evidence']:
        pg.goto('file://'+str(root/'docs/index.html')+'?x='+v+'#'+v); pg.wait_for_timeout(300)
        pg.screenshot(path=str(out/f'{v}.png'))
    print('errors', errs); b.close()
