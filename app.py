import csv
import io
import threading
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import asynccontextmanager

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
    records,
    save,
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


@app.get("/api/series/{k}")
def series(k: str):
    if k not in METRICS:
        raise HTTPException(404, "指标不存在")
    with connect() as db:
        return dict(
            rows=records(db, k, True),
            history=[
                dict(r)
                for r in db.execute(
                    "SELECT * FROM history WHERE id=? ORDER BY stamp DESC", (k,)
                )
            ],
            imports=[
                dict(r)
                for r in db.execute(
                    "SELECT * FROM obs WHERE id=? AND manual=1 ORDER BY period DESC",
                    (k,),
                )
            ],
        )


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
                        msg = str(e) if isinstance(e, ValueError) else type(e).__name__
                        msg = "更新失败，已保留原数据 · " + msg[:90]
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


def parse_csv(text):
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not {"id", "period", "value"}.issubset(reader.fieldnames or []):
        raise ValueError("缺少 id、period 或 value 列，请使用模板")
    out = []
    seen = set()
    with connect() as db:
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
                found = db.execute(
                    "SELECT manual FROM obs WHERE id=? AND period=? ORDER BY manual LIMIT 1",
                    (k, p),
                ).fetchone()
                out.append(
                    dict(
                        id=k,
                        period=p,
                        value=value,
                        published=pub,
                        source=source,
                        action="新增"
                        if not found
                        else "更新手动值"
                        if found[0]
                        else "保留公开值",
                    )
                )
            except ValueError as e:
                raise ValueError(f"第 {i} 行：{e}") from e
    if not out:
        raise ValueError("没有可导入的数值")
    return out


@app.post("/api/import")
async def upload(request: Request, commit: bool = False):
    data = await request.body()
    if len(data) > 3_000_000:
        raise HTTPException(413, "文件不可超过 3 MB")
    try:
        rows = parse_csv(data.decode("utf-8-sig"))
    except (ValueError, csv.Error) as e:
        raise HTTPException(400, str(e)) from e
    if commit:
        grouped = defaultdict(list)
        for r in rows:
            grouped[r["id"]].append(
                (r["period"], r["value"], r["published"], r["source"])
            )
        with connect() as db:
            for k, vals in grouped.items():
                save(db, k, vals, now(), True)
    return rows


@app.get("/api/export")
def export(ids: str = "", template: bool = False, after: str = ""):
    keys = ids.split(",") if ids else list(METRICS)
    if any(k not in METRICS for k in keys):
        raise HTTPException(400, "无效指标")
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
    with connect() as db:
        for k in keys:
            m = METRICS[k]
            if template:
                if m["mode"] != "derived":
                    w.writerow([k, "", "", "", "", m["name"], m["unit"], m["freq"]])
            else:
                for r in records(db, k, True):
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
    name = "template" if template else "macro"
    return Response(
        "\ufeff" + buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{name}.csv"'},
    )


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True))
