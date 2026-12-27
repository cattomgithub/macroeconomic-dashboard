"""Build and verify the self-contained Apple silicon distribution."""

import argparse
import hashlib
import json
from pathlib import Path
import platform
import plistlib
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

from assets import prepare_assets
from verify import BACKEND, LIBRARY, verify

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
NATIVE = sys.platform == "darwin"
PYTHON = "3.12.16"
BUILD = "20261110"
PYTHON_URL = (
    f"https://github.com/astral-sh/python-build-standalone/releases/download/{BUILD}/"
    f"cpython-{PYTHON}%2B{BUILD}-aarch64-apple-darwin-install_only_stripped.tar.gz"
)
PYTHON_SHA256 = "2f11b8aa3726bdbd87dd9eb76568412faddf4f47e26913fa45d6a2e424972acd"
SIGNER = "apple-codesign-0.29.0-x86_64-unknown-linux-musl"
SIGNER_URL = (
    "https://github.com/indygreg/apple-platform-rs/releases/download/"
    f"apple-codesign/0.29.0/{SIGNER}.tar.gz"
)
SIGNER_SHA256 = "dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002"


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def download(url, digest, dest):
    with urlopen(url, timeout=120) as source, dest.open("wb") as out:
        shutil.copyfileobj(source, out)
    with dest.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != digest:
            raise ValueError(f"SHA-256 mismatch for {url}")
    return dest


def install(lock, dest, *target):
    run(sys.executable, "-m", "pip", "--disable-pip-version-check", "install",
        "--quiet", "--no-deps", "--no-compile", "--only-binary=:all:",
        "--require-hashes", "--target", dest, *target, "-r", HERE / lock)


def frontend(project, resources):
    # Stage a clean build without replacing the checkout's node_modules or dist.
    (project / "public").mkdir(parents=True)
    for name in ("package.json", "package-lock.json", "index.html", "tsconfig.json",
                 "vite.config.ts", "public/favicon.svg", "public/kubai-icons-LICENSE.txt",
                 "public/liquid-glass-LICENSE.txt", "public/world-atlas-LICENSE.txt"):
        shutil.copyfile(ROOT / name, project / name)
    shutil.copytree(ROOT / "src", project / "src")
    run("npm", "ci", "--include=dev", "--no-audit", "--no-fund", cwd=project)
    run("npm", "run", "build", cwd=project)
    prepare_assets(project, resources)
    dashboard = resources / "dashboard"
    shutil.copytree(project / "dist", dashboard / "dist")
    for name in BACKEND:
        shutil.copyfile(ROOT / name, dashboard / name)
    shutil.copyfile(HERE / "desktop.py", dashboard / "desktop.py")


def runtime(tmp, contents):
    archive = download(PYTHON_URL, PYTHON_SHA256, tmp / "python.tar.gz")
    with tarfile.open(archive) as tar:
        tar.extractall(tmp, filter="data")
    lib = tmp / "python/lib"
    frameworks = contents / "Frameworks"
    frameworks.mkdir()
    shutil.copy(lib / LIBRARY, frameworks / LIBRARY)
    resources = contents / "Resources"
    stdlib = resources / "runtime/lib/python3.12"
    # Tk depends on external frameworks. The desktop launcher uses Cocoa.
    shutil.copytree(lib / "python3.12", stdlib, ignore=shutil.ignore_patterns(
        "site-packages", "__pycache__", "*.pyc", "ensurepip", "idlelib", "tkinter",
        "_tkinter*.so", "config-3.12*", "lib2to3", "turtledemo", "test",
    ))
    deps = tmp / "dependencies"
    install("requirements.lock", deps, "--platform", "macosx_11_0_arm64",
            "--python-version", "3.12", "--implementation", "cp", "--abi", "cp312")
    shutil.copytree(deps, stdlib / "site-packages",
                    ignore=shutil.ignore_patterns("bin", "__pycache__", "*.pyc", "tests"))
    lock = (HERE / "requirements.lock").read_text(encoding="utf-8")
    (resources / "runtime-versions.txt").write_text(
        f"CPython {PYTHON} (python-build-standalone {BUILD}, macOS arm64)\n{lock}",
        encoding="utf-8",
    )


