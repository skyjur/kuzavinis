#!/usr/bin/env python3
"""Build the v1c3 hosted app with the existing validated v1c2 runtime input."""
import gzip, hashlib, json, pathlib, re, shutil
P=pathlib.Path(__file__).resolve().parent
R=P.parent; OUT=R if P.name=='src' else R/'web_v1c3'; (OUT/'data').mkdir(parents=True,exist_ok=True)
def read(n):return (P/n).read_text(encoding='utf-8')
def encoded(x):return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode('utf-8')
def asset(name,value):
 raw=encoded(value); compressed=gzip.compress(raw,compresslevel=9,mtime=0); tag=hashlib.sha256(compressed).hexdigest(); path=f'data/{name}-v1c3-{tag[:12]}.json.gz'
 (OUT/path).write_bytes(compressed)
 assert gzip.decompress(compressed)==raw
 return {'path':path,'rawBytes':len(raw),'rawSha':hashlib.sha256(raw).hexdigest(),'compressedBytes':len(compressed),'compressedSha':tag}
original=R/'app_v1c2/runtime-data.json'
if original.exists():
 data=json.loads(original.read_text(encoding='utf-8'));articles=data.pop('articles')
else:
 old=json.loads((P/'asset-manifest.json').read_text(encoding='utf-8'))
 data=json.loads(gzip.decompress((OUT/old['index']['path']).read_bytes()))
 articles=json.loads(gzip.decompress((OUT/old['dictionary']['path']).read_bytes()))
assert len(articles)==len(data['keys'])==34119
assets={'entryCount':len(articles),'index':asset('search-index',data),'dictionary':asset('dictionary',articles)}
code='\n'.join(re.sub(r'^export\s+','',read(n),flags=re.M) for n in ('search.mjs','navigation.mjs'))+'\n'+read('ui.js').replace('__RESULT_PREVIEW__',read('result-preview.js'))+'\n'+read('loader.js').replace('__ASSETS__',json.dumps(assets,separators=(',',':')))
assert '</script' not in code.lower()
(OUT/'index.html').write_text(read('template.html').replace('__CODE__',code),encoding='utf-8')
(OUT/'sw.js').write_text(read('sw.js'),encoding='utf-8');(OUT/'.nojekyll').touch();(P/'asset-manifest.json').write_text(json.dumps(assets,indent=2),encoding='utf-8')
print(json.dumps(assets,indent=2));print('HTML bytes:',(OUT/'index.html').stat().st_size)
