#!/usr/bin/env python3
"""Validate that a production build matches the repository VERSION file."""

import argparse
import json
from pathlib import Path
import re
import subprocess

VERSION_PATTERN = r'(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)'


def release_version(repository):
    """Read the release version directly from HEAD:VERSION (no history counting)."""
    base = subprocess.check_output(
        ['git', 'show', 'HEAD:VERSION'], cwd=repository, text=True
    ).strip()
    if not re.fullmatch(VERSION_PATTERN, base):
        raise ValueError('VERSION must contain MAJOR.MINOR.PATCH without a v prefix')
    return base


def prepare_release(root, repository):
    """Verify the staged production build matches VERSION and return that version."""
    version = release_version(repository)
    info_path = root / 'build-info.json'
    info = json.loads(info_path.read_text(encoding='utf-8'))
    build_id = info.get('buildId')
    label = f'v{version}'
    if (
        info.get('version') != version
        or info.get('displayVersion') != label
        or not isinstance(build_id, str)
        or not re.fullmatch(r'[a-f0-9]{16}', build_id)
    ):
        raise ValueError('Production build must match the canonical VERSION and build ID')
    return version


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, help='Staged canonical production deployment')
    parser.add_argument('--repository', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    print(f'Production release: v{prepare_release(args.root, args.repository)}')
