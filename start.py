"""Local launcher for the source checkout and the prebuilt downloadable package."""

import os
import shutil
import subprocess
import sys
import threading
import venv
import webbrowser
from pathlib import Path
from urllib.request import urlopen

root = Path(__file__).resolve().parent
os.chdir(root)
if sys.version_info < (3, 10):
    raise SystemExit("请安装 Python 3.10 或更高版本。")
python = root / (".venv/Scripts/python.exe" if os.name == "nt" else ".venv/bin/python")
if not python.exists():
    venv.create(root / ".venv", with_pip=True)
marker = root / ".venv/installed.txt"
requirements = (root / "requirements.txt").read_bytes()
if not marker.exists() or marker.read_bytes() != requirements:
    subprocess.run(
        [str(python), "-m", "pip", "install", "-r", "requirements.txt"], check=True
    )
    marker.write_bytes(requirements)
if not (root / "dist/index.html").exists():
    npm = shutil.which("npm")
    if not npm:
        raise SystemExit("源码版需要 Node.js 22.12+，或使用包含 dist 的发布包。")
    subprocess.run([npm, "ci", "--no-audit", "--no-fund"], check=True)
    subprocess.run([npm, "run", "build"], check=True)


def open_page():
    import time

    for _ in range(30):
        try:
            with urlopen("http://127.0.0.1:8765/api/job", timeout=1) as r:
                if "running" in r.read().decode():
                    webbrowser.open("http://127.0.0.1:8765/")
                    return
        except OSError:
            pass
        time.sleep(0.5)


if "--no-browser" not in sys.argv:
    threading.Thread(target=open_page, daemon=True).start()
print("MacroScope  http://127.0.0.1:8765/  ·  Ctrl+C 停止服务", flush=True)
subprocess.run(
    [str(python), "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", "8765"],
    check=True,
)
