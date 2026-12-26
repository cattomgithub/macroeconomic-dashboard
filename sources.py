"""Independent, read-only public data providers. Values are in display units."""

import csv
import io
import re
import ssl
import zipfile
from datetime import date
from urllib.parse import urljoin

import httpx
import openpyxl
import pandas as pd
from lxml import html

from catalog import METRICS, SOURCES

client = httpx.Client(
    verify=ssl.create_default_context(), follow_redirects=True, timeout=18
)


def get(url):
    response = client.get(url)
    response.raise_for_status()
    return response


def quarter(d):
    return f"{d.year}-Q{(d.month - 1) // 3 + 1}"


def fred(k, start):
    symbol = METRICS[k]["source"].split()[-1]
    res = get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + symbol)
    values = pd.read_csv(
        io.BytesIO(res.content), index_col=0, parse_dates=True, na_values=["."]
    )[symbol].dropna()
    if k in ("US_cpi", "US_pce", "US_core", "US_wage", "US_yoy"):
        values = 100 * (values / values.shift(freq=pd.DateOffset(years=1)) - 1)
    if k == "US_jobs":
        values = (values - values.shift(freq=pd.DateOffset(months=1))) / 10
    fmt = METRICS[k]["freq"]
    return {
        k: [
            (
                quarter(d)
                if fmt == "Q"
                else d.strftime("%Y-%m" if fmt == "M" else "%Y-%m-%d"),
                v,
            )
            for d, v in values.dropna().items()
            if d.date() >= start
        ]
    }


def supercore(start):
    page = get(
        "https://www.frbsf.org/wp-content/uploads/chart4-yoy-supercore-pce-contributions.csv"
    )
    df = pd.read_csv(io.BytesIO(page.content), index_col="date")
    assert len(df.columns) == 5 and "Health Care" in df
    return {
        "US_super": [
            (d[:7], v) for d, v in df.sum(axis=1, skipna=False).dropna().items()
        ]
    }


def eurostat(k, start):
    filters = {
        "EA_gdp": "namq_10_gdp?unit=CLV_PCH_PRE&s_adj=SCA&na_item=B1GQ",
        "EA_yoy": "namq_10_gdp?unit=CLV_PCH_SM&s_adj=SCA&na_item=B1GQ",
        "EA_unemp": "une_rt_m?age=TOTAL&sex=T&s_adj=SA&unit=PC_ACT",
    }
    url = (
        "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"
        + filters[k]
        + "&geo=EA21"
    )
    data = get(url).json()
    assert data["id"][-1] == "time" and all(n == 1 for n in data["size"][:-1])
    return {
        k: [
            (p, data["value"][str(i)], None, url)
            for p, i in data["dimension"]["time"]["category"]["index"].items()
            if str(i) in data["value"]
        ]
    }


ECB = {
    "HICP/M.U2.N.000000+XEF000.4D0.ANR": {"000000": "EA_cpi", "XEF000": "EA_core"},
    "INW/Q.U2.N.INWR.000000.4F0.GY.IX": {"INWR": "EA_wage"},
    "IRS/M.DE+IT.L.L40.CI.0000.EUR.N.Z": {"DE": "EA_10y", "IT": "EA_it"},
    "FM/D.U2.EUR.4F.KR.DFR.LEV": {"DFR": "EA_rate"},
}


def ecb(path, start):
    url = (
        "https://data-api.ecb.europa.eu/service/data/"
        + path
        + "?format=csvdata&startPeriod="
        + start.isoformat()
    )
    if path.startswith("INW"):
        url = url.split("&startPeriod")[0]
    rows = list(csv.DictReader(io.StringIO(get(url).text)))
    return {
        k: [
            (r["TIME_PERIOD"], r["OBS_VALUE"], None, url)
            for r in rows
            if key in r["KEY"].split(".") and r["OBS_VALUE"]
        ]
        for key, k in ECB[path].items()
    }


