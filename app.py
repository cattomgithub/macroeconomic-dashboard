import csv
import hashlib
import io
import json
import threading
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import asynccontextmanager, nullcontext

import httpx
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from catalog import DERIVED, GROUPS, METRICS, REGIONS
from sources import providers
from storage import (
    ROOT,
    connect,
    cutoff,
    dashboard,
    init,
    now,
    period_date,
    save,
    section_records,
    validate,
)


@asynccontextmanager
async def lifespan(app):
    init()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(GZipMiddleware, minimum_size=2048, compresslevel=4)
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"]
)
lock = threading.Lock()
job = {
    "running": False,
    "done": 0,
    "total": 0,
    "errors": {},
    "unquoted": [],
    "region": "ALL",
}


@app.middleware("http")
async def local_write(req: Request, call_next):
    if req.method == "POST" and req.headers.get("x-macro") != "local":
        return Response(status_code=403)
    return await call_next(req)


@app.get("/api/dashboard")
def overview():
    return {"metrics": dashboard(), "groups": GROUPS, "job": job}


SECTIONS = ("rows", "imports", "history")


@app.get("/api/series/{k}")
def series(k: str):
    if k not in METRICS:
        raise HTTPException(404, "指标不存在")
    with connect() as db:
        return {section: section_records(db, k, section) for section in SECTIONS}


def collect(keys, provider):
    with connect() as db:
        latest = [
            db.execute(
                "SELECT max(period) FROM obs WHERE manual=0 AND id=?", (k,)
            ).fetchone()[0]
            for k in keys
        ]
    start = cutoff()
    if all(latest):
        last = min(period_date(p, METRICS[k]["freq"]) for k, p in zip(keys, latest))
        start = max(start, last.replace(year=last.year - 1, day=1))
    values = provider(start)
    return {
        k: [
            r
            for r in values.get(k, [])
            if period_date(r[0], METRICS[k]["freq"]) >= start
        ]
        for k in keys
    }


def refresh_error(exc):
    if isinstance(exc, (TimeoutError, httpx.TimeoutException)):
        reason = "请求超时，请稍后重试"
    elif isinstance(exc, (ConnectionError, httpx.RequestError)):
        reason = "无法连接数据源，请检查网络后重试"
    elif isinstance(exc, httpx.HTTPStatusError):
        reason = "数据源暂时无法提供数据，请稍后重试"
    elif isinstance(exc, ValueError):
        # Collectors provide specific, localized explanations for changed series.
        detail = str(exc)
        reason = detail if any("一" <= c <= "鿿" for c in detail) else "数据格式异常，请核对来源"
    else:
        reason = "暂时无法读取数据，请稍后重试或核对来源"
    return "更新失败，已保留原数据 · " + reason[:90]


def refresh(tasks):
    try:
        with ThreadPoolExecutor(6) as pool:
            futures = {pool.submit(collect, ks, fn): ks for ks, fn in tasks}
            for f in as_completed(futures):
                for k in futures[f]:
                    try:
                        batch = f.result()
                        rows = batch[k]
                        with connect() as db:
                            # A valid auction announcement can quote just one tenor.
                            # No operation is different from a failed or empty feed.
                            if (
                                not rows
                                and k in {"CN_repo7", "CN_repo_on"}
                                and any(batch.values())
                            ):
                                db.execute(
                                    "INSERT OR REPLACE INTO checks VALUES(?,?,NULL)",
                                    (k, now()),
                                )
                                job["unquoted"].append(k)
                                continue
                            last = db.execute(
                                "SELECT max(period) FROM obs WHERE id=? AND manual=0",
                                (k,),
                            ).fetchone()[0]
                            if last and rows and max(row[0] for row in rows) < last:
                                raise ValueError("源数据早于缓存")
                            save(db, k, rows, now())
                    except Exception as e:
                        msg = refresh_error(e)
                        with connect() as db:
                            db.execute(
                                "INSERT INTO checks VALUES(?,NULL,?) ON CONFLICT(id) DO UPDATE SET error=excluded.error",
                                (k, msg),
                            )
                        job["errors"][k] = msg
                    finally:
                        job["done"] += 1
    finally:
        job["running"] = False
        lock.release()


@app.post("/api/refresh")
def start_refresh(region: str = "ALL"):
    if region not in REGIONS + ["ALL"]:
        raise HTTPException(400, "地区无效")
    if not lock.acquire(False):
        raise HTTPException(409, "正在更新数据")
    selected = {
        k for k, m in METRICS.items() if region == "ALL" or m["region"] == region
    }
    # Cross-market spreads depend on national bond series. Refresh their
    # components without also writing unrelated members of the same feed.
    for k, (inputs, _) in DERIVED.items():
        if k in selected:
            selected.update(inputs)
    tasks = [
        ([k for k in ks if k in selected], fn)
        for ks, fn in providers()
        if selected.intersection(ks)
    ]
    job.update(
        running=True,
        done=0,
        total=sum(len(ks) for ks, _ in tasks),
        errors={},
        unquoted=[],
        region=region,
    )
    threading.Thread(target=refresh, args=(tasks,), daemon=True).start()
    return job