def launcher(tools, contents, version):
    info = {
        "CFBundleDevelopmentRegion": "zh_CN",
        "CFBundleDisplayName": "MacroScope",
        "CFBundleName": "MacroScope",
        "CFBundleIdentifier": "local.macroscope.dashboard",
        "CFBundleExecutable": "MacroScope",
        "CFBundleVersion": version,
        "CFBundleShortVersionString": version,
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundleIconFile": "MacroScope.icns",
        "CFBundlePackageType": "APPL",
        "LSApplicationCategoryType": "public.app-category.finance",
        "LSMinimumSystemVersion": "11.0",
        "NSHighResolutionCapable": True,
        "NSPrincipalClass": "NSApplication",
    }
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    (contents / "PkgInfo").write_bytes(b"APPL????")
    binary = contents / "MacOS/MacroScope"
    binary.parent.mkdir()
    if NATIVE:
        compiler = ["xcrun", "clang", "-arch", "arm64", "-mmacosx-version-min=11.0"]
    else:
        compiler = [tools / "ziglang/zig", "cc", "-target", "aarch64-macos.11.0"]
    run(*compiler, "-Os", "-Wall", HERE / "main.c", "-o", binary)


def sign(tools, app):
    if NATIVE:
        for item in [app / "Contents/Frameworks" / LIBRARY, app]:
            run("/usr/bin/codesign", "--force", "--sign", "-", "--timestamp=none", item)
    else:
        archive = download(SIGNER_URL, SIGNER_SHA256, tools / "codesign.tar.gz")
        with tarfile.open(archive) as tar:
            tar.extract(f"{SIGNER}/rcodesign", tools, filter="data")
        signer = tools / SIGNER / "rcodesign"
        signer.chmod(0o755)
        run(signer, "-C", "/dev/null", "sign", "--timestamp-url", "none", app)


def package(folder, output):
    # Build and test the ZIP on the destination filesystem before replacing it.
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as staging:
        archive = Path(staging) / (folder.name + ".zip")
        with ZipFile(archive, "w", ZIP_DEFLATED) as zipped:
            for path in sorted(folder.rglob("*")):
                if path.is_symlink():
                    raise ValueError(f"Unexpected symlink: {path}")
                executable = path.name == "MacroScope" or path.suffix in {".so", ".dylib"}
                path.chmod(0o755 if path.is_dir() or executable else 0o644)
                zipped.write(path, path.relative_to(folder.parent))
        unpacked = Path(staging) / "check"
        if NATIVE:
            run("/usr/bin/ditto", "-x", "-k", archive, unpacked)
        else:
            run("unzip", "-q", archive, "-d", unpacked)
        verify(unpacked / folder.name / "MacroScope.app")
        with archive.open("rb") as file:
            checksum = hashlib.file_digest(file, "sha256").hexdigest()
        sidecar = archive.with_suffix(".zip.sha256")
        sidecar.write_text(f"{checksum}  {archive.name}\n", encoding="ascii")
        for file in (archive, sidecar):
            file.chmod(0o644)
            print(file.replace(output / file.name))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "releases",
                        help="destination for ZIP and SHA-256 (default: releases/)")
    args = parser.parse_args()
    if sys.version_info < (3, 12):
        parser.error("Use CPython 3.12 or newer with pip.")
    if (sys.platform, platform.machine()) not in {("darwin", "arm64"), ("linux", "x86_64")}:
        parser.error("Build on an Apple silicon Mac or x86_64 Linux.")
    for tool in ["npm", "xcrun" if NATIVE else "unzip"]:
        if not shutil.which(tool):
            parser.error(f"Required tool not found: {tool}")
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        parser.error("Set package.json version to a numeric x.y.z release.")
    requirements_hash = hashlib.sha256((ROOT / "requirements.txt").read_bytes()).hexdigest()
    if f"# requirements.txt sha256:{requirements_hash}" not in (HERE / "requirements.lock").read_text():
        parser.error("requirements.txt changed. Refresh scripts/macos/requirements.lock (docs/macos.md).")
    with tempfile.TemporaryDirectory(prefix="macroscope-") as scratch:
        tmp = Path(scratch)
        folder = tmp / f"MacroScope-{version}-macOS-arm64"
        app = folder / "MacroScope.app"
        contents = app / "Contents"
        tools = tmp / "tools"
        print("[1/4] Building dashboard and resources", flush=True)
        install("tools.lock", tools)
        sys.path.insert(0, str(tools))
        frontend(tmp / "frontend", contents / "Resources")
        print("[2/4] Installing embedded Python and arm64 wheels", flush=True)
        runtime(tmp, contents)
        print("[3/4] Compiling and signing MacroScope.app", flush=True)
        launcher(tools, contents, version)
        sign(tools, app)
        notes = (HERE / "usage.txt").read_text(encoding="utf-8")
        (folder / "使用说明.txt").write_text(notes.replace("{version}", version), encoding="utf-8")
        print("[4/4] Packaging and verifying the extracted app", flush=True)
        package(folder, args.output.resolve())


if __name__ == "__main__":
    main()
