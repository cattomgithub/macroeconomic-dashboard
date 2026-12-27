"""Verify an unpacked MacroScope.app. On macOS this also starts the app."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import struct
import subprocess
import sys
import tempfile
import time
from urllib.request import ProxyHandler, build_opener

LIBRARY = "libpython3.12.dylib"
BACKEND = (
    "app.py", "catalog.py", "china_metrics.py", "japan_metrics.py",
    "markets.py", "sources.py", "storage.py", "snapshot.json.gz",
)


def has_arm64(path: Path) -> bool:
    # The launcher is thin. Some PyPI wheels contain universal2 binaries.
    arm64 = 0x0100000C
    header = struct.pack("<II", 0xFEEDFACF, arm64)
    with path.open("rb") as stream:
        first = stream.read(8)
        if first == header:
            return True
        if len(first) != 8:
            return False
        magic, count = struct.unpack(">II", first)
        entry = {0xCAFEBABE: ">5I", 0xCAFEBABF: ">IIQQII"}.get(magic)
        if entry and count <= 64:
            for _ in range(count):
                cpu, _, offset, *_ = struct.unpack(entry, stream.read(struct.calcsize(entry)))
                if cpu == arm64:
                    stream.seek(offset)
                    return stream.read(8) == header
    return False


def check_resources(contents: Path) -> None:
    manifest = plistlib.loads((contents / "_CodeSignature/CodeResources").read_bytes())
    expected = {
        name: entry["hash2"] for name, entry in manifest["files2"].items()
        if name.startswith("Resources/")
    }
    for path in (contents / "Resources").rglob("*"):
        if path.is_file():
            name = path.relative_to(contents).as_posix()
            if expected.pop(name, None) != hashlib.sha256(path.read_bytes()).digest():
                raise ValueError(f"资源未登记或校验失败：{name}")
    if expected:
        raise ValueError(f"缺少签名清单中的资源：{next(iter(expected))}")
    print("Resources 文件及 SHA-256 与 CodeResources 清单一致。")


def smoke(app: Path) -> None:
    launcher = app.resolve() / "Contents/MacOS/MacroScope"
    with tempfile.TemporaryDirectory(prefix="macroscope-") as home:
        db = Path(home) / "check.sqlite"
        log = Path(home) / "startup.log"
        env = dict(os.environ, HOME=home, MACRO_DB=str(db), TMPDIR=home)
        with log.open("wb") as output, subprocess.Popen(
            [launcher, "--no-browser", "--port", "0"], env=env, cwd=home,
            stdout=output, stderr=subprocess.STDOUT,
        ) as process:
            try:
                deadline = time.monotonic() + 60
                while process.poll() is None and time.monotonic() < deadline:
                    text = log.read_text(encoding="utf-8", errors="replace")
                    match = re.search(r"^MacroScope\s+(http://127\.0\.0\.1:\d+/)", text, re.M)
                    if match:
                        break
                    time.sleep(0.1)
                else:
                    raise RuntimeError("启动失败或超时\n" + log.read_text(errors="replace"))
                url = match.group(1)
                client = build_opener(ProxyHandler({}))
                with client.open(url, timeout=10) as page:
                    if b"MacroScope" not in page.read():
                        raise ValueError("首页内容不正确")
                with client.open(url + "api/dashboard", timeout=10) as response:
                    metrics = json.load(response)["metrics"]
                if not isinstance(metrics, dict) or not metrics or not db.is_file():
                    raise ValueError("看板没有指标，或未能初始化独立数据库")
                print(f"启动测试通过，首页和 {len(metrics)} 项指标可读取。")
            finally:
                process.terminate()
                try:
                    process.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    process.kill()


def verify(app: Path) -> None:
    contents = app.resolve() / "Contents"
    resources = contents / "Resources"
    dashboard = resources / "dashboard"
    runtime = resources / "runtime/lib/python3.12"
    packages = runtime / "site-packages"
    launcher = contents / "MacOS/MacroScope"
    info = plistlib.loads((contents / "Info.plist").read_bytes())
    for key, value in {
        "CFBundleExecutable": "MacroScope",
        "CFBundleIdentifier": "local.macroscope.dashboard",
        "CFBundlePackageType": "APPL",
        "CFBundleIconFile": "MacroScope.icns",
    }.items():
        if info.get(key) != value:
            raise ValueError(f"Info.plist 中的 {key} 不正确")
    if not os.access(launcher, os.X_OK):
        raise ValueError(f"启动器没有可执行权限：{launcher}")
    for path in [
        launcher, contents / "Frameworks" / LIBRARY,
        resources / info["CFBundleIconFile"], resources / "runtime-versions.txt",
        resources / "THIRD-PARTY-NOTICES.txt", runtime / "encodings/__init__.py",
        packages / "objc/__init__.py", packages / "AppKit/__init__.py",
        packages / "certifi/cacert.pem", packages / "tzdata/zoneinfo/Asia/Shanghai",
        dashboard / "dist/index.html", dashboard / "desktop.py",
        *(dashboard / name for name in BACKEND),
    ]:
        if not path.is_file() or not path.stat().st_size:
            raise ValueError(f"核心文件缺失或为空：{path}")
    if not any((packages / "numpy/.dylibs").glob("*.dylib")):
        raise ValueError("缺少 NumPy 动态库")
    for path in app.resolve().rglob("*"):
        if path.is_symlink() or path.match("*.sqlite*") or path.suffix == ".pyc":
            raise ValueError(f"应用包包含意外文件：{path}")
        if path == launcher or path.suffix in {".so", ".dylib"}:
            if not has_arm64(path):
                raise ValueError(f"缺少 arm64 架构：{path}")
    print("应用包结构、可执行权限及 arm64 架构检查通过。")
    if sys.platform == "darwin":
        subprocess.run(
            ["/usr/bin/codesign", "--verify", "--deep", "--strict", app.resolve()],
            check=True,
        )
        smoke(app)
    else:
        check_resources(contents)
        print("当前系统非 macOS，已跳过 Apple 代码签名验证和原生启动测试。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", type=Path)
    verify(parser.parse_args().app)