@app.get("/api/job")
def progress():
    return job


def parse_csv(text, db=None):
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not {"id", "period", "value"}.issubset(reader.fieldnames or []):
        raise ValueError("缺少 id、period 或 value 列，请使用模板")
    out = []
    seen = set()
    with (nullcontext(db) if db is not None else connect()) as db:
        for i, row in enumerate(reader, 2):
            try:
                k, p, v = [
                    (row.get(c) or "").strip() for c in ("id", "period", "value")
                ]
                if not v:
                    continue
                pub = row.get("published") or None
                source = (row.get("source") or "手动导入").strip()
                if source.startswith(("=", "+", "-", "@")) or len(source) > 250:
                    raise ValueError("来源名称不合法")
                if (k, p) in seen:
                    raise ValueError("同一指标和统计期重复")
                seen.add((k, p))
                value = validate(k, p, v, pub)
                existing = {
                    r["manual"]: r
                    for r in db.execute(
                        "SELECT manual,value,published,source FROM obs WHERE id=? AND period=?",
                        (k, p),
                    )
                }
                manual = existing.get(1)
                action = "新增"
                if manual is not None:
                    previous = (manual["value"], manual["published"], manual["source"])
                    action = "无变化" if previous == (value, pub, source) else "更新"
                out.append(
                    dict(
                        id=k,
                        period=p,
                        value=value,
                        published=pub,
                        source=source,
                        action=action,
                        previous=manual["value"] if manual is not None else None,
                        previous_source=manual["source"] if manual is not None else None,
                        previous_published=manual["published"] if manual is not None else None,
                        public=existing[0]["value"] if 0 in existing else None,
                    )
                )
            except ValueError as e:
                raise ValueError(f"第 {i} 行：{e}") from e
    if not out:
        raise ValueError("没有可导入的数值")
    return out


@app.post("/api/import")
async def upload(request: Request, response: Response, commit: bool = False):
    data = await request.body()
    if len(data) > 3_000_000:
        raise HTTPException(413, "文件不可超过 3 MB")
    try:
        text = data.decode("utf-8-sig")
        with connect() as db:
            # Reserve the writer before re-checking the preview, so no other
            # import or public-data refresh can change it before the write.
            db.execute("BEGIN IMMEDIATE" if commit else "BEGIN")
            rows = parse_csv(text, db)
            payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
            etag = '"' + hashlib.sha256(payload.encode()).hexdigest()[:32] + '"'
            if not commit:
                response.headers["ETag"] = etag
                return rows
            expected = request.headers.get("if-match")
            if expected is not None and expected != etag:
                raise HTTPException(412, "预览后数据已变化，请重新选择文件并核对。")
            grouped = defaultdict(list)
            for r in rows:
                if r["action"] != "无变化":
                    grouped[r["id"]].append(
                        (r["period"], r["value"], r["published"], r["source"])
                    )
            for k, vals in grouped.items():
                save(db, k, vals, now(), True)
    except UnicodeDecodeError as e:
        raise HTTPException(400, "无法识别文件编码，请另存为 UTF-8 CSV 后重试") from e
    except csv.Error as e:
        raise HTTPException(400, "无法解析 CSV，请检查分隔符、引号和字段长度") from e
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return rows


@app.get("/api/export")
def export(ids: str = "", template: bool = False, after: str = "", section: str = "rows"):
    keys = ids.split(",") if ids else list(METRICS)
    if any(k not in METRICS for k in keys):
        raise HTTPException(400, "无效指标")
    if section not in SECTIONS:
        raise HTTPException(400, "未知记录类型")
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(
        [
            "id",
            "period",
            "value",
            "published",
            "source",
            "name",
            "unit",
            "frequency",
            "manual",
            "fetched",
            "url",
        ]
    )
    header_end = buf.tell()
    with connect() as db:
        for k in keys:
            m = METRICS[k]
            if template:
                if m["mode"] != "derived":
                    w.writerow([k, "", "", "", "", m["name"], m["unit"], m["freq"]])
            else:
                for r in section_records(db, k, section):
                    if (
                        after
                        and period_date(r["period"], m["freq"]).isoformat() < after
                    ):
                        continue
                    w.writerow(
                        [
                            k,
                            r["period"],
                            r["value"],
                            r["published"],
                            r["source"]
                            if r["manual"] or m["mode"] == "derived"
                            else m["source"],
                            m["name"],
                            m["unit"],
                            m["freq"],
                            r["manual"],
                            r["stamp"],
                            (r["source"] or m["url"])
                            if not r["manual"] and m["mode"] != "derived"
                            else "",
                        ]
                    )
    if buf.tell() == header_end:
        return Response(status_code=204)
    name = "template" if template else "macro" if section == "rows" else "macro-" + section
    return Response(
        "\ufeff" + buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{name}.csv"'},
    )


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True))
