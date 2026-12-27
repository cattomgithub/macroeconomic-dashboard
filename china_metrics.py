"""China-specific indicators. Public releases are retained with their source URLs."""

import csv
import io
import re
from collections import defaultdict
from datetime import date, datetime
from statistics import mean
from urllib.parse import urlencode, urljoin

import openpyxl
from lxml import html

PBC = "https://www.pbc.gov.cn/diaochatongjisi/116219/"
REPORTS = PBC + "116225/index.html"
OMO = "https://www.pbc.gov.cn/zhengcehuobisi/125207/125213/125431/125475/index.html"
MONEY = "https://www.chinamoney.com.cn/r/cms/www/chinamoney/data/currency/"
EM = "https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_ECONOMY_"

# These monthly series use the existing Eastmoney collector without transformation.
EAST_REPORTS = {
    "RPT_ECONOMY_CURRENCY_SUPPLY": (
        "REPORT_DATE",
        {"CN_m1": "CURRENCY_SAME", "CN_m2": "BASIC_CURRENCY_SAME"},
    ),
    "RPT_ECONOMY_TOTAL_RETAIL": ("REPORT_DATE", {"CN_retail": "RETAIL_TOTAL_SAME"}),
    "RPT_ECONOMY_INDUS_GROW": ("REPORT_DATE", {"CN_industry": "BASE_SAME"}),
}

FLOWS = {
    "CN_tsf": "社会融资规模增量",
    "CN_tsf_gov": "政府债券",
    "CN_tsf_rmb": "人民币贷款",
}
LOANS = {"CN_household_loan": "住户", "CN_corporate_loan": "企（事）业单位"}
HOMES = {
    "CN_home_new": "FIRST_COMHOUSE_SEQUENTIAL",
    "CN_home_used": "SECOND_HOUSE_SEQUENTIAL",
}
NBS = {
    "CN_fai": r"全国固定资产投资（不含农户）[\d.]+亿元，",
    "CN_fai_mfg": r"制造业投资",
    "CN_fai_infra": r"基础设施投资(?:（[^）]+）)?",
    "CN_fai_property": r"全国房地产开发投资[\d.]+亿元，",
    "CN_profit": r"全国规模以上工业企业实现利润总额[\d.]+亿元，",
}