def japan_gdp(start):
    root = SOURCES["日本内阁府"]
    link = html.fromstring(get(root).content).xpath(
        '//a[contains(@href,"gdemenuea")]/@href'
    )[0]
    links = html.fromstring(get(urljoin(root, link)).content).xpath("//a/@href")
    result = {}
    for code, pat in [("JP_gdp", "/nritu-jk"), ("JP_yoy", "/ritu-jg")]:
        url = urljoin(
            root, next(link for link in links if pat in link and link.endswith(".csv"))
        )
        result[code] = []
        for r in csv.reader(
            io.StringIO(get(url).content.decode("cp932", errors="replace"))
        ):
            if not r:
                continue
            m = re.fullmatch(r"(?:(\d{4})/)?(1|4|7|10)-\d+\.", r[0].replace(" ", ""))
            if m:
                if m[1]:
                    year = m[1]
                if r[1].strip():
                    result[code].append(
                        (year + "-Q" + str(int(m[2]) // 3 + 1), float(r[1]), None, url)
                    )
    return result


def japan_cpi(tokyo, start):
    ident = "000040482975" if tokyo else "000040482953"
    url = (
        "https://www.e-stat.go.jp/stat-search/file-download?statInfId="
        + ident
        + "&fileKind=1"
    )
    rows = list(
        csv.reader(io.StringIO(get(url).content.decode("cp932", errors="replace")))
    )
    assert rows[1][1:3] == ["All items", "All items, less fresh food"]
    return {
        k: [
            (r[0][:4] + "-" + r[0][4:], r[i], None, url)
            for r in rows
            if r and re.fullmatch(r"\d{6}", r[0]) and r[i].strip() not in ("", "-", "…")
        ]
        for k, i in ([("JP_tokyo", 2)] if tokyo else [("JP_cpi", 1), ("JP_core", 2)])
    }


def japan_bonds(start):
    base = "https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/"
    result = {"JP_10y": [], "JP_30y": []}
    for part in ("historical/jgbcme_all.csv", "jgbcme.csv"):
        rows = csv.reader(
            io.StringIO(get(base + part).content.decode("cp932", errors="ignore"))
        )
        header = next(row for row in rows if row and row[0] == "Date")
        for r in rows:
            if not r or not re.fullmatch(r"\d{4}/\d{1,2}/\d{1,2}", r[0]):
                continue
            d = date(*map(int, r[0].split("/")))
            if d >= start:
                for year in ("10", "30"):
                    v = r[header.index(year + "Y")]
                    if v.strip() not in ("", "-"):
                        result["JP_" + year + "y"].append((d.isoformat(), v))
    return result


def japan_policy(start):
    z = zipfile.ZipFile(
        io.BytesIO(get("https://data.bis.org/static/bulk/WS_CBPOL_csv_col.zip").content)
    )
    with z.open(z.namelist()[0]) as f:
        rows = csv.reader(io.TextIOWrapper(f, encoding="utf-8-sig"))
        header = next(rows)
        row = next(r for r in rows if r[0] == "D" and r[2] == "JP")
        return {
            "JP_rate": [
                (d, v)
                for d, v in zip(header, row)
                if len(d) == 10 and d[:2] == "20" and v
            ]
        }


def tankan(start):
    site = SOURCES["日本银行"]
    link = html.fromstring(get(site).content).xpath(
        '//a[contains(@href,"/tka") and contains(@href,"zip")]/@href'
    )[0]
    end = re.search(r"tka(\d\d)(\d\d)", link)
    y, m = 2000 + int(end[1]), int(end[2])
    data = []
    while date(y, m, 1) >= start:
        url = urljoin(
            site,
            f"/en/statistics/tk/gaiyo/{y - (y - 1) % 5}/tka{y % 100:02d}{m:02d}.zip",
        )
        try:
            z = zipfile.ZipFile(io.BytesIO(get(url).content))
            book = openpyxl.load_workbook(
                io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith("xlsx")))),
                data_only=True,
                read_only=True,
            )
            row = next(
                r
                for r in book.worksheets[0].values
                if str(r[0]).strip() == "Manufacturing"
            )
            data.append((f"{y}-Q{m // 3}", row[4], None, url))
        except Exception:
            if not data:
                raise
        if m == 3:
            y, m = y - 1, 12
        else:
            m -= 3
    return {"JP_tankan": data}


