#!/usr/bin/env python3
"""
AEGIS — AI Data Recovery Console (Desktop Application)
Launches the exact 3d-desktop-design-studio HUD inside a native frameless
Windows WebView2 desktop window backed by the FastAPI forensic engine and
real-time Folder Sentinel.
"""
import os
import sys
import time
import socket
import threading
import urllib.request
from pathlib import Path

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

import uvicorn
import webview

from backend.main import app as fastapi_app
from backend.recovery.folder_sentinel import AutoRecoverySentinel


def _find_free_port(preferred: int = 8765) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if s.connect_ex(("127.0.0.1", preferred)) != 0:
            return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class AegisDesktopApi:
    """Native window bridge exposed to window.pywebview.api."""
    def __init__(self):
        self._window = None
        self._maximized = False

    def attach(self, window):
        self._window = window

    def minimize(self):
        if self._window:
            self._window.minimize()

    def toggle_maximize(self):
        if self._window:
            if self._maximized:
                self._window.restore()
                self._maximized = False
            else:
                self._window.maximize()
                self._maximized = True

    def close(self):
        if self._window:
            self._window.destroy()


def _start_backend(port: int):
    config = uvicorn.Config(
        fastapi_app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
    )
    server = uvicorn.Server(config)
    t = threading.Thread(target=server.run, daemon=True)
    t.start()

    # Wait briefly for FastAPI /health to respond
    deadline = time.time() + 10.0
    url = f"http://127.0.0.1:{port}/health"
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=0.5) as resp:
                if resp.status == 200:
                    break
        except Exception:
            time.sleep(0.1)
    return server


def _start_sentinel():
    desktop_dir = Path.home() / "Desktop"
    if not desktop_dir.exists():
        return None
    sentinel = AutoRecoverySentinel(
        directory=str(desktop_dir),
        target_filename="*",
        auto_recover=False,
        poll_interval=1.0,
    )
    sentinel.start()
    return sentinel


def main():
    port = _find_free_port(8765)
    server = _start_backend(port)
    sentinel = _start_sentinel()

    api = AegisDesktopApi()
    window = webview.create_window(
        title="AEGIS — AI Data Recovery Console",
        url=f"http://127.0.0.1:{port}/",
        width=1360,
        height=840,
        min_size=(1050, 700),
        resizable=True,
        frameless=True,
        easy_drag=False,
        background_color="#050806",
        js_api=api,
    )
    api.attach(window)

    try:
        webview.start(debug=False)
    finally:
        if sentinel:
            try:
                sentinel.stop()
            except Exception:
                pass
        if server:
            server.should_exit = True


if __name__ == "__main__":
    main()
