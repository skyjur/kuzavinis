#!/usr/bin/env python3
"""Label an already-built PR preview without executing PR code."""

import argparse
import hashlib
import json
from pathlib import Path
import re


def resource_hash(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()[:16]


def replace_once(text, before, after):
    if text.count(before) != 1:
        raise ValueError(f'Expected exactly one occurrence of {before!r}')
    return text.replace(before, after, 1)


def prepare_preview(root, pr_number, commit_sha=None, isolate_origin=False):
    if not re.fullmatch(r'[1-9][0-9]*', pr_number):
        raise ValueError('Invalid pull request number')

    short_sha = None
    if commit_sha is not None:
        if not re.fullmatch(r'[0-9a-f]{7,40}', commit_sha):
            raise ValueError('Invalid commit SHA')
        short_sha = commit_sha[:7]

    files = {}
    for name in ('index.html', 'app.js', 'sw.js', 'build-info.json'):
        path = root / name
        if path.is_symlink():
            raise ValueError(f'Preview file cannot be a symbolic link: {name}')
        if path.is_file():
            files[name] = path.read_text(encoding='utf-8')

    if 'index.html' not in files or 'sw.js' not in files:
        raise ValueError('Preview is missing its application shell')

    original_script = files.get('app.js')
    if isolate_origin:
        # Only needed when previews share an origin with production (e.g. local serve.py).
        for name in ('index.html', 'app.js', 'sw.js'):
            if name not in files:
                continue
            files[name] = (
                files[name]
                .replace('kuzavinis-shell-', f'preview-{pr_number}-kuzavinis-shell-')
                .replace('kuzavinis-data-', f'preview-{pr_number}-kuzavinis-data-')
                .replace('zodynas-v1.', f'preview-{pr_number}.zodynas-v1.')
            )

    if 'build-info.json' in files:
        # Metadata is untrusted PR data, not code. Validate before using it
        # inside JavaScript, HTML or cache names.
        info = json.loads(files['build-info.json'])
        version = info['version']
        build_id = info['buildId']
        if not isinstance(version, str) or not re.fullmatch(
            r'(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)', version
        ):
            raise ValueError('Invalid preview version')
        if not isinstance(build_id, str) or not re.fullmatch(r'[a-f0-9]{16}', build_id):
            raise ValueError('Invalid preview build identifier')
        release_label = f'v{version}'
        if info['displayVersion'] != release_label or original_script is None:
            raise ValueError('Preview must start from a canonical generated build')

        suffix = short_sha if short_sha is not None else build_id[:8]
        preview_label = f'{release_label}-dev.{suffix}'
        files['index.html'] = replace_once(
            files['index.html'],
            f'<span class="welcome-version">{release_label}</span>',
            f'<span class="welcome-version">{preview_label}</span>',
        )
        files['app.js'] = replace_once(
            files['app.js'],
            f'const APP_VERSION = {json.dumps(release_label)};',
            f'const APP_VERSION = {json.dumps(preview_label)};',
        )
        info['displayVersion'] = preview_label
        info['pullRequest'] = int(pr_number)
        if commit_sha is not None:
            info['commit'] = commit_sha
        files['build-info.json'] = json.dumps(info, indent=2) + '\n'

    if original_script is not None:
        # Preview rewriting changes app.js bytes. Recalculate both references
        # so the URL continues identifying the actual deployed script.
        previous_hash = resource_hash(original_script)
        preview_hash = resource_hash(files['app.js'])
        for name in ('index.html', 'sw.js'):
            files[name] = replace_once(
                files[name], f'app.js?v={previous_hash}', f'app.js?v={preview_hash}'
            )
        if 'build-info.json' in files:
            cache_prefix = f'preview-{pr_number}-' if isolate_origin else ''
            cache_name = f'{cache_prefix}kuzavinis-shell-{release_label}-{build_id}'
            # The preview transformation is itself part of the shell identity.
            # An updated publisher must not overwrite an installed offline cache.
            preview_shell_id = resource_hash(
                files['index.html'] + files['app.js'] + files['sw.js']
            )
            files['sw.js'] = replace_once(
                files['sw.js'], f"'{cache_name}'", f"'{cache_name}-{preview_shell_id}'"
            )

    for name, contents in files.items():
        (root / name).write_bytes(contents.encode('utf-8'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('pr_number')
    parser.add_argument('--sha', help='Optional PR commit SHA used in the dev label')
    parser.add_argument(
        '--isolate-origin',
        action='store_true',
        help='Prefix cache and localStorage keys when sharing an origin with production',
    )
    args = parser.parse_args()
    prepare_preview(args.root, args.pr_number, commit_sha=args.sha, isolate_origin=args.isolate_origin)
