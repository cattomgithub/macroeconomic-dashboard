"""Build the app icon and frontend notices from the current checkout."""

import json
from pathlib import Path
import struct
from xml.etree import ElementTree


def _chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">4sI", tag, len(data) + 8) + data


def _icon(source: Path) -> bytes:
    # The build installs this wheel in its temporary tools directory.
    from resvg_py import svg_to_bytes

    # Inset the original mark by 1/12 of the canvas on each side.
    mark = ElementTree.parse(source).getroot()
    mark.attrib.update(x="1", y="1", width="10", height="10")
    canvas = ElementTree.Element(mark.tag, viewBox="0 0 12 12")
    canvas.append(mark)
    svg = ElementTree.tostring(canvas, encoding="unicode")

    # Several standard and Retina representations share the same PNG.
    sizes = {
        16: (b"icp4",),
        32: (b"icp5", b"ic11"),
        64: (b"icp6", b"ic12"),
        128: (b"ic07",),
        256: (b"ic08", b"ic13"),
        512: (b"ic09", b"ic14"),
        1024: (b"ic10",),
    }
    chunks = []
    for size, tags in sizes.items():
        png = svg_to_bytes(
            svg_string=svg, width=size, height=size, skip_system_fonts=True
        )
        chunks.extend(_chunk(tag, png) for tag in tags)
    return _chunk(b"icns", b"".join(chunks))


def _notices(project: Path) -> str:
    sections = ["MacroScope — Frontend third-party licenses and notices"]
    lock = json.loads((project / "package-lock.json").read_text(encoding="utf-8"))
    prefixes = ("license", "licence", "notice", "copying")
    for key, meta in sorted(lock["packages"].items()):
        # Tailwind is a build dependency whose CSS ships with the app.
        if not key or (meta.get("dev") and key != "node_modules/tailwindcss"):
            continue
        name = key.rsplit("node_modules/", 1)[-1]
        texts = []
        for path in sorted((project / key).iterdir()):
            if path.is_file() and path.name.lower().startswith(prefixes):
                texts.append(path.read_text(encoding="utf-8").strip())
            elif path.is_dir() and path.name.lower() == "licenses":
                for file in sorted(path.rglob("*")):
                    if file.is_file():
                        content = file.read_text(encoding="utf-8").strip()
                        texts.append(file.name + "\n" + content)
        if not texts:
            raise ValueError(f"Missing frontend license for {name}")
        heading = f"{name}  {meta['version']}  ({meta['license']})"
        sections.append("\n\n".join([heading, *texts]))
    for path in sorted((project / "dist").glob("*-LICENSE.txt")):
        sections.append(path.name + "\n\n" + path.read_text(encoding="utf-8").strip())
    return ("\n\n" + "=" * 72 + "\n\n").join(sections) + "\n"


def prepare_assets(project: Path, resources: Path) -> None:
    """Generate bundle resources after npm ci and the frontend build."""
    resources.mkdir(parents=True, exist_ok=True)
    (resources / "MacroScope.icns").write_bytes(_icon(project / "public/favicon.svg"))
    (resources / "THIRD-PARTY-NOTICES.txt").write_text(
        _notices(project), encoding="utf-8"
    )
