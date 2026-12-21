import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFileSync(join(root, file), 'utf8');
const page = read('docs/index.html');
const worker = read('docs/sw.js');
const buildInfo = JSON.parse(read('docs/build-info.json'));

function resourceHash(content) {
  return createHash('sha256').update(content).digest('hex').slice(0, 16);
}

function withScratchDirectory(run) {
  const directory = mkdtempSync(join(root, '.shell-test-'));
  try {
    run(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('HTML links to standalone content-versioned JavaScript and CSS', () => {
  const scriptHash = resourceHash(read('docs/app.js'));
  const styleHash = resourceHash(read('docs/app.css'));

  assert.ok(page.includes(`<script src="app.js?v=${scriptHash}"></script>`));
  assert.ok(page.includes(`href="app.css?v=${styleHash}"`));
  assert.doesNotMatch(page, /<style\b|<script>/i);
  assert.doesNotMatch(
    page,
    /__(?:APP_VERSION|BUILD_ID|STYLE_HASH|SCRIPT_HASH|MIT_LICENSE|BOOT_MARKUP|CODE)__/,
  );
  assert.doesNotMatch(read('docs/app.css'), /@import\b/);
  assert.match(read('docs/app.css'), /--space-1:/);
  assert.ok(page.includes('Copyright (c) 2026 ZodynasApp contributors'));
});

test('release label and build identity are separate and consistent across the shell', () => {
  const version = read('VERSION').trim();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(buildInfo.version, version);
  assert.equal(buildInfo.displayVersion, `v${version}`);
  assert.match(buildInfo.buildId, /^[a-f0-9]{16}$/);
  assert.ok(page.includes(`<span class="welcome-version">${buildInfo.displayVersion}</span>`));
  assert.ok(read('docs/app.js').includes(`const APP_VERSION = "${buildInfo.displayVersion}";`));
  assert.ok(worker.includes(`kuzavinis-shell-${buildInfo.displayVersion}-${buildInfo.buildId}`));

  const scriptUrl = page.match(/src="(app\.js\?v=[a-f0-9]+)"/)[1];
  const styleUrl = page.match(/href="(app\.css\?v=[a-f0-9]+)"/)[1];
  assert.ok(worker.includes(`'./${scriptUrl}'`));
  assert.ok(worker.includes(`'./${styleUrl}'`));
});

test('identical build inputs reproduce the same identity; CSS changes do not bump the release', () => {
  withScratchDirectory((directory) => {
    cpSync(join(root, 'src'), join(directory, 'src'), { recursive: true });
    for (const file of [
      'VERSION',
      'LICENSE',
      'package.json',
      'package-lock.json',
      'vite.config.mjs',
      'tsconfig.json',
    ]) {
      cpSync(join(root, file), join(directory, file));
    }

    function build() {
      execFileSync('python', ['src/build_web.py', '--target', 'app'], { cwd: directory });
      return JSON.parse(readFileSync(join(directory, 'docs/build-info.json'), 'utf8'));
    }

    execFileSync('python', ['src/build_web.py', '--target', 'data'], { cwd: directory });
    const dictionaryManifest = readFileSync(
      join(directory, 'docs/dictionary-manifest.json'),
      'utf8',
    );
    assert.equal(dictionaryManifest, read('docs/dictionary-manifest.json'));
    rmSync(join(directory, 'src/data'), { recursive: true });
    rmSync(join(directory, 'src/search-asset-manifest.json'));
    const initial = build();
    assert.deepEqual(initial, buildInfo);
    for (const artifact of ['app.js', 'app.css', 'index.html', 'pwa-install.js']) {
      assert.equal(
        readFileSync(join(directory, 'docs', artifact), 'utf8'),
        read('docs/' + artifact),
      );
    }

    writeFileSync(join(directory, 'README.md'), 'Documentation-only change');
    assert.deepEqual(build(), initial);

    appendFileSync(join(directory, 'tsconfig.json'), '\n');
    const configChange = build();
    assert.notEqual(configChange.buildId, initial.buildId);
    assert.equal(configChange.version, initial.version);

    appendFileSync(
      join(directory, 'src/features/home/Welcome.tsx'),
      '\n// React identity regression test\n',
    );
    const reactChange = build();
    assert.notEqual(reactChange.buildId, configChange.buildId);
    assert.equal(reactChange.version, initial.version);

    appendFileSync(
      join(directory, 'src/features/dictionary/dictionary.ts'),
      '\n// Application module identity regression test\n',
    );
    const appChange = build();
    assert.notEqual(appChange.buildId, reactChange.buildId);
    assert.equal(appChange.version, initial.version);

    writeFileSync(join(directory, 'src/shared/build-identity-test.ts'), '// New shared module');
    const sharedChange = build();
    assert.notEqual(sharedChange.buildId, appChange.buildId);
    assert.equal(sharedChange.version, initial.version);

    appendFileSync(
      join(directory, 'src/features/search/styles.css'),
      '\n/* Shell identity regression test */\n',
    );
    const changed = build();
    assert.equal(changed.version, initial.version);
    assert.equal(changed.displayVersion, initial.displayVersion);
    assert.equal(
      readFileSync(join(directory, 'docs/dictionary-manifest.json'), 'utf8'),
      dictionaryManifest,
    );
    assert.notEqual(changed.buildId, sharedChange.buildId);
    assert.ok(
      readFileSync(join(directory, 'docs/sw.js'), 'utf8').includes(
        `kuzavinis-shell-${initial.displayVersion}-${changed.buildId}`,
      ),
    );
  });
});

test('published PR previews receive a dev label, independent cache and accurate script URL', () => {
  withScratchDirectory((directory) => {
    for (const name of ['index.html', 'app.js', 'sw.js', 'build-info.json']) {
      cpSync(join(root, 'docs', name), join(directory, name));
    }

    execFileSync('python', ['src/prepare_preview.py', directory, '24'], { cwd: root });
    const previewRead = (name) => readFileSync(join(directory, name), 'utf8');
    const preview = JSON.parse(previewRead('build-info.json'));
    const expected = `v${buildInfo.version}-dev.${buildInfo.buildId.slice(0, 8)}`;
    assert.equal(preview.displayVersion, expected);
    assert.equal(preview.version, buildInfo.version);
    assert.equal(preview.buildId, buildInfo.buildId);
    assert.equal(preview.pullRequest, 24);

    const js = previewRead('app.js');
    assert.ok(
      previewRead('index.html').includes(`<span class="welcome-version">${expected}</span>`),
    );
    assert.ok(js.includes(`const APP_VERSION = "${expected}";`));
    assert.ok(js.includes('kuzavinis-dictionary-v2'));
    assert.ok(!js.includes('preview-24-kuzavinis-dictionary-v2'));
    assert.ok(js.includes('preview-24.zodynas-v1.'));
    const previewWorker = previewRead('sw.js');
    const previewHash = resourceHash(js);
    assert.ok(previewHash !== resourceHash(read('docs/app.js')));
    assert.ok(previewRead('index.html').includes(`app.js?v=${previewHash}`));
    assert.ok(previewWorker.includes(`app.js?v=${previewHash}`));
    assert.ok(
      previewWorker.includes(
        `preview-24-kuzavinis-shell-v${buildInfo.version}-${buildInfo.buildId}-`,
      ),
    );
    assert.equal(read('docs/app.js').includes(expected), false);
  });
});

test('preview publisher remains compatible with old inline application shells', () => {
  withScratchDirectory((directory) => {
    writeFileSync(
      join(directory, 'index.html'),
      '<script>const key = "zodynas-v1.recent";</script>',
    );
    writeFileSync(join(directory, 'sw.js'), "const CACHE = 'kuzavinis-shell-v1c40';");
    execFileSync('python', ['src/prepare_preview.py', directory, '19'], { cwd: root });

    assert.ok(
      readFileSync(join(directory, 'index.html'), 'utf8').includes('preview-19.zodynas-v1.'),
    );
    assert.ok(
      readFileSync(join(directory, 'sw.js'), 'utf8').includes('preview-19-kuzavinis-shell-'),
    );
  });
});
