#!/usr/bin/env python3
"""Build the hosted app. Existing v1c3 data assets are intentionally unchanged. Source inputs live in src; deployment is docs."""
import argparse, gzip, hashlib, html, json, pathlib, re, shutil, subprocess, tempfile
P=pathlib.Path(__file__).resolve().parent
R=P.parent; OUT=R/'docs'; SOURCE=P/'data'; (OUT/'data').mkdir(parents=True,exist_ok=True); SOURCE.mkdir(parents=True,exist_ok=True)
BUNDLED_MODULES = ('search.mjs', 'navigation.mjs', 'grammar.mjs', 'alphabet.mjs', 'source-grammar.mjs')
STATIC_ASSETS = ('flf-logo.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png')

def read(n):return (P/n).read_text(encoding='utf-8')

def release_version():
    version = (R/'VERSION').read_text(encoding='utf-8').strip()
    if not re.fullmatch(r'(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)', version):
        raise ValueError('VERSION must contain MAJOR.MINOR.PATCH without a v prefix.')
    return version

def build_identity(assets):
    # Hash canonical build inputs, not Git refs, timestamps or generated files.
    # The validated asset manifest identifies both canonical dictionary blobs.
    sources = [
        R/'VERSION', R/'LICENSE', R/'package.json', R/'package-lock.json',
        R/'vite.config.mjs', P/'build_web.py', P/'template.html',
        *sorted(file for file in (P/'ui').rglob('*') if file.suffix in ('.js', '.jsx', '.mjs')),
        P/'styles.css', P/'asset-manifest.json', P/'sw.js',
        P/'manifest.webmanifest', P/'pwa-install.js', P/'pwa-guide.mjs', P/'app-controller.js',
        P/'loader.js',
        *(P/name for name in BUNDLED_MODULES),
    ]
    fingerprints = {
        file.relative_to(R).as_posix(): hashlib.sha256(
            file.read_text(encoding='utf-8').encode('utf-8')
        ).hexdigest()
        for file in sources
    }
    for name in STATIC_ASSETS:
        asset = P/'assets'/name
        fingerprints[asset.relative_to(R).as_posix()] = hashlib.sha256(asset.read_bytes()).hexdigest()
    for info in (assets['index'], assets['dictionary']):
        fingerprints['src/'+info['path']] = info['compressedSha']
    canonical = json.dumps(fingerprints, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(canonical.encode('utf-8')).hexdigest()[:16]

def build_react_ui():
    # Keep the transient Vite output separate from canonical deployment files.
    with tempfile.TemporaryDirectory(prefix='.react-build-', dir=R) as directory:
        subprocess.run(
            ['npm', 'run', 'build:react', '--', '--outDir', directory],
            cwd=R, check=True,
        )
        output = pathlib.Path(directory)
        bundle = (output/'react-ui.js').read_text(encoding='utf-8')
        licenses = (output/'THIRD_PARTY_LICENSES.md').read_bytes()
    (OUT/'THIRD_PARTY_LICENSES.md').write_bytes(licenses)
    return '/* Bundled React dependencies: see THIRD_PARTY_LICENSES.md. */\n' + bundle

def build_boot_markup():
    # Build and execute only canonical source during the unprivileged build.
    with tempfile.TemporaryDirectory(prefix='.react-build-', dir=R) as directory:
        subprocess.run(
            ['npm', 'run', 'build:boot', '--', '--outDir', directory],
            cwd=R, check=True,
        )
        return subprocess.check_output(
            ['node', str(pathlib.Path(directory)/'boot.mjs')], cwd=R, text=True,
        )

def encoded(x):return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode('utf-8')
def new_asset(name,value):
 raw=encoded(value); compressed=gzip.compress(raw,compresslevel=9,mtime=0); tag=hashlib.sha256(compressed).hexdigest(); path=f'data/{name}-v1c3-{tag[:12]}.json.gz'
 (P/path).write_bytes(compressed)
 assert gzip.decompress(compressed)==raw
 return {'path':path,'rawBytes':len(raw),'rawSha':hashlib.sha256(raw).hexdigest(),'compressedBytes':len(compressed),'compressedSha':tag}
def validated_asset(info):
 source=P/info['path']; compressed=source.read_bytes(); raw=gzip.decompress(compressed)
 assert len(compressed)==info['compressedBytes'] and hashlib.sha256(compressed).hexdigest()==info['compressedSha'], source
 assert len(raw)==info['rawBytes'] and hashlib.sha256(raw).hexdigest()==info['rawSha'],source
 return json.loads(raw)
parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--runtime',type=pathlib.Path,help='Optional replacement for the canonical runtime JSON; regenerate source assets');args=parser.parse_args()
if args.runtime:
 data=json.loads(args.runtime.read_text(encoding='utf-8'));articles=data.pop('articles');assert len(articles)==len(data['keys'])==34119
 assets={'entryCount':len(articles),'index':new_asset('search-index',data),'dictionary':new_asset('dictionary',articles)}
 (P/'asset-manifest.json').write_text(json.dumps(assets,indent=2),encoding='utf-8')
else:
 assets=json.loads(read('asset-manifest.json'))
 data=validated_asset(assets['index']);articles=validated_asset(assets['dictionary']);assert len(articles)==len(data['keys'])==assets['entryCount']==34119
for info in (assets['index'],assets['dictionary']):shutil.copyfile(P/info['path'],OUT/info['path'])
version = release_version()
display_version = 'v' + version
build_id = build_identity(assets)
build_info = {'version': version, 'displayVersion': display_version, 'buildId': build_id}
(OUT/'build-info.json').write_text(json.dumps(build_info, indent=2)+'\n', encoding='utf-8')
version_declaration = 'const APP_VERSION = ' + json.dumps(display_version) + ';'
code = '\n'.join([
    version_declaration,
    build_react_ui(),
    *(re.sub(r'^export\s+', '', read(name), flags=re.M) for name in BUNDLED_MODULES),
    read('app-controller.js'),
    read('loader.js').replace('__ASSETS__', json.dumps(assets, separators=(',', ':'))),
])
# Keep HTML, CSS and JavaScript separate. Versioned resource URLs let an older
# installed service worker serve its own complete offline shell during updates.
standalone = read('pwa-install.js').replace('__PWA_GUIDE__;', re.sub(r'^export\s+', '', read('pwa-guide.mjs'), flags=re.M))
(OUT/'pwa-install.js').write_bytes(standalone.encode('utf-8'))
styles = read('styles.css')
script_hash = hashlib.sha256(code.encode('utf-8')).hexdigest()[:16]
style_hash = hashlib.sha256(styles.encode('utf-8')).hexdigest()[:16]
(OUT/'app.js').write_bytes(code.encode('utf-8'))
(OUT/'app.css').write_bytes(styles.encode('utf-8'))
page = (read('template.html')
    .replace('__BOOT_MARKUP__', build_boot_markup())
    .replace('__APP_VERSION__', display_version)
    .replace('__SCRIPT_HASH__', script_hash)
    .replace('__STYLE_HASH__', style_hash)
    .replace('__MIT_LICENSE__', html.escape((R/'LICENSE').read_text(encoding='utf-8'))))
(OUT/'index.html').write_text(page, encoding='utf-8')
shutil.copyfile(R/'LICENSE',OUT/'LICENSE')
(OUT/'assets').mkdir(parents=True,exist_ok=True)
shutil.copyfile(P/'manifest.webmanifest',OUT/'manifest.webmanifest')
for name in STATIC_ASSETS:
 shutil.copyfile(P/'assets'/name,OUT/'assets'/name)
worker = (read('sw.js')
    .replace('__APP_VERSION__', display_version)
    .replace('__BUILD_ID__', build_id)
    .replace('__SCRIPT_HASH__', script_hash)
    .replace('__STYLE_HASH__', style_hash))
(OUT/'sw.js').write_text(worker, encoding='utf-8')
(OUT/'.nojekyll').touch()
# Remove only stale files matching this builder's generated naming convention.
active={info['path'] for info in (assets['index'],assets['dictionary'])}
for pattern in ('search-index-v1c3-*.json.gz','dictionary-v1c3-*.json.gz'):
 for p in (OUT/'data').glob(pattern):
  if p.relative_to(OUT).as_posix() not in active:p.unlink()
print(json.dumps(build_info, indent=2));print(json.dumps(assets,indent=2));print('HTML bytes:',(OUT/'index.html').stat().st_size)
