import sys, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
url = 'file://' + str(root / 'docs/index.html')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width':1360,'height':900}, device_scale_factor=2)
    def go(v, tick=None):
        pg.goto(url + '?f=' + v + '#' + v); pg.wait_for_timeout(250)
        if tick is not None:
            pg.evaluate("(t)=>{const r=document.querySelector('#tick');r.value=t;r.dispatchEvent(new Event('input'))}", tick); pg.wait_for_timeout(150)
    go('overview'); pg.screenshot(path=str(out/'fig1.png'), clip={'x':220,'y':0,'width':1140,'height':880})
    go('river', 40); pg.locator('.card').first.screenshot(path=str(out/'fig2.png'))
    go('river', 40); pg.locator('.grid.g2').first.screenshot(path=str(out/'fig2b.png'))
    go('child'); pg.locator('.card').first.screenshot(path=str(out/'fig3.png'))
    go('learn'); pg.locator('.grid.g2').first.screenshot(path=str(out/'fig4.png'))
    go('queue'); pg.screenshot(path=str(out/'fig5.png'), clip={'x':220,'y':0,'width':1140,'height':560})
    b.close()
