"""Pack the page into one shareable file: palram-concept.html. Run build.sh first."""
import base64, glob, json, re
from pathlib import Path
root = Path(__file__).parent
def uri(path, mime): return f'data:{mime};base64,' + base64.b64encode((root / path).read_bytes()).decode()
html, css, js = ((root / f).read_text() for f in ('index.html', 'styles.css', 'app.js'))
css = css.replace('assets/fonts/archivo.woff2', uri('assets/fonts/archivo.woff2', 'font/woff2'))
products = {f'assets/products/{p.name}': uri(f'assets/products/{p.name}', 'image/webp') for p in sorted((root / 'assets/products').glob('*.webp'))}
html = re.sub(r'<link rel="preload"[^>]*>\n', '', html)
html = html.replace('<link rel="stylesheet" href="styles.css">', f'<style>{css}</style>')
html = re.sub(r'src="(assets/projects/[^"]+)"', lambda m: f'src="{uri(m[1], "image/webp")}"', html)
safe = js.replace('</script', '<\\/script')
html = html.replace('<script src="app.js" defer></script>', f'<script>window.ASSETS={json.dumps(products)}</script>\n<script>{safe}</script>')
assert 'src="assets' not in html and 'href="styles' not in html
(root / 'palram-concept.html').write_text(html)
