#!/usr/bin/env python3
"""Build the hosted app. Existing v1c3 data assets are intentionally unchanged. Source inputs live in src; deployment is docs."""
import argparse, gzip, hashlib, html, json, pathlib, re, shutil
APP_VERSION='v1c41-shell-split'
P=pathlib.Path(__file__).resolve().parent
R=P.parent; OUT=R/'docs'; SOURCE=P/'data'; (OUT/'data').mkdir(parents=True,exist_ok=True); SOURCE.mkdir(parents=True,exist_ok=True)
def read(n):return (P/n).read_text(encoding='utf-8')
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
code='\n'.join(re.sub(r'^export\s+','',read(n),flags=re.M) for n in ('search.mjs','navigation.mjs','grammar.mjs','alphabet.mjs','source-grammar.mjs'))+'\n'+read('pwa-install.js')+'\n'+read('ui.js').replace('__APP_VERSION__',APP_VERSION).replace('__RESULT_PREVIEW__',read('result-preview.js'))+'\n'+read('loader.js').replace('__ASSETS__',json.dumps(assets,separators=(',',':')))
# Keep HTML, CSS and JavaScript separate. Versioned resource URLs let an older
# installed service worker serve its own complete offline shell during updates.
styles = read('styles.css')
script_hash = hashlib.sha256(code.encode('utf-8')).hexdigest()[:16]
style_hash = hashlib.sha256(styles.encode('utf-8')).hexdigest()[:16]
(OUT/'app.js').write_bytes(code.encode('utf-8'))
(OUT/'app.css').write_bytes(styles.encode('utf-8'))
page = (read('template.html')
    .replace('__APP_VERSION__', APP_VERSION)
    .replace('__SCRIPT_HASH__', script_hash)
    .replace('__STYLE_HASH__', style_hash)
    .replace('__MIT_LICENSE__', html.escape((R/'LICENSE').read_text(encoding='utf-8'))))
(OUT/'index.html').write_text(page, encoding='utf-8')
shutil.copyfile(R/'LICENSE',OUT/'LICENSE')
(OUT/'assets').mkdir(parents=True,exist_ok=True)
shutil.copyfile(P/'manifest.webmanifest',OUT/'manifest.webmanifest')
for name in ('flf-logo.svg','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png'):
 shutil.copyfile(P/'assets'/name,OUT/'assets'/name)
worker = (read('sw.js')
    .replace('__APP_VERSION__', APP_VERSION)
    .replace('__SCRIPT_HASH__', script_hash)
    .replace('__STYLE_HASH__', style_hash))
(OUT/'sw.js').write_text(worker, encoding='utf-8')
(OUT/'.nojekyll').touch()
# Remove only stale files matching this builder's generated naming convention.
active={info['path'] for info in (assets['index'],assets['dictionary'])}
for pattern in ('search-index-v1c3-*.json.gz','dictionary-v1c3-*.json.gz'):
 for p in (OUT/'data').glob(pattern):
  if p.relative_to(OUT).as_posix() not in active:p.unlink()
print(json.dumps(assets,indent=2));print('HTML bytes:',(OUT/'index.html').stat().st_size)
