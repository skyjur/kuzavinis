"""Serve a canonical deployment and its isolated PR preview without editing docs/."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def stop_server(_signal, _frame):
    raise SystemExit(0)


def main():
    signal.signal(signal.SIGTERM, stop_server)
    with tempfile.TemporaryDirectory(prefix='.browser-site-', dir=ROOT) as directory:
        site = Path(directory) / 'site'
        shutil.copytree(ROOT / 'docs', site)
        preview = site / 'pr-999'
        shutil.copytree(ROOT / 'docs', preview)
        subprocess.run(
            [sys.executable, ROOT / 'src/prepare_preview.py', preview, '999', '--isolate-origin'],
            check=True,
        )
        handler = partial(SimpleHTTPRequestHandler, directory=site)
        with ThreadingHTTPServer(('127.0.0.1', 8766), handler) as server:
            server.serve_forever()


if __name__ == '__main__':
    main()