EAST = {
    "RPT_ECONOMY_PMI": ("REPORT_DATE", {"CN_mfg": "MAKE_INDEX"}),
    "RPT_ECONOMY_CPI": ("REPORT_DATE", {"CN_cpi": "NATIONAL_SAME"}),
    "RPT_ECONOMY_PPI": ("REPORT_DATE", {"CN_ppi": "BASE_SAME"}),
    "RPTA_WEB_RATE": ("TRADE_DATE", {"CN_rate": "LPR1Y", "CN_lpr5": "LPR5Y"}),
    "RPTA_WEB_TREASURYYIELD": (
        "SOLAR_DATE",
        {"CN_10y": "EMM00166466", "CN_30y": "EMM00166469"},
    ),
}


def east(report, start):
    col, fields = EAST[report]
    n = 10 if col == "SOLAR_DATE" else 7
    output = {k: [] for k in fields}
    for page in range(1, 6):
        url = (
            "https://datacenter-web.eastmoney.com/api/data/v1/get?reportName="
            + report
            + "&columns=ALL&sortColumns="
            + col
            + "&sortTypes=-1&pageSize=500&pageNumber="
            + str(page)
        )
        rows = get(url).json()["result"]["data"]
        for k, f in fields.items():
            output[k].extend(
                (r[col][:n], r[f], r[col][:10] if col == "TRADE_DATE" else None, url)
                for r in rows
                if r[f] is not None
            )
        if rows[-1][col][:10] <= start.isoformat() or len(rows) < 500:
            break
    return output


def releases(limit=5):
    base = SOURCES["国家统计局"]
    for i in range(limit):
        page = get(urljoin(base, f"index_{i}.html" if i else ""))
        tree = html.fromstring(page.content.decode("utf8"))
        for a in tree.xpath('//a[@title and contains(@class,"pc_1600")]'):
            yield a.get("title"), urljoin(base, a.get("href"))


def china_gdp(start):
    url = next(url for t, url in releases() if "国内生产总值初步核算结果" in t)
    return parse_gdp(url, get(url).content.decode("utf8"))


def parse_gdp(url, text):
    tree = html.fromstring(text)
    table = next(
        t
        for t in tree.xpath("//table")
        if "同比增长速度" in re.sub(r"\s+", "", t.text_content())
    )
    result = []
    for tr in table.xpath(".//tr"):
        cells = [re.sub(r"\s+", "", td.text_content()) for td in tr.xpath("./td")]
        if cells and re.fullmatch(r"20\d{2}", cells[0]):
            result.extend(
                (cells[0] + "-Q" + str(i), v, None, url)
                for i, v in enumerate(cells[1:5], 1)
                if v
            )
    return {"CN_gdp": result}


def nbs_parse(url, text):
    s = re.sub(r"\s+", "", html.fromstring(text).text_content())
    raw = re.search(r"/t(\d{8})_", url)[1]
    pub = f"{raw[:4]}-{raw[4:6]}-{raw[6:]}"
    y, m = int(raw[:4]), int(raw[4:6])
    p = f"{y if m > 1 else y - 1}-{m - 1 or 12:02d}"
    if raw.startswith("202302"):
        pub = None
    if r := re.search(r"(20\d\d)年(\d{1,2})月中国采购经理指数运行情况", s):
        v = re.search(r"服务业商务活动指数为([\d.]+)%", s)
        if v:
            yield "CN_srv", (f"{r[1]}-{int(r[2]):02d}", v[1], pub, url)
        return
    if r := re.search(r"(\d{1,2})月份，全国城镇调查失业率为([\d.]+)%", s):
        if int(r[1]) == int(p[-2:]):
            yield "CN_unemp", (p, r[2], pub, url)
    # Use the monthly CPI table. Summary text may refer to a cumulative rate.
    if "居民消费价格" in s:
        for tr in html.fromstring(text).xpath("//tr"):
            vals = [re.sub(r"\s+", "", td.text_content()) for td in tr.xpath("./td")]
            if (
                len(vals) >= 3
                and vals[0].endswith("不包括食品和能源")
                and re.fullmatch(r"-?\d+\.\d+", vals[2])
            ):
                yield "CN_core", (p, vals[2], pub, url)
                break


