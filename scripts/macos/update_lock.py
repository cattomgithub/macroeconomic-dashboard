"""Refresh macOS wheels from requirements.txt with CPython 3.12 and pip 23+.

Run on macOS when updating dependencies. pip uses the host for environment
markers even when the wheel platform is supplied.
"""

import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlsplit


def main():
    here = Path(__file__).resolve().parent
    requirements = here.parents[1] / "requirements.txt"
    if sys.platform != "darwin" or sys.version_info[:2] != (3, 12):
        sys.exit("Resolve wheel environment markers with CPython 3.12 on macOS.")
    report = subprocess.check_output([
        sys.executable, "-m", "pip", "--isolated", "--disable-pip-version-check",
        "install", "--dry-run", "--ignore-installed", "--quiet", "--report", "-",
        "--index-url", "https://pypi.org/simple", "--only-binary=:all:",
        "--platform", "macosx_11_0_arm64", "--python-version", "3.12",
        "--implementation", "cp", "--abi", "cp312",
        "-r", str(requirements),
        "tzdata", "pyobjc-core==13.1", "pyobjc-framework-Cocoa==13.1",
    ])
    lines = []
    for package in json.loads(report)["install"]:
        download = package["download_info"]
        url = urlsplit(download["url"])
        if url.hostname != "files.pythonhosted.org" or not url.path.endswith(".whl"):
            raise ValueError(f"Expected a PyPI wheel for {package['metadata']['name']}")
        meta = package["metadata"]
        name = re.sub(r"[-_.]+", "-", meta["name"]).lower()
        digest = download["archive_info"]["hashes"]["sha256"]
        lines.append(f"{name}=={meta['version']} --hash=sha256:{digest}\n")
    (here / "requirements.lock").write_text(
        "# macOS 11+ arm64, CPython 3.12. Includes tzdata and the Cocoa launcher.\n"
        "# After editing requirements.txt, run python3.12 scripts/macos/update_lock.py\n"
        f"# requirements.txt sha256:{hashlib.sha256(requirements.read_bytes()).hexdigest()}\n"
        + "".join(sorted(lines)),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
