#!/usr/bin/env python3
"""Inline css/js/assets into dist/super-split-demo.html (double-click demo; no service worker on file://)."""
import re, base64, pathlib
root = pathlib.Path(__file__).parent
html = (root / 'index.html').read_text()
mime = {'.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png'}
def uri(p):
    f = root / p
    return 'data:%s;base64,%s' % (mime[f.suffix], base64.b64encode(f.read_bytes()).decode())
html = html.replace('<link rel="stylesheet" href="css/app.css">', '<style>\n' + (root / 'css/app.css').read_text() + '\n</style>')
def js(m):
    code = (root / m.group(1)).read_text()
    code = re.sub(r"'(assets/[\w.]+)'", lambda a: "'" + uri(a.group(1)) + "'", code)
    return '<script>\n' + code + '\n</script>'
html = re.sub(r'<script src="(js/[\w.]+)"></script>', js, html)
html = re.sub(r'<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n?', '', html)
html = html.replace('<body>', '<body class="tools-on">')
(root / 'dist').mkdir(exist_ok=True)
out = root / 'dist/super-split-demo.html'
out.write_text(html)
print(out, round(out.stat().st_size / 1024), 'KB')
