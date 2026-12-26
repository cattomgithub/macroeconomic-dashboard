"""Run the production build against a disposable snapshot database."""

import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn

if not Path("dist/index.html").is_file():
    sys.exit("请先执行 npm run build")

with TemporaryDirectory(prefix="macroscope-ui-") as tmp:
    os.environ["MACRO_DB"] = str(Path(tmp) / "test.sqlite")
    uvicorn.run(
        "app:app",
        app_dir=".",
        host="127.0.0.1",
        port=int(sys.argv[1]),
        log_level="warning",
    )