def china_news(start):
    out = {k: {} for k in ["CN_srv", "CN_unemp", "CN_core"]}
    # The snapshot contains the archive. Recheck the last few press releases.
    for t, url in releases(4):
        if not re.search(
            "采购经理指数运行|经济运行|国民经济|经济延续|经济持续|居民消费价格同比|经济总体",
            t,
        ):
            continue
        try:
            page = get(url).content.decode("utf8")
            for k, row in nbs_parse(url, page):
                out[k].setdefault(row[0], row)
        except (httpx.HTTPError, UnicodeError, ValueError):
            continue
    return {k: list(periods.values()) for k, periods in out.items()}


def providers():
    for k, m in METRICS.items():
        if m["source"].startswith("FRED"):
            yield [k], lambda start, k=k: fred(k, start)
    for k in ["EA_gdp", "EA_yoy", "EA_unemp"]:
        yield [k], lambda start, k=k: eurostat(k, start)
    for key, fields in ECB.items():
        yield list(fields.values()), lambda start, key=key: ecb(key, start)
    for key, (_, fields) in EAST.items():
        yield list(fields), lambda start, key=key: east(key, start)
    yield ["US_super"], supercore
    yield ["JP_gdp", "JP_yoy"], japan_gdp
    yield ["JP_cpi", "JP_core"], lambda start: japan_cpi(False, start)
    yield ["JP_tokyo"], lambda start: japan_cpi(True, start)
    yield ["JP_10y", "JP_30y"], japan_bonds
    yield ["JP_rate"], japan_policy
    yield ["JP_tankan"], tankan
    yield ["JP_jobs"], job_ratio
    yield ["JP_wage"], shunto
    yield ["CN_gdp"], china_gdp
    yield ["CN_srv", "CN_unemp", "CN_core"], china_news


def job_ratio(start):
    url = "https://www.jil.go.jp/kokunai/statistics/shuyo/documents/0208.xlsx"
    sheet = openpyxl.load_workbook(
        io.BytesIO(get(url).content), data_only=True, read_only=True
    ).worksheets[0]
    data = []
    adjusted = False
    for year, month, value, *_ in sheet.values:
        if value == "季節調整値":
            adjusted = True
        if adjusted and month and re.fullmatch(r"\d{1,2}月", str(month)):
            if year:
                y = int(year[:4])
            data.append((f"{y}-{int(month[:-1]):02d}", value, None, url))
    return {"JP_jobs": data}


def shunto(start):
    from pypdf import PdfReader

    data = []
    for year in range(start.year, date.today().year + 1):
        if year == date.today().year and date.today().month < 7:
            continue
        url = SOURCES["日本劳工连合"] + f"{year}/yokyu_kaito/kaito/press_no7.pdf"
        reader = PdfReader(io.BytesIO(get(url).content))
        s = re.sub(r"\s+", "", reader.pages[0].extract_text())
        pub = re.search(r"(\d{4})年(\d+)月(\d+)日", s)
        number = re.search(r"平均賃金方式で回答.{1,75}?円・([\d.]+)[%％]", s)
        if not (pub and number and "最終" in s and int(pub[1]) == year):
            raise ValueError("未识别春斗最终汇总表")
        data.append(
            (str(year), number[1], date(*map(int, pub.groups())).isoformat(), url)
        )
    return {"JP_wage": data}