def register(add, sources):
    sources.update(
        {
            "中国人民银行 · 统计表": PBC + "index.html",
            "中国人民银行 · 金融统计": REPORTS,
            "中国人民银行 · 公开市场": OMO,
            "中国人民银行 · 东方财富": "https://data.eastmoney.com/cjsj/hbgyl.html",
            "海关总署 · 东方财富": "https://data.eastmoney.com/cjsj/hgjck.html",
            "Wind": "https://www.wind.com.cn/",
        }
    )
    add(
        "CN_tsf_yoy",
        6,
        "社融存量同比",
        "中国人民银行 · 统计表",
        "月末社会融资规模存量同比，采用人民银行公布的可比增速。",
    )
    for key, name in FLOWS.items():
        add(
            key,
            6,
            name if key == "CN_tsf" else "社融增量 · " + name,
            "中国人民银行 · 统计表",
            "社会融资规模增量统计表中的"
            + name
            + "，当月净增量。人民币贷款仅计入对实体经济发放的部分。",
            unit="亿元",
            digits=0,
        )
    for key, label in LOANS.items():
        add(
            key,
            6,
            ("居民" if key == "CN_household_loan" else "企业")
            + "中长期贷款月增量（估算）",
            "中国人民银行 · 金融统计",
            label
            + "人民币中长期贷款。用年内相邻两期累计净增量之差估算，1 月直接取值。受四舍五入和修订影响，与社融口径有别。",
            unit="亿元",
            digits=0,
        )
    add(
        "CN_m1",
        6,
        "M1 同比",
        "中国人民银行 · 东方财富",
        "狭义货币供应量同比。2025 年 1 月起新口径纳入个人活期存款和非银行支付机构客户备付金，跨口径比较需谨慎。",
    )
    add("CN_m2", 6, "M2 同比", "中国人民银行 · 东方财富", "广义货币供应量同比。")
    for k, tenor in [("CN_repo7", "7 天"), ("CN_repo_on", "隔夜")]:
        add(
            k,
            3,
            tenor + "逆回购操作利率",
            "中国人民银行 · 公开市场",
            "仅记录公开市场公告中明确列示的"
            + tenor
            + "逆回购操作利率。无操作或未披露利率时留空，不沿用前值。",
            "D",
            digits=2,
        )
    add(
        "CN_retail",
        5,
        "社会消费品零售总额同比",
        "国家统计局 · 东方财富",
        "当月名义同比。1–2 月合并发布时不拆分。",
    )
    add(
        "CN_industry",
        0,
        "工业增加值同比",
        "国家统计局 · 东方财富",
        "规模以上工业增加值当月实际同比。1–2 月合并发布时不拆分。",
    )
    for k, name, desc in [
        ("CN_fai", "固定资产投资", "全国固定资产投资，不含农户。"),
        ("CN_fai_mfg", "制造业投资", "固定资产投资中的制造业分项。"),
        (
            "CN_fai_infra",
            "基建投资",
            "基础设施投资。仅取 2026 年起包含电力、热力、燃气及水生产和供应业的口径。",
        ),
        ("CN_fai_property", "房地产开发投资", "全国房地产开发投资完成额。"),
        ("CN_profit", "工业企业利润", "全国规模以上工业企业利润总额，按可比口径计算。"),
    ]:
        add(
            k,
            5 if k == "CN_fai_property" else 0,
            name + "累计同比",
            "国家统计局",
            desc + "年初至当月累计同比。",
        )
    for k, name in [("CN_exports", "出口"), ("CN_imports", "进口")]:
        add(
            k,
            7,
            name + "金额同比（美元）",
            "海关总署 · 东方财富",
            "货物贸易当月" + name + "金额，以美元计价。",
        )
    add(
        "CN_trade",
        7,
        "贸易顺差",
        "海关总署 · 东方财富",
        "当月货物出口额减进口额，负值为逆差。",
        unit="亿美元",
        digits=2,
    )
    for k, name in [("CN_home_new", "新房"), ("CN_home_used", "二手房")]:
        add(
            k,
            5,
            "70 城" + name + "价格指数环比",
            "国家统计局 · 东方财富",
            "70 个大中城市"
            + ("新建商品住宅" if k == "CN_home_new" else "二手住宅")
            + "销售价格环比指数（上月 = 100）等权平均后减 100。仅在 70 城齐全时计算，非官方加权总指数。",
            digits=2,
        )
    add(
        "CN_sales30",
        5,
        "30 城商品房成交面积",
        "Wind",
        "30 大中城市商品房当日成交面积。需从有权限的数据库导入相同样本的日度数据。",
        "D",
        "万平方米",
        2,
        "manual",
    )


def trade(start):
    from sources import get

    url = (
        EM
        + "CUSTOMS&columns=ALL&sortColumns=REPORT_DATE&sortTypes=-1&pageSize=500&pageNumber=1"
    )
    out = {"CN_exports": [], "CN_imports": [], "CN_trade": []}
    for row in get(url).json()["result"]["data"]:
        p = row["REPORT_DATE"][:7]
        if p < start.isoformat()[:7]:
            continue
        for key, field in [
            ("CN_exports", "EXIT_BASE_SAME"),
            ("CN_imports", "IMPORT_BASE_SAME"),
        ]:
            if row[field] is not None:
                out[key].append((p, row[field], None, url))
        # Amounts are reported in thousands of US dollars.
        if row["EXIT_BASE"] is not None and row["IMPORT_BASE"] is not None:
            net = (row["EXIT_BASE"] - row["IMPORT_BASE"]) / 100_000
            out["CN_trade"].append((p, net, None, url))
    return out


def homes(start):
    from sources import get

    months = defaultdict(dict)
    first_month = start.isoformat()[:7]
    for page in range(1, 13):
        url = (
            EM
            + "HOUSE_PRICE&columns=ALL&sortColumns=REPORT_DATE,CITY&sortTypes=-1,1&pageSize=420&pageNumber="
            + str(page)
        )
        result = get(url).json()["result"]
        for row in result["data"]:
            p = row["REPORT_DATE"][:7]
            if p < first_month:
                continue
            if not row["CITY"] or row["CITY"] in months[p]:
                raise ValueError("房价数据城市缺失或重复")
            months[p][row["CITY"]] = row
        if (
            result["data"][-1]["REPORT_DATE"][:7] <= first_month
            or page >= result["pages"]
        ):
            break
    out = {k: [] for k in HOMES}
    for p, cities in months.items():
        if len(cities) != 70:
            continue
        # A page number will point to different months after the next release.
        source = (
            EM
            + "HOUSE_PRICE&"
            + urlencode(
                {"columns": "ALL", "filter": f"(REPORT_DATE='{p}-01')", "pageSize": 70}
            )
        )
        for key, field in HOMES.items():
            values = [r[field] for r in cities.values()]
            if all(v is not None and v > 0 for v in values):
                out[key].append((p, mean(values) - 100, None, source))
    return out


