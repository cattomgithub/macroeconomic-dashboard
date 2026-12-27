import gzip
import json
import math
import os
import re
import sqlite3
from calendar import monthrange
from contextlib import contextmanager
from datetime import date, datetime, timezone
from pathlib import Path

from catalog import DERIVED, METRICS

ROOT = Path(__file__).resolve().parent
DB = os.getenv("MACRO_DB", str(ROOT / "macro.sqlite"))
SEED = ROOT / "snapshot.json.gz"


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def cutoff(years=5):
    today = date.today()
    return date(today.year - years, today.month, 1)


def period_date(p, freq):
    if freq == "Q" and re.fullmatch(r"\d{4}-Q[1-4]", p):
        return date(int(p[:4]), int(p[-1]) * 3 - 2, 1)
    if freq == "M" and re.fullmatch(r"\d{4}-\d\d", p):
        return date.fromisoformat(p + "-01")
    if freq == "A" and re.fullmatch(r"\d{4}", p):
        return date(int(p), 1, 1)
    if freq in ("D", "W") and re.fullmatch(r"\d{4}-\d\d-\d\d", p):
        return date.fromisoformat(p)
    raise ValueError("统计期与指标频率不符")


def validate(k, p, value, pub=None):
    if k not in METRICS or k in DERIVED:
        raise ValueError("指标代码无效或属于计算项")
    freq = METRICS[k]["freq"]
    try:
        d = period_date(p, freq)
    except ValueError as e:
        fmt = {"M": "YYYY-MM", "Q": "YYYY-Q1 至 YYYY-Q4", "A": "YYYY"}
        raise ValueError(
            f"统计期无效，请按 {fmt.get(freq, 'YYYY-MM-DD')} 填写"
        ) from e
    try:
        published = date.fromisoformat(pub) if pub else None
    except ValueError as e:
        raise ValueError("发布日期无效，请按 YYYY-MM-DD 填写或留空") from e
    if d > date.today() or (published and published > date.today()):
        raise ValueError("日期不能晚于今天")
    if k in {"US_fed", "US_tga"} and d.weekday() != 2:
        raise ValueError("美联储周度余额须用周三观测日期")
    try:
        v = float(value)
    except ValueError as e:
        raise ValueError("数值无效，请填写数字，百分数不带 % 号") from e
    if not math.isfinite(v) or abs(v) > 1000000:
        raise ValueError("数值无效，请填写 -1000000 到 1000000 之间的数字")
    if (
        "PMI" in METRICS[k]["name"] or "失业率" in METRICS[k]["name"]
    ) and not 0 <= v <= 100:
        raise ValueError("超出 0–100 范围")
    if k in ("GL_gold", "GL_copper") and v <= 0:
        raise ValueError("金属价格必须大于零")
    return round(v, 8)


