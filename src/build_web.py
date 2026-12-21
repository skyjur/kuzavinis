#!/usr/bin/env python3
"""Build the application shell, dictionary assets, or both for deployment."""
import argparse, gzip, hashlib, html, json, pathlib, re, shutil, struct, subprocess, tempfile, sys
P=pathlib.Path(__file__).resolve().parent
R=P.parent; OUT=R/'docs'; SOURCE=P/'data'
STATIC_ASSETS = ('flf-logo.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png')

def read(n):return (P/n).read_text(encoding='utf-8')

def release_version():
    version = (R/'VERSION').read_text(encoding='utf-8').strip()
    if not re.fullmatch(r'(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)', version):
        raise ValueError('VERSION must contain MAJOR.MINOR.PATCH without a v prefix.')
    return version

def build_identity():
    # Hash canonical build inputs, not Git refs, timestamps or generated files.
    # Dictionary releases have their own manifest and do not invalidate the shell.
    sources = [
        R/'VERSION', R/'LICENSE', R/'package.json', R/'package-lock.json',
        R/'vite.config.mjs', R/'tsconfig.json', P/'build_web.py', P/'template.html',
        *sorted(file for folder in ('app', 'features', 'shared', 'styles') for file in (P/folder).rglob('*')
                if file.is_file() and file.suffix in ('.js', '.jsx', '.mjs', '.ts', '.tsx', '.css')),
        P/'MORPHOLOGY_SOURCES.md', P/'sw.js', P/'manifest.webmanifest',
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
    canonical = json.dumps(fingerprints, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(canonical.encode('utf-8')).hexdigest()[:16]

def build_application():
    # Keep the transient Vite output separate from canonical deployment files.
    with tempfile.TemporaryDirectory(prefix='.react-build-', dir=R) as directory:
        subprocess.run(
            ['npm', 'run', 'build:react', '--', '--outDir', directory],
            cwd=R, check=True,
        )
        output = pathlib.Path(directory)
        bundle = (output/'application.js').read_text(encoding='utf-8')
        styles = (output/'app.css').read_text(encoding='utf-8')
        licenses = (output/'THIRD_PARTY_LICENSES.md').read_bytes()
    (OUT/'THIRD_PARTY_LICENSES.md').write_bytes(licenses)
    return '/* Bundled React dependencies: see THIRD_PARTY_LICENSES.md. */\n' + bundle, styles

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
def validated_bytes(info):
 source=P/info['path']; compressed=source.read_bytes(); raw=gzip.decompress(compressed)
 assert len(compressed)==info['compressedBytes'] and hashlib.sha256(compressed).hexdigest()==info['compressedSha'], source
 assert len(raw)==info['rawBytes'] and hashlib.sha256(raw).hexdigest()==info['rawSha'],source
 return raw

def validated_asset(info):return json.loads(validated_bytes(info))

def runtime_assets(canonical, original, articles):
 runtime=json.loads(read('search-asset-manifest.json'))
 assert runtime['schemaVersion']==1 and runtime['entryCount']==canonical['entryCount']
 assert runtime['dictionary']==canonical['dictionary'], 'Recompile the binary index for the new dictionary'
 metadata=validated_asset(runtime['index'])
 sys.path.insert(0, str(R/'morphology'/'pipeline'))
 from dictionary_objects import web_metadata
 assert metadata==web_metadata(original, articles), 'Regenerate dictionary metadata from the canonical articles'
 binary=validated_bytes(runtime['search'])
 assert binary[:8] in (struct.pack('<4sHH',b'KZIX',1,88),struct.pack('<4sHH',b'KZIX',2,120))
 assert struct.unpack_from('<II',binary,8)==(len(binary),canonical['entryCount'])
 assert binary[56:88].hex()==canonical['dictionary']['rawSha'], 'Binary index belongs to a different dictionary'
 if binary[:8]==struct.pack('<4sHH',b'KZIX',2,120):
  assert binary[88:120].hex()==metadata['objectIdentity'], 'Binary index belongs to a different object catalog'
 return runtime

def build_dictionary(runtime=None):
    if runtime:
        data = json.loads(runtime.read_text(encoding='utf-8'))
        articles = data.pop('articles')
        assert len(articles) == len(data['keys']) == 34119
        canonical = {
            'entryCount': len(articles),
            'index': new_asset('search-index', data),
            'dictionary': new_asset('dictionary', articles),
        }
        (P/'asset-manifest.json').write_text(json.dumps(canonical, indent=2), encoding='utf-8')
    else:
        canonical = json.loads(read('asset-manifest.json'))
        data = validated_asset(canonical['index'])
        articles = validated_asset(canonical['dictionary'])
        assert len(articles) == len(data['keys']) == canonical['entryCount'] == 34119

    assets = runtime_assets(canonical, data, articles)
    (OUT/'data').mkdir(parents=True, exist_ok=True)
    for info in (assets['index'], assets['search'], assets['dictionary']):
        shutil.copyfile(P/info['path'], OUT/info['path'])

    # Publish a manifest independently of the React bundle.
    (OUT/'dictionary-manifest.json').write_text(
        json.dumps(assets, indent=2, sort_keys=True) + '\n', encoding='utf-8'
    )
    active = {info['path'] for info in (assets['index'], assets['search'], assets['dictionary'])}
    for pattern in ('search-index-v1c3-*.json.gz', 'search-index-*.bin.gz',
                    'dictionary-metadata-*.json.gz', 'dictionary-v1c3-*.json.gz'):
        for path in (OUT/'data').glob(pattern):
            if path.relative_to(OUT).as_posix() not in active:
                path.unlink()
    print(json.dumps(assets, indent=2))

def build_app():
    version = release_version()
    display_version = 'v' + version
    build_id = build_identity()
    build_info = {'version': version, 'displayVersion': display_version, 'buildId': build_id}
    (OUT/'build-info.json').write_text(json.dumps(build_info, indent=2)+'\n', encoding='utf-8')
    version_declaration = 'const APP_VERSION = ' + json.dumps(display_version) + ';'
    application, styles = build_application()
    code = '\n'.join([
        version_declaration,
        application,
        'KuzavinisApp.bootstrap({version: APP_VERSION});',
    ])
    # Keep HTML, CSS and JavaScript separate. Versioned resource URLs let an older
    # installed service worker serve its own complete offline shell during updates.
    standalone = read('features/installation/pwa-install.js').replace('__PWA_GUIDE__;', re.sub(r'^export\s+', '', read('features/installation/pwa-guide.mjs'), flags=re.M))
    (OUT/'pwa-install.js').write_bytes(standalone.encode('utf-8'))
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
    shutil.copyfile(P/'MORPHOLOGY_SOURCES.md',OUT/'MORPHOLOGY_SOURCES.md')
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
    print(json.dumps(build_info, indent=2))
    print('HTML bytes:', (OUT/'index.html').stat().st_size)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--target', choices=('all', 'app', 'data'), default='all')
    parser.add_argument('--runtime', type=pathlib.Path,
                        help='Optional replacement for the canonical runtime JSON; regenerate source assets')
    args = parser.parse_args()
    if args.runtime and args.target == 'app':
        parser.error('--runtime requires the data build')
    OUT.mkdir(parents=True, exist_ok=True)
    if args.target in ('all', 'data'):
        SOURCE.mkdir(parents=True, exist_ok=True)
        build_dictionary(args.runtime)
    if args.target in ('all', 'app'):
        build_app()


if __name__ == '__main__':
    main()
