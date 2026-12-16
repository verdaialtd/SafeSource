"""Inline css and js into one offline file: docs/index.html"""
import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
css = (root / 'src/style.css').read_text()
js = ''.join('<script>' + (root / 'src' / f).read_text() + '</script>\n' for f in ['core.js', 'data.js', 'app.js'])
html = ('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        '<title>SafeSource</title><style>' + css + '</style></head><body><div id="root"></div>' + js + '</body></html>')
out = root / 'docs'
out.mkdir(exist_ok=True)
(out / 'index.html').write_text(html)
print('built', len(html), 'bytes')