def dr_rates(start):
    from sources import get

    # ChinaMoney's prr-chart.html uses positions 6 and 7. The current day
    # can be blank in the CSV even after the final weighted quote is available.
    history = MONEY + "prr-chrt.csv"
    quote = MONEY + "prr-md.json"
    out = {"CN_dr1": {}, "CN_dr7": {}}
    for row in csv.reader(io.StringIO(get(history).content.decode("utf-8-sig"))):
        if not row:
            continue
        if len(row) != 9:
            raise ValueError("中国货币网回购历史列结构变化")
        if date.fromisoformat(row[0]) >= start:
            for key, idx in [("CN_dr1", 6), ("CN_dr7", 7)]:
                if row[idx].strip():
                    out[key][row[0]] = (row[0], row[idx], None, history)
    current = get(quote).json()
    p, time = current["data"]["showDateCN"].split()
    if date.fromisoformat(p) >= start and time >= "17:00":
        for r in current["records"]:
            key = {"DR001": "CN_dr1", "DR007": "CN_dr7"}.get(r["productCode"])
            if (
                key
                and p[2:] == r["date"]
                and r["weightedRate"] not in ("", "---", None)
            ):
                out[key][p] = (p, r["weightedRate"], None, quote)
    return {k: list(vals.values()) for k, vals in out.items()}


def parse_nbs(url, text):
    tree = html.fromstring(text)
    title = "".join(tree.xpath("//title/text()")).strip()
    match = re.match(r"(20\d\d)年(?:1[—-](\d{1,2})月份?|上半年)?全国", title)
    if not match:
        return
    month = int(match[2]) if match[2] else (6 if "上半年" in title else 12)
    p = f"{match[1]}-{month:02d}"
    pub = (
        datetime.strptime(re.search(r"/t(\d{8})_", url)[1], "%Y%m%d").date().isoformat()
    )
    content = re.sub(r"\s+", "", "".join(tree.xpath("//p//text()")))[:1000]
    for key, pattern in NBS.items():
        if key == "CN_fai_infra" and (
            p < "2026-01" or "基础设施投资（不含电力" in content
        ):
            continue
        change = re.search(
            pattern + r"(?:同比|比上年)?(?:(增长|下降)([\d.]+)%|持平)", content
        )
        if change:
            value = float(change[2] or 0) * (-1 if change[1] == "下降" else 1)
            yield key, (p, value, pub, url)


def pbc_page(url):
    from sources import get

    return html.fromstring(get(url).content.decode("utf8"))


def parse_afre(rows, year, url):
    """A numeric 2026.1 can mean January in stocks and October in flows.
    Use the ordered month slots, validating the year and the level/rate fields.
    """
    if any("社会融资规模增量" in r for r in rows):
        header = next(r for r in rows if "社会融资规模增量" in r)
        fields = {k: header.index(label) for k, label in FLOWS.items()}
        if not any("单位：亿元" in str(r[0]) for r in rows[:6]):
            raise ValueError("社融增量单位变化")
        months = [r for r in rows if re.fullmatch(rf"{year}\.\d{{1,2}}", str(r[0]))]
        for m, row in enumerate(months, 1):
            if float(row[0]) != float(f"{year}.{m:02d}"):
                raise ValueError("社融增量月份顺序变化")
            for k, i in fields.items():
                if row[i] is not None:
                    yield k, (f"{year}-{m:02d}", row[i], None, url)
    else:
        idx = next(i for i, r in enumerate(rows) if r[1] == "存量")
        levels = next(r for r in rows if r[0] == "社会融资规模存量")
        for m in range(1, 13):
            i = 2 * m
            header = rows[idx - 1][i - 1]
            if header is None and levels[i] is None:
                continue
            if float(header) != float(f"{year}.{m}") or "增速" not in str(rows[idx][i]):
                raise ValueError("社融存量增速列变化")
            if levels[i] is not None:
                yield "CN_tsf_yoy", (f"{year}-{m:02d}", levels[i], None, url)


