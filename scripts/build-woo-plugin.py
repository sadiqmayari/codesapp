"""Zip the WooCommerce plugin into frontend/public/downloads + write its update info.

    python scripts/build-woo-plugin.py

Run after every plugin change (bump Version in the main file AND
CODESAPP_WOO_VERSION AND readme.txt first): stores update from these two files.
"""
import json, pathlib, re, sys, zipfile

root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'integrations/woocommerce-plugin/codesapp-woocommerce'
out = root / 'frontend/public/downloads'
main = (src / 'codesapp-woocommerce.php').read_text('utf-8')
readme = (src / 'readme.txt').read_text('utf-8')
find = lambda rx, s: re.search(rx, s, re.M).group(1).strip()

version = find(r'^ \* Version: (.+)$', main)
if {version} != {find(r"CODESAPP_WOO_VERSION', '([^']+)'", main), find(r'^Stable tag: (.+)$', readme)}:
    sys.exit('Version numbers differ between the plugin header, the constant and readme.txt')

out.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(out / 'codesapp-woocommerce.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for f in sorted(src.rglob('*')):
        if f.is_file():
            info = zipfile.ZipInfo(f'codesapp-woocommerce/{f.relative_to(src).as_posix()}', (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, f.read_bytes().replace(b'\r\n', b'\n'))

items = re.findall(r'^= (.+?) =\n((?:\* .+\n?)+)', readme.replace('\r\n', '\n'), re.M)
changelog = ''.join(f'<h4>{v}</h4><ul>' + ''.join(f'<li>{l[2:]}</li>' for l in b.strip().split('\n')) + '</ul>' for v, b in items)
(out / 'codesapp-woocommerce.json').write_text(json.dumps({
    'version': version,
    'package': f'https://apps.codentra.pk/downloads/codesapp-woocommerce.zip?v={version}',
    'requires': find(r'^Requires at least: (.+)$', readme),
    'tested': find(r'^Tested up to: (.+)$', readme),
    'requires_php': find(r'^Requires PHP: (.+)$', readme),
    'changelog': changelog,
}, indent=2) + '\n', 'utf-8')
print('built', version)
