#!/usr/bin/env python3
"""Assign a deterministic production version to an already-built application."""

import argparse
import json
from pathlib import Path
import re
import subprocess

from prepare_preview import replace_once, resource_hash

VERSION_PATTERN = r'(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)'


def git(repository, *args):
    return subprocess.check_output(
        ['git', *args], cwd=repository, text=True
    ).strip()


def release_version(repository):
    """Count application releases on main since the last explicit VERSION bump."""
    if git(repository, 'rev-parse', '--is-shallow-repository') != 'false':
        raise ValueError('Production versioning requires complete Git history')

    base = git(repository, 'show', 'HEAD:VERSION')
    if not re.fullmatch(VERSION_PATTERN, base):
        raise ValueError('VERSION must contain MAJOR.MINOR.PATCH without a v prefix')

    # A first-parent path history follows main's published snapshots, not the
    # individual intermediate commits of a merged PR. build-info.json changes
    # only when canonical application build inputs change.
    anchor = git(repository, 'log', '--first-parent', '-1', '--format=%H',
                 'HEAD', '--', 'VERSION')
    if not anchor:
        raise ValueError('Cannot find the release baseline')
    releases = int(git(repository, 'rev-list', '--first-parent', '--count',
                       f'{anchor}..HEAD', '--', 'docs/build-info.json'))
    major, minor, patch = map(int, base.split('.'))
    return f'{major}.{minor}.{patch + releases}'


def prepare_release(root, repository):
    """Relabel the staged shell without changing its build ID or dictionary."""
    version = release_version(repository)
    info_path = root / 'build-info.json'
    info = json.loads(info_path.read_text(encoding='utf-8'))
    base = git(repository, 'show', 'HEAD:VERSION')
    build_id = info['buildId']
    if (info['version'] != base or info['displayVersion'] != f'v{base}'
            or not re.fullmatch(r'[a-f0-9]{16}', build_id)):
        raise ValueError('Production must start from a canonical generated build')

    if version == base:
        return version

    label = f'v{version}'
    old_label = f'v{base}'
    page_path, script_path, worker_path = (
        root / name for name in ('index.html', 'app.js', 'sw.js')
    )
    page = page_path.read_text(encoding='utf-8')
    script = script_path.read_text(encoding='utf-8')
    worker = worker_path.read_text(encoding='utf-8')
    old_hash = resource_hash(script)

    page = replace_once(page, f'<span class="welcome-version">{old_label}</span>',
                        f'<span class="welcome-version">{label}</span>')
    script = replace_once(script, f'const APP_VERSION = {json.dumps(old_label)};',
                          f'const APP_VERSION = {json.dumps(label)};')
    worker = replace_once(worker, f"'kuzavinis-shell-{old_label}-{build_id}'",
                          f"'kuzavinis-shell-{label}-{build_id}'")

    # The published label is part of app.js, so both offline and online
    # references must point to the exact newly labelled bytes.
    new_hash = resource_hash(script)
    page = replace_once(page, f'app.js?v={old_hash}', f'app.js?v={new_hash}')
    worker = replace_once(worker, f'app.js?v={old_hash}', f'app.js?v={new_hash}')

    info.update(version=version, displayVersion=label)
    info_path.write_text(json.dumps(info, indent=2) + '\n', encoding='utf-8')
    for path, content in ((page_path, page), (script_path, script), (worker_path, worker)):
        path.write_bytes(content.encode('utf-8'))
    return version


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, help='Staged canonical production deployment')
    parser.add_argument('--repository', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    print(f'Production release: v{prepare_release(args.root, args.repository)}')