@contextmanager
def connect():
    db = sqlite3.connect(DB, timeout=15)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def init():
    with connect() as db:
        db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS obs(
          id TEXT, period TEXT, value REAL, manual INTEGER, published TEXT,
          source TEXT, stamp TEXT, PRIMARY KEY(id,period,manual));
        CREATE TABLE IF NOT EXISTS history AS SELECT * FROM obs WHERE 0;
        CREATE TABLE IF NOT EXISTS checks(id TEXT PRIMARY KEY, stamp TEXT, error TEXT);
        CREATE TRIGGER IF NOT EXISTS revise BEFORE UPDATE ON obs
        BEGIN INSERT INTO history VALUES(OLD.id, OLD.period, OLD.value, OLD.manual,
              OLD.published, OLD.source, OLD.stamp); END;
        """)
        # Upgrade an existing dashboard without overwriting a single cached or
        # imported observation. User-supplied rows remain a separate layer.
        if SEED.exists():
            existing = {
                row[0]
                for row in db.execute("SELECT DISTINCT id FROM obs WHERE manual=0")
            }
            if all(k in existing for k, m in METRICS.items() if m["mode"] == "auto"):
                return
            with gzip.open(SEED, "rt") as f:
                seed = json.load(f)
            for k, rows in seed["data"].items():
                if k not in existing:
                    save(db, k, rows, seed.get("checked", {}).get(k, seed["stamp"]))


def save(db, k, rows, stamp, manual=False):
    clean = {}
    for row in rows:
        p, v, pub, link = (list(row) + [None, None])[:4]
        value = validate(k, p, v, pub)
        if p in clean and value != clean[p][2]:
            raise ValueError(f"{p} 的同一来源返回冲突值")
        clean[p] = (k, p, value, int(manual), pub, link, stamp)
    if not clean:
        raise ValueError("来源未返回有效记录")
    before = db.total_changes
    db.executemany(
        """
      INSERT INTO obs VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(id,period,manual) DO UPDATE SET value=excluded.value,
         published=excluded.published,source=excluded.source,stamp=excluded.stamp
      WHERE value!=excluded.value OR published IS NOT excluded.published
         OR (manual=1 AND source IS NOT excluded.source)
    """,
        clean.values(),
    )
    changed = db.total_changes - before
    if not manual:
        db.execute("INSERT OR REPLACE INTO checks VALUES(?,?,NULL)", (k, stamp))
    return changed


def records(db, k, details=False):
    if k in DERIVED:
        inputs, calculate = DERIVED[k]
        series = [{r["period"]: r for r in records(db, key, True)} for key in inputs]
        # Join on calendar observation, even for a daily input to a weekly
        # formula. Filling holidays or taking independent last values is unsafe.
        result = []
        for period in sorted(set.intersection(*(set(s) for s in series))):
            parts = [s[period] for s in series]
            value = calculate(*(r["value"] for r in parts))
            if value is None:
                continue
            result.append(
                dict(
                    id=k,
                    period=period,
                    value=round(value, 8),
                    published=None,
                    stamp=max(r["stamp"] for r in parts),
                    manual=int(any(r["manual"] for r in parts)),
                    source=" / ".join(
                        r["source"] if r["manual"] else METRICS[r["id"]]["source"]
                        for r in parts
                    ),
                )
            )
    else:
        fields = "*" if details else "period, value, manual"
        rows = db.execute(
            f"""SELECT {fields} FROM obs WHERE id=? AND
          (manual=0 OR NOT EXISTS (SELECT 1 FROM obs b WHERE b.id=obs.id AND
           obs.period=b.period AND b.manual=0)) ORDER BY period""",
            (k,),
        )
        return [dict(r) if details else list(r) for r in rows]
    return (
        result if details else [[r["period"], r["value"], r["manual"]] for r in result]
    )


def section_records(db, k, section):
    """Share record selection between the detail tabs and their CSV exports."""
    if section == "rows":
        return records(db, k, True)
    if section == "imports":
        query = "SELECT * FROM obs WHERE id=? AND manual=1 ORDER BY period DESC"
    elif section == "history":
        query = "SELECT * FROM history WHERE id=? ORDER BY stamp DESC, rowid DESC"
    else:
        raise ValueError("未知记录类型")
    return [dict(row) for row in db.execute(query, (k,))]


# Observation age is independent of HTTP success and refresh timestamps.
# These are conservative review thresholds, not promised release dates.
MAX_LAG = {"D": 7, "W": 14, "M": 62, "Q": 105, "A": 395}
LAG_OVERRIDE = {"GB_unemp": 95, "GL_usdjpy": 11, "GL_eurusd": 11, "GB_rate": 11}


def freshness(k, rows, today):
    meta = METRICS[k]
    if not rows or meta["mode"] == "ended":
        return None
    freq = meta["freq"]
    day = period_date(rows[-1][0], freq)
    if freq in ("M", "Q", "A"):
        month = day.month + {"M": 0, "Q": 2, "A": 11}[freq]
        day = day.replace(month=month, day=monthrange(day.year, month)[1])
    lag = max((today - day).days, 0)
    limit = LAG_OVERRIDE.get(k, MAX_LAG[freq])
    return {"days": lag, "limit": limit, "stale": lag > limit}


def dashboard():
    with connect() as db:
        db.execute("BEGIN")
        checks = {r["id"]: dict(r) for r in db.execute("SELECT * FROM checks")}
        manual = {
            r[0]: r[1]
            for r in db.execute(
                "SELECT id,max(stamp) FROM obs WHERE manual=1 GROUP BY id"
            )
        }
        data = {}
        today = date.today()
        for k, meta in METRICS.items():
            deps = DERIVED[k][0] if k in DERIVED else [k]
            stamps = [
                max(checks.get(i, {}).get("stamp") or "", manual.get(i) or "")
                for i in deps
            ]
            error = next(
                (
                    checks[i]["error"]
                    for i in deps
                    if i in checks and checks[i]["error"]
                ),
                None,
            )
            rows = records(db, k)
            data[k] = {
                **meta,
                "rows": rows,
                "inputs": deps if k in DERIVED else [],
                "freshness": freshness(k, rows, today),
                "stamp": min(stamps),
                "error": error,
            }
        return data