def afre(start):
    from sources import get

    out = {k: [] for k in [*FLOWS, "CN_tsf_yoy"]}
    for a in pbc_page(PBC + "index.html").xpath('//a[contains(text(),"年统计数据")]'):
        if not re.fullmatch(r"20\d{2}年统计数据", a.text.strip()):
            continue
        year = int(a.text.strip()[:4])
        if year < max(2022, start.year):  # Older workbooks use the legacy XLS format.
            continue
        annual = urljoin(PBC, a.get("href"))
        afre_path = pbc_page(annual).xpath(
            '//a[normalize-space(text())="社会融资规模"]/@href'
        )[0]
        site = urljoin(annual, afre_path)
        for path in pbc_page(site).xpath('//a[contains(@href,".xlsx")]/@href'):
            url = urljoin(site, path)
            book = openpyxl.load_workbook(
                io.BytesIO(get(url).content), data_only=True, read_only=True
            )
            try:
                for key, row in parse_afre(list(book.active.values), year, url):
                    out[key].append(row)
            finally:
                book.close()
    return out


def parse_loans(tree, url):
    pub = date.fromisoformat(tree.get_element_by_id("shijian").text.strip()[:10])
    title = tree.findtext(".//title", "").strip()
    period = re.fullmatch(
        r"(20\d{2})年(?:(\d{1,2})月|(一季度|上半年|前三季度))?金融统计数据报告", title
    )
    if not period:
        return
    month = (
        int(period[2])
        if period[2]
        else {"一季度": 3, "上半年": 6, "前三季度": 9, None: 12}[period[3]]
    )
    p = f"{period[1]}-{month:02d}"
    text = re.sub(r"\s+", "", "".join(tree.xpath("//p//text()")))
    # Only cumulative reports are interchangeable, not pre-2024 monthly flows.
    if not re.search(
        r"(?:(?<!\d)1月份?|前.{1,3}个月|一季度|上半年|前三季度|全年)人民币贷款(?:增加|减少)",
        text,
    ):
        return
    for key, label in LOANS.items():
        m = re.search(
            label + r"贷款[^；。]{0,80}?中长期贷款(增加|减少)([\d.]+)(万?)亿元", text
        )
        if m:
            amount = round(float(m[2]) * (10000 if m[3] else 1))
            yield key, (p, amount if m[1] == "增加" else -amount, pub.isoformat(), url)


def loan_changes(cumulative):
    out = {k: [] for k in LOANS}
    for k, series in cumulative.items():
        for p, (value, pub, url) in series.items():
            if p.endswith("-01"):
                prior = 0
            else:
                last = f"{p[:4]}-{int(p[5:]) - 1:02d}"
                if last not in series:
                    continue
                prior = series[last][0]
            out[k].append((p, value - prior, pub, url))
    return out


def loans(start):
    cumulative = {k: {} for k in LOANS}
    paths = pbc_page(REPORTS).xpath('//a[contains(@title,"金融统计数据报告")]/@href')
    for path in paths[:5]:
        url = urljoin(REPORTS, path)
        for key, (p, value, pub, link) in parse_loans(pbc_page(url), url):
            cumulative[key][p] = (value, pub, link)
    return loan_changes(cumulative)


def parse_omo(tree, url):
    day = tree.get_element_by_id("shijian").text.strip()[:10]
    for tr in tree.xpath("//tr"):
        cells = [re.sub(r"\s+", "", c.text_content()) for c in tr.xpath("./td")]
        if len(cells) < 3 or cells[0] not in ("7天", "隔夜"):
            continue
        if (
            re.fullmatch(r"\d+(?:\.\d+)?%", cells[1])
            and "逆回购" in tree.text_content()
        ):
            key = "CN_repo7" if cells[0] == "7天" else "CN_repo_on"
            yield key, (day, float(cells[1][:-1]), day, url)


def open_market(start):
    out = {"CN_repo7": [], "CN_repo_on": []}
    paths = pbc_page(OMO).xpath('//a[contains(@title,"公开市场业务交易公告")]/@href')
    if not paths:
        raise ValueError("未找到央行公开市场业务交易公告")
    for path in paths[:8]:
        url = urljoin(OMO, path)
        for k, row in parse_omo(pbc_page(url), url):
            out[k].append(row)
    return out


def providers():
    yield ["CN_dr1", "CN_dr7"], dr_rates
    yield ["CN_exports", "CN_imports", "CN_trade"], trade
    yield list(HOMES), homes
    yield [*FLOWS, "CN_tsf_yoy"], afre
    yield list(LOANS), loans
    yield ["CN_repo7", "CN_repo_on"], open_market
